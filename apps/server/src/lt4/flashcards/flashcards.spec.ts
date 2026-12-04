// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  buildFlashcardSession,
  flashcardAddDays,
  flashcardItems,
  flashcardStats,
  mergeFlashcardProgress,
  normalizeFlashcardProgress,
  normalizeFlashcards,
  parseFlashcardBulk,
  rateFlashcard,
} from '@docmost/editor-ext';
import { jsonToHtml, htmlToJson } from '../../collaboration/collaboration.util';

const now = new Date('2026-12-04T10:00:00Z');
const today = '2026-12-04';
const cards = normalizeFlashcards([
  { id: 'a', front: 'Hund', back: 'dog' },
  { id: 'b', front: 'Katze', back: 'cat' },
  { id: 'c', front: 'nur vorne', back: '' },
]);

describe('Lernkarten', () => {
  it('überspringt halbe Karten und fragt bei "both" beide Richtungen ab', () => {
    expect(flashcardItems(cards, 'front').map((i) => i.key)).toEqual(['a', 'b']);
    expect(flashcardItems(cards, 'both').map((i) => i.key)).toEqual(['a', 'a~r', 'b', 'b~r']);
  });

  it('schiebt Karten nach dem Karteikasten-Prinzip durch die Fächer', () => {
    let e = rateFlashcard(null, 'good', today, now);
    expect(e).toMatchObject({ b: 1, d: '2026-12-05', n: 1, w: 0 });
    e = rateFlashcard(e, 'good', '2026-12-05', now);
    expect(e).toMatchObject({ b: 2, d: '2026-12-08' });
    e = rateFlashcard(e, 'hard', '2026-12-08', now);
    expect(e).toMatchObject({ b: 2, d: '2026-12-09' });
    e = rateFlashcard(e, 'again', '2026-12-09', new Date(2026, 11, 9, 10));
    expect(e).toMatchObject({ b: 1, d: '2026-12-09', n: 4, w: 1 });
    // am selben Tag nach "Nicht gewusst" gewusst: bleibt in Fach 1, morgen wieder
    const sameDay = rateFlashcard(e, 'good', '2026-12-09', new Date(e.l));
    expect(sameDay).toMatchObject({ b: 1, d: '2026-12-10' });
    let top = { b: 5, d: today, n: 9, w: 0, l: now.toISOString() };
    top = rateFlashcard(top, 'good', today, now);
    expect(top).toMatchObject({ b: 5, d: flashcardAddDays(today, 30) });
  });

  it('baut Lernrunden aus fälligen und neuen Karten', () => {
    const items = flashcardItems(cards, 'front');
    const progress = { a: { b: 2, d: '2026-12-10', n: 2, w: 0, l: now.toISOString() } };
    expect(buildFlashcardSession(items, progress, { today }).map((i) => i.key)).toEqual(['b']);
    expect(buildFlashcardSession(items, progress, { today: '2026-12-10' }).map((i) => i.key)).toEqual(['a', 'b']);
    expect(buildFlashcardSession(items, {}, { today, maxNew: 1 })).toHaveLength(1);
    const stats = flashcardStats(items, progress, today);
    expect(stats).toMatchObject({ total: 2, fresh: 1, due: 0, nextDue: '2026-12-10', percent: 20 });
  });

  it('führt Stände pro Karte zusammen (neuester gewinnt) und filtert Unsinn', () => {
    const older = { a: { b: 1, d: today, n: 1, w: 1, l: '2026-12-01T00:00:00.000Z' } };
    const newer = { a: { b: 3, d: today, n: 4, w: 1, l: '2026-12-03T00:00:00.000Z' } };
    expect(mergeFlashcardProgress(newer, older).a.b).toBe(3);
    expect(mergeFlashcardProgress(older, newer).a.b).toBe(3);
    const clean = normalizeFlashcardProgress({
      a: { b: 9, d: today, n: 1, w: 0, l: now.toISOString() },
      'x y': { b: 1, d: today, n: 1, w: 0, l: now.toISOString() },
      c: { b: 1, d: 'gestern', n: 1, w: 0, l: now.toISOString() },
    });
    expect(Object.keys(clean)).toEqual(['a']);
    expect(clean.a.b).toBe(5);
  });

  it('liest eingefügte Listen mit verschiedenen Trennern', () => {
    const list = parseFlashcardBulk('Hund ; dog\nKatze\tcat\nPferd - horse\n\nohne Trenner\n2+2=4');
    expect(list.map((c) => [c.front, c.back])).toEqual([
      ['Hund', 'dog'],
      ['Katze', 'cat'],
      ['Pferd', 'horse'],
      ['2+2', '4'],
    ]);
  });

  it('übersteht HTML (Export/Import) und zeigt die Karten als Tabelle', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'flashcards',
          attrs: { deckId: 'd1', title: 'Tiere', cards, direction: 'both', saveMode: 'person', newPerSession: 10 },
        },
      ],
    };
    const html = jsonToHtml(doc);
    expect(html).toContain('<td>Hund</td><td>dog</td>');
    const back: any = htmlToJson(html);
    const attrs = back.content[0].attrs;
    expect(attrs).toMatchObject({ deckId: 'd1', title: 'Tiere', direction: 'both', newPerSession: 10 });
    expect(attrs.cards.map((c: any) => c.id)).toEqual(['a', 'b', 'c']);
  });
});
