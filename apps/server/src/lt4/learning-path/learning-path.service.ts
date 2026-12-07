// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Lernpfade: Seiten nacheinander freischalten.
//
// Ein Pfad hängt an einer Startseite; deren direkte Unterseiten sind die
// Schritte (Reihenfolge wie in der Seitenleiste). Unterseiten eines Schritts
// teilen dessen Sperre. Die Bedingungen und die Auswertung stehen in
// learning-path-rules.ts, die Punkte kommen aus den Notenquellen
// (Lückentext, Auswahlfragen, Freitext ...).
//
// Ausgenommen (sehen alles, dürfen den Pfad verwalten): wer die Startseite
// bearbeiten darf. Mit "includeWriters" nur noch Bereichs-Admins,
// Workspace-Owner/-Admins und wer den Pfad angelegt hat.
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
import { collectNodes } from '../grades/grades.service';
import {
  LearningPathGate,
  LearningPathLock,
  LearningPathLockedException,
  setLearningPathGate,
} from './learning-path-gate';
import {
  LearningPathRule,
  LearningPathSettings,
  StepInput,
  StepState,
  StepStats,
  evaluatePath,
  sanitizeSettings,
  statsFor,
} from './learning-path-rules';

interface PathDef {
  id: string;
  workspaceId: string;
  spaceId: string;
  pageId: string;
  enabled: boolean;
  settings: LearningPathSettings;
  createdById: string | null;
}

interface StepMeta {
  pageId: string;
  slugId: string;
  title: string | null;
  icon: string | null;
  rule: LearningPathRule;
  blocks: GradeBlock[];
}

interface PathEvaluation {
  steps: StepMeta[];
  users: Map<string, { inputs: StepInput[]; states: StepState[] }>;
}

const RELOAD_MS = 60_000;
const STATE_TTL_MS = 4_000;
const EXEMPT_TTL_MS = 30_000;
const LOCK_TTL_MS = 2_000;
const MAX_STEPS = 100;
const MAX_PEOPLE = 1000;

@Injectable()
export class LearningPathService implements LearningPathGate, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LearningPathService.name);
  private byParent = new Map<string, PathDef>();
  private spaces = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private stateCache = new Map<string, { at: number; value: Promise<PathEvaluation> }>();
  private exemptCache = new Map<string, { at: number; value: Promise<boolean> }>();
  private lockCache = new Map<string, { at: number; value: Promise<LearningPathLock | null> }>();

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pagePermissionRepo: PagePermissionRepo,
    private readonly spaceMemberRepo: SpaceMemberRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly registry: GradeSourceRegistry,
  ) {}

  async onModuleInit() {
    setLearningPathGate(this);
    await this.reload();
    this.timer = setInterval(() => void this.reload(), RELOAD_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    setLearningPathGate(null);
  }

  /** Alle Pfade in den Speicher laden (klein: eine Zeile pro Pfad). */
  async reload() {
    try {
      const rows = await this.db.selectFrom('lt4LearningPaths').selectAll().execute();
      const byParent = new Map<string, PathDef>();
      const spaces = new Set<string>();
      for (const r of rows) {
        const def: PathDef = {
          id: r.id,
          workspaceId: r.workspaceId,
          spaceId: r.spaceId,
          pageId: r.pageId,
          enabled: r.enabled,
          settings: sanitizeSettings(r.settings),
          createdById: r.createdById,
        };
        byParent.set(def.pageId, def);
        if (def.enabled) spaces.add(def.spaceId);
      }
      this.byParent = byParent;
      this.spaces = spaces;
    } catch (err) {
      this.logger.warn(`Lernpfade konnten nicht geladen werden: ${(err as Error)?.message}`);
    }
  }

  private clearCaches(pathId?: string) {
    if (!pathId) {
      this.stateCache.clear();
      this.exemptCache.clear();
    } else {
      for (const key of this.stateCache.keys()) if (key.startsWith(pathId)) this.stateCache.delete(key);
      for (const key of this.exemptCache.keys()) if (key.startsWith(pathId)) this.exemptCache.delete(key);
    }
    this.lockCache.clear();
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

  /** Nächster Lernpfad oberhalb einer Seite (oder an ihr). */
  private findRelation(chain: string[]): {
    path: PathDef;
    role: 'start' | 'step' | 'sub';
    stepPageId: string | null;
  } | null {
    const self = this.byParent.get(chain[0]);
    if (self) return { path: self, role: 'start', stepPageId: null };
    for (let k = 1; k < chain.length; k++) {
      const path = this.byParent.get(chain[k]);
      if (path) return { path, role: k === 1 ? 'step' : 'sub', stepPageId: chain[k - 1] };
    }
    return null;
  }

  private async workspaceRole(userId: string): Promise<string | null> {
    const row = await this.db.selectFrom('users').select('role').where('id', '=', userId).executeTakeFirst();
    return row?.role ?? null;
  }

  /** Ausgenommen vom Pfad (Lehrkraft) = darf ihn auch verwalten. */
  isExempt(path: PathDef, userId: string): Promise<boolean> {
    return this.cached(this.exemptCache, `${path.id}:${userId}`, EXEMPT_TTL_MS, async () => {
      if (path.createdById === userId) return true;
      const wsRole = await this.workspaceRole(userId);
      if (wsRole === 'owner' || wsRole === 'admin') return true;
      const roles = await this.spaceMemberRepo.getUserSpaceRoles(userId, path.spaceId);
      const role = findHighestUserSpaceRole(roles);
      if (!role) return false;
      if (role === 'admin') return true;
      if (path.settings.includeWriters) return false;
      const perm = await this.pagePermissionRepo.canUserEditPage(userId, path.pageId);
      return perm.hasAnyRestriction ? perm.canEdit : role === 'writer';
    });
  }

  private async loadSteps(path: PathDef): Promise<StepMeta[]> {
    const pages = await this.db
      .selectFrom('pages')
      .select(['id', 'slugId', 'title', 'icon', 'content'])
      .where('parentPageId', '=', path.pageId)
      .where('deletedAt', 'is', null)
      .orderBy('position', (ob) => ob.collate('C').asc())
      .limit(MAX_STEPS)
      .execute();
    const byType = this.registry.byNodeType();
    const types = new Set(byType.keys());
    return pages.map((p) => {
      const blocks: GradeBlock[] = [];
      const seen = new Set<string>();
      for (const node of collectNodes(p.content, types)) {
        const block = byType.get(node.type)?.blockFromNode(node, p.id);
        if (!block || seen.has(block.blockId)) continue;
        seen.add(block.blockId);
        blocks.push(block);
      }
      return {
        pageId: p.id,
        slugId: p.slugId,
        title: p.title,
        icon: p.icon,
        rule: path.settings.steps[p.id] ?? path.settings.defaultRule,
        blocks,
      };
    });
  }

  /** Freischaltung für mehrere Personen auf einmal berechnen. */
  private async evaluate(path: PathDef, userIds: string[]): Promise<PathEvaluation> {
    const steps = await this.loadSteps(path);
    const users = new Map<string, { inputs: StepInput[]; states: StepState[] }>();
    if (!userIds.length || !steps.length) {
      for (const id of userIds) users.set(id, { inputs: [], states: [] });
      return { steps, users };
    }

    const allBlocks = steps.flatMap((s) => s.blocks);
    const results: GradeResult[] = [];
    for (const source of this.registry.all()) {
      const own = allBlocks.filter((b) => b.source === source.id);
      if (!own.length) continue;
      results.push(...(await source.results({ workspaceId: path.workspaceId, blocks: own })));
    }
    const resultsByPage = new Map<string, GradeResult[]>();
    for (const r of results) {
      const list = resultsByPage.get(r.pageId) ?? [];
      list.push(r);
      resultsByPage.set(r.pageId, list);
    }

    const progress = await this.db
      .selectFrom('lt4LearningPathProgress')
      .select(['pageId', 'userId', 'kind'])
      .where('pathId', '=', path.id)
      .where('userId', 'in', userIds)
      .execute();
    const flags = new Set(progress.map((p) => `${p.userId}:${p.pageId}:${p.kind}`));

    const groupRows = await this.db
      .selectFrom('groupUsers')
      .select(['userId', 'groupId'])
      .where('userId', 'in', userIds)
      .execute();
    const groupsOf = new Map<string, Set<string>>();
    for (const g of groupRows) {
      const set = groupsOf.get(g.userId) ?? new Set<string>();
      set.add(g.groupId);
      groupsOf.set(g.userId, set);
    }

    for (const userId of userIds) {
      const groupIds = groupsOf.get(userId) ?? new Set<string>();
      const inputs: StepInput[] = steps.map((s) => ({
        pageId: s.pageId,
        rule: s.rule,
        stats: statsFor(s.blocks, resultsByPage.get(s.pageId) ?? [], { userId, groupIds }),
        done: flags.has(`${userId}:${s.pageId}:done`),
        override: flags.has(`${userId}:${s.pageId}:unlock`),
      }));
      users.set(userId, { inputs, states: evaluatePath(inputs) });
    }
    return { steps, users };
  }

  private userEvaluation(path: PathDef, userId: string) {
    return this.cached(this.stateCache, `${path.id}:${userId}`, STATE_TTL_MS, () => this.evaluate(path, [userId]));
  }

  /** Frisch berechnen (Anzeige für die Person selbst) und den Cache auffrischen. */
  private freshUserEvaluation(path: PathDef, userId: string) {
    const value = this.evaluate(path, [userId]);
    this.stateCache.set(`${path.id}:${userId}`, { at: Date.now(), value });
    value.catch(() => this.stateCache.delete(`${path.id}:${userId}`));
    for (const key of this.lockCache.keys()) if (key.startsWith(`${userId}:`)) this.lockCache.delete(key);
    return value;
  }

  // ---------------------------------------------------------------------------
  // Sperrprüfung (LearningPathGate)
  // ---------------------------------------------------------------------------

  lockFor(userId: string, page: { id: string; spaceId: string }): Promise<LearningPathLock | null> {
    if (!this.spaces.has(page.spaceId)) return Promise.resolve(null);
    return this.cached(this.lockCache, `${userId}:${page.id}`, LOCK_TTL_MS, async () => {
      const chain = await this.chainOf(page.id);
      for (let k = 1; k < chain.length; k++) {
        const path = this.byParent.get(chain[k]);
        if (!path || !path.enabled) continue;
        if (await this.isExempt(path, userId)) continue;
        const stepPageId = chain[k - 1];
        const evaluation = await this.userEvaluation(path, userId);
        const idx = evaluation.steps.findIndex((s) => s.pageId === stepPageId);
        const state = evaluation.users.get(userId)?.states[idx];
        if (idx >= 0 && state && !state.unlocked) {
          return { pathId: path.id, parentPageId: path.pageId, stepPageId };
        }
      }
      return null;
    });
  }

  async lockedPageIds(userId: string, pageIds: string[]): Promise<Set<string>> {
    const locked = new Set<string>();
    if (!this.spaces.size || !pageIds.length) return locked;
    const pages = await this.db
      .selectFrom('pages')
      .select(['id', 'spaceId'])
      .where('id', 'in', pageIds)
      .where('spaceId', 'in', [...this.spaces])
      .execute();
    for (const p of pages) {
      if (await this.lockFor(userId, p)) locked.add(p.id);
    }
    return locked;
  }

  // ---------------------------------------------------------------------------
  // Endpunkte
  // ---------------------------------------------------------------------------

  private async loadPage(pageId: string, user: User): Promise<Page> {
    const page = await this.pageRepo.findById(pageId);
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    return page;
  }

  /** Seite ansehen dürfen – die Lernpfad-Sperre selbst zählt hier nicht. */
  private async validateViewIgnoringPath(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanView(page, user);
    } catch (err) {
      if (err instanceof LearningPathLockedException) return;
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

  private stepView(meta: StepMeta, input?: StepInput, state?: StepState) {
    return {
      pageId: meta.pageId,
      slugId: meta.slugId,
      title: meta.title,
      icon: meta.icon,
      rule: meta.rule,
      tasks: meta.blocks.filter((b) => b.mode === 'person' || b.mode === 'group').length,
      unlocked: state?.unlocked ?? false,
      passed: state?.passed ?? false,
      conditionMet: state?.conditionMet ?? false,
      fallbackToDone: state?.fallbackToDone ?? false,
      override: state?.override ?? false,
      done: input?.done ?? false,
      stats: input?.stats ?? null,
    };
  }

  /** Lernpfad-Zustand für eine Seite (Startseite, Schritt oder Unterseite). */
  async pageState(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    await this.validateViewIgnoringPath(page, user);
    const chain = await this.chainOf(page.id);
    const rel = this.findRelation(chain);
    if (!rel) return { path: null };
    const { path } = rel;
    const exempt = await this.isExempt(path, user.id);
    if (!path.enabled && !exempt) return { path: null };

    const evaluation = await this.freshUserEvaluation(path, user.id);
    const mine = evaluation.users.get(user.id);
    const parent = await this.db
      .selectFrom('pages')
      .select(['id', 'slugId', 'title', 'icon'])
      .where('id', '=', path.pageId)
      .executeTakeFirst();
    const steps = evaluation.steps.map((s, i) => this.stepView(s, mine?.inputs[i], mine?.states[i]));
    const current = rel.stepPageId ? steps.find((s) => s.pageId === rel.stepPageId) : null;
    return {
      path: {
        id: path.id,
        enabled: path.enabled,
        includeWriters: path.settings.includeWriters,
        parent: parent ?? { id: path.pageId, slugId: null, title: null, icon: null },
        steps,
      },
      role: rel.role,
      currentStepPageId: rel.stepPageId,
      locked: !exempt && path.enabled && !!current && !current.unlocked,
      exempt,
      canManage: exempt,
    };
  }

  /** Gesperrte Schritte eines Bereichs (für die Schlösser in der Seitenleiste). */
  async spaceState(spaceId: string, user: User) {
    const paths = [...this.byParent.values()].filter(
      (p) => p.spaceId === spaceId && p.enabled && p.workspaceId === user.workspaceId,
    );
    const locked: string[] = [];
    const passed: string[] = [];
    const parents: string[] = [];
    if (!paths.length) return { locked, passed, parents };
    const roles = await this.spaceMemberRepo.getUserSpaceRoles(user.id, spaceId);
    if (!roles?.length) return { locked, passed, parents };
    for (const path of paths) {
      parents.push(path.pageId);
      if (await this.isExempt(path, user.id)) continue;
      const evaluation = await this.freshUserEvaluation(path, user.id);
      const states = evaluation.users.get(user.id)?.states ?? [];
      states.forEach((s) => {
        if (!s.unlocked) locked.push(s.pageId);
        else if (s.passed) passed.push(s.pageId);
      });
    }
    return { locked, passed, parents };
  }

  /** Einstellungen zum Bearbeiten (Startseite). */
  async config(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const path = this.byParent.get(page.id) ?? null;
    await this.assertCanConfigure(page, path, user);
    const children = await this.loadSteps(
      path ?? {
        id: '',
        workspaceId: page.workspaceId,
        spaceId: page.spaceId,
        pageId: page.id,
        enabled: false,
        settings: sanitizeSettings({}),
        createdById: null,
      },
    );
    return {
      path: path && {
        id: path.id,
        enabled: path.enabled,
        settings: path.settings,
      },
      steps: children.map((c) => ({
        pageId: c.pageId,
        slugId: c.slugId,
        title: c.title,
        icon: c.icon,
        tasks: c.blocks.filter((b) => b.mode === 'person' || b.mode === 'group').length,
        maxPoints: c.blocks
          .filter((b) => b.mode === 'person' || b.mode === 'group')
          .reduce((sum, b) => sum + (b.maxPoints || 0), 0),
      })),
    };
  }

  private async assertCanConfigure(page: Page, path: PathDef | null, user: User) {
    if (path) {
      if (!(await this.isExempt(path, user.id))) throw new ForbiddenException();
      return;
    }
    if (!(await this.canEditPage(page, user))) throw new ForbiddenException();
  }

  async save(
    dto: { pageId: string; enabled?: boolean; settings: unknown },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const existing = this.byParent.get(page.id) ?? null;
    await this.assertCanConfigure(page, existing, user);
    const settings = sanitizeSettings(dto.settings);
    // Bedingungen nur für echte Unterseiten speichern
    const children = await this.db
      .selectFrom('pages')
      .select('id')
      .where('parentPageId', '=', page.id)
      .where('deletedAt', 'is', null)
      .execute();
    const childIds = new Set(children.map((c) => c.id));
    for (const id of Object.keys(settings.steps)) if (!childIds.has(id)) delete settings.steps[id];

    const json = sql`${JSON.stringify(settings)}::text::jsonb`;
    if (existing) {
      await this.db
        .updateTable('lt4LearningPaths')
        .set({ enabled: dto.enabled ?? existing.enabled, settings: json as any, updatedAt: new Date() })
        .where('id', '=', existing.id)
        .execute();
    } else {
      await this.db
        .insertInto('lt4LearningPaths')
        .values({
          workspaceId: page.workspaceId,
          spaceId: page.spaceId,
          pageId: page.id,
          enabled: dto.enabled ?? true,
          settings: json as any,
          createdById: user.id,
        })
        .execute();
    }
    await this.reload();
    this.clearCaches();
    return this.config(page.id, user);
  }

  async remove(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const existing = this.byParent.get(page.id);
    if (!existing) return { ok: true };
    await this.assertCanConfigure(page, existing, user);
    await this.db.deleteFrom('lt4LearningPaths').where('id', '=', existing.id).execute();
    await this.reload();
    this.clearCaches();
    return { ok: true };
  }

  /** Schritt als erledigt markieren (oder zurücknehmen). */
  async setDone(pageId: string, done: boolean, user: User) {
    const page = await this.loadPage(pageId, user);
    await this.pageAccessService.validateCanView(page, user); // gesperrte Schritte nicht
    const path = page.parentPageId ? this.byParent.get(page.parentPageId) : null;
    if (!path || !path.enabled) throw new BadRequestException('Page is not a learning path step');
    if (done) {
      await this.db
        .insertInto('lt4LearningPathProgress')
        .values({ pathId: path.id, pageId: page.id, userId: user.id, kind: 'done', createdById: user.id })
        .onConflict((oc) => oc.columns(['pathId', 'pageId', 'userId', 'kind']).doNothing())
        .execute();
    } else {
      await this.db
        .deleteFrom('lt4LearningPathProgress')
        .where('pathId', '=', path.id)
        .where('pageId', '=', page.id)
        .where('userId', '=', user.id)
        .where('kind', '=', 'done')
        .execute();
    }
    this.clearCaches(path.id);
    return this.pageState(page.id, user);
  }

  private async loadPathById(pathId: string, user: User): Promise<PathDef> {
    const path = [...this.byParent.values()].find((p) => p.id === pathId);
    if (!path || path.workspaceId !== user.workspaceId) throw new NotFoundException('Learning path not found');
    if (!(await this.isExempt(path, user.id))) throw new ForbiddenException();
    return path;
  }

  /** Personen, die den Pfad durchlaufen (Mitglieder des Bereichs ohne Ausnahme). */
  private async learners(path: PathDef) {
    const rows = await this.db
      .selectFrom('users')
      .select(['users.id', 'users.name', 'users.avatarUrl', 'users.email'])
      .where('users.workspaceId', '=', path.workspaceId)
      .where('users.deletedAt', 'is', null)
      .where('users.deactivatedAt', 'is', null)
      .where((eb) =>
        eb.or([
          eb(
            'users.id',
            'in',
            eb.selectFrom('spaceMembers').select('spaceMembers.userId').where('spaceMembers.spaceId', '=', path.spaceId),
          ),
          eb(
            'users.id',
            'in',
            eb
              .selectFrom('spaceMembers')
              .innerJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
              .select('groupUsers.userId')
              .where('spaceMembers.spaceId', '=', path.spaceId),
          ),
        ]),
      )
      .orderBy('users.name')
      .limit(MAX_PEOPLE)
      .execute();
    const out: typeof rows = [];
    for (const r of rows) if (!(await this.isExempt(path, r.id))) out.push(r);
    return out;
  }

  /** Fortschritt aller Lernenden (für die Lehrkraft). */
  async progress(pathId: string, user: User) {
    const path = await this.loadPathById(pathId, user);
    const people = await this.learners(path);
    const evaluation = await this.evaluate(path, people.map((p) => p.id));
    return {
      path: { id: path.id, parentPageId: path.pageId, enabled: path.enabled },
      steps: evaluation.steps.map((s) => this.stepView(s)),
      people: people.map((p) => {
        const e = evaluation.users.get(p.id);
        return {
          id: p.id,
          name: p.name || (p.email?.endsWith('.invalid') ? p.email.split('@')[0] : p.email) || '',
          avatarUrl: p.avatarUrl,
          steps: evaluation.steps.map((s, i) => {
            const input = e?.inputs[i];
            const state = e?.states[i];
            return {
              pageId: s.pageId,
              unlocked: state?.unlocked ?? false,
              passed: state?.passed ?? false,
              override: state?.override ?? false,
              done: input?.done ?? false,
              stats: input?.stats ?? null,
            };
          }),
        };
      }),
    };
  }

  /** Schritt für eine Person von Hand freischalten (oder zurücknehmen). */
  async setUnlock(dto: { pathId: string; pageId: string; userId: string; unlocked: boolean }, user: User) {
    const path = await this.loadPathById(dto.pathId, user);
    const step = await this.db
      .selectFrom('pages')
      .select('id')
      .where('id', '=', dto.pageId)
      .where('parentPageId', '=', path.pageId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    if (!step) throw new BadRequestException('Page is not a step of this learning path');
    const target = await this.db
      .selectFrom('users')
      .select('id')
      .where('id', '=', dto.userId)
      .where('workspaceId', '=', user.workspaceId)
      .executeTakeFirst();
    if (!target) throw new NotFoundException('User not found');
    if (dto.unlocked) {
      await this.db
        .insertInto('lt4LearningPathProgress')
        .values({ pathId: path.id, pageId: step.id, userId: target.id, kind: 'unlock', createdById: user.id })
        .onConflict((oc) => oc.columns(['pathId', 'pageId', 'userId', 'kind']).doNothing())
        .execute();
    } else {
      await this.db
        .deleteFrom('lt4LearningPathProgress')
        .where('pathId', '=', path.id)
        .where('pageId', '=', step.id)
        .where('userId', '=', target.id)
        .where('kind', '=', 'unlock')
        .execute();
    }
    this.clearCaches(path.id);
    return { ok: true };
  }

  /** Fortschritt einer Person (oder aller) zurücksetzen: "Erledigt" und Freischaltungen. */
  async reset(dto: { pathId: string; userId?: string }, user: User) {
    const path = await this.loadPathById(dto.pathId, user);
    let q = this.db.deleteFrom('lt4LearningPathProgress').where('pathId', '=', path.id);
    if (dto.userId) q = q.where('userId', '=', dto.userId);
    await q.execute();
    this.clearCaches(path.id);
    return { ok: true };
  }
}

export type { StepStats };
