// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { clozeGaps, clozeWordBank } from '@docmost/editor-ext';
import {
  canStillSave,
  examStatus,
  participantPhase,
  personalEnd,
  sanitizeExamSettings,
} from './exam-rules';
import { maskClozeText, sanitizeExamContent } from './exam-sanitize';

const t = (min: number) => new Date(Date.UTC(2026, 11, 8, 8, min));

describe('exam rules', () => {
  const exam = { startsAt: t(0), endsAt: t(45), endedAt: null, releasedAt: null };

  it('derives the overall status', () => {
    expect(examStatus({ ...exam, startsAt: null, endsAt: null }, t(1))).toBe('draft');
    expect(examStatus(exam, t(-5))).toBe('scheduled');
    expect(examStatus(exam, t(10))).toBe('running');
    expect(examStatus(exam, t(45))).toBe('ended');
    expect(examStatus({ ...exam, endedAt: t(20) }, t(21))).toBe('ended');
    expect(examStatus({ ...exam, releasedAt: t(50) }, t(60))).toBe('released');
  });

  it('adds extra time per person, but not past an early end', () => {
    expect(personalEnd(exam, { extraMinutes: 10 })).toEqual(t(55));
    expect(personalEnd({ ...exam, endedAt: t(30) }, { extraMinutes: 10 })).toEqual(t(30));
  });

  it('computes the participant phase', () => {
    expect(participantPhase(exam, null, t(-1))).toBe('waiting');
    expect(participantPhase(exam, null, t(5))).toBe('active');
    expect(participantPhase(exam, { submittedAt: t(5) }, t(6))).toBe('done');
    expect(participantPhase(exam, null, t(46))).toBe('done');
    expect(participantPhase(exam, { extraMinutes: 5 }, t(46))).toBe('active');
  });

  it('accepts saves shortly after the time is up', () => {
    const after = new Date(t(45).getTime() + 5_000);
    const late = new Date(t(45).getTime() + 60_000);
    expect(canStillSave(exam, null, after)).toBe(true);
    expect(canStillSave(exam, null, late)).toBe(false);
    expect(canStillSave(exam, { submittedAt: t(10), submitKind: 'manual' }, t(10))).toBe(false);
    expect(canStillSave(exam, { submittedAt: t(45), submitKind: 'time' }, after)).toBe(true);
  });

  it('sanitizes settings', () => {
    expect(sanitizeExamSettings({ durationMin: '30', lockScope: 'space' })).toMatchObject({
      durationMin: 30,
      lockScope: 'space',
      includeWriters: false,
    });
    expect(sanitizeExamSettings({ durationMin: -1, lockScope: 'x' })).toMatchObject({
      durationMin: 45,
      lockScope: 'workspace',
    });
  });
});

describe('exam content sanitizing', () => {
  it('removes cloze answers but keeps the word bank', () => {
    const text = 'Der [Strom|Stromfluss] fließt durch den [Leiter]. Ein [Strom] ist \\[x\\].';
    const masked = maskClozeText(text, { keepWords: true }, () => 0.3);
    expect(clozeGaps(masked)).toHaveLength(3);
    expect(masked).not.toContain('Stromfluss');
    const bank = (t: string) => clozeWordBank(t, 'Isolator', 'id').sort();
    expect(bank(masked)).toEqual(bank(text));
    expect(masked).toContain('\\[x\\]');
  });

  it('removes chemistry solutions', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'chemeq',
          attrs: {
            equations: [
              { id: 'a', text: '2 H2 + O2 -> 2 H2O', task: true, label: '' },
              { id: 'b', text: '2 Na + Cl2 -> 2 NaCl', task: false, label: '' },
            ],
            allowCheck: true,
            allowSolution: true,
          },
        },
        { type: 'molecule', attrs: { task: 'name', name: 'Ethanol', acceptedNames: 'Ethylalkohol', smiles: 'CCO' } },
      ],
    };
    const out = sanitizeExamContent(doc);
    const eq = out.content[0].attrs;
    expect(eq.equations[0].text).toBe('H2 + O2 → H2O');
    expect(eq.equations[1].text).toBe('2 Na + Cl2 -> 2 NaCl');
    expect(eq.allowSolution).toBe(false);
    const mol = out.content[1].attrs;
    expect(mol.name).toBe('');
    expect(mol.acceptedNames).toBe('');
    expect(mol.smiles).toBe('CCO');
  });

  it('uses placeholders without word bank', () => {
    const masked = maskClozeText('A [eins] B [zwei]', { keepWords: false });
    expect(masked).toBe('A […] B […]');
  });

  it('strips solutions from task blocks', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'quiz',
          attrs: {
            allowCheck: true,
            allowSolution: true,
            questions: [{ id: 'q', text: '?', options: [{ id: 'a', text: 'A', correct: true }], explanation: 'weil' }],
          },
        },
        {
          type: 'matching',
          attrs: { kind: 'pairs', items: [{ id: 'i', text: 'x', targetId: 't' }], allowCheck: true },
        },
        { type: 'freetext', attrs: { sampleSolution: 'Muster' } },
        { type: 'codeRun', attrs: { task: { instruction: 'x', expectedOutput: '42' } } },
        { type: 'paragraph', content: [{ type: 'text', text: 'hallo' }] },
      ],
    };
    const out = sanitizeExamContent(doc);
    expect(out.content[0].attrs.questions[0].options[0].correct).toBe(false);
    expect(out.content[0].attrs.questions[0].explanation).toBe('');
    expect(out.content[0].attrs.allowSolution).toBe(false);
    expect(out.content[1].attrs.items[0].targetId).toBeNull();
    expect(out.content[2].attrs.sampleSolution).toBe('');
    expect(out.content[3].attrs.task.expectedOutput).toBe('');
    expect(out.content[4]).toEqual(doc.content[4]);
    // Original unverändert
    expect(doc.content[0].attrs.questions[0].options[0].correct).toBe(true);
  });
});
