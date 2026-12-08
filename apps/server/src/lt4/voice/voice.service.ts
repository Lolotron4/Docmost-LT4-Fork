// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Sprachaufnahmen: Lernende nehmen eine mündliche Antwort auf und geben sie ab
// (pro Person oder pro Gruppe). Wer die Seite bearbeiten darf, hört sie an,
// gibt Feedback und vergibt Punkte. Ablauf und Rechte wie bei Freitext.
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { v7 } from 'uuid';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { NotificationService } from '../../core/notification/notification.service';
import { StorageService } from '../../integrations/storage/storage.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import { FREETEXT_FEEDBACK_NOTIFICATION } from '../freetext/freetext.service';
import {
  normalizeVoiceMime,
  normalizeVoicePoints,
  VOICE_MAX_BYTES,
  VOICE_MAX_FEEDBACK_LENGTH,
  VOICE_MIME_EXT,
  voiceIsLocked,
  voiceMaxAttempts,
  voiceMaxPoints,
  voiceMaxSeconds,
  type VoiceStatus,
} from '@docmost/editor-ext';

export type VoiceScope = 'person' | 'group';

type VoiceNodeAttrs = {
  voiceId?: string;
  title?: string;
  question?: string;
  promptText?: string;
  promptLang?: string;
  maxSeconds?: number;
  maxAttempts?: number;
  maxPoints?: number;
  sampleSolution?: string;
  solutionMode?: string;
  saveMode?: string;
  groupIds?: string[];
};

type GroupRef = { id: string; name: string };

const ROW_FIELDS = [
  'lt4VoiceAnswers.voiceId',
  'lt4VoiceAnswers.scopeKey',
  'lt4VoiceAnswers.userId',
  'lt4VoiceAnswers.groupId',
  'lt4VoiceAnswers.filePath',
  'lt4VoiceAnswers.mimeType',
  'lt4VoiceAnswers.fileSize',
  'lt4VoiceAnswers.durationMs',
  'lt4VoiceAnswers.attempts',
  'lt4VoiceAnswers.status',
  'lt4VoiceAnswers.submittedAt',
  'lt4VoiceAnswers.points',
  'lt4VoiceAnswers.maxPoints',
  'lt4VoiceAnswers.feedback',
  'lt4VoiceAnswers.gradedAt',
  'lt4VoiceAnswers.updatedAt',
] as const;

const toNum = (v: unknown): number | null =>
  v === null || v === undefined || v === '' ? null : Number(v);

/** Kleine Zeitreserve, weil Browser die Aufnahme nicht auf die Millisekunde stoppen. */
const DURATION_GRACE_MS = 3000;

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly notificationService: NotificationService,
    private readonly storageService: StorageService,
    private readonly readConfirmationService: ReadConfirmationService,
  ) {}

  private async loadPage(pageId: string, user: User, withContent = false): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: withContent });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    await this.pageAccessService.validateCanView(page, user);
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

  /** Sprachaufnahme-Block im (gespeicherten) Seiteninhalt. */
  findBlock(content: any, voiceId: string): VoiceNodeAttrs | null {
    let found: VoiceNodeAttrs | null = null;
    const walk = (node: any) => {
      if (found || !node || typeof node !== 'object') return;
      if (node.type === 'voiceAnswer' && node.attrs?.voiceId === voiceId) {
        found = { ...node.attrs };
        return;
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(content);
    return found;
  }

  private async blockOf(page: Page, voiceId: string) {
    const full = page.content ? page : await this.pageRepo.findById(page.id, { includeContent: true });
    return this.findBlock(full?.content, voiceId);
  }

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
    scope: VoiceScope,
    groupId: string | null | undefined,
    block: VoiceNodeAttrs | null,
  ): Promise<{ scopeKey: string; groupId: string | null }> {
    if (scope === 'person') return { scopeKey: `u:${user.id}`, groupId: null };
    if (!groupId) throw new BadRequestException('groupId required');
    const groups = await this.userGroups(user);
    if (!groups.some((g) => g.id === groupId)) throw new ForbiddenException();
    const allowed = block?.groupIds;
    if (Array.isArray(allowed) && allowed.length && !allowed.includes(groupId)) {
      throw new ForbiddenException();
    }
    return { scopeKey: `g:${groupId}`, groupId };
  }

  private mapRow(r: any) {
    if (!r) return null;
    return {
      voiceId: r.voiceId,
      scopeKey: r.scopeKey,
      hasAudio: !!r.filePath,
      mimeType: r.mimeType ?? null,
      fileSize: toNum(r.fileSize),
      durationMs: toNum(r.durationMs),
      attempts: Number(r.attempts) || 0,
      status: (r.status || 'draft') as VoiceStatus,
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
      .selectFrom('lt4VoiceAnswers')
      .leftJoin('users as author', 'author.id', 'lt4VoiceAnswers.userId')
      .leftJoin('users as grader', 'grader.id', 'lt4VoiceAnswers.gradedById');
  }

  private async findRow(pageId: string, voiceId: string, scopeKey: string) {
    return this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4VoiceAnswers.pageId', '=', pageId)
      .where('lt4VoiceAnswers.voiceId', '=', voiceId)
      .where('lt4VoiceAnswers.scopeKey', '=', scopeKey)
      .executeTakeFirst();
  }

  /** Eigene Aufnahmen und die der eigenen Gruppen auf einer Seite. */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const groups = await this.userGroups(user);
    const keys = [`u:${user.id}`, ...groups.map((g) => `g:${g.id}`)];
    const rows = await this.baseQuery()
      .select([...ROW_FIELDS, 'author.name as updatedByName', 'grader.name as gradedByName'])
      .where('lt4VoiceAnswers.pageId', '=', page.id)
      .where('lt4VoiceAnswers.scopeKey', 'in', keys)
      .execute();
    const canEdit = await this.canEdit(page, user);
    const toGrade: Record<string, number> = {};
    if (canEdit) {
      const open = await this.db
        .selectFrom('lt4VoiceAnswers')
        .select(['voiceId', (eb) => eb.fn.countAll<number>().as('count')])
        .where('pageId', '=', page.id)
        .where('status', '=', 'submitted')
        .groupBy('voiceId')
        .execute();
      for (const r of open) toGrade[r.voiceId] = Number(r.count);
    }
    return { canEdit, groups, toGrade, items: rows.map((r) => this.mapRow(r)) };
  }

  /** Neue Aufnahme hochladen (ersetzt die bisherige). */
  async upload(
    dto: {
      pageId: string;
      voiceId: string;
      scope: VoiceScope;
      groupId?: string | null;
      durationMs?: number | null;
      mimeType: string;
      data: Buffer;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user, true);
    const block = this.findBlock(page.content, dto.voiceId);
    if (!block) {
      throw new BadRequestException('Save the page first, then record.');
    }
    const { scopeKey, groupId } = await this.resolveScope(page, user, dto.scope, dto.groupId, block);
    const mime = normalizeVoiceMime(dto.mimeType);
    if (!mime) throw new BadRequestException('Unsupported audio format');
    if (!dto.data?.length) throw new BadRequestException('Empty recording');
    if (dto.data.length > VOICE_MAX_BYTES) throw new BadRequestException('Recording too large');

    const maxMs = voiceMaxSeconds(block) * 1000;
    const durationMs = Math.max(0, Math.round(Number(dto.durationMs) || 0));
    if (durationMs > maxMs + DURATION_GRACE_MS) {
      throw new BadRequestException(`Recording longer than ${voiceMaxSeconds(block)} seconds`);
    }

    const existing = await this.findRow(page.id, dto.voiceId, scopeKey);
    if (existing && voiceIsLocked(existing.status as VoiceStatus)) {
      throw new ConflictException('Recording already submitted');
    }
    const maxAttempts = voiceMaxAttempts(block);
    const attempts = Number(existing?.attempts) || 0;
    // Nach "Zur Überarbeitung" darf immer neu aufgenommen werden.
    if (maxAttempts > 0 && attempts >= maxAttempts && existing?.status !== 'returned') {
      throw new ConflictException('No attempts left');
    }

    const filePath = `${page.workspaceId}/lt4-voice/${page.id}/${dto.voiceId}/${v7()}${VOICE_MIME_EXT[mime]}`;
    await this.storageService.upload(filePath, dto.data);

    const now = new Date();
    const status: VoiceStatus = existing?.status === 'returned' ? 'returned' : 'draft';
    await this.db
      .insertInto('lt4VoiceAnswers')
      .values({
        workspaceId: page.workspaceId,
        pageId: page.id,
        voiceId: dto.voiceId,
        scopeKey,
        userId: user.id,
        groupId,
        filePath,
        mimeType: mime,
        fileSize: dto.data.length,
        durationMs: Math.min(durationMs, maxMs) || null,
        attempts: 1,
        status,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'voiceId', 'scopeKey']).doUpdateSet({
          filePath,
          mimeType: mime,
          fileSize: dto.data.length,
          durationMs: Math.min(durationMs, maxMs) || null,
          attempts: attempts + 1,
          status,
          userId: user.id,
          updatedAt: now,
        }),
      )
      .execute();

    if (existing?.filePath) await this.deleteFile(existing.filePath);
    return this.mapRow(await this.findRow(page.id, dto.voiceId, scopeKey));
  }

  private async deleteFile(path: string | null | undefined) {
    if (!path) return;
    try {
      await this.storageService.delete(path);
    } catch (err) {
      this.logger.warn(`Audiodatei konnte nicht gelöscht werden (${path}): ${err}`);
    }
  }

  /** Abgeben (die Aufnahme ist danach gesperrt). */
  async submit(dto: { pageId: string; voiceId: string; scope: VoiceScope; groupId?: string | null }, user: User) {
    const page = await this.loadPage(dto.pageId, user, true);
    const block = this.findBlock(page.content, dto.voiceId);
    const { scopeKey } = await this.resolveScope(page, user, dto.scope, dto.groupId, block);
    const existing = await this.findRow(page.id, dto.voiceId, scopeKey);
    if (!existing?.filePath) throw new BadRequestException('Nothing recorded yet');
    if (voiceIsLocked(existing.status as VoiceStatus)) return this.mapRow(existing);
    await this.db
      .updateTable('lt4VoiceAnswers')
      .set({ status: 'submitted', submittedAt: new Date(), updatedAt: new Date(), userId: user.id })
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.voiceId, scopeKey));
  }

  /** Abgabe zurückziehen, solange noch nicht bewertet. */
  async withdraw(dto: { pageId: string; voiceId: string; scope: VoiceScope; groupId?: string | null }, user: User) {
    const page = await this.loadPage(dto.pageId, user, true);
    const block = this.findBlock(page.content, dto.voiceId);
    const { scopeKey } = await this.resolveScope(page, user, dto.scope, dto.groupId, block);
    const existing = await this.findRow(page.id, dto.voiceId, scopeKey);
    if (!existing) throw new NotFoundException();
    if (existing.status === 'graded') throw new ConflictException('Already graded');
    if (existing.status !== 'submitted') return this.mapRow(existing);
    await this.db
      .updateTable('lt4VoiceAnswers')
      .set({ status: existing.gradedAt ? 'returned' : 'draft', submittedAt: null, updatedAt: new Date() })
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    return this.mapRow(await this.findRow(page.id, dto.voiceId, scopeKey));
  }

  /** Eigene, noch nicht abgegebene Aufnahme verwerfen (Versuche bleiben gezählt). */
  async discard(dto: { pageId: string; voiceId: string; scope: VoiceScope; groupId?: string | null }, user: User) {
    const page = await this.loadPage(dto.pageId, user, true);
    const block = this.findBlock(page.content, dto.voiceId);
    const { scopeKey } = await this.resolveScope(page, user, dto.scope, dto.groupId, block);
    const existing = await this.findRow(page.id, dto.voiceId, scopeKey);
    if (!existing) return null;
    if (voiceIsLocked(existing.status as VoiceStatus)) throw new ConflictException('Already submitted');
    await this.db
      .updateTable('lt4VoiceAnswers')
      .set({ filePath: null, mimeType: null, fileSize: null, durationMs: null, updatedAt: new Date() })
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', scopeKey)
      .execute();
    await this.deleteFile(existing.filePath);
    return this.mapRow(await this.findRow(page.id, dto.voiceId, scopeKey));
  }

  /**
   * Audiodatei zum Anhören: die eigene bzw. die der eigenen Gruppe, oder jede,
   * wenn man die Seite bearbeiten darf.
   */
  async audio(dto: { pageId: string; voiceId: string; scopeKey: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    let allowed = dto.scopeKey === `u:${user.id}`;
    if (!allowed && dto.scopeKey.startsWith('g:')) {
      const groups = await this.userGroups(user);
      allowed = groups.some((g) => `g:${g.id}` === dto.scopeKey);
    }
    if (!allowed) allowed = await this.canEdit(page, user);
    if (!allowed) throw new ForbiddenException();
    const row = await this.db
      .selectFrom('lt4VoiceAnswers')
      .select(['filePath', 'mimeType', 'fileSize'])
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', dto.scopeKey)
      .executeTakeFirst();
    if (!row?.filePath) throw new NotFoundException('No recording');
    return {
      filePath: row.filePath,
      mimeType: row.mimeType || 'application/octet-stream',
      fileSize: Number(row.fileSize) || 0,
    };
  }

  async readFile(path: string) {
    return this.storageService.read(path);
  }

  /** Bewerten (Schreibrecht nötig), Aktionen wie bei Freitext. */
  async grade(
    dto: {
      pageId: string;
      voiceId: string;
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
    const existing = await this.findRow(page.id, dto.voiceId, dto.scopeKey);
    if (!existing) throw new NotFoundException('No recording');

    const block = this.findBlock(page.content, dto.voiceId);
    const max = voiceMaxPoints(block);
    const points = max > 0 ? normalizeVoicePoints(dto.points, max) : null;
    const feedback =
      typeof dto.feedback === 'string' ? dto.feedback.slice(0, VOICE_MAX_FEEDBACK_LENGTH).trim() || null : null;
    const now = new Date();

    let status = existing.status as VoiceStatus;
    if (dto.action === 'grade') status = 'graded';
    else if (dto.action === 'return') status = 'returned';
    else if (dto.action === 'reopen') status = existing.submittedAt ? 'submitted' : 'draft';

    const gradedNow = dto.action === 'grade' || dto.action === 'return';
    await this.db
      .updateTable('lt4VoiceAnswers')
      .set({
        status,
        points: dto.action === 'reopen' ? null : points,
        maxPoints: dto.action === 'reopen' ? null : max > 0 ? max : null,
        feedback: dto.action === 'reopen' ? existing.feedback : feedback,
        ...(gradedNow || dto.action === 'comment' ? { gradedById: user.id, gradedAt: now } : {}),
        ...(dto.action === 'reopen' ? { gradedAt: null, gradedById: null } : {}),
      })
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', dto.scopeKey)
      .execute();

    if (gradedNow && dto.notify !== false) {
      await this.notify(page, user, dto.scopeKey, {
        kind: dto.action === 'return' ? 'returned' : 'graded',
        block: 'voice',
        title: block?.title || null,
        points: dto.action === 'grade' ? points : null,
        maxPoints: max > 0 ? max : null,
      });
    }
    return this.mapRow(await this.findRow(page.id, dto.voiceId, dto.scopeKey));
  }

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

  /** Aufnahme samt Bewertung löschen (Schreibrecht), Versuche beginnen neu. */
  async reset(dto: { pageId: string; voiceId: string; scopeKey: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const row = await this.db
      .deleteFrom('lt4VoiceAnswers')
      .where('pageId', '=', page.id)
      .where('voiceId', '=', dto.voiceId)
      .where('scopeKey', '=', dto.scopeKey)
      .returning(['filePath'])
      .executeTakeFirst();
    await this.deleteFile(row?.filePath);
    return { success: true };
  }

  /** Übersicht zum Anhören und Bewerten für alle mit Schreibrecht. */
  async results(pageId: string, voiceId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const block = this.findBlock(page.content, voiceId);
    const mode = block?.saveMode === 'group' ? 'group' : 'person';
    const max = voiceMaxPoints(block);

    const rows = await this.baseQuery()
      .leftJoin('groups', 'groups.id', 'lt4VoiceAnswers.groupId')
      .select([
        ...ROW_FIELDS,
        'author.name as updatedByName',
        'author.avatarUrl',
        'grader.name as gradedByName',
        'groups.name as groupName',
      ])
      .where('lt4VoiceAnswers.pageId', '=', page.id)
      .where('lt4VoiceAnswers.voiceId', '=', voiceId)
      .execute();

    const statusOrder: Record<string, number> = { submitted: 0, returned: 1, draft: 2, graded: 3 };
    const result = rows
      .filter((r) => !r.scopeKey.startsWith('u:') || r.userId)
      .map((r) => {
        const kind = r.scopeKey.startsWith('g:') ? 'group' : 'person';
        return {
          ...this.mapRow(r)!,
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
        const answered = new Set(result.filter((r) => r.kind === 'person' && r.hasAudio).map((r) => r.scopeKey));
        missing = (await this.readConfirmationService.audience(page, user.id))
          .filter((u) => !answered.has(`u:${u.id}`))
          .map((u) => ({ id: u.id, name: u.name }));
      } else {
        const answered = new Set(result.filter((r) => r.kind === 'group' && r.hasAudio).map((r) => r.scopeKey));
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
      promptText: block?.promptText ?? '',
      promptLang: block?.promptLang ?? '',
      sampleSolution: block?.sampleSolution ?? '',
      maxPoints: max,
      rows: result,
      missing,
    };
  }
}
