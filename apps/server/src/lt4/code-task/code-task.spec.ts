// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import {
  codeTaskMaxPoints,
  codeTaskScore,
  codeTaskWithLegacyAsTest,
  normalizeCodeRunTask,
  normalizeCodeTests,
} from '@docmost/editor-ext';
import { sealCodeTaskSecret, unsealCodeTaskSecret } from './code-task-seal';
import { findCodeBlock, publicResults } from './code-task.service';
import { CodeTaskGradeSource } from './code-task-grade-source';
import { sanitizeExamContent } from '../exam/exam-sanitize';

const SECRET = 'x'.repeat(40);
const WS = '0190aaaa-0000-7000-8000-000000000001';

const tests = normalizeCodeTests([
  { id: 'a', stdin: '3', expectedOutput: '9', points: 2 },
  { id: 'b', check: 'assert quadrat(-2) == 4' },
]);
const hiddenTests = normalizeCodeTests([{ id: 'h1', check: 'assert quadrat(0) == 0', points: 3 }]);

describe('Programmieraufgaben', () => {
  it('verschlüsselt versteckte Tests und bindet sie an den Workspace', () => {
    const sealed = sealCodeTaskSecret({ tests: hiddenTests, solution: 'def quadrat(x): return x*x' }, SECRET, WS);
    expect(sealed.startsWith('lt4ct1:')).toBe(true);
    expect(sealed).not.toContain('quadrat');
    const back = unsealCodeTaskSecret(sealed, SECRET, WS);
    expect(back?.tests[0].id).toBe('h1');
    expect(back?.solution).toContain('quadrat');
    expect(unsealCodeTaskSecret(sealed, SECRET, '0190aaaa-0000-7000-8000-000000000002')).toBeNull();
    expect(unsealCodeTaskSecret(sealed, 'y'.repeat(40), WS)).toBeNull();
    expect(unsealCodeTaskSecret('lt4ct1:kaputt', SECRET, WS)).toBeNull();
  });

  it('rechnet Punkte nur aus bestandenen, bekannten Tests', () => {
    const score = codeTaskScore(tests, hiddenTests, [
      { id: 'a', passed: true },
      { id: 'b', passed: false },
      { id: 'h1', passed: true, hidden: true },
      // ein sichtbarer Test mit der ID eines versteckten zählt nicht doppelt
      { id: 'h1', passed: true },
    ]);
    expect(score).toEqual({ points: 5, maxPoints: 6, passed: 2, total: 3 });
  });

  it('normalisiert Aufgaben, auch als JSON-Text und alte Aufgaben', () => {
    const task = normalizeCodeRunTask(JSON.stringify({ tests, submit: true, hidden: { sealed: 'lt4ct1:x', count: 1, points: 3 } }));
    expect(task.submit).toBe(true);
    expect(codeTaskMaxPoints(task)).toBe(6);
    expect(normalizeCodeRunTask({ hidden: { count: 5, points: 9 } }).hidden.count).toBe(0);
    const legacy = codeTaskWithLegacyAsTest(normalizeCodeRunTask({ expectedOutput: '42' }), '7');
    expect(legacy.tests).toHaveLength(1);
    expect(legacy.tests[0]).toMatchObject({ stdin: '7', expectedOutput: '42' });
    expect(legacy.expectedOutput).toBe('');
    // doppelte IDs werden eindeutig
    expect(normalizeCodeTests([{ id: 'x' }, { id: 'x' }]).map((t) => t.id)).toEqual(['x', 'x-2']);
  });

  it('findet den Block und versteckt Details versteckter Tests', () => {
    const content = {
      type: 'doc',
      content: [{ type: 'codeRun', attrs: { codeId: 'c1', title: 'Quadrat', task: { tests, submit: true } } }],
    };
    const block = findCodeBlock(content, 'c1');
    expect(block?.title).toBe('Quadrat');
    expect(block?.task.tests).toHaveLength(2);
    expect(findCodeBlock(content, 'nope')).toBeNull();
    expect(
      publicResults([
        { id: 'a', passed: false, message: 'sichtbar', output: '8' },
        { id: 'h1', passed: false, hidden: true, message: 'geheim', output: 'x' },
      ]),
    ).toEqual([
      { id: 'a', passed: false, message: 'sichtbar', output: '8' },
      { id: 'h1', passed: false, hidden: true },
    ]);
  });

  it('meldet nur Aufgaben mit Abgabe und Punkten an die Notenübersicht', () => {
    const src = new CodeTaskGradeSource({} as any, { register: () => undefined } as any);
    expect(src.blockFromNode({ type: 'codeRun', attrs: { codeId: 'c1', task: { tests } } }, 'p')).toBeNull();
    const b = src.blockFromNode({ type: 'codeRun', attrs: { codeId: 'c1', task: { tests, submit: true, saveMode: 'group' } } }, 'p');
    expect(b).toMatchObject({ blockId: 'c1', mode: 'group', maxPoints: 3 });
  });

  it('Prüfungsmodus liefert keine verschlüsselten Tests aus', () => {
    const out = sanitizeExamContent({
      type: 'doc',
      content: [{ type: 'codeRun', attrs: { task: { tests, hidden: { sealed: 'lt4ct1:abc', count: 1, points: 3, hasSolution: true } } } }],
    });
    expect(out.content[0].attrs.task.hidden.sealed).toBe('');
    expect(out.content[0].attrs.task.hidden.count).toBe(1);
    expect(out.content[0].attrs.task.tests).toHaveLength(2);
  });
});
