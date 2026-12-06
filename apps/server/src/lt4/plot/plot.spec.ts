// LT4-Fork: Tests für den Funktionen-Block (Parser, besondere Punkte, HTML-Rundreise).
import {
  compilePlot,
  DEFAULT_PLOT_SETTINGS,
  evaluatePlotValue,
  findSpecialPoints,
  parsePlotExpression,
  plotToPlainText,
  prettyPlotNode,
  splitDefinition,
  compilePlotNode,
  compilePlotAnswer,
  encodePlotAnswers,
  plotTaskItems,
  scorePlotTask,
  type PlotFunction,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

const ev = (src: string, x: number, vars: Record<string, number> = {}) =>
  compilePlotNode(parsePlotExpression(src), 'x', { vars, fns: {} })(x);

const fn = (expr: string, i = 0): PlotFunction => ({ id: `f${i}`, expr, color: '#000' });

describe('LT4 Funktionen-Block: Parser', () => {
  it('versteht Schulschreibweise', () => {
    expect(ev('2x+1', 3)).toBe(7);
    expect(ev('x^2', -3)).toBe(9);
    expect(ev('x²', 4)).toBe(16);
    expect(ev('-x^2', 3)).toBe(-9);
    expect(ev('3(x-1)^2', 2)).toBe(3);
    expect(ev('0,5x', 4)).toBe(2);
    expect(ev('1/2x', 4)).toBe(2); // (1/2)·x wie im Taschenrechner
    expect(ev('2^-x', 1)).toBe(0.5);
    expect(ev('|x-3|', 1)).toBe(2);
    expect(ev('sqrt(x)', 9)).toBe(3);
    expect(ev('√(x)', 16)).toBe(4);
    expect(ev('x^(1/3)', -8)).toBeCloseTo(-2);
    expect(ev('sin(pi/2)', 0)).toBeCloseTo(1);
    expect(ev('2sin(x)', Math.PI / 2)).toBeCloseTo(2);
    expect(ev('e^x', 1)).toBeCloseTo(Math.E);
    expect(ev('ln(e)', 0)).toBeCloseTo(1);
    expect(ev('log(100)', 0)).toBeCloseTo(2);
    expect(ev('log(2; 8)', 0)).toBeCloseTo(3);
    expect(ev('max(x, 2)', 5)).toBe(5);
    expect(ev('a(x-d)^2+e', 3, { a: 2, d: 1 })).toBeCloseTo(8 + Math.E);
    expect(ev('x·3', 2)).toBe(6);
    expect(ev('x:2', 4)).toBe(2);
  });

  it('meldet Fehler mit Position', () => {
    expect(() => parsePlotExpression('2x+')).toThrow();
    expect(() => parsePlotExpression('(x+1')).toThrow(/fehlt/);
    expect(() => parsePlotExpression('x $ 2')).toThrow(/Unbekanntes Zeichen/);
    expect(() => parsePlotExpression('sin()')).toThrow();
  });

  it('trennt Definition und Term', () => {
    expect(splitDefinition('f(x) = 2x')).toMatchObject({ name: 'f', variable: 'x', body: ' 2x' });
    expect(splitDefinition('y = x')).toMatchObject({ name: null, body: ' x' });
    expect(splitDefinition('g(t)=t^2')).toMatchObject({ name: 'g', variable: 't' });
  });

  it('schreibt Terme lesbar', () => {
    expect(prettyPlotNode(parsePlotExpression('2*x^2+3x-1'))).toBe('2x² + 3x − 1');
    expect(prettyPlotNode(parsePlotExpression('-0.5(x-2)^2+4'))).toBe('−0,5(x − 2)² + 4');
  });
});

describe('LT4 Funktionen-Block: Rechnen', () => {
  it('erkennt Parameter und Funktionsverweise', () => {
    const plot = compilePlot([fn('f(x) = a x^2 + b'), fn("g(x) = f'(x)", 1)], { a: 2, b: 1 });
    expect(plot.paramNames).toEqual(['a', 'b']);
    expect(plot.entries[0].compiled(2)).toBe(9);
    expect(plot.entries[1].compiled(3)).toBeCloseTo(12, 4);
    expect(evaluatePlotValue('f(1)', plot.scope)).toBe(3);
  });

  it('vergibt Namen und meldet Zirkelbezüge', () => {
    const plot = compilePlot([fn('x'), fn('f(x) = g(x)', 1), fn('g(x) = f(x)', 2)], {});
    expect(plot.entries[0].name).toBe('h');
    expect(plot.entries[1].error).toMatch(/Zirkelbezug/);
  });

  it('beachtet den Definitionsbereich', () => {
    const plot = compilePlot([{ ...fn('x^2'), from: '0', to: '2' }], {});
    expect(plot.entries[0].compiled(1)).toBe(1);
    expect(plot.entries[0].compiled(3)).toBeNaN();
  });

  it('findet Nullstellen, Extrema, Wendepunkte und Schnittpunkte', () => {
    const plot = compilePlot([fn('f(x) = x^2 - 4'), fn('g(x) = x^3 - 3x', 1), fn('h(x) = 2x + 1', 2)], {});
    const view = { xMin: -5, xMax: 5, yMin: -10, yMax: 10 };
    const pts = findSpecialPoints(plot, view, { ...DEFAULT_PLOT_SETTINGS, inflection: true, yIntercept: true });
    const of = (kind: string, name: string) =>
      pts.filter((p) => p.kind === kind && p.fns.includes(name)).map((p) => [p.x, p.y]);
    expect(of('root', 'f')).toEqual([[-2, 0], [2, 0]]);
    expect(of('min', 'f')).toEqual([[0, -4]]);
    expect(of('max', 'g')).toEqual([[-1, 2]]);
    expect(of('min', 'g')).toEqual([[1, -2]]);
    expect(of('inflection', 'g')).toEqual([[0, 0]]);
    expect(of('inflection', 'h')).toEqual([]);
    expect(of('root', 'h')).toEqual([[-0.5, 0]]);
    expect(of('yIntercept', 'h')).toEqual([[0, 1]]);
    // f und h schneiden sich bei x = 1 ± √6
    const fh = pts.filter((p) => p.kind === 'intersection' && p.fns.join() === 'f,h').map((p) => p.x);
    expect(fh[0]).toBeCloseTo(1 - Math.sqrt(6), 5);
    expect(fh[1]).toBeCloseTo(1 + Math.sqrt(6), 5);
  });

  it('findet doppelte Nullstellen und ignoriert Polstellen', () => {
    const plot = compilePlot([fn('(x-1)^2'), fn('1/x', 1)], {});
    const pts = findSpecialPoints(plot, { xMin: -4, xMax: 4, yMin: -5, yMax: 5 }, { ...DEFAULT_PLOT_SETTINGS, intersections: false });
    expect(pts.filter((p) => p.kind === 'root' && p.fns[0] === 'f').map((p) => p.x)).toEqual([1]);
    expect(pts.filter((p) => p.fns[0] === 'g')).toEqual([]);
  });
});

describe('LT4 Funktionen-Block: Speichern', () => {
  it('übersteht die HTML-Rundreise mit lesbarer Zeile', () => {
    const attrs = {
      plotId: 'p1',
      title: 'Parabeln',
      functions: [fn('f(x) = a(x-1)^2')],
      params: [{ name: 'a', value: 2, min: -5, max: 5, step: 0.5 }],
      points: [{ id: 'P', x: '1', y: 'f(1)', label: 'S' }],
      view: { xMin: -3, xMax: 3, yMin: -2, yMax: 8 },
      settings: { ...DEFAULT_PLOT_SETTINGS, table: true },
    };
    expect(plotToPlainText(attrs)).toBe('📈 Parabeln: f(x) = a(x − 1)² (a = 2)');
    const html = jsonToHtml({ type: 'doc', content: [{ type: 'plot', attrs }] });
    expect(html).toContain('Parabeln: f(x) = a(x − 1)²');
    const back = htmlToJson(html) as any;
    expect(back.content[0].attrs).toMatchObject(attrs);
  });
});

describe('LT4 Funktionen-Block: Aufgabenmodus', () => {
  const attrs = {
    functions: [
      { ...fn('f(x) = 2x + 1'), task: true },
      { ...fn('g(x) = a(x-1)^2', 1), task: true },
      fn('h(x) = x', 2),
    ],
    params: [{ name: 'a', value: 0.5, min: -5, max: 5, step: 0.5 }],
    view: { xMin: -5, xMax: 5, yMin: -5, yMax: 5 },
    task: { saveMode: 'person' },
  };

  it('erkennt gleichwertige Terme', () => {
    const r = scorePlotTask(attrs, encodePlotAnswers({ f0: '1 + x·2', f1: 'g(x) = 0,5x² - x + 0,5' }));
    expect(r).toEqual({ correct: 2, total: 2, filled: 2, results: [true, true] });
  });

  it('wertet falsche, leere und unerlaubte Antworten', () => {
    expect(scorePlotTask(attrs, encodePlotAnswers({ f0: '2x', f1: '' }))).toMatchObject({ correct: 0, filled: 1 });
    expect(scorePlotTask(attrs, ['f0=f(x)'])).toMatchObject({ correct: 0 });
    expect(compilePlotAnswer('a x').error).toMatch(/Unbekannt/);
    expect(scorePlotTask({ ...attrs, task: { tolerance: 0.1 } }, ['f0=2.01x+1'])).toMatchObject({ correct: 1 });
  });

  it('verrät gesuchte Terme nicht im Text', () => {
    expect(plotToPlainText(attrs)).toBe('📈 Funktionen: f(x) = ?; g(x) = ?; h(x) = x (a = 0,5)');
    expect(plotTaskItems(attrs).map((i) => i.name)).toEqual(['f', 'g']);
  });
});
