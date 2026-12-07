// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  emptyStats,
  evaluatePath,
  sanitizeSettings,
  statsFor,
  StepInput,
} from './learning-path-rules';

const step = (pageId: string, over: Partial<StepInput> = {}): StepInput => ({
  pageId,
  rule: { type: 'score', minPercent: 60 },
  stats: emptyStats(),
  done: false,
  override: false,
  ...over,
});

const stats = (points: number, maxPoints: number, blocks = 1, answered = 1) => ({
  ...emptyStats(),
  points,
  maxPoints,
  blocks,
  answered,
  percent: maxPoints ? (points * 100) / maxPoints : null,
});

describe('Lernpfad-Regeln', () => {
  it('erster Schritt immer offen, Rest nach Punkten', () => {
    const r = evaluatePath([
      step('a', { stats: stats(7, 10) }),
      step('b', { stats: stats(2, 10) }),
      step('c'),
    ]);
    expect(r.map((s) => s.unlocked)).toEqual([true, true, false]);
    expect(r[0].passed).toBe(true);
    expect(r[1].passed).toBe(false);
  });

  it('Mindestprozent genau erreicht zählt (2/3 bei 66 %)', () => {
    const r = evaluatePath([
      step('a', { stats: stats(2, 3) }),
      step('b', { rule: { type: 'score', minPercent: 66 } }),
    ]);
    expect(r[1].unlocked).toBe(true);
  });

  it('ohne Aufgaben gilt "Erledigt"', () => {
    const r = evaluatePath([step('a'), step('b')]);
    expect(r[1].unlocked).toBe(false);
    expect(r[1].fallbackToDone).toBe(true);
    const r2 = evaluatePath([step('a', { done: true }), step('b')]);
    expect(r2[1].unlocked).toBe(true);
  });

  it('bearbeitet / offen / erledigt', () => {
    const r = evaluatePath([
      step('a', { stats: stats(0, 4, 2, 2) }),
      step('b', { rule: { type: 'answered' }, stats: stats(0, 4, 2, 1) }),
      step('c', { rule: { type: 'answered' } }),
    ]);
    expect(r.map((s) => s.unlocked)).toEqual([true, true, false]);
    const r2 = evaluatePath([step('a'), step('b', { rule: { type: 'open' } }), step('c', { rule: { type: 'done' } })]);
    expect(r2.map((s) => s.unlocked)).toEqual([true, true, false]);
  });

  it('Sperre setzt sich fort, Freischalten durch Lehrkraft', () => {
    const r = evaluatePath([
      step('a'),
      step('b', { rule: { type: 'done' } }),
      step('c', { rule: { type: 'open' } }),
    ]);
    expect(r.map((s) => s.unlocked)).toEqual([true, false, false]);
    const r2 = evaluatePath([
      step('a'),
      step('b', { rule: { type: 'done' }, override: true }),
      step('c', { rule: { type: 'open' } }),
    ]);
    expect(r2.map((s) => s.unlocked)).toEqual([true, true, true]);
  });

  it('Punkte pro Person und Gruppe', () => {
    const blocks = [
      { blockId: 'x', mode: 'person', groupIds: [], maxPoints: 4 },
      { blockId: 'y', mode: 'group', groupIds: [], maxPoints: 2 },
      { blockId: 'z', mode: 'none', groupIds: [], maxPoints: 5 },
    ];
    const results = [
      { blockId: 'x', scopeKey: 'u:u1', points: 3 },
      { blockId: 'x', scopeKey: 'u:u2', points: 4 },
      { blockId: 'y', scopeKey: 'g:g1', points: 2 },
    ];
    const s = statsFor(blocks, results, { userId: 'u1', groupIds: new Set(['g1']) });
    expect(s).toMatchObject({ blocks: 2, answered: 2, points: 5, maxPoints: 6 });
    const s2 = statsFor(blocks, results, { userId: 'u3', groupIds: new Set() });
    expect(s2).toMatchObject({ blocks: 2, answered: 0, points: 0, maxPoints: 6 });
  });

  it('Freitext ohne Bewertung zählt als offen', () => {
    const s = statsFor(
      [{ blockId: 'f', mode: 'person', groupIds: [], maxPoints: 5 }],
      [{ blockId: 'f', scopeKey: 'u:u1', points: null }],
      { userId: 'u1', groupIds: new Set() },
    );
    expect(s).toMatchObject({ answered: 1, pending: 1, points: 0, percent: 0 });
  });

  it('Einstellungen werden bereinigt', () => {
    const s = sanitizeSettings({
      defaultRule: { type: 'score', minPercent: 150 },
      steps: { 'not-a-uuid': { type: 'open' }, '0193a7a1-0000-7000-8000-000000000001': { type: 'foo' } },
    });
    expect(s.defaultRule).toEqual({ type: 'score', minPercent: 100 });
    expect(Object.keys(s.steps)).toEqual(['0193a7a1-0000-7000-8000-000000000001']);
    expect(s.steps['0193a7a1-0000-7000-8000-000000000001'].type).toBe('score');
    expect(s.includeWriters).toBe(false);
  });
});
