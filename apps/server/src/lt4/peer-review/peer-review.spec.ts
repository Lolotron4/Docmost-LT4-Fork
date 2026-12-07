// LT4-Fork: Tests für Peer-Feedback (Verteilen, Sterne, Sichtbarkeit).
import {
  distributePeerReviews,
  normalizePeerCriteria,
  normalizePeerRatings,
  peerAverages,
  peerFeedbackVisible,
  peerOverall,
  peerReviewComplete,
} from '@docmost/editor-ext';

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function check(people: string[], pairs: { reviewer: string; target: string }[], count: number) {
  const given = new Map<string, number>();
  const received = new Map<string, number>();
  const seen = new Set<string>();
  for (const p of pairs) {
    expect(p.reviewer).not.toBe(p.target);
    const k = `${p.reviewer}>${p.target}`;
    expect(seen.has(k)).toBe(false);
    seen.add(k);
    given.set(p.reviewer, (given.get(p.reviewer) ?? 0) + 1);
    received.set(p.target, (received.get(p.target) ?? 0) + 1);
  }
  for (const person of people) {
    expect(given.get(person)).toBe(count);
    expect(received.get(person)).toBe(count);
  }
}

describe('Peer-Feedback', () => {
  it('verteilt gleichmäßig, ohne sich selbst', () => {
    for (const n of [2, 3, 4, 7, 12, 25]) {
      for (const count of [1, 2, 3]) {
        const people = Array.from({ length: n }, (_, i) => `u:${i}`);
        const want = Math.min(count, n - 1);
        for (let seed = 1; seed < 6; seed++) {
          const pairs = distributePeerReviews(people, [], count, seeded(seed));
          expect(pairs.length).toBe(n * want);
          check(people, pairs, want);
        }
      }
    }
  });

  it('ergänzt Nachzügler, ohne Bestehendes zu ändern', () => {
    const first = ['u:a', 'u:b', 'u:c', 'u:d'];
    const pairs = distributePeerReviews(first, [], 2, seeded(3));
    const more = distributePeerReviews([...first, 'u:e'], pairs, 2, seeded(4));
    const all = [...pairs, ...more];
    // e bewertet 2 und bekommt Bewertungen; niemand doppelt
    expect(more.filter((p) => p.reviewer === 'u:e').length).toBe(2);
    expect(all.filter((p) => p.target === 'u:e').length).toBe(2);
    expect(new Set(all.map((p) => `${p.reviewer}>${p.target}`)).size).toBe(all.length);
    // erneut verteilen ohne neue Personen ändert nichts
    expect(distributePeerReviews(first, pairs, 2)).toEqual([]);
  });

  it('braucht mindestens zwei Antworten', () => {
    expect(distributePeerReviews(['u:a'], [], 2)).toEqual([]);
    expect(distributePeerReviews([], [], 2)).toEqual([]);
  });

  it('säubert Kriterien und Sterne', () => {
    const criteria = normalizePeerCriteria(
      JSON.stringify([{ id: 'a', label: ' Inhalt ' }, { id: 'a', label: 'doppelt' }, { id: 'b', label: '' }, { id: 'c', label: 'Sprache' }]),
    );
    expect(criteria).toEqual([
      { id: 'a', label: 'Inhalt' },
      { id: 'c', label: 'Sprache' },
    ]);
    expect(normalizePeerRatings({ a: 4.4, c: 9, x: 3 }, criteria)).toEqual({ a: 4 });
    expect(peerReviewComplete({ a: 4 }, criteria, '', '')).toBe(false);
    expect(peerReviewComplete({ a: 4, c: 2 }, criteria, '', '')).toBe(true);
    expect(peerReviewComplete({}, [], '', 'Tipp')).toBe(true);
  });

  it('rechnet Durchschnitte und Sichtbarkeit', () => {
    const criteria = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
    const avg = peerAverages([{ ratings: { a: 4, b: 2 } }, { ratings: { a: 5 } }], criteria);
    expect(avg).toEqual({ a: 4.5, b: 2 });
    expect(peerOverall(avg)).toBe(3.3);
    expect(peerFeedbackVisible('immediately', { released: false, ownOpen: 2 })).toBe(true);
    expect(peerFeedbackVisible('afterOwn', { released: false, ownOpen: 1 })).toBe(false);
    expect(peerFeedbackVisible('afterOwn', { released: false, ownOpen: 0 })).toBe(true);
    expect(peerFeedbackVisible('released', { released: false, ownOpen: 0 })).toBe(false);
    expect(peerFeedbackVisible('released', { released: true, ownOpen: 3 })).toBe(true);
  });
});
