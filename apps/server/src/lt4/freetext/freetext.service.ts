// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Freitext-Antworten: Lernende schreiben und geben ab (pro Person oder pro
// Gruppe), wer die Seite bearbeiten darf, gibt Feedback und vergibt Punkte.
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { assertExamAnswersOpen } from '../exam/exam-gate';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { NotificationService } from '../../core/notification/notification.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import {
  FREETEXT_MAX_ANSWER_LENGTH,
  FREETEXT_MAX_FEEDBACK_LENGTH,
  freetextIsLocked,
  freetextMaxPoints,
  freetextWordCount,
  normalizeFreetextPoints,
  type FreetextStatus,
} from '@docmost/editor-ext';

export const FREETEXT_FEEDBACK_NOTIFICATION = 'lt4.freetext_feedback';

export type FreetextScope = 'person' | 'group';

type FreetextNodeAttrs = {
  freetextId?: string;
  title?: string;
  question?: string;
  maxPoints?: number;
  minWords?: number;
  maxWords?: number;
  sampleSolution?: string;
  solutionMode?: string;
  saveMode?: string;
  groupIds?: string[];
};

type GroupRef = { id: string; name: string };

const ROW_FIELDS = [
  'lt4FreetextAnswers.freetextId',
  'lt4FreetextAnswers.scopeKey',
  'lt4FreetextAnswers.userId',
  'lt4FreetextAnswers.groupId',
  'lt4FreetextAnswers.answer',
  'lt4FreetextAnswers.status',
  'lt4FreetextAnswers.submittedAt',
  'lt4FreetextAnswers.points',
  'lt4FreetextAnswers.maxPoints',
  'lt4FreetextAnswers.feedback',
  'lt4FreetextAnswers.gradedAt',
  'lt4FreetextAnswers.updatedAt',
] as const;

const toNum = (v: unknown): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);

@Injectable()
export class FreetextService {
  private readonly logger = new Logger(FreetextService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly notificationService: NotificationService,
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

  /** Freitext-Block im (gespeicherten) Seiteninhalt. */
  findBlock(content: any, freetextId: string): FreetextNodeAttrs | null {
    let found: FreetextNodeAttrs | null = null;
    const walk = (node: any) => {
      if (found || !node || typeof node !== 'object') return;
      if (node.type === 'freetext' && node.attrs?.freetextId === freetextId) {
        found = { ...node.attrs };
        return;
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(content);
    return found;
  }

  private async blockOf(page: Page, freetextId: string) {
    const full = page.content
      ? page
      : await this.pageRepo.findById(page.id, { includeContent: true });
    return this.findBlock(full?.content, freetextId);
  }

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

  /** Prüft, wohin geschrieben werden darf, und liefert den Schlüssel. */
  private async resolveScope(
    page: Page,
    user: User,
    scope: FreetextScope,
    groupId: string | null | undefined,
    freetextId: string,
  ): Promise<{ scopeKey: string; groupId: string | null }> {
    if (scope === 'person') return { scopeKey: `u:${user.id}`, groupId: null };
    if (!groupId) throw new BadRequestException('groupId required');
    const groups = await this.userGroups(user);
    if (!groups.some((g) => g.id === groupId)) throw new ForbiddenException();
    const allowed = (await this.blockOf(page, freetextId))?.groupIds;
    if (Array.isArray(allowed) && allowed.length && !allowed.includes(groupId)) {
      throw new ForbiddenException();
    }
    return { scopeKey: `g:${groupId}`, groupId };
  }

  private mapRow(r: any) {
    return {
      freetextId: r.freetextId,
      scopeKey: r.scopeKey,
      answer: r.answer ?? '',
      status: (r.status || 'draft') as FreetextStatus,
      submittedAt: r.submittedAt ?? null,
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
      .selectFrom('lt4FreetextAnswers')
      .leftJoin('users as author', 'author.id', 'lt4FreetextAnswers.userId')
      .leftJoin('users as grader', 'grader.id', 'lt4FreetextAnswers.gradedById');
  }

  /** Eigene Antworten und Antworten der eigenen Gruppen auf einer Seite. */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const groups = await this.userGroups(user);
    const keys = [`u:${user.id}`, ...groups.map((g) => `g:${g.id}`)];
    const rows = await this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4FreetextAnswers.pageId', '=', page.id)
      .where('lt4FreetextAnswers.scopeKey', 'in', keys)
      .execute();
    const canEdit = await this.canEdit(page, user);
    // Für Bewertende: wie viele Abgaben pro Block noch auf Feedback warten
    const toGrade: Record<string, number> = {};
    if (canEdit) {
      const open = await this.db
        .selectFrom('lt4FreetextAnswers')
        .select(['freetextId', (eb) => eb.fn.countAll<number>().as('count')])
        .where('pageId', '=', page.id)
        .where('status', '=', 'submitted')
        .groupBy('freetextId')
        .execute();
      for (const r of open) toGrade[r.freetextId] = Number(r.count);
    }
    return {
      canEdit,
      groups,
      toGrade,
      items: rows.map((r) => this.mapRow(r)),
    };
  }

  private async findRow(pageId: string, freetextId: string, scopeKey: string) {
    return this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4FreetextAnswers.pageId', '=', pageId)
      .where('lt4FreetextAnswers.freetextId', '=', freetextId)
      .where('lt4FreetextAnswers.scopeKey', '=', scopeKey)
      .executeTakeFirst();
  }

  /** Antwort speichern (Entwurf) und auf Wunsch abgeben. */
  async save(
    dto: {
      pageId: string;
      freetextId: string;
      scope: FreetextScope;
      groupId?: string | null;
      answer: string;
      submit?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const { scopeKey, groupId } = await this.resolveScope(
      page,
      user,
      dto.scope,
      dto.groupId,
      dto.freetextId,
    );
    // LT4: Prüfungsmodus – nach der Abgabe bzw. Zeitablauf nichts mehr ändern
    await assertExamAnswersOpen(page, user);
    const existing = await this.findRow(page.id, dto.freetextId, scopeKey);
    if (existing && freetextIsLocked(existing.status as FreetextStatus)) {
      throw new ConflictException('Answer already submitted');
    }
    const answer = String(dto.answer ?? '').slice(0, FREETEXT_MAX_ANSWER_LENGTH);
    if (dto.submit) {
      if (!answer.trim()) throw new BadRequestException('Answer is empty');
      const block = await this.blockOf(page, dto.freetextId);
      const words = freetextWordCount(answer);
      if (block?.minWords && words < block.minWords) {
        throw new BadRequestException(`At least ${block.minWords} words required`);
      }
      if (block?.maxWords && words > block.maxWords) {
        throw new BadRequestException(`At most ${block.maxWords} words allowed`);
      }
    }
    const now = new Date();
    // Nach "Zur Überarbeitung" bleibt der Status, bis erneut abgegeben wird
    const status: FreetextStatus = dto.submit
      ? 'submitted'
      : existing?.status === 'returned'
        ? 'returned'
        : 'draft';
    await this.db
      .insertInto('lt4FreetextAnswers')
      .values({
        workspaceId: page.workspaceId,
        pageId: page.id,
        freetextId: dto.freetextId,
        scopeKey,
        userId: user.id,
        groupId,
        answer,
        status,
        submittedAt: dto.submit ? now : null,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'freetextId', 'scopeKey']).doUpdateSet({
          answer,
          status,
          userId: user.id,
          updatedAt: now,
          ...(dto.submit ? { submittedAt: now } : {}),
        }),
      )
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.freetextId, scopeKey));
  }

  /** Abgabe zurückziehen, solange noch nicht bewertet. */
  async withdraw(
    dto: { pageId: string; freetextId: string; scope: FreetextScope; groupId?: string | null },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const { scopeKey } = await this.resolveScope(
      page,
      user,
      dto.scope,
      dto.groupId,
      dto.freetextId,
    );
    await assertExamAnswersOpen(page, user);
    const existing = await this.findRow(page.id, dto.freetextId, scopeKey);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'graded') throw new ConflictException('Already graded');
    if (existing.status !== 'submitted') return this.mapRow(existing);
    await this.db
      .updateTable('lt4FreetextAnswers')
      .set({ status: existing.gradedAt ? 'returned' : 'draft', submittedAt: null, updatedAt: new Date() })
      .where('pageId', '=', page.id)
      .where('freetextId', '=', dto.freetextId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.freetextId, scopeKey));
  }

  /**
   * Bewerten (Schreibrecht nötig):
   *  grade   Punkte/Feedback speichern, Antwort gesperrt
   *  return  mit Feedback zur Überarbeitung zurückgeben
   *  reopen  Bewertung zurücknehmen (wieder "abgegeben")
   *  comment nur Feedback/Punkte ändern, Status bleibt
   */
  async grade(
    dto: {
      pageId: string;
      freetextId: string;
      scopeKey: string;
      action: 'grade' | 'return' | 'reopen' | 'comment';
      points?: number | string | null;
      feedback?: string | null;
      notify?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const existing = await this.findRow(page.id, dto.freetextId, dto.scopeKey);
    if (!existing) throw new NotFoundException('No answer');

    const block = this.findBlock(page.content, dto.freetextId);
    const max = freetextMaxPoints(block);
    const points = max > 0 ? normalizeFreetextPoints(dto.points, max) : null;
    const feedback =
      typeof dto.feedback === 'string'
        ? dto.feedback.slice(0, FREETEXT_MAX_FEEDBACK_LENGTH).trim() || null
        : null;
    const now = new Date();

    let status = existing.status as FreetextStatus;
    if (dto.action === 'grade') status = 'graded';
    else if (dto.action === 'return') status = 'returned';
    else if (dto.action === 'reopen') status = existing.submittedAt ? 'submitted' : 'draft';

    const gradedNow = dto.action === 'grade' || dto.action === 'return';
    await this.db
      .updateTable('lt4FreetextAnswers')
      .set({
        status,
        points: dto.action === 'reopen' ? null : points,
        maxPoints: dto.action === 'reopen' ? null : max > 0 ? max : null,
        feedback: dto.action === 'reopen' ? existing.feedback : feedback,
        ...(gradedNow || dto.action === 'comment' ? { gradedById: user.id, gradedAt: now } : {}),
        ...(dto.action === 'reopen' ? { gradedAt: null, gradedById: null } : {}),
      })
      .where('pageId', '=', page.id)
      .where('freetextId', '=', dto.freetextId)
      .where('scopeKey', '=', dto.scopeKey)
      .execute();

    if (gradedNow && dto.notify !== false) {
      await this.notify(page, user, dto.scopeKey, {
        kind: dto.action === 'return' ? 'returned' : 'graded',
        title: block?.title || null,
        points: dto.action === 'grade' ? points : null,
        maxPoints: max > 0 ? max : null,
      });
    }
    return this.mapRow(await this.findRow(page.id, dto.freetextId, dto.scopeKey));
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
          type: FREETEXT_FEEDBACK_NOTIFICATION,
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

  /** Antwort löschen (Schreibrecht), z. B. damit jemand neu anfangen kann. */
  async reset(dto: { pageId: string; freetextId: string; scopeKey: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    await this.db
      .deleteFrom('lt4FreetextAnswers')
      .where('pageId', '=', page.id)
      .where('freetextId', '=', dto.freetextId)
      .where('scopeKey', '=', dto.scopeKey)
      .execute();
    return { success: true };
  }

  /** Übersicht zum Bewerten für alle, die die Seite bearbeiten dürfen. */
  async results(pageId: string, freetextId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const block = this.findBlock(page.content, freetextId);
    const mode = block?.saveMode === 'group' ? 'group' : 'person';
    const max = freetextMaxPoints(block);

    const rows = await this.baseQuery()
      .leftJoin('groups', 'groups.id', 'lt4FreetextAnswers.groupId')
      .select([
        ...ROW_FIELDS,
        'author.name as updatedByName',
        'author.avatarUrl',
        'grader.name as gradedByName',
        'groups.name as groupName',
      ])
      .where('lt4FreetextAnswers.pageId', '=', page.id)
      .where('lt4FreetextAnswers.freetextId', '=', freetextId)
      .execute();

    const statusOrder: Record<string, number> = { submitted: 0, returned: 1, draft: 2, graded: 3 };
    const result = rows
      .filter((r) => !r.scopeKey.startsWith('u:') || r.userId)
      .map((r) => {
        const kind = r.scopeKey.startsWith('g:') ? 'group' : 'person';
        return {
          ...this.mapRow(r),
          kind,
          label: kind === 'group' ? r.groupName : r.updatedByName,
          avatarUrl: kind === 'person' ? r.avatarUrl : null,
          words: freetextWordCount(r.answer),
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
        const answered = new Set(result.filter((r) => r.kind === 'person').map((r) => r.scopeKey));
        missing = (await this.readConfirmationService.audience(page, user.id))
          .filter((u) => !answered.has(`u:${u.id}`))
          .map((u) => ({ id: u.id, name: u.name }));
      } else {
        const answered = new Set(result.filter((r) => r.kind === 'group').map((r) => r.scopeKey));
        let q = this.db
          .selectFrom('groups')
          .select(['id', 'name'])
          .where('workspaceId', '=', page.workspaceId)
          .where('isDefault', '=', false);
        const allowed = Array.isArray(block?.groupIds) ? block.groupIds : [];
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
      question: block?.question ?? '',
      sampleSolution: block?.sampleSolution ?? '',
      maxPoints: max,
      rows: result,
      missing,
    };
  }
}
