// LT4-Fork: Tests für Umfragen (Prüfung, Auszählung, HTML ohne Stimmen).
import {
  canSeePollResults,
  countPollVotes,
  isPollClosed,
  normalizePollAttrs,
  validatePollVote,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

const single = normalizePollAttrs({
  pollId: 'p1',
  question: 'Welcher Modpack?',
  kind: 'single',
  options: [
    { id: 'a', text: 'Vanilla' },
    { id: 'b', text: 'Create' },
    { id: 'c', text: '' },
  ],
});

const multi = normalizePollAttrs({ ...single, kind: 'multiple', maxChoices: 2, options: [
  { id: 'a', text: 'A' },
  { id: 'b', text: 'B' },
  { id: 'c', text: 'C' },
] });

const schedule = normalizePollAttrs({
  pollId: 'p3',
  question: 'Wann treffen wir uns?',
  kind: 'schedule',
  allowMaybe: true,
  options: [
    { id: 'd1', text: '', date: '2026-12-10', time: '18:00' },
    { id: 'd2', text: 'Abends', date: '2026-12-11' },
  ],
});

describe('LT4 Umfragen', () => {
  it('Single Choice: genau eine Option', () => {
    expect(validatePollVote(single, { a: 'yes' })).toEqual({ ok: true, choices: { a: 'yes' } });
    expect(validatePollVote(single, { a: 'yes', b: 'yes' }).ok).toBe(false);
    expect(validatePollVote(single, {}).ok).toBe(false);
    // leere Option und unbekannte IDs zählen nicht
    expect(validatePollVote(single, { c: 'yes' }).ok).toBe(false);
    expect(validatePollVote(single, { x: 'yes' }).ok).toBe(false);
  });

  it('Mehrfachauswahl: höchstens maxChoices', () => {
    expect(validatePollVote(multi, { a: 'yes', b: 'yes' }).ok).toBe(true);
    expect(validatePollVote(multi, { a: 'yes', b: 'yes', c: 'yes' }).ok).toBe(false);
    // "no"/"maybe" werden bei normalen Umfragen verworfen
    expect(validatePollVote(multi, { a: 'yes', b: 'maybe' })).toEqual({ ok: true, choices: { a: 'yes' } });
  });

  it('Terminumfrage: Ja/Vielleicht/Nein', () => {
    expect(validatePollVote(schedule, { d1: 'yes', d2: 'maybe' }).ok).toBe(true);
    const noMaybe = { ...schedule, allowMaybe: false };
    expect(validatePollVote(noMaybe, { d1: 'maybe', d2: 'no' })).toEqual({ ok: true, choices: { d2: 'no' } });
    expect(validatePollVote(schedule, {}).ok).toBe(false);
  });

  it('zählt Stimmen und findet die beliebteste Option', () => {
    const c = countPollVotes(schedule.kind, schedule.options, [
      { d1: 'yes', d2: 'maybe' },
      { d1: 'maybe', d2: 'yes' },
      { d1: 'yes', d2: 'no' },
      { gone: 'yes' } as any,
    ]);
    expect(c.voters).toBe(3);
    expect(c.options.find((o) => o.id === 'd1')).toEqual({ id: 'd1', yes: 2, maybe: 1, no: 0 });
    expect(c.leaders).toEqual(['d1']);
  });

  it('Ende und Sichtbarkeit der Ergebnisse', () => {
    expect(isPollClosed({ closed: false, closesAt: '' })).toBe(false);
    expect(isPollClosed({ closed: false, closesAt: '2000-01-01T00:00:00Z' })).toBe(true);
    expect(isPollClosed({ closed: true, closesAt: '' })).toBe(true);
    const o = { canEdit: false, hasVoted: false, closed: false };
    expect(canSeePollResults('always', o)).toBe(true);
    expect(canSeePollResults('afterVote', o)).toBe(false);
    expect(canSeePollResults('afterVote', { ...o, hasVoted: true })).toBe(true);
    expect(canSeePollResults('afterClose', { ...o, hasVoted: true })).toBe(false);
    expect(canSeePollResults('editors', { ...o, closed: true })).toBe(false);
    expect(canSeePollResults('editors', { ...o, canEdit: true })).toBe(true);
  });

  it('HTML-Export enthält Optionen und überlebt den Rückweg', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'poll', attrs: { ...schedule, anonymous: true, groupIds: ['g1'] } }],
    };
    const html = jsonToHtml(doc as any);
    expect(html).toContain('Wann treffen wir uns?');
    expect(html).toContain('18:00');
    const back = htmlToJson(html) as any;
    const attrs = back.content[0].attrs;
    expect(attrs.pollId).toBe('p3');
    expect(attrs.kind).toBe('schedule');
    expect(attrs.anonymous).toBe(true);
    expect(attrs.groupIds).toEqual(['g1']);
    expect(attrs.options).toHaveLength(2);
  });
});
