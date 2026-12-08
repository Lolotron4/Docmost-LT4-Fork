// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Umfragen und Abstimmungen: eine Stimme pro Person und Umfrage-Block.
// Geprüft wird immer gegen den gespeicherten Seiteninhalt (Optionen, Ende,
// Gruppen). Bei anonymen Umfragen verlassen nie Namen den Server.
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import { AUDIT_SERVICE, IAuditService } from '../../integrations/audit/audit.service';
import { AuditEvent, AuditResource } from '../../common/events/audit-events';
import {
  canSeePollResults,
  countPollVotes,
  isPollClosed,
  normalizePollAttrs,
  normalizePollChoices,
  pollOptionLabel,
  pollVisibleOptions,
  validatePollVote,
  type PollAttributes,
  type PollChoices,
} from '@docmost/editor-ext';

type VoteRow = {
  pollId: string;
  userId: string;
  choices: unknown;
  anonymous: boolean;
  updatedAt: Date;
  userName: string | null;
  avatarUrl: string | null;
};

export type PollBlockedReason = 'closed' | 'group' | 'voted' | null;

@Injectable()
export class PollService {
  /** Beenden-Meldungen nicht doppelt verschicken (pollId -> Zeitpunkt) */
  private readonly closeNotified = new Map<string, number>();

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
    private readonly readConfirmationService: ReadConfirmationService,
    @Inject(AUDIT_SERVICE) private readonly auditService: IAuditService,
  ) {}

  private async loadPage(pageId: string, user: User): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: true });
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

  /** Alle Umfrage-Blöcke im (gespeicherten) Seiteninhalt. */
  findPolls(content: any): Map<string, PollAttributes> {
    const polls = new Map<string, PollAttributes>();
    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'poll' && typeof node.attrs?.pollId === 'string') {
        if (!polls.has(node.attrs.pollId)) polls.set(node.attrs.pollId, normalizePollAttrs(node.attrs));
        return;
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(content);
    return polls;
  }

  private async userGroupIds(user: User): Promise<Set<string>> {
    const rows = await this.db
      .selectFrom('groupUsers')
      .select('groupId')
      .where('userId', '=', user.id)
      .execute();
    return new Set(rows.map((r) => r.groupId));
  }

  private inGroups(poll: PollAttributes, groupIds: Set<string>) {
    return !poll.groupIds.length || poll.groupIds.some((g) => groupIds.has(g));
  }

  private async votes(pageId: string, pollId?: string): Promise<VoteRow[]> {
    let q = this.db
      .selectFrom('lt4PollVotes')
      .leftJoin('users', 'users.id', 'lt4PollVotes.userId')
      .select([
        'lt4PollVotes.pollId',
        'lt4PollVotes.userId',
        'lt4PollVotes.choices',
        'lt4PollVotes.anonymous',
        'lt4PollVotes.updatedAt',
        'users.name as userName',
        'users.avatarUrl',
      ])
      .where('lt4PollVotes.pageId', '=', pageId);
    if (pollId) q = q.where('lt4PollVotes.pollId', '=', pollId);
    return (await q.orderBy('lt4PollVotes.createdAt', 'asc').execute()) as VoteRow[];
  }

  /** Zustand aller Umfragen einer Seite (eigene Stimme + sichtbare Ergebnisse). */
  async state(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const polls = this.findPolls(page.content);
    if (!polls.size) return { canEdit: false, polls: {} };
    const canEdit = await this.canEdit(page, user);
    const groupIds = await this.userGroupIds(user);
    const rows = await this.votes(page.id);
    const now = new Date();

    let audience: { id: string; name: string | null }[] | null = null;
    const out: Record<string, unknown> = {};
    for (const [pollId, poll] of polls) {
      const pollRows = rows.filter((r) => r.pollId === pollId);
      const mine = pollRows.find((r) => r.userId === user.id) ?? null;
      const closed = isPollClosed(poll, now);
      const inGroup = this.inGroups(poll, groupIds);
      let blockedReason: PollBlockedReason = null;
      if (closed) blockedReason = 'closed';
      else if (!inGroup) blockedReason = 'group';
      else if (mine && !poll.allowChange) blockedReason = 'voted';

      const resultsVisible = canSeePollResults(poll.resultsVisibility, {
        canEdit,
        hasVoted: !!mine,
        closed,
      });
      const ballots = pollRows.map((r) => ({ row: r, choices: normalizePollChoices(r.choices) }));
      const count = countPollVotes(
        poll.kind,
        poll.options,
        ballots.map((b) => b.choices),
      );

      let results: unknown = null;
      if (resultsVisible) {
        // Namen nur, wenn die Umfrage nicht anonym ist UND die Stimme nicht
        // in einer anonymen Phase abgegeben wurde.
        const named = poll.anonymous
          ? []
          : ballots
              .filter((b) => !b.row.anonymous && Object.keys(b.choices).length)
              .map((b) => ({
                userId: b.row.userId,
                name: b.row.userName,
                avatarUrl: b.row.avatarUrl,
                choices: b.choices,
                updatedAt: b.row.updatedAt,
              }));
        results = {
          ...count,
          ballots: named,
          hiddenBallots: poll.anonymous ? count.voters : count.voters - named.length,
        };
      }

      // Wer hat noch nicht abgestimmt? Nur für Bearbeitende, Namen nur ohne Anonymität.
      let missing: { id: string; name: string | null }[] | null = null;
      let missingCount: number | null = null;
      if (canEdit) {
        try {
          if (!audience) {
            audience = (await this.readConfirmationService.audience(page)).map((u) => ({
              id: u.id,
              name: u.name,
            }));
          }
          let eligible = audience;
          if (poll.groupIds.length) {
            const members = await this.db
              .selectFrom('groupUsers')
              .select('userId')
              .where('groupId', 'in', poll.groupIds)
              .execute();
            const set = new Set(members.map((m) => m.userId));
            eligible = eligible.filter((u) => set.has(u.id));
          }
          const voted = new Set(pollRows.map((r) => r.userId));
          const list = eligible.filter((u) => !voted.has(u.id));
          missingCount = list.length;
          missing = poll.anonymous ? null : list.slice(0, 200);
        } catch {
          missing = null;
        }
      }

      out[pollId] = {
        pollId,
        closed,
        canVote: !blockedReason,
        blockedReason,
        myVote: mine
          ? { choices: normalizePollChoices(mine.choices), updatedAt: mine.updatedAt }
          : null,
        voters: resultsVisible ? count.voters : null,
        resultsVisible,
        results,
        missing,
        missingCount,
      };
    }
    return { canEdit, polls: out };
  }

  private async pollFor(page: Page, pollId: string) {
    const poll = this.findPolls(page.content).get(pollId);
    if (!poll) {
      // Neu eingefügte Umfrage, die noch nicht gespeichert ist
      throw new NotFoundException('Poll not saved yet');
    }
    return poll;
  }

  async vote(dto: { pageId: string; pollId: string; choices: Record<string, unknown> }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    const poll = await this.pollFor(page, dto.pollId);
    if (isPollClosed(poll)) throw new ForbiddenException('Poll is closed');
    if (!this.inGroups(poll, await this.userGroupIds(user))) {
      throw new ForbiddenException('Not allowed to vote in this poll');
    }
    const check = validatePollVote(poll, dto.choices);
    if (check.ok === false) throw new BadRequestException(check.error);

    const existing = await this.db
      .selectFrom('lt4PollVotes')
      .select(['id', 'anonymous'])
      .where('pageId', '=', page.id)
      .where('pollId', '=', dto.pollId)
      .where('userId', '=', user.id)
      .executeTakeFirst();
    if (existing && !poll.allowChange) throw new ForbiddenException('Vote cannot be changed');

    const json = JSON.stringify(check.choices);
    const now = new Date();
    // Einmal anonym abgegeben bleibt anonym
    const anonymous = poll.anonymous || !!existing?.anonymous;
    if (existing) {
      await this.db
        .updateTable('lt4PollVotes')
        .set({ choices: sql`${json}::text::jsonb`, anonymous, updatedAt: now })
        .where('id', '=', existing.id)
        .execute();
    } else {
      await this.db
        .insertInto('lt4PollVotes')
        .values({
          workspaceId: page.workspaceId,
          pageId: page.id,
          pollId: dto.pollId,
          userId: user.id,
          choices: sql`${json}::text::jsonb`,
          anonymous,
          updatedAt: now,
        })
        .onConflict((oc) =>
          oc.columns(['pageId', 'pollId', 'userId']).doUpdateSet({
            choices: sql`${json}::text::jsonb`,
            updatedAt: now,
          }),
        )
        .execute();
    }
    return { success: true, choices: check.choices as PollChoices };
  }

  /** Eigene Stimme zurückziehen (nur wenn Ändern erlaubt und die Umfrage läuft). */
  async retract(dto: { pageId: string; pollId: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    const poll = await this.pollFor(page, dto.pollId);
    if (isPollClosed(poll)) throw new ForbiddenException('Poll is closed');
    if (!poll.allowChange) throw new ForbiddenException('Vote cannot be changed');
    await this.db
      .deleteFrom('lt4PollVotes')
      .where('pageId', '=', page.id)
      .where('pollId', '=', dto.pollId)
      .where('userId', '=', user.id)
      .execute();
    return { success: true };
  }

  /** Alle Stimmen löschen (nur mit Schreibrecht). */
  async reset(dto: { pageId: string; pollId: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const res = await this.db
      .deleteFrom('lt4PollVotes')
      .where('pageId', '=', page.id)
      .where('pollId', '=', dto.pollId)
      .executeTakeFirst();
    return { success: true, deleted: Number(res?.numDeletedRows ?? 0) };
  }

  /**
   * Meldet, dass jemand mit Schreibrecht die Umfrage beendet hat (Audit-Log
   * und Webhooks, z. B. Discord). Den Zustand "beendet" selbst setzt der
   * Editor im Seiteninhalt.
   */
  async closed(dto: { pageId: string; pollId: string; question?: string }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const key = `${page.id}:${dto.pollId}`;
    const last = this.closeNotified.get(key);
    if (last && Date.now() - last < 10 * 60_000) return { success: true, notified: false };
    this.closeNotified.set(key, Date.now());
    if (this.closeNotified.size > 500) {
      const oldest = this.closeNotified.keys().next().value;
      if (oldest) this.closeNotified.delete(oldest);
    }

    const poll = this.findPolls(page.content).get(dto.pollId);
    const rows = await this.votes(page.id, dto.pollId);
    const options = poll ? pollVisibleOptions(poll.kind, poll.options) : [];
    const count = poll
      ? countPollVotes(poll.kind, poll.options, rows.map((r) => normalizePollChoices(r.choices)))
      : { voters: rows.length, options: [], leaders: [] };
    const results = options.map((o) => {
      const c = count.options.find((x) => x.id === o.id);
      return {
        label: pollOptionLabel(o),
        yes: c?.yes ?? 0,
        maybe: c?.maybe ?? 0,
        leader: count.leaders.includes(o.id),
      };
    });
    try {
      this.auditService.log({
        event: AuditEvent.POLL_CLOSED as any,
        resourceType: AuditResource.PAGE,
        resourceId: page.id,
        spaceId: page.spaceId,
        metadata: {
          pageTitle: page.title,
          pollId: dto.pollId,
          question: (poll?.question || dto.question || '').slice(0, 300),
          kind: poll?.kind ?? null,
          voters: count.voters,
          results,
        },
      });
    } catch {
      /* Audit darf nie die eigentliche Aktion verhindern */
    }
    return { success: true, notified: true };
  }
}
