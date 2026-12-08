// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernkarten: Lernstand pro Person speichern und für Lehrkräfte auswerten.
// Die Karten stehen im Seiteninhalt; gespeichert wird nur, wie gut jemand
// welche Karte kann (Fach, fällig ab ...). Stände von mehreren Geräten werden
// pro Karte zusammengeführt (der zuletzt gelernte gewinnt).
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { ReadConfirmationService } from '../read-confirmation/read-confirmation.service';
import {
  type FlashcardDirection,
  type FlashcardProgress,
  flashcardItems,
  flashcardStats,
  flashcardToday,
  mergeFlashcardProgress,
  normalizeFlashcardProgress,
  normalizeFlashcards,
} from '@docmost/editor-ext';

type DeckAttrs = {
  deckId: string;
  title?: string;
  cards?: unknown;
  direction?: FlashcardDirection;
};

@Injectable()
export class FlashcardsService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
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

  /** Lernkarten-Block im gespeicherten Seiteninhalt. */
  private findDeck(content: any, deckId: string): DeckAttrs | null {
    let found: DeckAttrs | null = null;
    const walk = (node: any) => {
      if (found || !node || typeof node !== 'object') return;
      if (node.type === 'flashcards' && node.attrs?.deckId === deckId) {
        found = node.attrs as DeckAttrs;
        return;
      }
      if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(content);
    return found;
  }

  private itemsOf(deck: DeckAttrs | null) {
    if (!deck) return [];
    return flashcardItems(normalizeFlashcards(deck.cards), deck.direction || 'front');
  }

  /** Nur Einträge zu Karten, die es im Block (noch) gibt. */
  private onlyKnown(progress: FlashcardProgress, deck: DeckAttrs | null) {
    if (!deck) return progress;
    const cardIds = new Set(normalizeFlashcards(deck.cards).map((c) => c.id));
    const out: FlashcardProgress = {};
    for (const [key, e] of Object.entries(progress)) {
      if (cardIds.has(key.replace(/~r$/, ''))) out[key] = e;
    }
    return out;
  }

  /** Eigener Lernstand für alle Lernkarten einer Seite. */
  async mine(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    const rows = await this.db
      .selectFrom('lt4FlashcardProgress')
      .select(['deckId', 'progress', 'sessions', 'lastStudiedAt', 'updatedAt'])
      .where('pageId', '=', page.id)
      .where('userId', '=', user.id)
      .execute();
    return {
      canEdit: await this.canEdit(page, user),
      items: rows.map((r) => ({ ...r, progress: normalizeFlashcardProgress(r.progress) })),
    };
  }

  async save(
    dto: { pageId: string; deckId: string; progress: unknown; sessionDone?: boolean },
    user: User,
  ) {
    const page = await this.loadPage(dto.pageId, user, true);
    const deck = this.findDeck(page.content, dto.deckId);
    if (!deck) throw new NotFoundException('Flashcards not found');
    const incoming = this.onlyKnown(normalizeFlashcardProgress(dto.progress), deck);
    const now = new Date();

    return this.db.transaction().execute(async (trx) => {
      const existing = await trx
        .selectFrom('lt4FlashcardProgress')
        .select(['progress'])
        .where('pageId', '=', page.id)
        .where('deckId', '=', dto.deckId)
        .where('userId', '=', user.id)
        .forUpdate()
        .executeTakeFirst();
      const merged = this.onlyKnown(
        mergeFlashcardProgress(normalizeFlashcardProgress(existing?.progress), incoming),
        deck,
      );
      const json = JSON.stringify(merged);
      const studied = Object.keys(incoming).length > 0;
      const row = await trx
        .insertInto('lt4FlashcardProgress')
        .values({
          workspaceId: page.workspaceId,
          pageId: page.id,
          deckId: dto.deckId,
          userId: user.id,
          progress: sql`${json}::text::jsonb`,
          sessions: dto.sessionDone ? 1 : 0,
          lastStudiedAt: studied ? now : null,
          updatedAt: now,
        })
        .onConflict((oc) =>
          oc.columns(['pageId', 'deckId', 'userId']).doUpdateSet({
            progress: sql`${json}::text::jsonb`,
            updatedAt: now,
            ...(studied ? { lastStudiedAt: now } : {}),
            ...(dto.sessionDone
              ? { sessions: sql`lt4_flashcard_progress.sessions + 1` }
              : {}),
          }),
        )
        .returning(['deckId', 'progress', 'sessions', 'lastStudiedAt', 'updatedAt'])
        .executeTakeFirst();
      return { ...row, progress: normalizeFlashcardProgress(row?.progress) };
    });
  }

  /** Lernstand löschen: den eigenen oder (mit Schreibrecht) den einer Person. */
  async reset(dto: { pageId: string; deckId: string; userId?: string | null }, user: User) {
    const page = await this.loadPage(dto.pageId, user);
    let userId = user.id;
    if (dto.userId && dto.userId !== user.id) {
      if (!(await this.canEdit(page, user))) throw new ForbiddenException();
      userId = dto.userId;
    }
    await this.db
      .deleteFrom('lt4FlashcardProgress')
      .where('pageId', '=', page.id)
      .where('deckId', '=', dto.deckId)
      .where('userId', '=', userId)
      .execute();
    return { success: true };
  }

  /** Lernstand aller Personen – für alle, die die Seite bearbeiten dürfen. */
  async results(pageId: string, deckId: string, user: User) {
    const page = await this.loadPage(pageId, user, true);
    if (!(await this.canEdit(page, user))) throw new ForbiddenException();
    const deck = this.findDeck(page.content, deckId);
    const items = this.itemsOf(deck);
    const today = flashcardToday();

    const rows = await this.db
      .selectFrom('lt4FlashcardProgress')
      .innerJoin('users', 'users.id', 'lt4FlashcardProgress.userId')
      .select([
        'lt4FlashcardProgress.userId',
        'lt4FlashcardProgress.progress',
        'lt4FlashcardProgress.sessions',
        'lt4FlashcardProgress.lastStudiedAt',
        'users.name as userName',
        'users.avatarUrl',
      ])
      .where('lt4FlashcardProgress.pageId', '=', page.id)
      .where('lt4FlashcardProgress.deckId', '=', deckId)
      .where('users.deletedAt', 'is', null)
      .execute();

    // Schwierigste Karten: wie oft "Nicht gewusst" über alle Personen
    const perItem = new Map<string, { wrong: number; reviews: number; learners: number }>();
    const people = rows
      .map((r) => {
        const progress = normalizeFlashcardProgress(r.progress);
        for (const item of items) {
          const e = progress[item.key];
          if (!e) continue;
          const s = perItem.get(item.key) ?? { wrong: 0, reviews: 0, learners: 0 };
          s.wrong += e.w;
          s.reviews += e.n;
          s.learners += 1;
          perItem.set(item.key, s);
        }
        return {
          userId: r.userId,
          name: r.userName,
          avatarUrl: r.avatarUrl,
          sessions: r.sessions,
          lastStudiedAt: r.lastStudiedAt,
          ...flashcardStats(items, progress, today),
        };
      })
      .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'de'));

    const cards = items
      .map((item) => {
        const s = perItem.get(item.key) ?? { wrong: 0, reviews: 0, learners: 0 };
        return {
          key: item.key,
          front: item.reverse ? item.card.back : item.card.front,
          back: item.reverse ? item.card.front : item.card.back,
          reverse: item.reverse,
          ...s,
        };
      })
      .sort((a, b) => b.wrong - a.wrong || b.reviews - a.reviews);

    let missing: { id: string; name: string | null }[] = [];
    try {
      const studied = new Set(rows.map((r) => r.userId));
      missing = (await this.readConfirmationService.audience(page))
        .filter((u) => !studied.has(u.id))
        .map((u) => ({ id: u.id, name: u.name }));
    } catch {
      missing = [];
    }

    return {
      found: !!deck,
      title: deck?.title ?? '',
      total: items.length,
      people,
      cards,
      missing,
    };
  }
}
