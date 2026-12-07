// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenaufgaben mit Zufallszahlen ("mathtask"): Die Lehrkraft legt Variablen
 * (Zahlenbereich, Liste oder Formel), Bedingungen und Aufgaben mit
 * Platzhaltern an ("Berechne {a} · {b}", Lösung "a · b"). Jede Person bzw.
 * Gruppe bekommt eigene, aber stabile Zahlen: Sie entstehen aus einem
 * Startwert aus Block-ID und Speicherschlüssel (u:<Person>, g:<Gruppe>, all).
 * Darum kann der Server dieselben Zahlen nachrechnen und bewerten, ohne sie zu
 * speichern. Formeln laufen über den Parser des Funktionen-Blocks (kein eval).
 */
import { compilePlotNode, formatPlotNumber, parsePlotExpression } from '../plot/plot-math';

export type MathVarKind = 'range' | 'list' | 'formula' | 'fixed';

export type MathVar = {
  id: string;
  /** Ein Buchstabe, optional mit Index (a, b, n, a_1) */
  name: string;
  kind: MathVarKind;
  /** Zahlenbereich: von, bis, Schrittweite */
  min: number;
  max: number;
  step: number;
  /** Zahlenbereich: diese Werte auslassen (z. B. "0" oder "0; 1") */
  exclude: string;
  /** Liste: Werte, getrennt mit Semikolon ("2; 3; 5; 7") */
  list: string;
  /** Formel aus vorherigen Variablen ("a · b") bzw. fester Wert ("12") */
  formula: string;
};

export type MathQuestion = {
  id: string;
  /** Aufgabentext mit Platzhaltern: {a}, {a · b} */
  text: string;
  /** Lösung als Formel ("a · b") */
  answer: string;
  /** Einheit hinter dem Eingabefeld (cm, €, %) */
  unit: string;
  /** Runden auf so viele Nachkommastellen (null = nicht runden) */
  decimals: number | null;
  /** Erlaubte Abweichung (0 = exakt bzw. nur Rundung) */
  tolerance: number;
};

export type MathTaskSaveMode = 'person' | 'group' | 'all' | 'allEdit' | 'none';

export type MathTaskAttrsLike = {
  mathTaskId?: string | null;
  title?: string;
  prompt?: string;
  variables?: unknown;
  conditions?: unknown;
  questions?: unknown;
  rounds?: unknown;
  saveMode?: string;
  groupIds?: unknown;
  allowCheck?: boolean;
  allowSolution?: boolean;
  allowNewNumbers?: boolean;
};

export const MATHTASK_MAX_ROUNDS = 30;
export const MATHTASK_MAX_QUESTIONS = 30;
export const MATHTASK_MAX_ANSWER_LENGTH = 60;

export function createMathTaskId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw == null) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

const num = (v: unknown, def: number) => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : Number(v);
  return Number.isFinite(n) ? n : def;
};

export const VAR_NAME_RE = /^[A-Za-z](_[0-9A-Za-z])?$/;

export function defaultMathVar(name = 'a'): MathVar {
  return { id: createMathTaskId(), name, kind: 'range', min: 1, max: 10, step: 1, exclude: '', list: '', formula: '' };
}

export function defaultMathQuestion(): MathQuestion {
  return { id: createMathTaskId(), text: '', answer: '', unit: '', decimals: null, tolerance: 0 };
}

export function normalizeMathVars(raw: unknown): MathVar[] {
  const list = parseJson<any[]>(raw, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((v) => v && typeof v === 'object')
    .map((v) => ({
      id: String(v.id || createMathTaskId()),
      name: String(v.name ?? '').trim(),
      kind: (['range', 'list', 'formula', 'fixed'].includes(v.kind) ? v.kind : 'range') as MathVarKind,
      min: num(v.min, 1),
      max: num(v.max, 10),
      step: Math.abs(num(v.step, 1)) || 1,
      exclude: String(v.exclude ?? ''),
      list: String(v.list ?? ''),
      formula: String(v.formula ?? ''),
    }));
}

export function normalizeMathQuestions(raw: unknown): MathQuestion[] {
  const list = parseJson<any[]>(raw, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((q) => q && typeof q === 'object')
    .slice(0, MATHTASK_MAX_QUESTIONS)
    .map((q) => {
      const d = q.decimals === null || q.decimals === undefined || q.decimals === '' ? null : Math.round(num(q.decimals, 0));
      return {
        id: String(q.id || createMathTaskId()),
        text: String(q.text ?? ''),
        answer: String(q.answer ?? ''),
        unit: String(q.unit ?? ''),
        decimals: d === null ? null : Math.max(0, Math.min(6, d)),
        tolerance: Math.max(0, num(q.tolerance, 0)),
      };
    });
}

export function normalizeRounds(raw: unknown): number {
  return Math.max(1, Math.min(MATHTASK_MAX_ROUNDS, Math.round(num(raw, 1)) || 1));
}

export function normalizeMathSaveMode(raw: unknown): MathTaskSaveMode {
  return (['person', 'group', 'all', 'allEdit', 'none'].includes(raw as string) ? raw : 'person') as MathTaskSaveMode;
}

/** Bedingungen, eine pro Zeile ("a > b", "a ≠ b", "a + b <= 20"). */
export function mathConditions(raw: unknown): string[] {
  return String(raw ?? '')
    .split(/\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Zufall mit Startwert

/** FNV-1a: Text -> 32-Bit-Zahl */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: kleiner, schneller Zufallsgenerator mit Startwert */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stepDecimals(step: number): number {
  const s = String(step);
  if (/e-/.test(s)) return Math.min(10, Number(s.split('e-')[1]) || 0);
  const i = s.indexOf('.');
  return i < 0 ? 0 : Math.min(10, s.length - i - 1);
}

function cleanNumber(v: number, digits = 10): number {
  const r = Number(v.toFixed(digits));
  return Object.is(r, -0) ? 0 : r;
}

/** Zahlenliste aus "2; 3; 5" bzw. "2,5; 3" (Komma als Dezimalzeichen). */
export function parseNumberList(src: string): number[] {
  return String(src || '')
    .split(/[;\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => evalFormula(s, {}))
    .filter((v) => Number.isFinite(v));
}

const exprCache = new Map<string, ReturnType<typeof parsePlotExpression> | null>();

/** Formel mit Variablen auswerten (NaN bei Fehlern). */
export function evalFormula(src: string, vars: Record<string, number>): number {
  const key = src.trim();
  if (!key) return NaN;
  let node = exprCache.get(key);
  if (node === undefined) {
    try {
      node = parsePlotExpression(key, []);
    } catch {
      node = null;
    }
    if (exprCache.size > 500) exprCache.clear();
    exprCache.set(key, node);
  }
  if (!node) return NaN;
  try {
    return compilePlotNode(node, '\u0000', { vars, fns: {} })(0);
  } catch {
    return NaN;
  }
}

/** Prüft eine Formel und liefert die Fehlermeldung (null = in Ordnung). */
export function formulaError(src: string, known: string[]): string | null {
  if (!src.trim()) return 'Leer';
  try {
    const node = parsePlotExpression(src.trim(), []);
    const unknown: string[] = [];
    const walk = (n: any) => {
      if (!n) return;
      if (n.t === 'var' && n.name !== 'e' && !known.includes(n.name)) unknown.push(n.name);
      if (n.a) walk(n.a);
      if (n.b) walk(n.b);
      if (n.args) n.args.forEach(walk);
      if (n.arg) walk(n.arg);
    };
    walk(node);
    return unknown.length ? `Unbekannt: ${[...new Set(unknown)].join(', ')}` : null;
  } catch (e: any) {
    return e?.message || 'Fehler';
  }
}

const COND_RE = /(<=|>=|!=|≠|≤|≥|==|<|>|=)/;

/** Bedingung "links Vergleich rechts" auswerten. */
export function evalCondition(src: string, vars: Record<string, number>): boolean {
  const m = COND_RE.exec(src);
  if (!m) {
    // Ohne Vergleich: Ausdruck muss ungleich 0 sein
    const v = evalFormula(src, vars);
    return Number.isFinite(v) && Math.abs(v) > 1e-12;
  }
  const l = evalFormula(src.slice(0, m.index), vars);
  const r = evalFormula(src.slice(m.index + m[0].length), vars);
  if (!Number.isFinite(l) || !Number.isFinite(r)) return false;
  const eps = 1e-9 * Math.max(1, Math.abs(l), Math.abs(r));
  switch (m[0]) {
    case '<':
      return l < r - eps;
    case '>':
      return l > r + eps;
    case '<=':
    case '≤':
      return l <= r + eps;
    case '>=':
    case '≥':
      return l >= r - eps;
    case '!=':
    case '≠':
      return Math.abs(l - r) > eps;
    default:
      return Math.abs(l - r) <= eps;
  }
}

function drawVar(v: MathVar, rnd: () => number, vars: Record<string, number>): number {
  if (v.kind === 'formula' || v.kind === 'fixed') return evalFormula(v.formula, vars);
  if (v.kind === 'list') {
    const list = parseNumberList(v.list);
    if (!list.length) return NaN;
    return list[Math.floor(rnd() * list.length) % list.length];
  }
  const lo = Math.min(v.min, v.max);
  const hi = Math.max(v.min, v.max);
  const step = v.step > 0 ? v.step : 1;
  const digits = stepDecimals(step);
  const excluded = parseNumberList(v.exclude);
  const count = Math.floor((hi - lo) / step + 1e-9) + 1;
  const allowed: number[] = [];
  // Bei sehr großen Bereichen direkt ziehen (ohne Liste)
  if (count > 5000) {
    for (let i = 0; i < 50; i++) {
      const x = cleanNumber(lo + Math.floor(rnd() * count) * step, digits);
      if (!excluded.some((e) => Math.abs(e - x) < 1e-9)) return x;
    }
    return cleanNumber(lo, digits);
  }
  for (let i = 0; i < count; i++) {
    const x = cleanNumber(lo + i * step, digits);
    if (!excluded.some((e) => Math.abs(e - x) < 1e-9)) allowed.push(x);
  }
  if (!allowed.length) return NaN;
  return allowed[Math.floor(rnd() * allowed.length) % allowed.length];
}

export type MathDraw = {
  values: Record<string, number>;
  /** Bedingungen nach vielen Versuchen nicht erfüllbar */
  conditionFailed: boolean;
};

/** Zieht die Werte aller Variablen für einen Startwert. */
export function drawMathValues(vars: MathVar[], conditions: string[], seed: string): MathDraw {
  const rnd = seededRandom(hashSeed(seed));
  const usable = vars.filter((v) => VAR_NAME_RE.test(v.name));
  let values: Record<string, number> = {};
  for (let attempt = 0; attempt < 400; attempt++) {
    values = {};
    for (const v of usable) values[v.name] = drawVar(v, rnd, values);
    if (conditions.every((c) => evalCondition(c, values))) return { values, conditionFailed: false };
  }
  return { values, conditionFailed: conditions.length > 0 };
}

// ---------------------------------------------------------------------------
// Darstellung

/** Zahl in deutscher Schreibweise: Komma, Minuszeichen, höchstens `digits` Nachkommastellen. */
export function formatMathNumber(v: number, digits = 6): string {
  if (!Number.isFinite(v)) return '?';
  return formatPlotNumber(v, digits);
}

export type TextPart = { text: string; value?: number; error?: boolean };

/** Aufgabentext mit eingesetzten Zahlen ({a}, {a · b}). */
export function fillMathText(text: string, values: Record<string, number>): TextPart[] {
  const parts: TextPart[] = [];
  const re = /\{([^{}]+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    const v = evalFormula(m[1], values);
    parts.push(Number.isFinite(v) ? { text: formatMathNumber(v), value: v } : { text: `{${m[1]}}`, error: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function fillMathTextPlain(text: string, values: Record<string, number>): string {
  return fillMathText(text, values)
    .map((p) => p.text)
    .join('');
}

/** Lösung einer Aufgabe (gerundet, falls eingestellt). */
export function mathSolution(q: MathQuestion, values: Record<string, number>): number {
  const v = evalFormula(q.answer, values);
  if (!Number.isFinite(v) || q.decimals === null) return v;
  const f = Math.pow(10, q.decimals);
  return Math.round(v * f + (v >= 0 ? 1e-9 : -1e-9)) / f;
}

export function formatMathSolution(q: MathQuestion, values: Record<string, number>): string {
  const v = mathSolution(q, values);
  return formatMathNumber(v, q.decimals ?? 6) + (q.unit ? ` ${q.unit}` : '');
}

// ---------------------------------------------------------------------------
// Antworten

export type MathItem = {
  /** Schlüssel der Antwort: <FrageId>#<Runde> */
  key: string;
  question: MathQuestion;
  round: number;
  values: Record<string, number>;
  text: string;
  solution: number;
  conditionFailed: boolean;
};

export type MathTaskConfig = {
  id: string;
  variables: MathVar[];
  conditions: string[];
  questions: MathQuestion[];
  rounds: number;
};

export function mathTaskConfig(attrs: MathTaskAttrsLike): MathTaskConfig {
  return {
    id: String(attrs.mathTaskId || ''),
    variables: normalizeMathVars(attrs.variables),
    conditions: mathConditions(attrs.conditions),
    questions: normalizeMathQuestions(attrs.questions).filter((q) => q.answer.trim()),
    rounds: normalizeRounds(attrs.rounds),
  };
}

/** Gibt es überhaupt Zufall? (Sonst sehen alle dieselben, festen Aufgaben.) */
export function mathTaskHasRandom(cfg: Pick<MathTaskConfig, 'variables'>): boolean {
  return cfg.variables.some((v) => VAR_NAME_RE.test(v.name) && (v.kind === 'range' || v.kind === 'list'));
}

/**
 * Feste Aufgaben aus Text, eine pro Zeile:
 *   "12 · 7"            -> Aufgabe "12 · 7 =", Lösung wird ausgerechnet
 *   "12 · 7 = 84"       -> Lösung 84 (Kontrolle der Lehrkraft)
 *   "Wie viel …? | 7"   -> Textaufgabe mit Lösung nach dem Strich
 * Liefert Aufgaben und die Zeilen, die nicht verstanden wurden.
 */
export function parseFixedTasks(src: string): { questions: MathQuestion[]; errors: string[] } {
  const questions: MathQuestion[] = [];
  const errors: string[] = [];
  for (const raw of String(src || '').split(/\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let text: string;
    let answer: string;
    let unit = '';
    const bar = line.lastIndexOf('|');
    if (bar >= 0) {
      text = line.slice(0, bar).trim();
      answer = line.slice(bar + 1).trim();
    } else {
      const eq = line.lastIndexOf('=');
      const left = (eq >= 0 ? line.slice(0, eq) : line).trim();
      const right = eq >= 0 ? line.slice(eq + 1).trim() : '';
      text = `${left} =`;
      answer = right || left;
    }
    // Einheit hinter der Lösung ("12 cm") abtrennen
    const m = /^(.*?[0-9)])\s*([A-Za-zÄÖÜäöüß€%²³]+[²³]?)$/.exec(answer);
    if (m && !Number.isFinite(evalFormula(answer, {})) && Number.isFinite(evalFormula(m[1], {}))) {
      answer = m[1].trim();
      unit = m[2];
    }
    if (!text || !Number.isFinite(evalFormula(answer, {}))) {
      errors.push(line);
      continue;
    }
    questions.push({ id: createMathTaskId(), text, answer, unit, decimals: null, tolerance: 0 });
  }
  return { questions, errors };
}

/** Startwert-Schlüssel: gleiche Zahlen für alle, die eine Antwort teilen. */
export function mathSeedScope(mode: MathTaskSaveMode, userId: string, groupId: string | null): string {
  if (mode === 'all' || mode === 'allEdit') return 'all';
  if (mode === 'group') return `g:${groupId ?? 'local'}`;
  return `u:${userId}`;
}

/** Alle Aufgaben (Runden × Fragen) für einen Speicherschlüssel und eine Variante. */
export function mathTaskItems(cfg: MathTaskConfig, scopeKey: string, variant = 0): MathItem[] {
  const out: MathItem[] = [];
  for (let r = 0; r < cfg.rounds; r++) {
    const draw = drawMathValues(cfg.variables, cfg.conditions, `${cfg.id}|${scopeKey}|${variant}|${r}`);
    for (const q of cfg.questions) {
      out.push({
        key: `${q.id}#${r}`,
        question: q,
        round: r,
        values: draw.values,
        text: fillMathTextPlain(q.text, draw.values),
        solution: mathSolution(q, draw.values),
        conditionFailed: draw.conditionFailed,
      });
    }
  }
  return out;
}

export type MathAnswers = { variant: number; values: Record<string, string> };

/** Antworten als "FrageId#Runde=Wert", Variante als "_v=N". */
export function encodeMathAnswers(a: MathAnswers): string[] {
  const out = Object.entries(a.values)
    .filter(([, v]) => typeof v === 'string' && v.trim())
    .map(([k, v]) => `${k}=${v.slice(0, MATHTASK_MAX_ANSWER_LENGTH)}`);
  if (a.variant) out.unshift(`_v=${a.variant}`);
  return out;
}

export function decodeMathAnswers(raw: unknown): MathAnswers {
  const values: Record<string, string> = {};
  let variant = 0;
  if (Array.isArray(raw)) {
    for (const a of raw) {
      if (typeof a !== 'string') continue;
      const i = a.indexOf('=');
      if (i <= 0) continue;
      const k = a.slice(0, i);
      if (k === '_v') variant = Math.max(0, Math.round(Number(a.slice(i + 1)) || 0));
      else values[k] = a.slice(i + 1);
    }
  }
  return { variant, values };
}

export type MathAnswerCheck = { ok: boolean; value: number; error: string | null; empty: boolean };

/** Eingabe einer Zahl: "12", "−3,5", "3/4", "1 1/2" nicht. Einheit darf dahinter stehen. */
export function parseMathInput(src: string, unit = ''): { value: number; error: string | null; empty: boolean } {
  let s = String(src ?? '').trim();
  if (!s) return { value: NaN, error: null, empty: true };
  if (unit && s.toLowerCase().endsWith(unit.toLowerCase())) s = s.slice(0, s.length - unit.length).trim();
  s = s.replace(/%$/, '').trim();
  // Tausenderpunkte (1.000.000) entfernen, Komma bleibt Dezimalzeichen
  if (/^[-−]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  if (/[A-Za-zÄÖÜäöüß]/.test(s.replace(/sqrt|wurzel|pi|π/gi, ''))) return { value: NaN, error: 'Bitte nur eine Zahl eingeben', empty: false };
  const v = evalFormula(s, {});
  if (!Number.isFinite(v)) return { value: NaN, error: 'Keine gültige Zahl', empty: false };
  return { value: v, error: null, empty: false };
}

export function checkMathAnswer(item: MathItem, src: string): MathAnswerCheck {
  const p = parseMathInput(src, item.question.unit);
  if (p.empty || p.error) return { ok: false, value: p.value, error: p.error, empty: p.empty };
  const want = evalFormula(item.question.answer, item.values);
  if (!Number.isFinite(want)) return { ok: false, value: p.value, error: null, empty: false };
  const q = item.question;
  const roundTol = q.decimals === null ? 0 : 0.5 * Math.pow(10, -q.decimals);
  const eps = 1e-9 * Math.max(1, Math.abs(want));
  const ok =
    Math.abs(p.value - want) <= Math.max(q.tolerance, roundTol) + eps ||
    Math.abs(p.value - item.solution) <= q.tolerance + eps;
  return { ok, value: p.value, error: null, empty: false };
}

/** Bewertung wie bei den anderen Lernblöcken: 1 Punkt je Aufgabe. */
export function scoreMathTask(
  attrs: MathTaskAttrsLike,
  answers: unknown,
  scopeKey: string,
): { correct: number; total: number; filled: number; results: boolean[] } {
  const cfg = mathTaskConfig(attrs);
  const given = decodeMathAnswers(answers);
  const items = mathTaskItems(cfg, scopeKey, given.variant);
  let correct = 0;
  let filled = 0;
  const results = items.map((it) => {
    const src = given.values[it.key];
    if (!src || !src.trim()) return false;
    filled++;
    const ok = checkMathAnswer(it, src).ok;
    if (ok) correct++;
    return ok;
  });
  return { correct, total: items.length, filled, results };
}

/** Erreichbare Punkte. */
export function mathTaskTotal(attrs: MathTaskAttrsLike): number {
  const cfg = mathTaskConfig(attrs);
  return cfg.questions.length * cfg.rounds;
}

/** Text für Suche, Export und Word: Aufgaben mit Beispielzahlen. */
export function mathTaskToPlainText(attrs: MathTaskAttrsLike): string {
  const cfg = mathTaskConfig(attrs);
  const head = attrs.title ? `${attrs.title}: ` : 'Rechenaufgaben: ';
  const items = mathTaskItems({ ...cfg, rounds: 1 }, 'all');
  const list = items.map((it) => `${it.text || '…'} = ____${it.question.unit ? ` ${it.question.unit}` : ''}`);
  const rounds = cfg.rounds > 1 ? ` (${cfg.rounds} Durchgänge)` : '';
  return `🧮 ${head}${list.join('; ') || '–'}${rounds}`;
}

// ---------------------------------------------------------------------------
// Vorlagen für das "/"-Menü (Web und App)

const v = (name: string, patch: Partial<MathVar>): MathVar => ({
  id: createMathTaskId(),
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
const q = (text: string, answer: string, patch: Partial<MathQuestion> = {}): MathQuestion => ({
  id: createMathTaskId(),
  text,
  answer,
  unit: '',
  decimals: null,
  tolerance: 0,
  ...patch,
});

export type MathTaskPreset = 'fixed' | 'addsub' | 'times' | 'division' | 'percent' | 'pythagoras';

/** Fertige Aufgaben (neue IDs bei jedem Aufruf). */
export function mathTaskPreset(kind: MathTaskPreset): Record<string, unknown> {
  switch (kind) {
    case 'fixed':
      return {
        title: 'Rechenaufgaben',
        prompt: 'Rechne die Aufgaben und trage die Ergebnisse ein.',
        variables: [],
        conditions: '',
        questions: parseFixedTasks('125 + 378\n1000 − 456\n24 · 15\n144 : 12').questions,
        rounds: 1,
      };
    case 'addsub':
      return {
        title: 'Kopfrechnen: Plus und Minus',
        prompt: 'Rechne im Kopf und trage die Ergebnisse ein.',
        variables: [v('a', { min: 20, max: 99 }), v('b', { min: 11, max: 89 })],
        conditions: 'a > b',
        questions: [q('{a} + {b} =', 'a + b'), q('{a} − {b} =', 'a - b')],
        rounds: 4,
      };
    case 'times':
      return {
        title: 'Einmaleins',
        prompt: 'Rechne die Aufgaben aus dem kleinen Einmaleins.',
        variables: [v('a', { min: 2, max: 10 }), v('b', { min: 2, max: 10 })],
        questions: [q('{a} · {b} =', 'a · b')],
        rounds: 10,
        allowNewNumbers: true,
      };
    case 'division':
      return {
        title: 'Teilen ohne Rest',
        prompt: 'Teile. Alle Aufgaben gehen ohne Rest auf.',
        variables: [v('b', { min: 2, max: 10 }), v('c', { min: 2, max: 12 }), v('a', { kind: 'formula', formula: 'b · c' })],
        questions: [q('{a} : {b} =', 'a / b')],
        rounds: 8,
      };
    case 'percent':
      return {
        title: 'Prozentrechnung',
        prompt: 'Berechne den Prozentwert. Runde auf Cent.',
        variables: [v('G', { min: 40, max: 400, step: 10 }), v('p', { kind: 'list', list: '5; 10; 15; 20; 25; 30; 40; 50; 75' })],
        questions: [q('Wie viel sind {p} % von {G} €?', 'p / 100 · G', { unit: '€', decimals: 2 })],
        rounds: 3,
      };
    case 'pythagoras':
      return {
        title: 'Satz des Pythagoras',
        prompt: 'Berechne die Länge der Hypotenuse c. Runde auf eine Nachkommastelle.',
        variables: [v('a', { min: 3, max: 12 }), v('b', { min: 3, max: 12 })],
        questions: [
          q('Rechtwinkliges Dreieck mit a = {a} cm und b = {b} cm. Wie lang ist c?', 'sqrt(a^2 + b^2)', { unit: 'cm', decimals: 1 }),
        ],
        rounds: 3,
      };
  }
}
