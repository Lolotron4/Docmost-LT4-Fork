// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Peer-Feedback zu Freitext-Antworten: Wer die Seite bearbeiten darf, verteilt
// abgegebene Antworten zum gegenseitigen Bewerten. Lernende bewerten nach
// Kriterien (Sterne) und schreiben "gelungen" und "Tipp"; auf Wunsch anonym.
// Die Lehrkraft sieht alle Bewertungen mit Namen und kann einzelne ausblenden.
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
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { NotificationService } from '../../core/notification/notification.service';
import {
  distributePeerReviews,
  normalizePeerCount,
  normalizePeerCriteria,
  normalizePeerRatings,
  normalizePeerVisibility,
  peerFeedbackVisible,
  peerReviewComplete,
  PEER_MAX_TEXT_LENGTH,
  type PeerCriterion,
  type PeerVisibility,
} from '@docmost/editor-ext';
import { FreetextService } from '../freetext/freetext.service';

export const PEER_REVIEW_NOTIFICATION = 'lt4.peer_review';

/** Antworten, die beim Verteilen mitmachen (einmal abgegeben). */
const PARTICIPATING = ['submitted', 'graded', 'returned'];

type PeerConfig = {
  found: boolean;
  enabled: boolean;
  title: string;
  mode: 'person' | 'group';
  count: number;
  criteria: PeerCriterion[];
  anonymous: boolean;
  visibility: PeerVisibility;
};

const REVIEW_FIELDS = [
  'lt4PeerReviews.id',
  'lt4PeerReviews.freetextId',
  'lt4PeerReviews.reviewerKey',
  'lt4PeerReviews.targetKey',
  'lt4PeerReviews.answerSnapshot',
  'lt4PeerReviews.status',
  'lt4PeerReviews.ratings',
  'lt4PeerReviews.praise',
  'lt4PeerReviews.tip',
  'lt4PeerReviews.hidden',
  'lt4PeerReviews.submittedAt',
  'lt4PeerReviews.createdAt',
  'lt4PeerReviews.updatedAt',
] as const;

const asRatings = (v: unknown): Record<string, number> => {
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) ?? {};
    } catch {
      return {};
    }
  }
  return v && typeof v === 'object' ? (v as Record<string, number>) : {};
};

const cleanText = (v: unknown) =>
  typeof v === 'string' ? v.slice(0, PEER_MAX_TEXT_LENGTH).trim() || null : null;

@Injectable()
export class PeerReviewService {
  private readonly logger = new Logger(PeerReviewService.name);

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly notificationService: NotificationService,
    private readonly freetextService: FreetextService,
  ) {}

  private async loadPage(pageId: string, user: User): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: true });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    await this.pageAccessService.validateCanView(page, user);
    return page;
  }

  private async assertCanEdit(page: Page, user: User) {
    try {
      await this.pageAccessService.validateCanEdit(page, user);
    } catch {
      throw new ForbiddenException();
    }
  }

  config(page: Page, freetextId: string): PeerConfig {
    const block = this.freetextService.findBlock(page.content, freetextId) as any;
    return {
      found: !!block,
      enabled: !!block?.peerEnabled,
      title: block?.title || '',
      mode: block?.saveMode === 'group' ? 'group' : 'person',
      count: normalizePeerCount(block?.peerCount),
      criteria: normalizePeerCriteria(block?.peerCriteria),
      anonymous: block?.peerAnonymous !== false,
      visibility: normalizePeerVisibility(block?.peerVisibility),
    };
  }

  /** Eigene Schlüssel: u:<ich> und g:<Gruppe> (ohne "Jeder"). */
  private async keysOf(user: User): Promise<string[]> {
    const groups = await this.db
      .selectFrom('groupUsers')
      .innerJoin('groups', 'groups.id', 'groupUsers.groupId')
      .select('groups.id')
      .where('groupUsers.userId', '=', user.id)
      .where('groups.workspaceId', '=', user.workspaceId)
      .where('groups.isDefault', '=', false)
      .execute();
    return [`u:${user.id}`, ...groups.map((g) => `g:${g.id}`)];
  }

  /** Anzeigenamen für u:/g:-Schlüssel. */
  private async labels(keys: string[], workspaceId: string) {
    const userIds = [...new Set(keys.filter((k) => k.startsWith('u:')).map((k) => k.slice(2)))];
    const groupIds = [...new Set(keys.filter((k) => k.startsWith('g:')).map((k) => k.slice(2)))];
    const out = new Map<string, { label: string | null; avatarUrl: string | null }>();
    if (userIds.length) {
      const users = await this.db
        .selectFrom('users')
        .select(['id', 'name', 'avatarUrl'])
        .where('id', 'in', userIds)
        .where('workspaceId', '=', workspaceId)
        .execute();
      for (const u of users) out.set(`u:${u.id}`, { label: u.name, avatarUrl: u.avatarUrl });
    }
    if (groupIds.length) {
      const groups = await this.db
        .selectFrom('groups')
        .select(['id', 'name'])
        .where('id', 'in', groupIds)
        .where('workspaceId', '=', workspaceId)
        .execute();
      for (const g of groups) out.set(`g:${g.id}`, { label: g.name, avatarUrl: null });
    }
    return out;
  }

  private async blockState(pageId: string, freetextId?: string) {
    let q = this.db.selectFrom('lt4PeerReviewBlocks').selectAll().where('pageId', '=', pageId);
    if (freetextId) q = q.where('freetextId', '=', freetextId);
    return q.execute();
  }

  private reviewsQuery() {
    return this.db
      .selectFrom('lt4PeerReviews')
      .leftJoin('users as writer', 'writer.id', 'lt4PeerReviews.userId');
  }

  /**
   * Für Lernende: eigene Zuordnungen (Antworten zum Bewerten) und erhaltenes
   * Feedback, soweit schon sichtbar. Ohne Namen, wenn anonym.
   */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const keys = await this.keysOf(user);
    const [given, received, blocks] = await Promise.all([
      this.reviewsQuery()
        .select([...REVIEW_FIELDS, 'writer.name as updatedByName'])
        .where('lt4PeerReviews.pageId', '=', page.id)
        .where('lt4PeerReviews.reviewerKey', 'in', keys)
        .orderBy('lt4PeerReviews.createdAt')
        .orderBy('lt4PeerReviews.id')
        .execute(),
      this.reviewsQuery()
        .select([...REVIEW_FIELDS, 'writer.name as updatedByName'])
        .where('lt4PeerReviews.pageId', '=', page.id)
        .where('lt4PeerReviews.targetKey', 'in', keys)
        .orderBy('lt4PeerReviews.submittedAt')
        .execute(),
      this.blockState(page.id),
    ]);
    const released = new Set(blocks.filter((b) => b.releasedAt).map((b) => b.freetextId));
    const configs = new Map<string, PeerConfig>();
    const cfg = (id: string) => {
      if (!configs.has(id)) configs.set(id, this.config(page, id));
      return configs.get(id)!;
    };
    const names = await this.labels(
      [...given.map((r) => r.targetKey), ...received.map((r) => r.reviewerKey)],
      page.workspaceId,
    );

    const counter = new Map<string, number>();
    const assignments = given
      .filter((r) => cfg(r.freetextId).enabled)
      .map((r) => {
        const c = cfg(r.freetextId);
        const k = `${r.freetextId}|${r.reviewerKey}`;
        counter.set(k, (counter.get(k) ?? 0) + 1);
        return {
          id: r.id,
          freetextId: r.freetextId,
          reviewerKey: r.reviewerKey,
          number: counter.get(k)!,
          targetName: c.anonymous ? null : names.get(r.targetKey)?.label ?? null,
          answer: r.answerSnapshot,
          status: r.status,
          ratings: asRatings(r.ratings),
          praise: r.praise ?? '',
          tip: r.tip ?? '',
          submittedAt: r.submittedAt,
          updatedByName: r.updatedByName ?? null,
        };
      });

    // Erhaltenes Feedback je Block und Schlüssel
    const groups = new Map<string, typeof received>();
    for (const r of received) {
      if (!cfg(r.freetextId).enabled) continue;
      const k = `${r.freetextId}|${r.targetKey}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(r);
    }
    const receivedOut = [...groups.entries()].map(([k, rows]) => {
      const [freetextId, targetKey] = k.split('|');
      const c = cfg(freetextId);
      const ownOpen = given.filter(
        (g) => g.freetextId === freetextId && g.reviewerKey === targetKey && g.status !== 'submitted',
      ).length;
      const visible = peerFeedbackVisible(c.visibility, {
        released: released.has(freetextId),
        ownOpen,
      });
      const done = rows.filter((r) => r.status === 'submitted' && !r.hidden);
      return {
        freetextId,
        targetKey,
        total: rows.length,
        submitted: done.length,
        visible,
        waitingFor: visible ? null : c.visibility === 'released' ? 'release' : 'own',
        reviews: visible
          ? done.map((r) => ({
              id: r.id,
              ratings: asRatings(r.ratings),
              praise: r.praise ?? '',
              tip: r.tip ?? '',
              reviewerName: c.anonymous ? null : names.get(r.reviewerKey)?.label ?? null,
              submittedAt: r.submittedAt,
            }))
          : [],
      };
    });

    return { assignments, received: receivedOut };
  }

  /** Bewertung speichern (Entwurf) oder abgeben. */
  async save(
    dto: {
      pageId: string;
      reviewId: string;
      ratings?: Record<string, number> | null;
      praise?: string | null;
      tip?: string | null;
      submit?: boolean;
    },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    const row = await this.db
      .selectFrom('lt4PeerReviews')
      .selectAll()
      .where('id', '=', dto.reviewId)
      .where('pageId', '=', page.id)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    const keys = await this.keysOf(user);
    if (!keys.includes(row.reviewerKey)) throw new ForbiddenException();
    if (row.status === 'submitted') throw new ConflictException('Review already submitted');
    const c = this.config(page, row.freetextId);
    if (!c.enabled) throw new BadRequestException('Peer feedback is turned off');

    const ratings = normalizePeerRatings(dto.ratings, c.criteria);
    const praise = cleanText(dto.praise);
    const tip = cleanText(dto.tip);
    if (dto.submit && !peerReviewComplete(ratings, c.criteria, praise ?? '', tip ?? '')) {
      throw new BadRequestException('Please rate every criterion');
    }
    const now = new Date();
    await this.db
      .updateTable('lt4PeerReviews')
      .set({
        ratings: sql`${JSON.stringify(ratings)}::text::jsonb`,
        praise,
        tip,
        userId: user.id,
        status: dto.submit ? 'submitted' : 'draft',
        submittedAt: dto.submit ? now : null,
        updatedAt: now,
      })
      .where('id', '=', row.id)
      .execute();

    if (dto.submit && c.visibility !== 'released') {
      await this.notify(page, user, [row.targetKey], {
        kind: 'received',
        title: c.title || null,
        anonymous: c.anonymous,
      }, c.anonymous ? null : user.id);
    }
    return { id: row.id, status: dto.submit ? 'submitted' : 'draft', ratings, praise, tip };
  }

  /** Antworten, die beim Verteilen mitmachen. */
  private async participants(page: Page, freetextId: string, mode: 'person' | 'group') {
    const rows = await this.db
      .selectFrom('lt4FreetextAnswers')
      .select(['scopeKey', 'answer', 'status'])
      .where('pageId', '=', page.id)
      .where('freetextId', '=', freetextId)
      .where('status', 'in', PARTICIPATING)
      .where('scopeKey', 'like', mode === 'group' ? 'g:%' : 'u:%')
      .execute();
    return rows;
  }

  /** Übersicht für die Lehrkraft: alle Zuordnungen und Bewertungen mit Namen. */
  async overview(pageId: string, freetextId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    await this.assertCanEdit(page, user);
    const c = this.config(page, freetextId);
    const [participants, reviews, state, drafts] = await Promise.all([
      this.participants(page, freetextId, c.mode),
      this.reviewsQuery()
        .select([...REVIEW_FIELDS, 'writer.name as updatedByName'])
        .where('lt4PeerReviews.pageId', '=', page.id)
        .where('lt4PeerReviews.freetextId', '=', freetextId)
        .orderBy('lt4PeerReviews.createdAt')
        .execute(),
      this.blockState(page.id, freetextId),
      this.db
        .selectFrom('lt4FreetextAnswers')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('pageId', '=', page.id)
        .where('freetextId', '=', freetextId)
        .where('status', '=', 'draft')
        .where('scopeKey', 'like', c.mode === 'group' ? 'g:%' : 'u:%')
        .executeTakeFirst(),
    ]);
    const names = await this.labels(
      [
        ...participants.map((p) => p.scopeKey),
        ...reviews.flatMap((r) => [r.reviewerKey, r.targetKey]),
      ],
      page.workspaceId,
    );
    const label = (k: string) => names.get(k)?.label ?? null;
    return {
      ...c,
      distributedAt: state[0]?.distributedAt ?? null,
      released: !!state[0]?.releasedAt,
      stillWriting: Number(drafts?.count ?? 0),
      participants: participants
        .map((p) => ({
          key: p.scopeKey,
          label: label(p.scopeKey),
          avatarUrl: names.get(p.scopeKey)?.avatarUrl ?? null,
          status: p.status,
        }))
        .sort((a, b) => String(a.label ?? '').localeCompare(String(b.label ?? ''), 'de')),
      reviews: reviews.map((r) => ({
        id: r.id,
        reviewerKey: r.reviewerKey,
        reviewerLabel: label(r.reviewerKey),
        targetKey: r.targetKey,
        targetLabel: label(r.targetKey),
        status: r.status,
        ratings: asRatings(r.ratings),
        praise: r.praise ?? '',
        tip: r.tip ?? '',
        hidden: r.hidden,
        submittedAt: r.submittedAt,
        updatedAt: r.updatedAt,
        updatedByName: r.updatedByName ?? null,
        answer: r.answerSnapshot,
      })),
    };
  }

  /**
   * Zuordnungen verteilen. Bestehende bleiben (Nachzügler bekommen welche);
   * mit reset werden noch nicht begonnene Zuordnungen vorher gelöscht.
   */
  async distribute(dto: { pageId: string; freetextId: string; reset?: boolean }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    await this.assertCanEdit(page, user);
    const c = this.config(page, dto.freetextId);
    if (!c.found) throw new BadRequestException('Page not saved yet');
    if (!c.enabled) throw new BadRequestException('Peer feedback is turned off');

    if (dto.reset) {
      await this.db
        .deleteFrom('lt4PeerReviews')
        .where('pageId', '=', page.id)
        .where('freetextId', '=', dto.freetextId)
        .where('status', '=', 'open')
        .execute();
    }
    const participants = await this.participants(page, dto.freetextId, c.mode);
    if (participants.length < 2) {
      throw new BadRequestException('At least two submitted answers are needed');
    }
    const existing = await this.db
      .selectFrom('lt4PeerReviews')
      .select(['reviewerKey as reviewer', 'targetKey as target'])
      .where('pageId', '=', page.id)
      .where('freetextId', '=', dto.freetextId)
      .execute();
    const pairs = distributePeerReviews(
      participants.map((p) => p.scopeKey),
      existing,
      c.count,
    );
    const answers = new Map(participants.map((p) => [p.scopeKey, p.answer]));
    const now = new Date();
    if (pairs.length) {
      await this.db
        .insertInto('lt4PeerReviews')
        .values(
          pairs.map((p) => ({
            workspaceId: page.workspaceId,
            pageId: page.id,
            freetextId: dto.freetextId,
            reviewerKey: p.reviewer,
            targetKey: p.target,
            answerSnapshot: answers.get(p.target) ?? '',
            assignedById: user.id,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflict((oc) => oc.columns(['pageId', 'freetextId', 'reviewerKey', 'targetKey']).doNothing())
        .execute();
    }
    await this.db
      .insertInto('lt4PeerReviewBlocks')
      .values({
        pageId: page.id,
        freetextId: dto.freetextId,
        workspaceId: page.workspaceId,
        distributedAt: now,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'freetextId']).doUpdateSet({ distributedAt: now, updatedAt: now }),
      )
      .execute();

    // Je Bewertende eine Benachrichtigung mit der Anzahl neuer Antworten
    const perReviewer = new Map<string, number>();
    for (const p of pairs) perReviewer.set(p.reviewer, (perReviewer.get(p.reviewer) ?? 0) + 1);
    for (const [key, count] of perReviewer) {
      await this.notify(page, user, [key], { kind: 'assigned', title: c.title || null, count }, user.id);
    }
    return { created: pairs.length, participants: participants.length };
  }

  /** Einzelne Zuordnung von Hand anlegen (z. B. für Nachzügler oder Fehlende). */
  async assign(
    dto: { pageId: string; freetextId: string; reviewerKey: string; targetKey: string },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    await this.assertCanEdit(page, user);
    const c = this.config(page, dto.freetextId);
    if (!c.enabled) throw new BadRequestException('Peer feedback is turned off');
    if (dto.reviewerKey === dto.targetKey) throw new BadRequestException('Cannot review own answer');
    const prefix = c.mode === 'group' ? 'g:' : 'u:';
    if (!dto.reviewerKey.startsWith(prefix) || !dto.targetKey.startsWith(prefix)) {
      throw new BadRequestException('Wrong kind of participant');
    }
    const target = (await this.participants(page, dto.freetextId, c.mode)).find(
      (p) => p.scopeKey === dto.targetKey,
    );
    if (!target) throw new BadRequestException('This answer has not been submitted');
    const known = await this.labels([dto.reviewerKey], page.workspaceId);
    if (!known.has(dto.reviewerKey)) throw new BadRequestException('Unknown reviewer');
    const now = new Date();
    const inserted = await this.db
      .insertInto('lt4PeerReviews')
      .values({
        workspaceId: page.workspaceId,
        pageId: page.id,
        freetextId: dto.freetextId,
        reviewerKey: dto.reviewerKey,
        targetKey: dto.targetKey,
        answerSnapshot: target.answer,
        assignedById: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .onConflict((oc) => oc.columns(['pageId', 'freetextId', 'reviewerKey', 'targetKey']).doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted) {
      await this.notify(page, user, [dto.reviewerKey], { kind: 'assigned', title: c.title || null, count: 1 }, user.id);
    }
    return { success: true, created: !!inserted };
  }

  /** Lehrkraft: ausblenden/einblenden, zur Überarbeitung öffnen oder löschen. */
  async moderate(
    dto: { pageId: string; reviewId: string; action: 'hide' | 'show' | 'reopen' | 'delete' },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user);
    await this.assertCanEdit(page, user);
    const base = this.db.updateTable('lt4PeerReviews').where('id', '=', dto.reviewId).where('pageId', '=', page.id);
    if (dto.action === 'delete') {
      await this.db
        .deleteFrom('lt4PeerReviews')
        .where('id', '=', dto.reviewId)
        .where('pageId', '=', page.id)
        .execute();
    } else if (dto.action === 'hide' || dto.action === 'show') {
      await base.set({ hidden: dto.action === 'hide' }).execute();
    } else {
      await base
        .set({ status: 'draft', submittedAt: null, updatedAt: new Date() })
        .where('status', '=', 'submitted')
        .execute();
    }
    return { success: true };
  }

  /** Feedback freigeben (bei "erst nach Freigabe") bzw. Freigabe zurücknehmen. */
  async release(dto: { pageId: string; freetextId: string; released: boolean }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    await this.assertCanEdit(page, user);
    const c = this.config(page, dto.freetextId);
    const now = new Date();
    const [before] = await this.blockState(page.id, dto.freetextId);
    await this.db
      .insertInto('lt4PeerReviewBlocks')
      .values({
        pageId: page.id,
        freetextId: dto.freetextId,
        workspaceId: page.workspaceId,
        releasedAt: dto.released ? now : null,
        updatedAt: now,
      })
      .onConflict((oc) =>
        oc.columns(['pageId', 'freetextId']).doUpdateSet({
          releasedAt: dto.released ? now : null,
          updatedAt: now,
        }),
      )
      .execute();
    if (dto.released && !before?.releasedAt && c.visibility === 'released') {
      const targets = await this.db
        .selectFrom('lt4PeerReviews')
        .select('targetKey')
        .distinct()
        .where('pageId', '=', page.id)
        .where('freetextId', '=', dto.freetextId)
        .where('status', '=', 'submitted')
        .where('hidden', '=', false)
        .execute();
      await this.notify(
        page,
        user,
        targets.map((t) => t.targetKey),
        { kind: 'received', title: c.title || null, anonymous: c.anonymous },
        user.id,
      );
    }
    return { released: dto.released };
  }

  /** Benachrichtigung an Personen bzw. alle Mitglieder der Gruppen. */
  private async notify(
    page: Page,
    actor: User,
    keys: string[],
    data: Record<string, any>,
    actorId: string | null,
  ) {
    const userIds = new Set<string>();
    const groupIds: string[] = [];
    for (const k of keys) {
      if (k.startsWith('u:')) userIds.add(k.slice(2));
      else if (k.startsWith('g:')) groupIds.push(k.slice(2));
    }
    if (groupIds.length) {
      const rows = await this.db
        .selectFrom('groupUsers')
        .select('userId')
        .where('groupId', 'in', groupIds)
        .execute();
      rows.forEach((r) => userIds.add(r.userId));
    }
    for (const userId of userIds) {
      if (userId === actor.id) continue;
      try {
        await this.notificationService.create({
          userId,
          workspaceId: page.workspaceId,
          type: PEER_REVIEW_NOTIFICATION,
          actorId,
          pageId: page.id,
          spaceId: page.spaceId,
          data,
        });
      } catch (err) {
        this.logger.warn(`Benachrichtigung fehlgeschlagen: ${err}`);
      }
    }
  }
}
