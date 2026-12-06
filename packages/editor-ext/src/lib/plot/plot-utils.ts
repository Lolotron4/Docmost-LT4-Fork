// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Datenmodell und Rechnungen des Funktionen-Blocks ("plot"): Funktionen
 * übersetzen, Parameter erkennen, Graphen abtasten und besondere Punkte
 * (Nullstellen, Extrema, Wendepunkte, Schnittpunkte) numerisch suchen.
 * Wird von Editor, Server (Export/Suche) und der LT4-Docs-App genutzt.
 */
import {
  collectFunctionRefs,
  collectVariables,
  compilePlotNode,
  derivative,
  evaluateConstant,
  formatPlotNumber,
  parsePlotExpression,
  PlotParseError,
  prettyPlotNode,
  splitDefinition,
  type CompiledFn,
  type PlotNode,
  type PlotScope,
} from './plot-math';

export type PlotFunction = {
  id: string;
  /** Eingabe wie "f(x) = 2x + 1", "y = x^2" oder nur "x^2" */
  expr: string;
  color: string;
  hidden?: boolean;
  /** Optionaler Definitionsbereich (Terme, leer = unbegrenzt) */
  from?: string;
  to?: string;
  /** Gestrichelt zeichnen */
  dashed?: boolean;
  /** Aufgabenmodus: Term ist gesucht (Lesende sehen nur den Graphen) */
  task?: boolean;
};

export type PlotParam = { name: string; value: number; min: number; max: number; step: number };

export type PlotPoint = { id: string; x: string; y: string; label: string; color?: string };

export type PlotView = { xMin: number; xMax: number; yMin: number; yMax: number };

export type PlotSettings = {
  grid: boolean;
  xLabel: string;
  yLabel: string;
  roots: boolean;
  extrema: boolean;
  inflection: boolean;
  intersections: boolean;
  yIntercept: boolean;
  /** Wertetabelle anzeigen */
  table: boolean;
  tableFrom: number;
  tableTo: number;
  tableStep: number;
  /** Höhe der Zeichenfläche in Pixel */
  height: number;
  /** Lesende dürfen Regler und Ausschnitt für sich verändern */
  explore: boolean;
  /** Gleiche Einheit auf beiden Achsen (Kreise bleiben rund) */
  equalAxes: boolean;
};

export const PLOT_COLORS = ['#1c7ed6', '#e03131', '#2f9e44', '#f08c00', '#9c36b5', '#0c8599', '#c2255c', '#5c940d'];

export const DEFAULT_PLOT_VIEW: PlotView = { xMin: -10, xMax: 10, yMin: -7, yMax: 7 };

export const DEFAULT_PLOT_SETTINGS: PlotSettings = {
  grid: true,
  xLabel: 'x',
  yLabel: 'y',
  roots: true,
  extrema: true,
  inflection: false,
  intersections: true,
  yIntercept: false,
  table: false,
  tableFrom: -3,
  tableTo: 3,
  tableStep: 1,
  height: 420,
  explore: true,
  equalAxes: false,
};

const AUTO_NAMES = ['f', 'g', 'h', 'k', 'p', 'q', 'r', 's', 'u', 'v', 'w', 'l'];
/** Buchstaben, die nie als Parameter gelten. */
const RESERVED = new Set(['x', 'y', 'e']);

export function createPlotId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function normalizeSettings(raw: any): PlotSettings {
  const s = { ...DEFAULT_PLOT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  s.height = Math.min(900, Math.max(200, Number(s.height) || DEFAULT_PLOT_SETTINGS.height));
  s.tableStep = Math.abs(Number(s.tableStep)) || 1;
  s.tableFrom = Number.isFinite(Number(s.tableFrom)) ? Number(s.tableFrom) : -3;
  s.tableTo = Number.isFinite(Number(s.tableTo)) ? Number(s.tableTo) : 3;
  return s;
}

export function normalizeView(raw: any): PlotView {
  const v = { ...DEFAULT_PLOT_VIEW, ...(raw && typeof raw === 'object' ? raw : {}) };
  for (const k of ['xMin', 'xMax', 'yMin', 'yMax'] as const) {
    v[k] = Number(v[k]);
    if (!Number.isFinite(v[k])) v[k] = DEFAULT_PLOT_VIEW[k];
  }
  if (v.xMax - v.xMin < 1e-9) v.xMax = v.xMin + 1;
  if (v.yMax - v.yMin < 1e-9) v.yMax = v.yMin + 1;
  return v;
}

export type PlotEntry = {
  fn: PlotFunction;
  /** Funktionsname (eingegeben oder automatisch vergeben) */
  name: string;
  variable: string;
  node: PlotNode | null;
  error: string | null;
  /** Fehlerposition im Eingabetext */
  errorPos: number | null;
  /** Lesbare Darstellung "f(x) = 2x + 1" */
  pretty: string;
  compiled: CompiledFn;
  /** Gesetzter Definitionsbereich */
  domain: [number, number];
};

export type CompiledPlot = {
  entries: PlotEntry[];
  /** Erkannte Parameter in Reihenfolge des Auftretens */
  paramNames: string[];
  scope: PlotScope;
};

const nan: CompiledFn = () => NaN;

/**
 * Übersetzt alle Funktionen. Parameterwerte kommen aus `values`; geänderte
 * Werte wirken sofort, weil der Scope per Referenz gelesen wird.
 */
export function compilePlot(functions: PlotFunction[], values: Record<string, number>, points: PlotPoint[] = []): CompiledPlot {
  const scope: PlotScope = { vars: { ...values }, fns: {} };
  const used = new Set<string>();
  const defs = functions.map((fn) => {
    const d = splitDefinition(fn.expr || '');
    if (d.name) used.add(d.name);
    return d;
  });
  // Namen vergeben: zuerst die eingegebenen, dann f, g, h, ...
  const names = defs.map((d) => {
    if (d.name) return d.name;
    const n = AUTO_NAMES.find((a) => !used.has(a)) ?? `f_${used.size}`;
    used.add(n);
    return n;
  });
  const fnNames = new Set(names);

  const entries: PlotEntry[] = functions.map((fn, i) => {
    const d = defs[i];
    const name = names[i];
    let node: PlotNode | null = null;
    let error: string | null = null;
    let errorPos: number | null = null;
    if (!d.body.trim()) {
      error = 'Leerer Term';
    } else {
      try {
        node = parsePlotExpression(d.body, fnNames);
      } catch (e: any) {
        error = e?.message || 'Fehler';
        errorPos = e instanceof PlotParseError ? e.pos + d.bodyOffset : null;
      }
    }
    return {
      fn,
      name,
      variable: d.variable,
      node,
      error,
      errorPos,
      pretty: node ? `${name}(${d.variable}) = ${prettyPlotNode(node)}` : (fn.expr || '').trim(),
      compiled: nan,
      domain: [-Infinity, Infinity] as [number, number],
    };
  });

  // Zirkelbezüge (f(x) = g(x), g(x) = f(x)) erkennen
  const refs = new Map<string, Set<string>>();
  entries.forEach((e) => refs.set(e.name, e.node ? collectFunctionRefs(e.node) : new Set()));
  const cyclic = new Set<string>();
  const visit = (n: string, stack: string[]) => {
    if (stack.includes(n)) {
      stack.slice(stack.indexOf(n)).forEach((s) => cyclic.add(s));
      return;
    }
    refs.get(n)?.forEach((m) => visit(m, [...stack, n]));
  };
  entries.forEach((e) => visit(e.name, []));

  // Parameter: alle freien Buchstaben außer Funktionsvariablen und Namen
  const params: string[] = [];
  const addVars = (node: PlotNode | null, variable: string) => {
    if (!node) return;
    collectVariables(node).forEach((v) => {
      if (v === variable || RESERVED.has(v) || fnNames.has(v) || params.includes(v)) return;
      params.push(v);
    });
  };
  entries.forEach((e) => addVars(e.node, e.variable));
  const extra = (src: string | undefined) => {
    if (!src || !src.trim()) return;
    try {
      addVars(parsePlotExpression(src, fnNames), '\u0000');
    } catch {
      /* Fehler zeigt die Oberfläche */
    }
  };
  points.forEach((p) => {
    extra(p.x);
    extra(p.y);
  });
  functions.forEach((f) => {
    extra(f.from);
    extra(f.to);
  });

  for (const e of entries) {
    if (!e.node) continue;
    if (cyclic.has(e.name)) {
      e.error = 'Zirkelbezug: Die Funktion verweist auf sich selbst';
      continue;
    }
    const raw = compilePlotNode(e.node, e.variable, scope);
    const from = boundValue(e.fn.from, scope, -Infinity);
    const to = boundValue(e.fn.to, scope, Infinity);
    e.domain = [from, to];
    const fn = e.fn;
    e.compiled = (x: number) => {
      const lo = boundValue(fn.from, scope, -Infinity);
      const hi = boundValue(fn.to, scope, Infinity);
      if (x < lo - 1e-12 || x > hi + 1e-12) return NaN;
      return raw(x);
    };
    scope.fns[e.name] = raw;
  }

  return { entries, paramNames: params, scope };
}

const boundCache = new Map<string, PlotNode | null>();
function boundValue(src: string | undefined, scope: PlotScope, def: number): number {
  if (!src || !src.trim()) return def;
  let node = boundCache.get(src);
  if (node === undefined) {
    try {
      node = parsePlotExpression(src, Object.keys(scope.fns));
    } catch {
      node = null;
    }
    if (boundCache.size > 500) boundCache.clear();
    boundCache.set(src, node);
  }
  if (!node) return def;
  const v = compilePlotNode(node, '\u0000', scope)(0);
  return Number.isFinite(v) ? v : def;
}

/** Punkt-Koordinate auswerten (z. B. "2", "f(2)", "a"). */
export function evaluatePlotValue(src: string, scope: PlotScope): number {
  if (!src || !src.trim()) return NaN;
  try {
    return evaluateConstant(src, scope);
  } catch {
    return NaN;
  }
}

export function defaultParam(name: string): PlotParam {
  return { name, value: 1, min: -5, max: 5, step: 0.1 };
}

/** Parameterliste an die erkannten Namen anpassen (vorhandene Werte behalten). */
export function syncParams(existing: PlotParam[], names: string[]): PlotParam[] {
  return names.map((n) => existing.find((p) => p.name === n) ?? defaultParam(n));
}

export function paramValues(params: PlotParam[]): Record<string, number> {
  const out: Record<string, number> = {};
  params.forEach((p) => (out[p.name] = Number(p.value) || 0));
  return out;
}

// ---------------------------------------------------------------------------
// Abtasten und Zeichnen

/**
 * Tastet eine Funktion ab und liefert Linienstücke. Polstellen (1/x, tan x)
 * und Lücken werden aufgetrennt, damit keine senkrechten Striche entstehen.
 */
export function samplePlot(f: CompiledFn, view: PlotView, samples: number): Array<Array<[number, number]>> {
  const segs: Array<Array<[number, number]>> = [];
  let cur: Array<[number, number]> = [];
  const yr = view.yMax - view.yMin;
  const lo = view.yMin - yr * 4;
  const hi = view.yMax + yr * 4;
  const n = Math.max(20, Math.min(4000, Math.round(samples)));
  const dx = (view.xMax - view.xMin) / n;
  let prev: number | null = null;
  const flush = () => {
    if (cur.length > 1) segs.push(cur);
    cur = [];
  };
  for (let i = 0; i <= n; i++) {
    const x = view.xMin + i * dx;
    const y = f(x);
    if (!Number.isFinite(y)) {
      flush();
      prev = null;
      continue;
    }
    if (prev !== null) {
      const jump = Math.abs(y - prev);
      // Großer Sprung mit Vorzeichenwechsel oder weit außerhalb: Polstelle
      if (jump > yr * 3 && ((y > view.yMax && prev < view.yMin) || (y < view.yMin && prev > view.yMax) || jump > yr * 50)) {
        flush();
      }
    }
    cur.push([x, Math.max(lo, Math.min(hi, y))]);
    prev = y;
  }
  flush();
  return segs;
}

/** Schöne Schrittweite (1, 2, 5 · 10^k) für Gitter und Achsen. */
export function niceStep(range: number, pixels: number, targetPx = 70): number {
  const raw = (range / Math.max(1, pixels)) * targetPx;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export function plotTicks(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  const start = Math.ceil(min / step) * step;
  for (let v = start, i = 0; v <= max + step * 1e-9 && i < 500; v += step, i++) {
    out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Besondere Punkte

export type SpecialKind = 'root' | 'max' | 'min' | 'inflection' | 'intersection' | 'yIntercept';

export type SpecialPoint = { kind: SpecialKind; x: number; y: number; fns: string[]; color: string };

const SPECIAL_LABEL: Record<SpecialKind, string> = {
  root: 'Nullstelle',
  max: 'Hochpunkt',
  min: 'Tiefpunkt',
  inflection: 'Wendepunkt',
  intersection: 'Schnittpunkt',
  yIntercept: 'y-Achsenabschnitt',
};

const SPECIAL_PLURAL: Record<SpecialKind, string> = {
  root: 'Nullstellen',
  max: 'Hochpunkte',
  min: 'Tiefpunkte',
  inflection: 'Wendepunkte',
  intersection: 'Schnittpunkte',
  yIntercept: 'y-Achsenabschnitt',
};

export function specialPointLabel(kind: SpecialKind, plural = false): string {
  return (plural ? SPECIAL_PLURAL : SPECIAL_LABEL)[kind];
}

function bisect(f: CompiledFn, a: number, b: number): number {
  let fa = f(a);
  for (let i = 0; i < 80; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (fm === 0) return m;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return (a + b) / 2;
}

/** Minimum von f in [a, b] (Goldener Schnitt). */
function goldenMin(f: CompiledFn, a: number, b: number): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < 80; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

function sampleValues(f: CompiledFn, a: number, b: number, n: number) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    xs.push(x);
    ys.push(f(x));
  }
  return { xs, ys };
}

/** Nullstellen von f in [a, b] inkl. Berührstellen (x² bei 0). */
export function findRoots(f: CompiledFn, a: number, b: number, n = 800, yScale = 1): number[] {
  const { xs, ys } = sampleValues(f, a, b, n);
  const out: number[] = [];
  const tol = Math.max(1e-9, yScale * 1e-7);
  for (let i = 0; i < n; i++) {
    const y0 = ys[i];
    const y1 = ys[i + 1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    if (y0 === 0) {
      out.push(xs[i]);
      continue;
    }
    if (Math.sign(y0) !== Math.sign(y1) && y1 !== 0) {
      const r = bisect(f, xs[i], xs[i + 1]);
      // Polstelle (1/x) liefert Vorzeichenwechsel ohne Nullstelle
      if (Math.abs(f(r)) <= Math.max(tol * 100, (Math.abs(y0) + Math.abs(y1)) * 1e-6)) out.push(r);
    }
  }
  // Berührstellen: lokales Minimum von |f| nahe 0 ohne Vorzeichenwechsel
  const abs = (x: number) => Math.abs(f(x));
  for (let i = 1; i < n; i++) {
    const [ya, yb, yc] = [Math.abs(ys[i - 1]), Math.abs(ys[i]), Math.abs(ys[i + 1])];
    if (!Number.isFinite(ya) || !Number.isFinite(yb) || !Number.isFinite(yc)) continue;
    if (yb <= ya && yb <= yc && Math.sign(ys[i - 1]) === Math.sign(ys[i + 1]) && (yb < ya || yb < yc)) {
      const m = goldenMin(abs, xs[i - 1], xs[i + 1]);
      if (abs(m) < tol) out.push(m);
    }
  }
  return dedupe(out.sort((p, q) => p - q), (b - a) * 1e-6);
}

function dedupe(xs: number[], eps: number): number[] {
  const out: number[] = [];
  for (const x of xs) if (!out.length || Math.abs(x - out[out.length - 1]) > eps) out.push(x);
  return out;
}

/** Hoch- und Tiefpunkte im Inneren von [a, b]. */
export function findExtrema(f: CompiledFn, a: number, b: number, n = 800): Array<{ x: number; kind: 'max' | 'min' }> {
  const { xs, ys } = sampleValues(f, a, b, n);
  const out: Array<{ x: number; kind: 'max' | 'min' }> = [];
  const span = Math.max(...ys.filter(Number.isFinite).map(Math.abs), 1);
  const eps = span * 1e-12;
  for (let i = 1; i < n; i++) {
    const [y0, y1, y2] = [ys[i - 1], ys[i], ys[i + 1]];
    if (![y0, y1, y2].every(Number.isFinite)) continue;
    const isMax = y1 >= y0 && y1 >= y2 && (y1 - y0 > eps || y1 - y2 > eps);
    const isMin = y1 <= y0 && y1 <= y2 && (y0 - y1 > eps || y2 - y1 > eps);
    if (!isMax && !isMin) continue;
    const x = isMax ? goldenMin((t) => -f(t), xs[i - 1], xs[i + 1]) : goldenMin(f, xs[i - 1], xs[i + 1]);
    // Knick am Rand des Definitionsbereichs oder Polstelle ausschließen
    const y = f(x);
    if (!Number.isFinite(y) || !Number.isFinite(f(x - (b - a) * 1e-4)) || !Number.isFinite(f(x + (b - a) * 1e-4))) continue;
    out.push({ x, kind: isMax ? 'max' : 'min' });
  }
  const res: Array<{ x: number; kind: 'max' | 'min' }> = [];
  for (const p of out) if (!res.length || Math.abs(p.x - res[res.length - 1].x) > (b - a) * 1e-6) res.push(p);
  return res;
}

/** Wendepunkte: Vorzeichenwechsel der zweiten Ableitung. */
export function findInflections(f: CompiledFn, a: number, b: number, n = 400): number[] {
  const f2 = derivative(f, 2);
  const { xs, ys } = sampleValues(f2, a, b, n);
  const vals = ys.filter(Number.isFinite).map(Math.abs);
  if (!vals.length) return [];
  const scale = Math.max(...vals);
  // Gerade/fast konstante Krümmung: nur Rauschen
  const noise = Math.max(1e-6, scale * 1e-4);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const y0 = ys[i];
    const y1 = ys[i + 1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    if (Math.sign(y0) !== Math.sign(y1)) {
      // Beide Seiten müssen deutlich gekrümmt sein (in etwas Abstand)
      const l = f2(xs[i] - (b - a) / n);
      const r = f2(xs[i + 1] + (b - a) / n);
      if (Math.abs(l) < noise && Math.abs(r) < noise) continue;
      const x = bisect(f2, xs[i], xs[i + 1]);
      if (Number.isFinite(f(x))) out.push(x);
    }
  }
  return dedupe(out, (b - a) * 1e-5);
}

/** Alle besonderen Punkte im sichtbaren Bereich. */
export function findSpecialPoints(plot: CompiledPlot, view: PlotView, settings: PlotSettings): SpecialPoint[] {
  const out: SpecialPoint[] = [];
  const visible = plot.entries.filter((e) => !e.error && e.node && !e.fn.hidden);
  const a = view.xMin;
  const b = view.xMax;
  const yScale = view.yMax - view.yMin;
  const inView = (y: number) => Number.isFinite(y) && y >= view.yMin - yScale && y <= view.yMax + yScale;
  for (const e of visible) {
    const f = e.compiled;
    if (settings.roots) {
      findRoots(f, a, b, 800, yScale).forEach((x) => out.push({ kind: 'root', x, y: 0, fns: [e.name], color: e.fn.color }));
    }
    if (settings.extrema) {
      findExtrema(f, a, b).forEach((p) => {
        const y = f(p.x);
        if (inView(y)) out.push({ kind: p.kind, x: p.x, y, fns: [e.name], color: e.fn.color });
      });
    }
    if (settings.inflection) {
      findInflections(f, a, b).forEach((x) => {
        const y = f(x);
        if (inView(y)) out.push({ kind: 'inflection', x, y, fns: [e.name], color: e.fn.color });
      });
    }
    if (settings.yIntercept && a <= 0 && b >= 0) {
      const y = f(0);
      if (inView(y)) out.push({ kind: 'yIntercept', x: 0, y, fns: [e.name], color: e.fn.color });
    }
  }
  if (settings.intersections) {
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const f = visible[i].compiled;
        const g = visible[j].compiled;
        const d = (x: number) => f(x) - g(x);
        findRoots(d, a, b, 800, yScale).forEach((x) => {
          const y = f(x);
          if (inView(y)) out.push({ kind: 'intersection', x, y, fns: [visible[i].name, visible[j].name], color: '#495057' });
        });
      }
    }
  }
  return out.map((p) => ({ ...p, x: clean(p.x), y: clean(p.y) }));
}

/** Rechenrauschen glätten: 1.9999999997 -> 2 */
function clean(v: number): number {
  const r = Math.round(v * 1e6) / 1e6;
  return Math.abs(r - v) < 1e-7 ? (Object.is(r, -0) ? 0 : r) : v;
}

// ---------------------------------------------------------------------------
// Wertetabelle und Text

export function plotTableXs(s: PlotSettings): number[] {
  const step = Math.abs(s.tableStep) || 1;
  const from = Math.min(s.tableFrom, s.tableTo);
  const to = Math.max(s.tableFrom, s.tableTo);
  const xs: number[] = [];
  for (let i = 0, x = from; x <= to + step * 1e-9 && i < 201; i++, x = from + i * step) {
    xs.push(Number(x.toPrecision(12)));
  }
  return xs;
}

export function formatPoint(x: number, y: number, digits = 2): string {
  return `(${formatPlotNumber(x, digits)} | ${formatPlotNumber(y, digits)})`;
}

export function parseJsonAttr<T>(raw: unknown, fallback: T): T {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/** Lesbare Zusammenfassung für Export, Suche und Markdown. */
export function plotToPlainText(attrs: { title?: string; functions?: unknown; params?: unknown }): string {
  const fns = parseJsonAttr<PlotFunction[]>(attrs.functions, []);
  const params = parseJsonAttr<PlotParam[]>(attrs.params, []);
  let list: string[] = [];
  try {
    const plot = compilePlot(fns, paramValues(params));
    // Gesuchte Terme (Aufgabenmodus) nicht verraten
    list = plot.entries
      .filter((e) => !e.fn.hidden && (e.fn.expr || '').trim())
      .map((e) => (e.fn.task ? `${e.name}(${e.variable}) = ?` : e.pretty));
  } catch {
    list = fns.map((f) => f.expr).filter(Boolean);
  }
  const head = attrs.title?.trim() ? `${attrs.title.trim()}: ` : 'Funktionen: ';
  const p = params.length ? ` (${params.map((x) => `${x.name} = ${formatPlotNumber(x.value, 3)}`).join(', ')})` : '';
  return `📈 ${head}${list.join('; ') || '–'}${p}`;
}

// ---------------------------------------------------------------------------
// Aufgabenmodus: Funktionsterm zum Graphen finden

export type PlotSaveMode = 'person' | 'group' | 'all' | 'allEdit' | 'none';

export type PlotTask = {
  /** Arbeitsauftrag über dem Graphen */
  prompt: string;
  saveMode: PlotSaveMode;
  groupIds: string[];
  allowCheck: boolean;
  allowSolution: boolean;
  /** Eingegebenen Term sofort als gestrichelten Graphen zeigen */
  showGraph: boolean;
  /** Erlaubte Abweichung der Funktionswerte (0 = exakt) */
  tolerance: number;
};

export const DEFAULT_PLOT_TASK: PlotTask = {
  prompt: '',
  saveMode: 'person',
  groupIds: [],
  allowCheck: true,
  allowSolution: false,
  showGraph: true,
  tolerance: 0,
};

export const PLOT_MAX_ANSWER_LENGTH = 300;

export function normalizePlotTask(raw: any): PlotTask {
  const t = { ...DEFAULT_PLOT_TASK, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!['person', 'group', 'all', 'allEdit', 'none'].includes(t.saveMode)) t.saveMode = 'person';
  t.groupIds = Array.isArray(t.groupIds) ? t.groupIds.filter((g: unknown) => typeof g === 'string') : [];
  t.tolerance = Math.max(0, Number(t.tolerance) || 0);
  return t;
}

export type PlotTaskItem = { id: string; name: string; variable: string; solution: string; color: string };

/** Gesuchte Funktionen eines Blocks (in Reihenfolge). */
export function plotTaskItems(attrs: { functions?: unknown; params?: unknown }): PlotTaskItem[] {
  const fns = parseJsonAttr<PlotFunction[]>(attrs.functions, []);
  if (!fns.some((f) => f.task)) return [];
  const plot = compilePlot(fns, paramValues(parseJsonAttr<PlotParam[]>(attrs.params, [])));
  return plot.entries
    .filter((e) => e.fn.task && e.node)
    .map((e) => ({ id: e.fn.id, name: e.name, variable: e.variable, solution: e.pretty.replace(/^[^=]*=\s*/, ''), color: e.fn.color }));
}

/** Antworten als "FunktionsId=Term" (wie bei Auswahlfragen). */
export function encodePlotAnswers(answers: Record<string, string>): string[] {
  return Object.entries(answers)
    .filter(([, v]) => typeof v === 'string' && v.trim())
    .map(([k, v]) => `${k}=${v.slice(0, PLOT_MAX_ANSWER_LENGTH)}`);
}

export function decodePlotAnswers(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(raw)) return out;
  for (const a of raw) {
    if (typeof a !== 'string') continue;
    const i = a.indexOf('=');
    if (i > 0) out[a.slice(0, i)] = a.slice(i + 1);
  }
  return out;
}

export type PlotAnswerCheck = { ok: boolean; error: string | null; fn: CompiledFn | null };

/**
 * Übersetzt eine Antwort ("2x + 1" oder "f(x) = 2x + 1"). Verweise auf andere
 * Funktionen und Parameter sind nicht erlaubt, sonst wäre "f(x) = f(x)" richtig.
 */
export function compilePlotAnswer(src: string, variable = 'x'): { fn: CompiledFn | null; error: string | null } {
  const d = splitDefinition(src || '');
  const body = d.body.trim();
  if (!body) return { fn: null, error: null };
  try {
    const node = parsePlotExpression(body, []);
    const v = d.name ? d.variable : variable;
    const unknown = [...collectVariables(node)].filter((n) => n !== v && n !== 'e');
    if (unknown.length) return { fn: null, error: `Unbekannt: ${unknown.join(', ')}` };
    return { fn: compilePlotNode(node, v, { vars: {}, fns: {} }), error: null };
  } catch (e: any) {
    return { fn: null, error: e?.message || 'Fehler' };
  }
}

/** Vergleicht zwei Funktionen an vielen Stellen (gleichwertige Terme zählen). */
export function samePlotFunction(a: CompiledFn, b: CompiledFn, range: [number, number], tolerance = 0): boolean {
  const [lo, hi] = range[0] < range[1] ? range : [-10, 10];
  const xs: number[] = [];
  for (let i = 0; i <= 60; i++) xs.push(lo + ((hi - lo) * (i + 0.37)) / 61);
  [-3.7, -1.3, -0.4, 0.6, 1.9, 4.3, 8.1].forEach((x) => xs.push(x));
  let compared = 0;
  for (const x of xs) {
    const want = b(x);
    if (!Number.isFinite(want)) continue;
    const got = a(x);
    if (!Number.isFinite(got)) return false;
    if (Math.abs(got - want) > tolerance + 1e-6 * (1 + Math.abs(want))) return false;
    compared++;
  }
  return compared >= 5;
}

/** Bewertung wie bei den anderen Lernblöcken: 1 Punkt je gesuchter Funktion. */
export function scorePlotTask(
  attrs: { functions?: unknown; params?: unknown; view?: unknown; task?: unknown },
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  const fns = parseJsonAttr<PlotFunction[]>(attrs.functions, []);
  const task = normalizePlotTask(parseJsonAttr(attrs.task, {}));
  const view = normalizeView(parseJsonAttr(attrs.view, {}));
  const plot = compilePlot(fns, paramValues(parseJsonAttr<PlotParam[]>(attrs.params, [])));
  const given = Array.isArray(answers) ? decodePlotAnswers(answers) : (answers as Record<string, string>) || {};
  const items = plot.entries.filter((e) => e.fn.task && e.node && !e.error);
  let correct = 0;
  let filled = 0;
  const results = items.map((e) => {
    const src = given[e.fn.id];
    if (!src || !src.trim()) return false;
    filled++;
    const { fn } = compilePlotAnswer(src, e.variable);
    const lo = Math.max(view.xMin, e.domain[0]);
    const hi = Math.min(view.xMax, e.domain[1]);
    const ok = !!fn && samePlotFunction(fn, e.compiled, [lo, hi], task.tolerance);
    if (ok) correct++;
    return ok;
  });
  return { correct, total: items.length, filled, results };
}
