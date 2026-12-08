// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Prüfungsmodus: eine Seite für eine feste Zeit freischalten.
//
// - Vor dem Start sehen Teilnehmende die Seite nicht (Warteseite).
// - Während der Prüfung bekommen sie eine bereinigte Kopie ohne Lösungen,
//   ohne Live-Editor, Verlauf, Export und Kommentare. Andere Seiten sind je
//   nach Einstellung gesperrt (Bereich oder ganzer Workspace).
// - Nach Ablauf der Zeit (plus Zusatzzeit) gilt die Prüfung als abgegeben:
//   Antworten sind eingefroren, Freitext-Entwürfe werden abgegeben.
// - Erst mit "Ergebnisse freigeben" wird die Seite wieder normal sichtbar.
//
// Ausgenommen (Lehrkraft, darf verwalten): wer die Seite bearbeiten darf;
// mit "includeWriters" nur Bereichs-Admins, Workspace-Owner/-Admins und wer
// die Prüfung angelegt hat.
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import { findHighestUserSpaceRole } from '@docmost/db/repos/space/utils';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { GradeBlock, GradeResult, GradeSourceRegistry } from '../grades/grade-source';
import { DEFAULT_GRADE_SCALE, collectNodes, sanitizeScale } from '../grades/grades.service';
import { statsFor } from '../learning-path/learning-path-rules';
import { ExamAccess, ExamGate, ExamLockedException, setExamGate } from './exam-gate';
import {
  EXAM_MAX_EXTRA_MIN,
  ExamSettings,
  canStillSave,
  examStatus,
  participantPhase,
  personalEnd,
  remainingMs,
  sanitizeExamSettings,
} from './exam-rules';
import { sanitizeExamContent } from './exam-sanitize';

interface ExamDef {
  id: string;
  workspaceId: string;
  spaceId: string;
  pageId: string;
  settings: ExamSettings;
  startsAt: Date | null;
  endsAt: Date | null;
  endedAt: Date | null;
  releasedAt: Date | null;
  finalizedAt: Date | null;
  createdById: string | null;
}

interface AttemptRow {
  userId: string;
  startedAt: Date | null;
  submittedAt: Date | null;
  submitKind: string | null;
  extraMinutes: number;
}

const RELOAD_MS = 60_000;
const FINALIZE_MS = 15_000;
const ATTEMPT_TTL_MS = 3_000;
const MEMBER_TTL_MS = 15_000;
const LOCK_TTL_MS = 2_000;
const MAX_PEOPLE = 1000;

const toDate = (v: unknown): Date | null => (v ? new Date(v as any) : null);

@Injectable()
export class ExamService implements ExamGate, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExamService.name);
  private byPage = new Map<string, ExamDef>();
  /** Bereiche mit nicht freigegebenen Prüfungen */
  private spaces = new Set<string>();
  private reloadTimer: NodeJS.Timeout | null = null;
  private finalizeTimer: NodeJS.Timeout | null = null;
  private attemptCache = new Map<string, { at: number; value: Promise<AttemptRow | null> }>();
  private memberCache = new Map<string, { at: number; value: Promise<boolean> }>();
  private exemptCache = new Map<string, { at: number; value: Promise<boolean> }>();
  private lockCache = new Map<string, { at: number; value: Promise<ExamAccess | null> }>();

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly registry: GradeSourceRegistry,
  ) {}

  async onModuleInit() {
    setExamGate(this);
    await this.reload();
    this.reloadTimer = setInterval(() => void this.reload(), RELOAD_MS);
    this.reloadTimer.unref?.();
    this.finalizeTimer = setInterval(() => void this.finalizeDue(), FINALIZE_MS);
    this.finalizeTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.reloadTimer) clearInterval(this.reloadTimer);
    if (this.finalizeTimer) clearInterval(this.finalizeTimer);
    setExamGate(null);
  }

  async reload() {
    try {
      const rows = await this.db.selectFrom('lt4Exams').selectAll().execute();
      const byPage = new Map<string, ExamDef>();
      const spaces = new Set<string>();
      for (const r of rows) {
        const def: ExamDef = {
          id: r.id,
          workspaceId: r.workspaceId,
          spaceId: r.spaceId,
          pageId: r.pageId,
          settings: sanitizeExamSettings(r.settings),
          startsAt: toDate(r.startsAt),
          endsAt: toDate(r.endsAt),
          endedAt: toDate(r.endedAt),
          releasedAt: toDate(r.releasedAt),
          finalizedAt: toDate(r.finalizedAt),
          createdById: r.createdById,
        };
        byPage.set(def.pageId, def);
        if (!def.releasedAt) spaces.add(def.spaceId);
      }
      this.byPage = byPage;
      this.spaces = spaces;
    } catch (err) {
      this.logger.warn(`Prüfungen konnten nicht geladen werden: ${(err as Error)?.message}`);
    }
  }

  private clearCaches(all = false) {
    this.attemptCache.clear();
    this.lockCache.clear();
    if (all) {
      this.memberCache.clear();
      this.exemptCache.clear();
    }
  }

  private cached<T>(map: Map<string, { at: number; value: Promise<T> }>, key: string, ttl: number, fn: () => Promise<T>) {
    const now = Date.now();
    const hit = map.get(key);
    if (hit && now - hit.at < ttl) return hit.value;
    const value = fn().catch((err) => {
      map.delete(key);
      throw err;
    });
    map.set(key, { at: now, value });
    if (map.size > 5000) {
      for (const [k, v] of map) if (now - v.at >= ttl) map.delete(k);
    }
    return value;
  }

  // ---------------------------------------------------------------------------
  // Hilfen
  // ---------------------------------------------------------------------------

  private async workspaceRole(userId: string): Promise<string | null> {
    const row = await this.db.selectFrom('users').select('role').where('id', '=', userId).executeTakeFirst();
    return row?.role ?? null;
  }

  /** Ausgenommen (Lehrkraft) = darf die Prüfung auch verwalten. */
  isExempt(exam: ExamDef, userId: string): Promise<boolean> {
    return this.cached(
      this.exemptCache,
      `${exam.id}:${exam.settings.includeWriters ? 1 : 0}:${userId}`,
      MEMBER_TTL_MS,
      async () => {
        if (exam.createdById === userId) return true;
        const wsRole = await this.workspaceRole(userId);
        if (wsRole === 'owner' || wsRole === 'admin') return true;
        const roles = await this.spaceMemberRepo.getUserSpaceRoles(userId, exam.spaceId);
        const role = findHighestUserSpaceRole(roles);
        if (!role) return false;
        if (role === 'admin') return true;
        if (exam.settings.includeWriters) return false;
        const perm = await this.pagePermissionRepo.canUserEditPage(userId, exam.pageId);
        return perm.hasAnyRestriction ? perm.canEdit : role === 'writer';
      },
    );
  }

  /** Nimmt die Person teil? (sieht die Prüfungsseite und ist nicht ausgenommen) */
  private isParticipant(exam: ExamDef, userId: string): Promise<boolean> {
    return this.cached(this.memberCache, `${exam.id}:${userId}`, MEMBER_TTL_MS, async () => {
      const roles = await this.spaceMemberRepo.getUserSpaceRoles(userId, exam.spaceId);
      if (!roles?.length) return false;
      const canAccess = await this.pagePermissionRepo.canUserAccessPage(userId, exam.pageId);
      if (!canAccess) return false;
      return !(await this.isExempt(exam, userId));
    });
  }

  private attemptOf(exam: ExamDef, userId: string): Promise<AttemptRow | null> {
    return this.cached(this.attemptCache, `${exam.id}:${userId}`, ATTEMPT_TTL_MS, async () => {
      const row = await this.db
        .selectFrom('lt4ExamAttempts')
        .select(['userId', 'startedAt', 'submittedAt', 'submitKind', 'extraMinutes'])
        .where('examId', '=', exam.id)
        .where('userId', '=', userId)
        .executeTakeFirst();
      return row
        ? {
            userId: row.userId,
            startedAt: toDate(row.startedAt),
            submittedAt: toDate(row.submittedAt),
            submitKind: row.submitKind,
            extraMinutes: Number(row.extraMinutes) || 0,
          }
        : null;
    });
  }

  /** Seite selbst und alle Vorfahren, von unten nach oben. */
  private async chainOf(pageId: string): Promise<string[]> {
    const rows = await sql<{ id: string; depth: number }>`
      WITH RECURSIVE chain AS (
        SELECT id, parent_page_id, 0 AS depth FROM pages WHERE id = ${pageId}
        UNION ALL
        SELECT p.id, p.parent_page_id, c.depth + 1
        FROM pages p JOIN chain c ON p.id = c.parent_page_id
        WHERE c.depth < 50
      )
      SELECT id, depth FROM chain ORDER BY depth
    `.execute(this.db);
    return rows.rows.map((r) => r.id);
  }

  /** Prüfungen, die gerade andere Seiten sperren können. */
  private lockingExams(now = new Date()): ExamDef[] {
    const out: ExamDef[] = [];
    for (const exam of this.byPage.values()) {
      if (exam.settings.lockScope === 'none') continue;
      if (!exam.startsAt || exam.releasedAt || exam.endedAt || !exam.endsAt) continue;
      if (now < exam.startsAt) continue;
      // Zusatzzeit höchstens EXAM_MAX_EXTRA_MIN
      if (now.getTime() > exam.endsAt.getTime() + EXAM_MAX_EXTRA_MIN * 60_000) continue;
      out.push(exam);
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Sperrprüfung (ExamGate)
  // ---------------------------------------------------------------------------

  accessFor(userId: string, page: { id: string; spaceId: string }): Promise<ExamAccess | null> {
    const inExamSpace = this.spaces.has(page.spaceId);
    const lockers = this.lockingExams();
    if (!inExamSpace && !lockers.length) return Promise.resolve(null);
    return this.cached(this.lockCache, `${userId}:${page.id}`, LOCK_TTL_MS, async () => {
      if (inExamSpace) {
        const own = this.byPage.get(page.id);
        if (own && !own.releasedAt) {
          if (await this.isExempt(own, userId)) return null;
          const attempt = await this.attemptOf(own, userId);
          const phase = participantPhase(own, attempt);
          if (phase === 'waiting') {
            return {
              kind: 'waiting',
              examId: own.id,
              examPageId: own.pageId,
              startsAt: own.startsAt?.toISOString() ?? null,
              subpage: false,
            };
          }
          if (phase === 'active' || phase === 'done') {
            return { kind: 'exam', examId: own.id, examPageId: own.pageId, done: phase === 'done' };
          }
        }
        if (!own) {
          // Unterseiten einer Prüfung bleiben bis zur Freigabe gesperrt
          const chain = await this.chainOf(page.id);
          for (let k = 1; k < chain.length; k++) {
            const exam = this.byPage.get(chain[k]);
            if (!exam || exam.releasedAt) continue;
            if (await this.isExempt(exam, userId)) continue;
            return {
              kind: 'waiting',
              examId: exam.id,
              examPageId: exam.pageId,
              startsAt: exam.startsAt?.toISOString() ?? null,
              subpage: true,
            };
          }
        }
      }
      for (const exam of lockers) {
        if (exam.pageId === page.id) continue;
        if (exam.settings.lockScope === 'space' && exam.spaceId !== page.spaceId) continue;
        if (!(await this.isParticipant(exam, userId))) continue;
        const attempt = await this.attemptOf(exam, userId);
        if (participantPhase(exam, attempt) === 'active') {
          return { kind: 'elsewhere', examId: exam.id, examPageId: exam.pageId };
        }
      }
      return null;
    });
  }

  async lockedPageIds(userId: string, pageIds: string[]): Promise<Set<string>> {
    const locked = new Set<string>();
    if ((!this.spaces.size && !this.lockingExams().length) || !pageIds.length) return locked;
    const pages = await this.db.selectFrom('pages').select(['id', 'spaceId']).where('id', 'in', pageIds).execute();
    for (const p of pages) {
      if (await this.accessFor(userId, p)) locked.add(p.id);
    }
    return locked;
  }

  /**
   * Dürfen Antworten auf dieser Seite noch geändert werden? Für Lehrkräfte und
   * Seiten ohne Prüfung immer; für Teilnehmende nur während ihrer Zeit.
   */
  async answersOpen(page: { id: string }, userId: string): Promise<boolean> {
    const exam = this.byPage.get(page.id);
    if (!exam) return true;
    if (await this.isExempt(exam, userId)) return true;
    // Entwurf ohne Start: Seite ist für Teilnehmende ohnehin gesperrt
    if (!exam.startsAt) return true;
    return canStillSave(exam, await this.attemptOf(exam, userId));
  }

  // ---------------------------------------------------------------------------
  // Automatische Abgabe
  // ---------------------------------------------------------------------------

  /** Freitext-Entwürfe abgeben (eine Person oder alle auf der Seite). */
  private async submitFreetextDrafts(pageId: string, userId?: string) {
    let q = this.db
      .updateTable('lt4FreetextAnswers')
      .set({ status: 'submitted', submittedAt: new Date(), updatedAt: new Date() })
      .where('pageId', '=', pageId)
      .where('status', '=', 'draft')
      .where(sql<boolean>`btrim(answer) <> ''`);
    if (userId) q = q.where('scopeKey', '=', `u:${userId}`);
    await q.execute();
    // LT4: Programmieraufgaben – gespeicherter Code gilt als abgegeben
    let c = this.db
      .updateTable('lt4CodeSubmissions')
      .set({ status: 'submitted', submittedAt: new Date(), updatedAt: new Date() })
      .where('pageId', '=', pageId)
      .where('status', '=', 'draft')
      .where(sql<boolean>`btrim(code) <> ''`);
    if (userId) c = c.where('scopeKey', '=', `u:${userId}`);
    await c.execute();
  }

  async finalizeDue() {
    const now = new Date();
    try {
      for (const exam of this.byPage.values()) {
        if (!exam.startsAt || exam.releasedAt || exam.finalizedAt || !exam.endsAt) continue;
        if (now < exam.startsAt) continue;
        const open = await this.db
          .selectFrom('lt4ExamAttempts')
          .select(['userId', 'startedAt', 'submittedAt', 'submitKind', 'extraMinutes'])
          .where('examId', '=', exam.id)
          .where('submittedAt', 'is', null)
          .execute();
        let stillRunning = examStatus(exam, now) === 'running';
        for (const a of open) {
          const end = personalEnd(exam, { extraMinutes: a.extraMinutes });
          if (end && now >= end) {
            await this.db
              .updateTable('lt4ExamAttempts')
              .set({ submittedAt: end, submitKind: exam.endedAt && end >= exam.endedAt ? 'teacher' : 'time', updatedAt: now })
              .where('examId', '=', exam.id)
              .where('userId', '=', a.userId)
              .where('submittedAt', 'is', null)
              .execute();
            await this.submitFreetextDrafts(exam.pageId, a.userId);
          } else {
            stillRunning = true;
          }
        }
        if (!stillRunning) {
          await this.submitFreetextDrafts(exam.pageId);
          await this.db.updateTable('lt4Exams').set({ finalizedAt: now }).where('id', '=', exam.id).execute();
          exam.finalizedAt = now;
        }
        this.clearCaches();
      }
    } catch (err) {
      this.logger.warn(`Automatische Abgabe fehlgeschlagen: ${(err as Error)?.message}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Endpunkte
  // ---------------------------------------------------------------------------

  private async loadPage(pageId: string, user: User, withContent = false): Promise<Page> {
    // Seiten-ID oder Slug-ID
    const page = await this.pageRepo.findById(pageId, { includeContent: withContent });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    return page;
  }

  /** Seite ansehen dürfen – Prüfungssperren zählen hier nicht. */
  private async validateViewIgnoringExam(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanView(page, user, { lt4AllowExam: true });
    } catch (err) {
      if (err instanceof ExamLockedException) return;
      throw err;
    }
  }

  private async canEditPage(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanEdit(page, user);
      return true;
    } catch {
      return false;
    }
  }

  private async assertCanManage(page: Page, exam: ExamDef | null, user: User) {
    if (exam) {
      if (!(await this.isExempt(exam, user.id))) throw new ForbiddenException();
      return;
    }
    if (!(await this.canEditPage(page, user))) throw new ForbiddenException();
  }

  private examView(exam: ExamDef) {
    return {
      id: exam.id,
      pageId: exam.pageId,
      status: examStatus(exam),
      settings: exam.settings,
      startsAt: exam.startsAt,
      endsAt: exam.endsAt,
      endedAt: exam.endedAt,
      releasedAt: exam.releasedAt,
    };
  }

  /** Aufgabenblöcke der Seite, die Punkte liefern (wie in der Notenübersicht). */
  private blocksOf(pageId: string, content: unknown): GradeBlock[] {
    const byType = this.registry.byNodeType();
    const types = new Set(byType.keys());
    const blocks: GradeBlock[] = [];
    const seen = new Set<string>();
    for (const node of collectNodes(content, types)) {
      const block = byType.get(node.type)?.blockFromNode(node, pageId);
      if (!block || seen.has(block.blockId)) continue;
      seen.add(block.blockId);
      blocks.push(block);
    }
    return blocks;
  }

  private async resultsFor(workspaceId: string, blocks: GradeBlock[]): Promise<GradeResult[]> {
    const results: GradeResult[] = [];
    for (const source of this.registry.all()) {
      const own = blocks.filter((b) => b.source === source.id);
      if (!own.length) continue;
      results.push(...(await source.results({ workspaceId, blocks: own })));
    }
    return results;
  }

  private async groupsOf(userIds: string[]) {
    const map = new Map<string, Set<string>>();
    if (!userIds.length) return map;
    const rows = await this.db
      .selectFrom('groupUsers')
      .select(['userId', 'groupId'])
      .where('userId', 'in', userIds)
      .execute();
    for (const r of rows) {
      const set = map.get(r.userId) ?? new Set<string>();
      set.add(r.groupId);
      map.set(r.userId, set);
    }
    return map;
  }

  private async scaleOf(spaceId: string) {
    const space = await this.db.selectFrom('spaces').select('settings').where('id', '=', spaceId).executeTakeFirst();
    return sanitizeScale((space?.settings as any)?.lt4Grades?.scale) ?? DEFAULT_GRADE_SCALE;
  }

  private gradeLabel(percent: number | null, scale: { label: string; min: number }[]) {
    if (percent === null || !Number.isFinite(percent)) return null;
    const p = Math.round(percent * 10) / 10;
    for (const step of scale) if (p >= step.min) return step.label;
    return scale[scale.length - 1]?.label ?? null;
  }

  private attemptView(exam: ExamDef, attempt: AttemptRow | null) {
    const phase = participantPhase(exam, attempt);
    return {
      phase,
      startedAt: attempt?.startedAt ?? null,
      submittedAt: attempt?.submittedAt ?? null,
      submitKind: attempt?.submitKind ?? null,
      extraMinutes: attempt?.extraMinutes ?? 0,
      endsAt: personalEnd(exam, attempt),
      remainingMs: phase === 'active' ? remainingMs(exam, attempt) : null,
    };
  }

  /** Zustand für die Seitenansicht (Lehrkraft und Teilnehmende). */
  async pageState(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    await this.validateViewIgnoringExam(page, user);
    const serverNow = new Date();
    let exam = this.byPage.get(page.id) ?? null;
    if (!exam) {
      // Unterseite einer Prüfung?
      const chain = await this.chainOf(page.id);
      const parent = chain.slice(1).map((id) => this.byPage.get(id)).find((e) => e && !e.releasedAt);
      if (parent && !(await this.isExempt(parent, user.id))) {
        return { exam: null, parentExam: { pageId: parent.pageId, status: examStatus(parent) }, serverNow };
      }
      return { exam: null, serverNow, canCreate: await this.canEditPage(page, user) };
    }
    const exempt = await this.isExempt(exam, user.id);
    if (exempt) {
      return { exam: this.examView(exam), role: 'teacher', canManage: true, serverNow };
    }

    let attempt = await this.attemptOf(exam, user.id);
    const phase = participantPhase(exam, attempt);
    if (phase === 'active' && !attempt?.startedAt) {
      await this.db
        .insertInto('lt4ExamAttempts')
        .values({ examId: exam.id, userId: user.id, startedAt: serverNow })
        .onConflict((oc) =>
          oc.columns(['examId', 'userId']).doUpdateSet({ startedAt: sql`coalesce(lt4_exam_attempts.started_at, now())` }),
        )
        .execute();
      this.attemptCache.delete(`${exam.id}:${user.id}`);
      attempt = await this.attemptOf(exam, user.id);
    }

    let result: Record<string, unknown> | null = null;
    if (phase === 'released') {
      const full = await this.pageRepo.findById(page.id, { includeContent: true });
      const blocks = this.blocksOf(page.id, full?.content);
      const results = await this.resultsFor(page.workspaceId, blocks);
      const groups = (await this.groupsOf([user.id])).get(user.id) ?? new Set<string>();
      const stats = statsFor(blocks, results, { userId: user.id, groupIds: groups });
      const scale = await this.scaleOf(exam.spaceId);
      result = { ...stats, grade: this.gradeLabel(stats.percent, scale) };
    }

    return {
      exam: {
        ...this.examView(exam),
        // Lernende sehen nur, was sie brauchen
        settings: { durationMin: exam.settings.durationMin, instructions: exam.settings.instructions, lockScope: exam.settings.lockScope },
      },
      role: 'participant',
      canManage: false,
      me: this.attemptView(exam, attempt),
      result,
      serverNow,
    };
  }

  /** Laufende Prüfungen der Person (für die automatische Weiterleitung). */
  async myActive(user: User) {
    const now = new Date();
    const out: {
      examId: string;
      pageId: string;
      slugId: string;
      title: string | null;
      spaceSlug: string;
      lockScope: string;
      endsAt: Date | null;
    }[] = [];
    for (const exam of this.byPage.values()) {
      if (exam.workspaceId !== user.workspaceId) continue;
      if (!exam.startsAt || !exam.endsAt || exam.releasedAt || exam.endedAt || now < exam.startsAt) continue;
      if (now.getTime() > exam.endsAt.getTime() + EXAM_MAX_EXTRA_MIN * 60_000) continue;
      if (!(await this.isParticipant(exam, user.id))) continue;
      const attempt = await this.attemptOf(exam, user.id);
      if (participantPhase(exam, attempt, now) !== 'active') continue;
      const page = await this.db
        .selectFrom('pages')
        .innerJoin('spaces', 'spaces.id', 'pages.spaceId')
        .select(['pages.slugId', 'pages.title', 'spaces.slug as spaceSlug'])
        .where('pages.id', '=', exam.pageId)
        .where('pages.deletedAt', 'is', null)
        .executeTakeFirst();
      if (!page) continue;
      out.push({
        examId: exam.id,
        pageId: exam.pageId,
        slugId: page.slugId,
        title: page.title,
        spaceSlug: page.spaceSlug,
        lockScope: exam.settings.lockScope,
        endsAt: personalEnd(exam, attempt),
      });
    }
    return { exams: out, serverNow: now };
  }

  /** Bereinigter Seiteninhalt für Teilnehmende während der Prüfung. */
  sanitizedContent(content: unknown) {
    return sanitizeExamContent(content);
  }

  async config(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    const exam = this.byPage.get(page.id) ?? null;
    await this.assertCanManage(page, exam, user);
    const blocks = this.blocksOf(page.id, page.content);
    const graded = blocks.filter((b) => b.mode === 'person' || b.mode === 'group');
    return {
      exam: exam && this.examView(exam),
      tasks: {
        count: graded.length,
        maxPoints: graded.reduce((sum, b) => sum + (b.maxPoints || 0), 0),
        ungraded: blocks.length - graded.length,
        types: [...new Set(graded.map((b) => b.type))],
      },
    };
  }

  private async write(examId: string, values: Record<string, any>) {
    await this.db
      .updateTable('lt4Exams')
      .set({ ...values, updatedAt: new Date() })
      .where('id', '=', examId)
      .execute();
    await this.reload();
    this.clearCaches(true);
  }

  private async managed(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const exam = this.byPage.get(page.id);
    if (!exam) throw new NotFoundException('No exam on this page');
    await this.assertCanManage(page, exam, user);
    return { page, exam };
  }

  async save(dto: { pageId: string; settings: unknown }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    const existing = this.byPage.get(page.id) ?? null;
    await this.assertCanManage(page, existing, user);
    const settings = sanitizeExamSettings(dto.settings);
    const json = sql`${JSON.stringify(settings)}::text::jsonb`;
    if (existing) {
      const values: Record<string, any> = { settings: json };
      // Dauer während der Prüfung geändert -> Ende neu berechnen
      if (existing.startsAt && !existing.releasedAt && !existing.endedAt) {
        values.endsAt = new Date(existing.startsAt.getTime() + settings.durationMin * 60_000);
        values.finalizedAt = null;
      }
      await this.write(existing.id, values);
    } else {
      await this.db
        .insertInto('lt4Exams')
        .values({
          workspaceId: page.workspaceId,
          spaceId: page.spaceId,
          pageId: page.id,
          settings: json as any,
          createdById: user.id,
        })
        .execute();
      await this.reload();
      this.clearCaches(true);
    }
    return this.config(page.id, user);
  }

  async start(dto: { pageId: string; startsAt?: string | null }, user: User) {
    const { page, exam } = await this.managed(dto.pageId, user);
    const status = examStatus(exam);
    if (status !== 'draft' && status !== 'scheduled') {
      throw new BadRequestException('Exam already started – reset it first');
    }
    let startsAt = new Date();
    if (dto.startsAt) {
      const d = new Date(dto.startsAt);
      if (Number.isNaN(d.getTime())) throw new BadRequestException('Invalid start time');
      if (d.getTime() > Date.now()) startsAt = d;
    }
    await this.write(exam.id, {
      startsAt,
      endsAt: new Date(startsAt.getTime() + exam.settings.durationMin * 60_000),
      endedAt: null,
      releasedAt: null,
      finalizedAt: null,
    });
    return this.config(page.id, user);
  }

  /** Geplanten Start zurücknehmen (zurück zum Entwurf). */
  async unschedule(pageId: string, user: User) {
    const { page, exam } = await this.managed(pageId, user);
    if (examStatus(exam) !== 'scheduled') throw new BadRequestException('Exam is not scheduled');
    await this.write(exam.id, { startsAt: null, endsAt: null });
    return this.config(page.id, user);
  }

  /** Zeit für alle verlängern (Minuten, auch negativ zum Verkürzen). */
  async extend(dto: { pageId: string; minutes: number }, user: User) {
    const { page, exam } = await this.managed(dto.pageId, user);
    if (!exam.startsAt || !exam.endsAt || exam.endedAt || exam.releasedAt) {
      throw new BadRequestException('Exam is not running');
    }
    const minutes = Math.round(Number(dto.minutes) || 0);
    if (!minutes || Math.abs(minutes) > 600) throw new BadRequestException('Invalid minutes');
    let endsAt = new Date(exam.endsAt.getTime() + minutes * 60_000);
    const now = new Date();
    if (endsAt < now) endsAt = now;
    if (endsAt > now) {
      // wer nur durch den Zeitablauf abgegeben hatte, darf weiterschreiben
      await this.db
        .updateTable('lt4ExamAttempts')
        .set({ submittedAt: null, submitKind: null, updatedAt: now })
        .where('examId', '=', exam.id)
        .where('submitKind', '=', 'time')
        .execute();
    }
    await this.write(exam.id, { endsAt, finalizedAt: null });
    return this.config(page.id, user);
  }

  /** Prüfung sofort für alle beenden. */
  async end(pageId: string, user: User) {
    const { page, exam } = await this.managed(pageId, user);
    if (!exam.startsAt) throw new BadRequestException('Exam has not started');
    const now = new Date();
    if (examStatus(exam) === 'scheduled') {
      await this.write(exam.id, { startsAt: null, endsAt: null });
    } else if (!exam.endedAt) {
      await this.write(exam.id, { endedAt: now });
      await this.finalizeDue();
    }
    return this.config(page.id, user);
  }

  /** Ergebnisse freigeben (beendet eine laufende Prüfung) oder zurücknehmen. */
  async release(dto: { pageId: string; released: boolean }, user: User) {
    const { page, exam } = await this.managed(dto.pageId, user);
    if (dto.released) {
      if (!exam.startsAt) throw new BadRequestException('Exam has not started');
      const now = new Date();
      if (!exam.endedAt && examStatus(exam) !== 'ended') {
        await this.write(exam.id, { endedAt: now });
      }
      await this.finalizeDue();
      // falls jemand noch Zusatzzeit hatte: jetzt alles abgeben
      await this.db
        .updateTable('lt4ExamAttempts')
        .set({ submittedAt: now, submitKind: 'teacher', updatedAt: now })
        .where('examId', '=', exam.id)
        .where('submittedAt', 'is', null)
        .execute();
      await this.submitFreetextDrafts(exam.pageId);
      await this.write(exam.id, { releasedAt: now, finalizedAt: now });
    } else {
      await this.write(exam.id, { releasedAt: null });
    }
    return this.config(page.id, user);
  }

  /** Zurück auf Anfang: Zeiten und Abgaben löschen, auf Wunsch auch alle Antworten. */
  async reset(dto: { pageId: string; deleteAnswers?: boolean }, user: User) {
    const { page, exam } = await this.managed(dto.pageId, user);
    await this.db.deleteFrom('lt4ExamAttempts').where('examId', '=', exam.id).execute();
    if (dto.deleteAnswers) {
      await this.db.deleteFrom('lt4ClozeAnswers').where('pageId', '=', page.id).execute();
      await this.db.deleteFrom('lt4FreetextAnswers').where('pageId', '=', page.id).execute();
      await this.db.deleteFrom('lt4CodeSubmissions').where('pageId', '=', page.id).execute();
    }
    await this.write(exam.id, {
      startsAt: null,
      endsAt: null,
      endedAt: null,
      releasedAt: null,
      finalizedAt: null,
    });
    return this.config(page.id, user);
  }

  async remove(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const exam = this.byPage.get(page.id);
    if (!exam) return { ok: true };
    await this.assertCanManage(page, exam, user);
    await this.db.deleteFrom('lt4Exams').where('id', '=', exam.id).execute();
    await this.reload();
    this.clearCaches(true);
    return { ok: true };
  }

  /** Abgeben durch die Person selbst. */
  async submit(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    await this.validateViewIgnoringExam(page, user);
    const exam = this.byPage.get(page.id);
    if (!exam) throw new BadRequestException('No exam on this page');
    if (await this.isExempt(exam, user.id)) throw new BadRequestException('Teachers do not submit');
    const attempt = await this.attemptOf(exam, user.id);
    if (participantPhase(exam, attempt) !== 'active') throw new BadRequestException('Exam is not running');
    const now = new Date();
    await this.db
      .insertInto('lt4ExamAttempts')
      .values({ examId: exam.id, userId: user.id, startedAt: now, submittedAt: now, submitKind: 'manual' })
      .onConflict((oc) =>
        oc.columns(['examId', 'userId']).doUpdateSet({ submittedAt: now, submitKind: 'manual', updatedAt: now }),
      )
      .execute();
    await this.submitFreetextDrafts(page.id, user.id);
    this.clearCaches();
    return this.pageState(page.id, user);
  }

  /** Teilnehmende: alle Mitglieder des Bereichs, die die Seite sehen und nicht ausgenommen sind. */
  private async participants(exam: ExamDef) {
    const rows = await this.db
      .selectFrom('users')
      .select(['users.id', 'users.name', 'users.avatarUrl', 'users.email'])
      .where('users.workspaceId', '=', exam.workspaceId)
      .where('users.deletedAt', 'is', null)
      .where('users.deactivatedAt', 'is', null)
      .where((eb) =>
        eb.or([
          eb('users.id', 'in', eb.selectFrom('spaceMembers').select('spaceMembers.userId').where('spaceMembers.spaceId', '=', exam.spaceId)),
          eb(
            'users.id',
            'in',
            eb
              .selectFrom('spaceMembers')
              .innerJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
              .select('groupUsers.userId')
              .where('spaceMembers.spaceId', '=', exam.spaceId),
          ),
        ]),
      )
      .orderBy('users.name')
      .limit(MAX_PEOPLE)
      .execute();
    const out: typeof rows = [];
    for (const r of rows) if (await this.isParticipant(exam, r.id)) out.push(r);
    return out;
  }

  /** Übersicht für die Lehrkraft: Stand und Punkte aller Teilnehmenden. */
  async overview(pageId: string, user: User) {
    const { page, exam } = await this.managed(pageId, user);
    const full = await this.pageRepo.findById(page.id, { includeContent: true });
    const blocks = this.blocksOf(page.id, full?.content);
    const people = await this.participants(exam);
    const ids = people.map((p) => p.id);
    const attempts = ids.length
      ? await this.db
          .selectFrom('lt4ExamAttempts')
          .select(['userId', 'startedAt', 'submittedAt', 'submitKind', 'extraMinutes'])
          .where('examId', '=', exam.id)
          .where('userId', 'in', ids)
          .execute()
      : [];
    const byUser = new Map(attempts.map((a) => [a.userId, a]));
    const results = await this.resultsFor(page.workspaceId, blocks);
    const groups = await this.groupsOf(ids);
    const scale = await this.scaleOf(exam.spaceId);
    const graded = blocks.filter((b) => b.mode === 'person' || b.mode === 'group');
    return {
      exam: this.examView(exam),
      serverNow: new Date(),
      tasks: { count: graded.length, maxPoints: graded.reduce((s, b) => s + (b.maxPoints || 0), 0) },
      scale,
      people: people.map((p) => {
        const raw = byUser.get(p.id);
        const attempt: AttemptRow | null = raw
          ? {
              userId: raw.userId,
              startedAt: toDate(raw.startedAt),
              submittedAt: toDate(raw.submittedAt),
              submitKind: raw.submitKind,
              extraMinutes: Number(raw.extraMinutes) || 0,
            }
          : null;
        const stats = statsFor(blocks, results, { userId: p.id, groupIds: groups.get(p.id) ?? new Set() });
        return {
          id: p.id,
          name: p.name || (p.email?.endsWith('.invalid') ? p.email.split('@')[0] : p.email) || '',
          avatarUrl: p.avatarUrl,
          ...this.attemptView(exam, attempt),
          stats,
          grade: this.gradeLabel(stats.percent, scale),
        };
      }),
    };
  }

  /** Einzelne Person: Zusatzzeit, wieder öffnen, sofort abgeben. */
  async person(
    dto: { pageId: string; userId: string; action: 'extra' | 'reopen' | 'submit'; minutes?: number },
    user: User,
  ) {
    const { page, exam } = await this.managed(dto.pageId, user);
    if (!(await this.isParticipant(exam, dto.userId))) throw new NotFoundException('Not a participant');
    if (exam.releasedAt) throw new BadRequestException('Results already released');
    const now = new Date();
    const current = await this.db
      .selectFrom('lt4ExamAttempts')
      .select(['extraMinutes', 'submittedAt'])
      .where('examId', '=', exam.id)
      .where('userId', '=', dto.userId)
      .executeTakeFirst();
    const upsert = (values: Record<string, any>) =>
      this.db
        .insertInto('lt4ExamAttempts')
        .values({ examId: exam.id, userId: dto.userId, ...values })
        .onConflict((oc) => oc.columns(['examId', 'userId']).doUpdateSet({ ...values, updatedAt: now }))
        .execute();

    if (dto.action === 'extra') {
      const minutes = Math.max(0, Math.min(EXAM_MAX_EXTRA_MIN, Math.round(Number(dto.minutes) || 0)));
      const values: Record<string, any> = { extraMinutes: minutes };
      // Zeit war schon abgelaufen -> mit der Zusatzzeit wieder offen
      if (current?.submittedAt && exam.endsAt && !exam.endedAt) {
        const end = new Date(exam.endsAt.getTime() + minutes * 60_000);
        if (end > now) Object.assign(values, { submittedAt: null, submitKind: null });
      }
      await upsert(values);
    } else if (dto.action === 'reopen') {
      if (!exam.startsAt || !exam.endsAt || exam.endedAt) {
        throw new BadRequestException('Exam has ended for everyone');
      }
      const minutes = Math.max(1, Math.min(EXAM_MAX_EXTRA_MIN, Math.round(Number(dto.minutes) || 10)));
      // mindestens "minutes" ab jetzt
      const needed = Math.ceil((now.getTime() + minutes * 60_000 - exam.endsAt.getTime()) / 60_000);
      const extra = Math.max(Number(current?.extraMinutes) || 0, needed, 0);
      await upsert({ submittedAt: null, submitKind: null, extraMinutes: Math.min(EXAM_MAX_EXTRA_MIN, extra) });
      await this.db
        .updateTable('lt4Exams')
        .set({ finalizedAt: null })
        .where('id', '=', exam.id)
        .execute();
      await this.reload();
    } else if (dto.action === 'submit') {
      await upsert({ submittedAt: now, submitKind: 'teacher' });
      await this.submitFreetextDrafts(page.id, dto.userId);
    } else {
      throw new BadRequestException('Unknown action');
    }
    this.clearCaches();
    return { ok: true };
  }
}
