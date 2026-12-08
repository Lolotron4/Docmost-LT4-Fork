// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Programmieraufgaben: Der Code-Block ("codeRun") bekommt Tests, Lernende
// geben ihren Code ab (pro Person oder Gruppe), wer die Seite bearbeiten darf,
// prüft die Abgaben mit allen Tests (auch den versteckten) und vergibt Punkte.
//
// Wichtig: Der Server führt keinen Code aus. Die Tests laufen im Browser (bei
// den Lernenden nur die sichtbaren, beim Prüfen durch die Lehrkraft alle).
// Der Server rechnet die Punkte selbst aus den Testdefinitionen der Seite aus
// und verwahrt versteckte Tests + Musterlösung verschlüsselt.
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import {
  CODE_TASK_MAX_CODE_LENGTH,
  CODE_TASK_MAX_FEEDBACK_LENGTH,
  codeTaskIsLocked,
  codeTaskScore,
  normalizeCodeRunLanguage,
  normalizeCodeRunTask,
  normalizeCodeTaskSecret,
  normalizeCodeTestResults,
  type CodeRunTask,
  type CodeTaskSecret,
  type CodeTaskStatus,
  type CodeTestResult,
} from '@docmost/editor-ext';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { NotificationService } from '../../core/notification/notification.service';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import { assertExamAnswersOpen } from '../exam/exam-gate';
import { sealCodeTaskSecret, unsealCodeTaskSecret } from './code-task-seal';

export const CODE_TASK_FEEDBACK_NOTIFICATION = 'lt4.code_feedback';

export type CodeTaskScope = 'person' | 'group';

type GroupRef = { id: string; name: string };

type CodeBlock = { codeId: string; title: string; language: string; task: CodeRunTask };

const ROW_FIELDS = [
  'lt4CodeSubmissions.codeId',
  'lt4CodeSubmissions.scopeKey',
  'lt4CodeSubmissions.userId',
  'lt4CodeSubmissions.groupId',
  'lt4CodeSubmissions.language',
  'lt4CodeSubmissions.code',
  'lt4CodeSubmissions.status',
  'lt4CodeSubmissions.submittedAt',
  'lt4CodeSubmissions.selfResults',
  'lt4CodeSubmissions.results',
  'lt4CodeSubmissions.autoPoints',
  'lt4CodeSubmissions.checkedAt',
  'lt4CodeSubmissions.points',
  'lt4CodeSubmissions.maxPoints',
  'lt4CodeSubmissions.feedback',
  'lt4CodeSubmissions.gradedAt',
  'lt4CodeSubmissions.updatedAt',
] as const;

const toNum = (v: unknown): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);

const jsonb = (v: unknown) => sql`${JSON.stringify(v)}::text::jsonb`;

const parseJson = (v: unknown): unknown => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

/** Codeblock im (gespeicherten) Seiteninhalt suchen. */
export function findCodeBlock(content: any, codeId: string): CodeBlock | null {
  let found: CodeBlock | null = null;
  const walk = (node: any) => {
    if (found || !node || typeof node !== 'object') return;
    if (node.type === 'codeRun' && node.attrs?.codeId === codeId) {
      found = {
        codeId,
        title: String(node.attrs.title ?? ''),
        language: normalizeCodeRunLanguage(node.attrs.language),
        task: normalizeCodeRunTask(node.attrs.task),
      };
      return;
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(typeof content === 'string' ? parseJson(content) : content);
  return found;
}

/**
 * Ergebnisse für Lernende: bei versteckten Tests nur bestanden/nicht bestanden,
 * keine Meldungen oder Ausgaben (die würden den Test verraten).
 */
export function publicResults(results: CodeTestResult[] | null): CodeTestResult[] | null {
  if (!results) return null;
  return results.map((r) => (r.hidden ? { id: r.id, passed: r.passed, hidden: true } : r));
}

@Injectable()
export class CodeTaskService {
  private readonly logger = new Logger(CodeTaskService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly notificationService: NotificationService,
    private readonly environmentService: EnvironmentService,
    private readonly readConfirmationService: ReadConfirmationService,
  ) {}

  private async loadPage(pageId: string, user: User, withContent = false): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: withContent });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    await this.pageAccessService.validateCanView(page, user, { lt4AllowExam: true });
    return page;
  }

  private async canEdit(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanEdit(page, user);
      return true;
    } catch {
      return false;
    }
  }

  private async blockOf(page: Page, codeId: string) {
    const full = page.content ? page : await this.pageRepo.findById(page.id, { includeContent: true });
    return findCodeBlock(full?.content, codeId);
  }

  /* ------------------------------------------------------- Verschlüsseln */

  /** Versteckte Tests + Musterlösung verschlüsseln (Schreibrecht nötig). */
  async seal(dto: { pageId: string; secret: CodeTaskSecret }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const secret = normalizeCodeTaskSecret(dto.secret);
    if (!secret.tests.length && !secret.solution.trim()) {
      return { sealed: '', count: 0, points: 0, hasSolution: false };
    }
    const sealed = sealCodeTaskSecret(secret, this.environmentService.getAppSecret(), page.workspaceId);
    const points = Math.round(secret.tests.reduce((s, t) => s + t.points, 0) * 2) / 2;
    return { sealed, count: secret.tests.length, points, hasSolution: !!secret.solution.trim() };
  }

  /**
   * Versteckte Tests lesen. Nur mit Schreibrecht auf eine Seite, in deren
   * gespeichertem Inhalt genau dieser verschlüsselte Text steht – sonst könnte
   * man einen Text aus einer fremden Seite in die eigene (z. B. den
   * persönlichen Bereich) mitnehmen und dort entschlüsseln.
   */
  async unseal(dto: { pageId: string; codeId: string; sealed: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const block = findCodeBlock(page.content, dto.codeId);
    if (!block || block.task.hidden.sealed !== dto.sealed) {
      throw new NotFoundException('Hidden tests not found on this page (not saved yet?)');
    }
    return this.secretOf(page, block) ?? { tests: [], solution: '', unreadable: true };
  }

  private secretOf(page: Page, block: CodeBlock | null): CodeTaskSecret | null {
    const sealed = block?.task.hidden.sealed;
    if (!sealed) return { tests: [], solution: '' };
    const secret = unsealCodeTaskSecret(sealed, this.environmentService.getAppSecret(), page.workspaceId);
    if (!secret) this.logger.warn(`Versteckte Tests auf Seite ${page.id} nicht lesbar (anderer Server?)`);
    return secret;
  }

  /* ------------------------------------------------------------- Abgaben */

  /** Gruppen der Person (ohne die Standardgruppe "Jeder"). */
  private async userGroups(user: User): Promise<GroupRef[]> {
    return this.db
      .selectFrom('groupUsers')
      .innerJoin('groups', 'groups.id', 'groupUsers.groupId')
      .select(['groups.id', 'groups.name'])
      .where('groupUsers.userId', '=', user.id)
      .where('groups.workspaceId', '=', user.workspaceId)
      .where('groups.isDefault', '=', false)
      .orderBy('groups.name')
      .execute();
  }

  private async resolveScope(
    page: Page,
    user: User,
    scope: CodeTaskScope,
    groupId: string | null | undefined,
    codeId: string,
  ): Promise<{ scopeKey: string; groupId: string | null }> {
    if (scope === 'person') return { scopeKey: `u:${user.id}`, groupId: null };
    if (!groupId) throw new BadRequestException('groupId required');
    const groups = await this.userGroups(user);
    if (!groups.some((g) => g.id === groupId)) throw new ForbiddenException();
    const allowed = (await this.blockOf(page, codeId))?.task.groupIds;
    if (Array.isArray(allowed) && allowed.length && !allowed.includes(groupId)) {
      throw new ForbiddenException();
    }
    return { scopeKey: `g:${groupId}`, groupId };
  }

  private mapRow(r: any, forTeacher: boolean) {
    const results = r.results ? normalizeCodeTestResults(parseJson(r.results)) : null;
    const selfResults = r.selfResults ? normalizeCodeTestResults(parseJson(r.selfResults)) : null;
    return {
      codeId: r.codeId,
      scopeKey: r.scopeKey,
      language: normalizeCodeRunLanguage(r.language),
      code: r.code ?? '',
      status: (r.status || 'draft') as CodeTaskStatus,
      submittedAt: r.submittedAt ?? null,
      selfResults,
      results: forTeacher ? results : publicResults(results),
      autoPoints: toNum(r.autoPoints),
      checkedAt: r.checkedAt ?? null,
      points: toNum(r.points),
      maxPoints: toNum(r.maxPoints),
      feedback: r.feedback ?? null,
      gradedAt: r.gradedAt ?? null,
      gradedByName: r.gradedByName ?? null,
      updatedAt: r.updatedAt,
      updatedByName: r.updatedByName ?? null,
    };
  }

  private baseQuery() {
    return this.db
      .selectFrom('lt4CodeSubmissions')
      .leftJoin('users as author', 'author.id', 'lt4CodeSubmissions.userId')
      .leftJoin('users as grader', 'grader.id', 'lt4CodeSubmissions.gradedById');
  }

  private async findRow(pageId: string, codeId: string, scopeKey: string) {
    return this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4CodeSubmissions.pageId', '=', pageId)
      .where('lt4CodeSubmissions.codeId', '=', codeId)
      .where('lt4CodeSubmissions.scopeKey', '=', scopeKey)
      .executeTakeFirst();
  }

  /** Eigene Abgaben und die der eigenen Gruppen auf einer Seite. */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const groups = await this.userGroups(user);
    const keys = [`u:${user.id}`, ...groups.map((g) => `g:${g.id}`)];
    const rows = await this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4CodeSubmissions.pageId', '=', page.id)
      .where('lt4CodeSubmissions.scopeKey', 'in', keys)
      .execute();
    const canEdit = await this.canEdit(page, user);
    // Für Prüfende: wie viele Abgaben pro Block noch nicht geprüft sind
    const toCheck: Record<string, number> = {};
    if (canEdit) {
      const open = await this.db
        .selectFrom('lt4CodeSubmissions')
        .select(['codeId', (eb) => eb.fn.countAll<number>().as('count')])
        .where('pageId', '=', page.id)
        .where('status', '=', 'submitted')
        .groupBy('codeId')
        .execute();
      for (const r of open) toCheck[r.codeId] = Number(r.count);
    }
    return { canEdit, groups, toCheck, items: rows.map((r) => this.mapRow(r, false)) };
  }

  /** Code speichern (Entwurf) und auf Wunsch abgeben. */
  async save(
    dto: {
      pageId: string;
      codeId: string;
      scope: CodeTaskScope;
      groupId?: string | null;
      language?: string;
      code: string;
      selfResults?: unknown;
      submit?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const { scopeKey, groupId } = await this.resolveScope(page, user, dto.scope, dto.groupId, dto.codeId);
    // LT4: Prüfungsmodus – nach der Abgabe bzw. Zeitablauf nichts mehr ändern
    await assertExamAnswersOpen(page, user);
    const existing = await this.findRow(page.id, dto.codeId, scopeKey);
    if (existing && codeTaskIsLocked(existing.status as CodeTaskStatus)) {
      throw new ConflictException('Already submitted');
    }
    const code = String(dto.code ?? '').slice(0, CODE_TASK_MAX_CODE_LENGTH);
    let language = normalizeCodeRunLanguage(dto.language);
    if (dto.submit) {
      const block = await this.blockOf(page, dto.codeId);
      if (!block) throw new NotFoundException('Code block not found (page not saved yet?)');
      if (!block.task.submit) throw new BadRequestException('Submissions are not enabled for this block');
      if (!code.trim()) throw new BadRequestException('Code is empty');
      language = normalizeCodeRunLanguage(block.language);
    }
    const now = new Date();
    const status: CodeTaskStatus = dto.submit
      ? 'submitted'
      : existing?.status === 'returned'
        ? 'returned'
        : 'draft';
    const self = dto.selfResults !== undefined ? normalizeCodeTestResults(dto.selfResults) : undefined;
    await this.db
      .insertInto('lt4CodeSubmissions')
      .values({
        workspaceId: page.workspaceId,
        pageId: page.id,
        codeId: dto.codeId,
        scopeKey,
        userId: user.id,
        groupId,
        language,
        code,
        status,
        submittedAt: dto.submit ? now : null,
        ...(self !== undefined ? { selfResults: jsonb(self) as any } : {}),
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'codeId', 'scopeKey']).doUpdateSet({
          code,
          language,
          status,
          userId: user.id,
          updatedAt: now,
          ...(self !== undefined ? { selfResults: jsonb(self) as any } : {}),
          ...(dto.submit ? { submittedAt: now } : {}),
        }),
      )
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.codeId, scopeKey), false);
  }

  /** Abgabe zurückziehen, solange noch nicht bewertet. */
  async withdraw(
    dto: { pageId: string; codeId: string; scope: CodeTaskScope; groupId?: string | null },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const { scopeKey } = await this.resolveScope(page, user, dto.scope, dto.groupId, dto.codeId);
    await assertExamAnswersOpen(page, user);
    const existing = await this.findRow(page.id, dto.codeId, scopeKey);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'graded') throw new ConflictException('Already graded');
    if (existing.status !== 'submitted') return this.mapRow(existing, false);
    await this.db
      .updateTable('lt4CodeSubmissions')
      .set({ status: existing.gradedAt ? 'returned' : 'draft', submittedAt: null, updatedAt: new Date() })
      .where('pageId', '=', page.id)
      .where('codeId', '=', dto.codeId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.codeId, scopeKey), false);
  }

  /**
   * Prüfen und Bewerten (Schreibrecht nötig):
   *  check   Testergebnisse aus dem Browser der Lehrkraft übernehmen; der
   *          Server rechnet die Punkte aus den Tests der Seite aus -> bewertet
   *  grade   Punkte/Feedback speichern, Abgabe gesperrt
   *  return  mit Feedback zur Überarbeitung zurückgeben
   *  reopen  Bewertung zurücknehmen (wieder "abgegeben")
   *  comment nur Feedback/Punkte ändern, Status bleibt
   */
  async grade(
    dto: {
      pageId: string;
      codeId: string;
      scopeKey: string;
      action: 'check' | 'grade' | 'return' | 'reopen' | 'comment';
      /** Bei check: der geprüfte Code (muss noch der abgegebene sein) */
      code?: string;
      results?: unknown;
      points?: number | null;
      feedback?: string | null;
      notify?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const existing = await this.findRow(page.id, dto.codeId, dto.scopeKey);
    if (!existing) throw new NotFoundException('No submission');
    const block = findCodeBlock(page.content, dto.codeId);
    if (!block) throw new NotFoundException('Code block not found');
    const now = new Date();

    if (dto.action === 'check') {
      if (typeof dto.code !== 'string' || dto.code !== existing.code) {
        throw new ConflictException('The submission changed in the meantime');
      }
      const secret = this.secretOf(page, block);
      if (!secret) throw new BadRequestException('Hidden tests cannot be read on this server');
      const results = normalizeCodeTestResults(dto.results);
      const score = codeTaskScore(block.task.tests, secret.tests, results);
      // Nur Ergebnisse zu Tests, die es gibt
      const known = new Set([
        ...block.task.tests.map((t) => `v:${t.id}`),
        ...secret.tests.map((t) => `h:${t.id}`),
      ]);
      const clean = results.filter((r) => known.has(`${r.hidden ? 'h' : 'v'}:${r.id}`));
      await this.db
        .updateTable('lt4CodeSubmissions')
        .set({
          results: jsonb(clean) as any,
          autoPoints: score.points,
          checkedAt: now,
          points: score.points,
          maxPoints: score.maxPoints,
          status: existing.status === 'draft' || existing.status === 'returned' ? existing.status : 'graded',
          gradedById: user.id,
          gradedAt: now,
        })
        .where('pageId', '=', page.id)
        .where('codeId', '=', dto.codeId)
        .where('scopeKey', '=', dto.scopeKey)
        .execute();
      if (dto.notify && existing.status === 'submitted') {
        await this.notify(page, user, dto.scopeKey, {
          kind: 'graded',
          title: block.title || null,
          points: score.points,
          maxPoints: score.maxPoints,
        });
      }
      return this.mapRow(await this.findRow(page.id, dto.codeId, dto.scopeKey), true);
    }

    const secret = this.secretOf(page, block);
    const max = codeTaskScore(block.task.tests, secret?.tests ?? [], []).maxPoints || toNum(existing.maxPoints) || 0;
    let points: number | null = null;
    if (dto.points !== undefined && dto.points !== null && Number.isFinite(Number(dto.points))) {
      points = Math.max(0, Math.min(max || 1000, Math.round(Number(dto.points) * 2) / 2));
    } else {
      points = toNum(existing.points) ?? toNum(existing.autoPoints);
    }
    const feedback =
      typeof dto.feedback === 'string'
        ? dto.feedback.slice(0, CODE_TASK_MAX_FEEDBACK_LENGTH).trim() || null
        : (existing.feedback ?? null);

    let status = existing.status as CodeTaskStatus;
    if (dto.action === 'grade') status = 'graded';
    else if (dto.action === 'return') status = 'returned';
    else if (dto.action === 'reopen') status = existing.submittedAt ? 'submitted' : 'draft';

    const gradedNow = dto.action === 'grade' || dto.action === 'return';
    await this.db
      .updateTable('lt4CodeSubmissions')
      .set({
        status,
        points: dto.action === 'reopen' ? null : points,
        maxPoints: dto.action === 'reopen' ? null : max > 0 ? max : null,
        feedback,
        ...(gradedNow || dto.action === 'comment' ? { gradedById: user.id, gradedAt: now } : {}),
        ...(dto.action === 'reopen' ? { gradedAt: null, gradedById: null } : {}),
      })
      .where('pageId', '=', page.id)
      .where('codeId', '=', dto.codeId)
      .where('scopeKey', '=', dto.scopeKey)
      .execute();

    if (gradedNow && dto.notify !== false) {
      await this.notify(page, user, dto.scopeKey, {
        kind: dto.action === 'return' ? 'returned' : 'graded',
        title: block.title || null,
        points: dto.action === 'grade' ? points : null,
        maxPoints: max > 0 ? max : null,
      });
    }
    return this.mapRow(await this.findRow(page.id, dto.codeId, dto.scopeKey), true);
  }

  /** Benachrichtigung an die Person bzw. alle Mitglieder der Gruppe. */
  private async notify(page: Page, actor: User, scopeKey: string, data: Record<string, any>) {
    let userIds: string[] = [];
    if (scopeKey.startsWith('u:')) userIds = [scopeKey.slice(2)];
    else if (scopeKey.startsWith('g:')) {
      const rows = await this.db
        .selectFrom('groupUsers')
        .select('userId')
        .where('groupId', '=', scopeKey.slice(2))
        .execute();
      userIds = rows.map((r) => r.userId);
    }
    for (const userId of userIds) {
      if (userId === actor.id) continue;
      try {
        await this.notificationService.create({
          userId,
          workspaceId: page.workspaceId,
          type: CODE_TASK_FEEDBACK_NOTIFICATION,
          actorId: actor.id,
          pageId: page.id,
          spaceId: page.spaceId,
          data,
        });
      } catch (err) {
        this.logger.warn(`Benachrichtigung fehlgeschlagen: ${err}`);
      }
    }
  }

  /** Abgabe löschen (Schreibrecht), z. B. damit jemand neu anfangen kann. */
  async reset(dto: { pageId: string; codeId: string; scopeKey: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    await this.db
      .deleteFrom('lt4CodeSubmissions')
      .where('pageId', '=', page.id)
      .where('codeId', '=', dto.codeId)
      .where('scopeKey', '=', dto.scopeKey)
      .execute();
    return { success: true };
  }

  /** Übersicht zum Prüfen für alle, die die Seite bearbeiten dürfen. */
  async results(pageId: string, codeId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const block = findCodeBlock(page.content, codeId);
    const mode = block?.task.saveMode === 'group' ? 'group' : 'person';
    const secret = block ? this.secretOf(page, block) : null;
    const max = block ? codeTaskScore(block.task.tests, secret?.tests ?? [], []).maxPoints : 0;

    const rows = await this.baseQuery()
      .leftJoin('groups', 'groups.id', 'lt4CodeSubmissions.groupId')
      .select([
        ...ROW_FIELDS,
        'author.name as updatedByName',
        'author.avatarUrl',
        'grader.name as gradedByName',
        'groups.name as groupName',
      ])
      .where('lt4CodeSubmissions.pageId', '=', page.id)
      .where('lt4CodeSubmissions.codeId', '=', codeId)
      .execute();

    const statusOrder: Record<string, number> = { submitted: 0, returned: 1, draft: 2, graded: 3 };
    const result = rows
      .filter((r) => !r.scopeKey.startsWith('u:') || r.userId)
      .map((r) => {
        const kind = r.scopeKey.startsWith('g:') ? 'group' : 'person';
        return {
          ...this.mapRow(r, true),
          kind,
          label: kind === 'group' ? r.groupName : r.updatedByName,
          avatarUrl: kind === 'person' ? r.avatarUrl : null,
        };
      })
      .sort(
        (a, b) =>
          (a.kind === mode ? 0 : 1) - (b.kind === mode ? 0 : 1) ||
          (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
          String(a.label ?? '').localeCompare(String(b.label ?? ''), 'de'),
      );

    let missing: { id: string; name: string | null }[] = [];
    try {
      if (mode === 'person') {
        const answered = new Set(
          result.filter((r) => r.kind === 'person' && r.status !== 'draft').map((r) => r.scopeKey),
        );
        missing = (await this.readConfirmationService.audience(page, user.id))
          .filter((u) => !answered.has(`u:${u.id}`))
          .map((u) => ({ id: u.id, name: u.name }));
      } else {
        const answered = new Set(
          result.filter((r) => r.kind === 'group' && r.status !== 'draft').map((r) => r.scopeKey),
        );
        let q = this.db
          .selectFrom('groups')
          .select(['id', 'name'])
          .where('workspaceId', '=', page.workspaceId)
          .where('isDefault', '=', false);
        const allowed = block?.task.groupIds ?? [];
        if (allowed.length) q = q.where('id', 'in', allowed);
        missing = (await q.orderBy('name').execute()).filter((g) => !answered.has(`g:${g.id}`));
      }
    } catch {
      missing = [];
    }

    return {
      found: !!block,
      mode,
      title: block?.title ?? '',
      language: block?.language ?? 'python',
      maxPoints: max,
      hiddenReadable: !!secret,
      rows: result,
      missing,
    };
  }
}
