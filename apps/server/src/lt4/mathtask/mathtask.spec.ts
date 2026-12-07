// LT4-Fork: Tests für die Rechenaufgaben mit Zufallszahlen.
import {
  checkMathAnswer,
  decodeMathAnswers,
  drawMathValues,
  encodeMathAnswers,
  evalCondition,
  fillMathTextPlain,
  mathTaskConfig,
  mathTaskItems,
  mathTaskPreset,
  mathTaskToPlainText,
  mathTaskTotal,
  mathTaskHasRandom,
  parseFixedTasks,
  parseMathInput,
  scoreMathTask,
  type MathVar,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

const v = (name: string, patch: Partial<MathVar> = {}): MathVar => ({
  id: name,
  name,
  kind: 'range',
  min: 1,
  max: 10,
  step: 1,
  exclude: '',
  list: '',
  formula: '',
  ...patch,
});

const attrs = (extra: Record<string, unknown> = {}) => ({
  mathTaskId: 'blk1',
  variables: [v('a', { min: 10, max: 99 }), v('b', { min: 10, max: 99 })],
  conditions: 'a > b',
  questions: [
    { id: 'q1', text: '{a} + {b} =', answer: 'a + b', unit: '', decimals: null, tolerance: 0 },
    { id: 'q2', text: '{a} − {b} =', answer: 'a - b', unit: '', decimals: null, tolerance: 0 },
  ],
  rounds: 3,
  ...extra,
});

describe('LT4 Rechenaufgaben: Zufallszahlen', () => {
  it('liefert pro Schlüssel stabile, pro Person verschiedene Zahlen', () => {
    const cfg = mathTaskConfig(attrs());
    const a1 = mathTaskItems(cfg, 'u:anna');
    const a2 = mathTaskItems(cfg, 'u:anna');
    const b = mathTaskItems(cfg, 'u:ben');
    expect(a1.map((i) => i.values)).toEqual(a2.map((i) => i.values));
    expect(a1.map((i) => i.text)).not.toEqual(b.map((i) => i.text));
    expect(a1).toHaveLength(6);
  });

  it('hält Bedingungen, Bereiche, Ausnahmen und Schritte ein', () => {
    for (let i = 0; i < 200; i++) {
      const d = drawMathValues(
        [v('a', { min: 0, max: 5, exclude: '0; 3' }), v('b', { min: 0.5, max: 2, step: 0.5 })],
        ['a > b'],
        `s${i}`,
      );
      expect(d.conditionFailed).toBe(false);
      expect([1, 2, 4, 5]).toContain(d.values.a);
      expect([0.5, 1, 1.5, 2]).toContain(d.values.b);
      expect(d.values.a).toBeGreaterThan(d.values.b);
    }
  });

  it('kennt Listen und Formeln (Teilen ohne Rest)', () => {
    const cfg = mathTaskConfig({ mathTaskId: 'x', ...(mathTaskPreset('division') as any) });
    for (const it of mathTaskItems(cfg, 'u:test')) {
      expect(Number.isInteger(it.solution)).toBe(true);
      expect(it.values.a).toBe(it.values.b * it.values.c);
    }
    const d = drawMathValues([v('p', { kind: 'list', list: '5; 10; 2,5' })], [], 'z');
    expect([5, 10, 2.5]).toContain(d.values.p);
  });

  it('meldet unerfüllbare Bedingungen', () => {
    const d = drawMathValues([v('a', { min: 1, max: 3 })], ['a > 5'], 'q');
    expect(d.conditionFailed).toBe(true);
  });

  it('wertet Bedingungen aus', () => {
    expect(evalCondition('a ≠ b', { a: 1, b: 2 })).toBe(true);
    expect(evalCondition('a + b <= 10', { a: 4, b: 6 })).toBe(true);
    expect(evalCondition('a >= b', { a: 1, b: 2 })).toBe(false);
  });

  it('setzt Zahlen und Rechnungen in den Text ein', () => {
    expect(fillMathTextPlain('{a} · {b} = {a*b}?', { a: 3, b: 2.5 })).toBe('3 · 2,5 = 7,5?');
  });
});

describe('LT4 Rechenaufgaben: Prüfen und Bewerten', () => {
  it('versteht Komma, Brüche, Minus, Tausenderpunkte und Einheiten', () => {
    expect(parseMathInput('3,5').value).toBe(3.5);
    expect(parseMathInput('−4').value).toBe(-4);
    expect(parseMathInput('3/4').value).toBe(0.75);
    expect(parseMathInput('1.000.000').value).toBe(1000000);
    expect(parseMathInput('12 cm', 'cm').value).toBe(12);
    expect(parseMathInput('abc').error).toBeTruthy();
    expect(parseMathInput('  ').empty).toBe(true);
  });

  it('berücksichtigt Rundung und Toleranz', () => {
    const cfg = mathTaskConfig({
      mathTaskId: 'p',
      variables: [v('a', { min: 3, max: 3 }), v('b', { min: 4, max: 5, exclude: '4' })],
      questions: [{ id: 'q', text: '', answer: 'sqrt(a^2+b^2)', unit: 'cm', decimals: 1, tolerance: 0 }],
    });
    const [it] = mathTaskItems(cfg, 'u:x');
    // √34 = 5,830…
    expect(it.solution).toBe(5.8);
    expect(checkMathAnswer(it, '5,8').ok).toBe(true);
    expect(checkMathAnswer(it, '5,83').ok).toBe(true);
    expect(checkMathAnswer(it, '5,9').ok).toBe(false);
    expect(checkMathAnswer(it, '5,8 cm').ok).toBe(true);
  });

  it('zählt Punkte mit den Zahlen des Speicherschlüssels', () => {
    const a = attrs();
    const cfg = mathTaskConfig(a);
    const items = mathTaskItems(cfg, 'u:anna');
    const values: Record<string, string> = {};
    items.forEach((it, i) => (values[it.key] = i === 0 ? '0' : String(it.solution).replace('.', ',')));
    const enc = encodeMathAnswers({ variant: 0, values });
    expect(scoreMathTask(a, enc, 'u:anna')).toMatchObject({ correct: 5, total: 6, filled: 6 });
    // Andere Person hat andere Zahlen -> dieselben Antworten passen nicht
    expect(scoreMathTask(a, enc, 'u:ben').correct).toBeLessThan(5);
    expect(mathTaskTotal(a)).toBe(6);
  });

  it('speichert die Variante für neue Zahlen', () => {
    const enc = encodeMathAnswers({ variant: 2, values: { 'q1#0': '12' } });
    expect(enc).toEqual(['_v=2', 'q1#0=12']);
    expect(decodeMathAnswers(enc)).toEqual({ variant: 2, values: { 'q1#0': '12' } });
    const a = attrs();
    const v0 = mathTaskItems(mathTaskConfig(a), 'u:anna', 0).map((i) => i.text);
    const v2 = mathTaskItems(mathTaskConfig(a), 'u:anna', 2).map((i) => i.text);
    expect(v0).not.toEqual(v2);
  });
});

describe('LT4 Rechenaufgaben: feste Aufgaben', () => {
  it('liest feste Aufgaben aus Text', () => {
    const { questions, errors } = parseFixedTasks('24 · 15\n12 · 7 = 84\nWie viele Beine haben 3 Hunde? | 12\n3,5 + 1,2 = 4,7 kg\nQuatsch | abc\n\n');
    expect(errors).toEqual(['Quatsch | abc']);
    expect(questions.map((q) => [q.text, q.answer, q.unit])).toEqual([
      ['24 · 15 =', '24 · 15', ''],
      ['12 · 7 =', '84', ''],
      ['Wie viele Beine haben 3 Hunde?', '12', ''],
      ['3,5 + 1,2 =', '4,7', 'kg'],
    ]);
  });

  it('gibt allen dieselben Aufgaben und bewertet sie', () => {
    const a = { mathTaskId: 'f', ...(mathTaskPreset('fixed') as any) };
    const cfg = mathTaskConfig(a);
    expect(mathTaskHasRandom(cfg)).toBe(false);
    const anna = mathTaskItems(cfg, 'u:anna');
    expect(anna.map((i) => i.text)).toEqual(mathTaskItems(cfg, 'u:ben').map((i) => i.text));
    expect(anna[2].solution).toBe(360);
    const enc = encodeMathAnswers({ variant: 0, values: { [anna[2].key]: '360' } });
    expect(scoreMathTask(a, enc, 'u:ben')).toMatchObject({ correct: 1, filled: 1, total: 4 });
  });

  it('kennt feste Werte für Buchstaben', () => {
    const d = drawMathValues([v('a', { kind: 'fixed', formula: '12' }), v('b', { min: 2, max: 3 })], [], 's');
    expect(d.values.a).toBe(12);
    expect(mathTaskHasRandom({ variables: [v('a', { kind: 'fixed', formula: '12' })] })).toBe(false);
  });
});

describe('LT4 Rechenaufgaben: Knoten', () => {
  it('übersteht HTML-Rundreise und liefert Text', () => {
    const doc = {
      type: 'doc',
      content: [{ type: 'mathtask', attrs: { ...attrs(), title: 'Test', saveMode: 'group', groupIds: ['g1'], allowNewNumbers: true } }],
    };
    const back = htmlToJson(jsonToHtml(doc as any)) as any;
    const node = back.content[0];
    expect(node.type).toBe('mathtask');
    expect(node.attrs.mathTaskId).toBe('blk1');
    expect(node.attrs.rounds).toBe(3);
    expect(node.attrs.saveMode).toBe('group');
    expect(node.attrs.groupIds).toEqual(['g1']);
    expect(node.attrs.allowNewNumbers).toBe(true);
    expect(node.attrs.questions[1].answer).toBe('a - b');
    expect(mathTaskToPlainText(node.attrs)).toContain('Test:');
  });
});
