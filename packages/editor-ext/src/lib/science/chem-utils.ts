// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Chemie-Rechenkern: Summenformeln lesen (Klammern, Hydrate, Ladungen,
 * Aggregatzustände), Reaktionsgleichungen zerlegen, Atombilanz prüfen,
 * automatisch ausgleichen (Nullraum mit exakten Brüchen), molare Massen und
 * Summenformeln aus SMILES (für den Molekül-Block). Läuft in Browser, App
 * und Server (Bewertung).
 */
import { ELEMENT_BY_SYMBOL } from './elements';

export type AtomCounts = Record<string, number>;

/** Abschnitt für die Darstellung: normaler Text, tiefgestellt, hochgestellt */
export type FormulaSegment = { kind: 'text' | 'sub' | 'sup'; text: string };

export interface ParsedFormula {
  atoms: AtomCounts;
  charge: number;
  isElectron: boolean;
  segments: FormulaSegment[];
  error: string | null;
}

const SUB_DIGITS: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
const SUP_CHARS: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁺': '+', '⁻': '-' };

/** Unicode-Tief-/Hochzahlen in normale Schreibweise ("H₂O" → "H2O", "Fe³⁺" → "Fe^3+"). */
export function normalizeChemInput(raw: string): string {
  let s = String(raw ?? '')
    .replace(/[−–]/g, '-')
    .replace(/[₀-₉]/g, (c) => SUB_DIGITS[c] ?? c);
  s = s.replace(/[⁰-⁹⁺⁻¹²³]+/g, (m) => '^' + m.split('').map((c) => SUP_CHARS[c] ?? c).join(''));
  return s;
}

function addAtoms(target: AtomCounts, src: AtomCounts, factor: number) {
  for (const [k, v] of Object.entries(src)) target[k] = (target[k] ?? 0) + v * factor;
}

/** Ladung aus "2+", "+", "3-", "+2", "--" */
function parseChargeText(t: string): number | null {
  const s = t.replace(/[{}^\s]/g, '');
  if (!s) return null;
  let m = s.match(/^(\d*)([+-])$/);
  if (m) return (m[1] ? Number(m[1]) : 1) * (m[2] === '+' ? 1 : -1);
  m = s.match(/^([+-])(\d+)$/);
  if (m) return Number(m[2]) * (m[1] === '+' ? 1 : -1);
  if (/^\++$/.test(s)) return s.length;
  if (/^-+$/.test(s)) return -s.length;
  return null;
}

/**
 * Summenformel lesen, z. B. "Ca(OH)2", "CuSO4·5H2O", "SO4^2-", "Fe3+", "NH4+", "e-".
 * Ohne Koeffizient und Aggregatzustand.
 */
export function parseFormula(raw: string): ParsedFormula {
  const s0 = normalizeChemInput(raw).trim();
  const fail = (error: string): ParsedFormula => ({
    atoms: {},
    charge: 0,
    isElectron: false,
    segments: [{ kind: 'text', text: s0 }],
    error,
  });
  if (!s0) return fail('Leere Formel');

  // Elektron
  if (/^e(\^?-|\^?\{-\})?$/.test(s0)) {
    return { atoms: {}, charge: -1, isElectron: true, segments: [{ kind: 'text', text: 'e' }, { kind: 'sup', text: '−' }], error: null };
  }

  // Ladung abtrennen
  let body = s0;
  let charge = 0;
  let chargeText = '';
  let m = body.match(/\^\{?([0-9]*[+-]+|[+-][0-9]+)\}?$/) || body.match(/\{([0-9]*[+-]+|[+-][0-9]+)\}$/);
  if (m) {
    charge = parseChargeText(m[1]) ?? 0;
    chargeText = m[1];
    body = body.slice(0, body.length - m[0].length);
  } else if ((m = body.match(/(\d*)([+-]+)$/))) {
    // "Fe3+" (einatomig: Ziffern = Ladung), "NH4+", "SO42-" (letzte Ziffer = Ladung)
    const digits = m[1];
    const signs = m[2];
    const before = body.slice(0, body.length - m[0].length);
    const elementCount = (before.match(/[A-Z]/g) || []).length;
    let chargeDigits = '';
    let keepDigits = digits;
    if (digits && signs.length === 1) {
      if (elementCount <= 1 && !/[()[\]]/.test(before)) {
        chargeDigits = digits;
        keepDigits = '';
      } else if (digits.length >= 2) {
        chargeDigits = digits.slice(-1);
        keepDigits = digits.slice(0, -1);
      }
    }
    charge = signs.length > 1 ? signs.length * (signs[0] === '+' ? 1 : -1) : (chargeDigits ? Number(chargeDigits) : 1) * (signs === '+' ? 1 : -1);
    chargeText = signs.length > 1 ? signs : `${chargeDigits}${signs}`;
    body = before + keepDigits;
  }
  if (!body) return fail('Leere Formel');

  const segments: FormulaSegment[] = [];
  const pushSeg = (kind: FormulaSegment['kind'], text: string) => {
    const last = segments[segments.length - 1];
    if (last && last.kind === kind) last.text += text;
    else segments.push({ kind, text });
  };

  const atoms: AtomCounts = {};
  const parts = body.split(/\s*[·•*.∙⋅]\s*/);
  try {
    parts.forEach((part, pi) => {
      if (pi > 0) pushSeg('text', '·');
      let i = 0;
      // Hydrat-Vorfaktor ("5H2O")
      let factor = 1;
      const fm = part.match(/^(\d+)/);
      if (fm) {
        factor = Number(fm[1]);
        pushSeg('text', fm[1]);
        i = fm[1].length;
      }
      const readNumber = (): number | null => {
        let n = '';
        while (i < part.length && /\d/.test(part[i])) n += part[i++];
        return n ? Number(n) : null;
      };
      const parseGroup = (close: string | null): AtomCounts => {
        const counts: AtomCounts = {};
        while (i < part.length) {
          const c = part[i];
          if (close && c === close) {
            i++;
            return counts;
          }
          if (c === '(' || c === '[' || c === '{') {
            const closing = c === '(' ? ')' : c === '[' ? ']' : '}';
            pushSeg('text', c);
            i++;
            const inner = parseGroup(closing);
            pushSeg('text', closing);
            const n = readNumber();
            if (n !== null) pushSeg('sub', String(n));
            addAtoms(counts, inner, n ?? 1);
            continue;
          }
          if (/[A-Z]/.test(c)) {
            let sym = c;
            if (i + 1 < part.length && /[a-z]/.test(part[i + 1]) && ELEMENT_BY_SYMBOL[c + part[i + 1]]) {
              sym = c + part[i + 1];
            } else if (i + 1 < part.length && /[a-z]/.test(part[i + 1]) && !ELEMENT_BY_SYMBOL[c]) {
              throw new Error(`Unbekanntes Element „${c + part[i + 1]}“`);
            }
            if (!ELEMENT_BY_SYMBOL[sym]) throw new Error(`Unbekanntes Element „${sym}“`);
            i += sym.length;
            pushSeg('text', sym);
            const n = readNumber();
            if (n !== null) pushSeg('sub', String(n));
            counts[sym] = (counts[sym] ?? 0) + (n ?? 1);
            continue;
          }
          if (/\s/.test(c)) {
            i++;
            continue;
          }
          throw new Error(`Unerwartetes Zeichen „${c}“`);
        }
        if (close) throw new Error('Klammer nicht geschlossen');
        return counts;
      };
      const counts = parseGroup(null);
      if (!Object.keys(counts).length) throw new Error('Keine Elemente gefunden');
      addAtoms(atoms, counts, factor);
    });
  } catch (e: any) {
    return fail(e?.message || 'Formel nicht lesbar');
  }
  if (charge) {
    const abs = Math.abs(charge);
    pushSeg('sup', `${abs > 1 || /\d/.test(chargeText) ? abs : ''}${charge > 0 ? '+' : '−'}`);
  }
  return { atoms, charge, isElectron: false, segments, error: null };
}

// ---------------------------------------------------------------------------
// Reaktionsgleichungen
// ---------------------------------------------------------------------------

export type ChemState = 's' | 'l' | 'g' | 'aq' | null;

export interface ChemSpecies {
  /** Koeffizient wie eingegeben ("" = keiner, also 1) */
  coefText: string;
  coef: number;
  formulaText: string;
  state: string | null;
  /** ↑ (Gas entweicht) bzw. ↓ (Niederschlag) */
  mark: '↑' | '↓' | null;
  formula: ParsedFormula;
}

export type ChemArrow = '→' | '⇌' | '⇄';

export interface ChemEquation {
  left: ChemSpecies[];
  right: ChemSpecies[];
  arrow: ChemArrow;
  /** Text über dem Pfeil (z. B. Katalysator) */
  arrowLabel: string;
  error: string | null;
}

const ARROW_RE = /\s*(<=>|<->|⇌|⇄|↔|-->|->|→|⟶|=)\s*/;

function parseCoef(t: string): number {
  if (!t) return 1;
  if (t.includes('/')) {
    const [a, b] = t.split('/').map(Number);
    return b ? a / b : NaN;
  }
  return Number(t.replace(',', '.'));
}

function splitSide(side: string): string[] {
  const s = side.trim();
  if (!s) return [];
  // "+" mit Leerzeichen trennt immer; ohne Leerzeichen nur zwischen
  // erkennbaren Stoffen ("2H2+O2")
  return s
    .split(/\s+\+\s+|(?<=[a-z0-9)\]])\+(?=[A-Z0-9(\[])/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function parseSpecies(raw: string): ChemSpecies {
  let s = normalizeChemInput(raw).trim();
  let mark: ChemSpecies['mark'] = null;
  const mm = s.match(/\s*([↑↓])$/);
  if (mm) {
    mark = mm[1] as '↑' | '↓';
    s = s.slice(0, s.length - mm[0].length).trim();
  }
  let state: string | null = null;
  const sm = s.match(/\s*\((s|l|g|aq|fl|f|sol)\)$/i);
  if (sm) {
    const v = sm[1].toLowerCase();
    state = v === 'fl' ? 'l' : v === 'f' ? 's' : v;
    s = s.slice(0, s.length - sm[0].length).trim();
  }
  const cm = s.match(/^(\d+\/\d+|\d+(?:[.,]\d+)?)\s*(?=[A-Z(\[{e])/);
  let coefText = '';
  if (cm) {
    coefText = cm[1];
    s = s.slice(cm[0].length);
  }
  return { coefText, coef: parseCoef(coefText), formulaText: s.trim(), state, mark, formula: parseFormula(s) };
}

export function parseEquation(raw: string): ChemEquation {
  const text = normalizeChemInput(String(raw ?? '')).trim();
  // Pfeil mit Beschriftung: "->[Pt]" oder "-[Pt]->"
  let arrowLabel = '';
  let src = text.replace(/(->|→|⇌|<=>)\s*\[([^\]]*)\]/, (_m, a, l) => {
    arrowLabel = String(l).trim();
    return a;
  });
  const m = src.match(ARROW_RE);
  if (!m || m.index === undefined) {
    return { left: splitSide(src).map(parseSpecies), right: [], arrow: '→', arrowLabel, error: 'Kein Reaktionspfeil (->) gefunden' };
  }
  const a = m[1];
  const arrow: ChemArrow = ['<=>', '⇌', '↔', '<->'].includes(a) ? '⇌' : a === '⇄' ? '⇄' : '→';
  const left = splitSide(src.slice(0, m.index)).map(parseSpecies);
  const right = splitSide(src.slice(m.index + m[0].length)).map(parseSpecies);
  let error: string | null = null;
  if (!left.length || !right.length) error = 'Auf beiden Seiten des Pfeils muss etwas stehen';
  const bad = [...left, ...right].find((sp) => sp.formula.error);
  if (bad) error = `${bad.formulaText || '?'}: ${bad.formula.error}`;
  const badCoef = [...left, ...right].find((sp) => !(sp.coef > 0));
  if (!error && badCoef) error = `Ungültiger Koeffizient „${badCoef.coefText}“`;
  return { left, right, arrow, arrowLabel, error };
}

export interface BalanceReport {
  balanced: boolean;
  /** Elemente mit Anzahl links/rechts (Reihenfolge des Auftretens) */
  rows: { symbol: string; left: number; right: number }[];
  chargeLeft: number;
  chargeRight: number;
}

/** Atom- und Ladungsbilanz mit den gegebenen (oder eigenen) Koeffizienten. */
export function balanceReport(eq: ChemEquation, coefs?: number[]): BalanceReport {
  const all = [...eq.left, ...eq.right];
  const c = (i: number) => (coefs ? coefs[i] : all[i].coef);
  const order: string[] = [];
  const left: AtomCounts = {};
  const right: AtomCounts = {};
  let chargeLeft = 0;
  let chargeRight = 0;
  all.forEach((sp, i) => {
    const target = i < eq.left.length ? left : right;
    for (const [sym, n] of Object.entries(sp.formula.atoms)) {
      if (!order.includes(sym)) order.push(sym);
      target[sym] = (target[sym] ?? 0) + n * c(i);
    }
    if (i < eq.left.length) chargeLeft += sp.formula.charge * c(i);
    else chargeRight += sp.formula.charge * c(i);
  });
  const rows = order.map((symbol) => ({ symbol, left: round6(left[symbol] ?? 0), right: round6(right[symbol] ?? 0) }));
  chargeLeft = round6(chargeLeft);
  chargeRight = round6(chargeRight);
  const balanced = !eq.error && rows.every((r) => r.left === r.right) && chargeLeft === chargeRight;
  return { balanced, rows, chargeLeft, chargeRight };
}

const round6 = (x: number) => Math.round(x * 1e6) / 1e6;

// --- exakte Brüche mit BigInt -------------------------------------------------

type Frac = [bigint, bigint];
const babs = (a: bigint) => (a < 0n ? -a : a);
function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
function fnorm([n, d]: Frac): Frac {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = bgcd(n, d) || 1n;
  return [n / g, d / g];
}
const fsub = (a: Frac, b: Frac): Frac => fnorm([a[0] * b[1] - b[0] * a[1], a[1] * b[1]]);
const fmul = (a: Frac, b: Frac): Frac => fnorm([a[0] * b[0], a[1] * b[1]]);
const fdiv = (a: Frac, b: Frac): Frac => fnorm([a[0] * b[1], a[1] * b[0]]);

export interface BalanceResult {
  coefs: number[] | null;
  /** 'impossible' = nicht ausgleichbar, 'ambiguous' = mehrere unabhängige Lösungen */
  problem: 'impossible' | 'ambiguous' | 'invalid' | null;
}

/** Kleinste ganzzahlige Koeffizienten, die die Gleichung ausgleichen. */
export function balanceEquation(eq: ChemEquation): BalanceResult {
  if (eq.error) return { coefs: null, problem: 'invalid' };
  const all = [...eq.left, ...eq.right];
  const n = all.length;
  const symbols = [...new Set(all.flatMap((s) => Object.keys(s.formula.atoms)))];
  const rows: Frac[][] = symbols.map((sym) =>
    all.map((s, i) => [BigInt(Math.round((s.formula.atoms[sym] ?? 0) * (i < eq.left.length ? 1 : -1))), 1n] as Frac),
  );
  if (all.some((s) => s.formula.charge)) {
    rows.push(all.map((s, i) => [BigInt(s.formula.charge * (i < eq.left.length ? 1 : -1)), 1n] as Frac));
  }
  // reduzierte Stufenform
  const pivots: number[] = [];
  let r = 0;
  for (let col = 0; col < n && r < rows.length; col++) {
    let p = r;
    while (p < rows.length && rows[p][col][0] === 0n) p++;
    if (p === rows.length) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    const pv = rows[r][col];
    rows[r] = rows[r].map((x) => fdiv(x, pv));
    for (let k = 0; k < rows.length; k++) {
      if (k === r || rows[k][col][0] === 0n) continue;
      const f = rows[k][col];
      rows[k] = rows[k].map((x, j) => fsub(x, fmul(f, rows[r][j])));
    }
    pivots.push(col);
    r++;
  }
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !pivots.includes(i));
  if (free.length === 0) return { coefs: null, problem: 'impossible' };
  if (free.length > 1) return { coefs: null, problem: 'ambiguous' };
  const f = free[0];
  const vec: Frac[] = Array.from({ length: n }, () => [0n, 1n] as Frac);
  vec[f] = [1n, 1n];
  pivots.forEach((col, i) => {
    vec[col] = fnorm([-rows[i][f][0], rows[i][f][1]]);
  });
  // auf ganze Zahlen bringen
  let lcm = 1n;
  for (const [, d] of vec) lcm = (lcm * d) / (bgcd(lcm, d) || 1n);
  let ints = vec.map(([num, d]) => (num * lcm) / d);
  let g = 0n;
  for (const x of ints) g = bgcd(g, x);
  if (g) ints = ints.map((x) => x / g);
  if (ints.every((x) => x <= 0n)) ints = ints.map((x) => -x);
  if (ints.some((x) => x <= 0n)) return { coefs: null, problem: 'impossible' };
  return { coefs: ints.map((x) => Number(x)), problem: null };
}

/** Gleichung mit neuen Koeffizienten als Text ("1" wird weggelassen). */
export function formatEquation(eq: ChemEquation, coefs?: (number | string | null)[]): string {
  const all = [...eq.left, ...eq.right];
  const sp = (s: ChemSpecies, i: number) => {
    const c = coefs ? coefs[i] : s.coefText;
    const cs = c === null || c === undefined || c === '' || c === 1 || c === '1' ? '' : `${c} `;
    return `${cs}${s.formulaText}${s.state ? `(${s.state})` : ''}${s.mark ? ` ${s.mark}` : ''}`;
  };
  const arrow = eq.arrow === '⇌' ? '⇌' : eq.arrow === '⇄' ? '⇄' : '→';
  const label = eq.arrowLabel ? `[${eq.arrowLabel}]` : '';
  const left = eq.left.map((s, i) => sp(s, i)).join(' + ');
  const right = eq.right.map((s, i) => sp(s, i + eq.left.length)).join(' + ');
  return `${left} ${arrow}${label} ${right}`;
  void all;
}

/** Molare Masse in g/mol (null bei Fehler; Elektron = 0). */
export function molarMass(atoms: AtomCounts): number | null {
  let m = 0;
  for (const [sym, n] of Object.entries(atoms)) {
    const el = ELEMENT_BY_SYMBOL[sym];
    if (!el) return null;
    m += el.mass * n;
  }
  return m;
}

/** Summenformel nach Hill (C, H, dann alphabetisch). */
export function hillFormula(atoms: AtomCounts): string {
  const keys = Object.keys(atoms).filter((k) => atoms[k] > 0);
  const hasC = keys.includes('C');
  const sorted = keys.sort((a, b) => {
    if (hasC) {
      const rank = (x: string) => (x === 'C' ? 0 : x === 'H' ? 1 : 2);
      const d = rank(a) - rank(b);
      if (d) return d;
    }
    return a.localeCompare(b);
  });
  return sorted.map((k) => `${k}${atoms[k] === 1 ? '' : atoms[k]}`).join('');
}

export function sameAtoms(a: AtomCounts, b: AtomCounts): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if ((a[k] ?? 0) !== (b[k] ?? 0)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Aufgaben: Koeffizienten eintragen
// ---------------------------------------------------------------------------

export interface CoefCheck {
  /** alle Felder leer */
  empty: boolean;
  /** Felder mit ungültiger Eingabe */
  invalid: boolean[];
  balanced: boolean;
  /** kleinste ganze Zahlen (ggT = 1) */
  minimal: boolean;
  ok: boolean;
}

/** Eingegebene Koeffizienten prüfen (leer = 1). */
export function checkCoefficients(eq: ChemEquation, values: string[], requireMinimal: boolean): CoefCheck {
  const all = [...eq.left, ...eq.right];
  const empty = values.every((v) => !String(v ?? '').trim());
  const invalid: boolean[] = [];
  const nums = all.map((_, i) => {
    const v = String(values[i] ?? '').trim();
    if (!v) {
      invalid[i] = false;
      return 1;
    }
    const ok = /^\d+$/.test(v) && Number(v) > 0;
    invalid[i] = !ok;
    return ok ? Number(v) : NaN;
  });
  if (empty || eq.error || nums.some((x) => !Number.isFinite(x))) {
    return { empty, invalid, balanced: false, minimal: false, ok: false };
  }
  const balanced = balanceReport(eq, nums).balanced;
  let g = 0;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  for (const x of nums) g = gcd(g, x);
  const minimal = g === 1;
  return { empty, invalid, balanced, minimal, ok: balanced && (minimal || !requireMinimal) };
}

// ---------------------------------------------------------------------------
// SMILES → Summenformel (organische Teilmenge, Klammeratome, Ringe, aromatisch)
// ---------------------------------------------------------------------------

const ORGANIC_VALENCE: Record<string, number[]> = {
  B: [3],
  C: [4],
  N: [3, 5],
  O: [2],
  P: [3, 5],
  S: [2, 4, 6],
  F: [1],
  Cl: [1],
  Br: [1],
  I: [1],
};

export interface SmilesInfo {
  atoms: AtomCounts;
  charge: number;
  error: string | null;
  /** SMILES mit allen Wasserstoffatomen als Klammeratome ("[CH3][CH2][OH]") */
  explicit: string;
}

export function smilesFormula(smiles: string): SmilesInfo {
  const s = String(smiles ?? '').trim();
  if (!s) return { atoms: {}, charge: 0, error: 'Leer', explicit: '' };
  type A = { sym: string; aromatic: boolean; implicit: boolean; h: number; bonds: number; aroBonds: number; start: number; end: number };
  const atoms: A[] = [];
  let charge = 0;
  const stack: number[] = [];
  let prev = -1;
  let pendingBond: string | null = null;
  const rings = new Map<string, { atom: number; bond: string | null }>();
  const bondOrder = (b: string | null, a: number, c: number): [number, boolean] => {
    if (b === '=') return [2, false];
    if (b === '#') return [3, false];
    if (b === '$') return [4, false];
    if (b === ':') return [1, true];
    if (b === null && atoms[a].aromatic && atoms[c].aromatic) return [1, true];
    return [1, false];
  };
  const connect = (a: number, c: number, b: string | null) => {
    const [o, aro] = bondOrder(b, a, c);
    atoms[a].bonds += o;
    atoms[c].bonds += o;
    if (aro) {
      atoms[a].aroBonds++;
      atoms[c].aroBonds++;
    }
  };
  const addAtom = (a: A) => {
    atoms.push(a);
    const idx = atoms.length - 1;
    if (prev >= 0 && pendingBond !== '.') connect(prev, idx, pendingBond);
    pendingBond = null;
    prev = idx;
  };
  try {
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '(') {
        stack.push(prev);
        i++;
        continue;
      }
      if (c === ')') {
        if (!stack.length) throw new Error('Klammer ohne Anfang');
        prev = stack.pop()!;
        i++;
        continue;
      }
      if ('-=#$:/\\.'.includes(c)) {
        pendingBond = c === '/' || c === '\\' ? null : c;
        i++;
        continue;
      }
      if (/\d/.test(c) || c === '%') {
        let label = c;
        if (c === '%') {
          label = s.slice(i + 1, i + 3);
          i += 3;
        } else i++;
        if (prev < 0) throw new Error('Ringnummer ohne Atom');
        const open = rings.get(label);
        if (open) {
          connect(open.atom, prev, pendingBond ?? open.bond);
          rings.delete(label);
        } else rings.set(label, { atom: prev, bond: pendingBond });
        pendingBond = null;
        continue;
      }
      if (c === '[') {
        const end = s.indexOf(']', i);
        if (end < 0) throw new Error('Eckige Klammer nicht geschlossen');
        const inner = s.slice(i + 1, end);
        const m = inner.match(/^(\d+)?([A-Z][a-z]?|[a-z][a-z]?|\*)(@{1,2}(?:TH\d|AL\d|SP\d|TB\d+|OH\d+)?)?(H\d*)?([+-]+\d*|[+-]\d+)?(:\d+)?$/);
        if (!m) throw new Error(`Atom [${inner}] nicht lesbar`);
        let sym = m[2];
        const aromatic = /^[a-z]/.test(sym);
        if (aromatic) sym = sym[0].toUpperCase() + sym.slice(1);
        if (sym !== '*' && !ELEMENT_BY_SYMBOL[sym]) throw new Error(`Unbekanntes Element „${sym}“`);
        const h = m[4] ? (m[4].length > 1 ? Number(m[4].slice(1)) : 1) : 0;
        if (m[5]) {
          const ch = m[5];
          const sign = ch[0] === '+' ? 1 : -1;
          const rest = ch.slice(1);
          charge += /^\d+$/.test(rest) ? sign * Number(rest) : sign * ch.length;
        }
        addAtom({ sym, aromatic, implicit: false, h, bonds: 0, aroBonds: 0, start: i, end: end + 1 });
        i = end + 1;
        continue;
      }
      // organische Teilmenge
      const two = s.slice(i, i + 2);
      const start = i;
      let sym: string;
      let aromatic = false;
      if (two === 'Cl' || two === 'Br') {
        sym = two;
        i += 2;
      } else if ('BCNOPSFI'.includes(c)) {
        sym = c;
        i++;
      } else if ('bcnops'.includes(c)) {
        sym = c.toUpperCase();
        aromatic = true;
        i++;
      } else if (c === '*') {
        sym = '*';
        i++;
      } else {
        throw new Error(`Unerwartetes Zeichen „${c}“`);
      }
      addAtom({ sym, aromatic, implicit: true, h: 0, bonds: 0, aroBonds: 0, start, end: i });
    }
    if (stack.length) throw new Error('Klammer nicht geschlossen');
    if (rings.size) throw new Error('Ring nicht geschlossen');
  } catch (e: any) {
    return { atoms: {}, charge: 0, error: e?.message || 'SMILES nicht lesbar', explicit: s };
  }
  const counts: AtomCounts = {};
  let explicit = '';
  let pos = 0;
  for (const a of atoms) {
    if (a.sym === '*') continue;
    let h = a.h;
    if (a.implicit) {
      const vals = ORGANIC_VALENCE[a.sym] ?? [0];
      const used = a.bonds + (a.aromatic ? 1 : 0);
      const v = vals.find((x) => x >= used) ?? vals[vals.length - 1];
      h = Math.max(0, v - used);
      const sym = a.aromatic ? a.sym.toLowerCase() : a.sym;
      explicit += s.slice(pos, a.start) + (h ? `[${sym}H${h > 1 ? h : ''}]` : `[${sym}]`);
      pos = a.end;
    }
    counts[a.sym] = (counts[a.sym] ?? 0) + 1;
    if (h) counts.H = (counts.H ?? 0) + h;
  }
  explicit += s.slice(pos);
  return { atoms: counts, charge, error: null, explicit };
}

/** Darstellung einer Summenformel ("C6H12O6") mit Tiefzahlen. */
export function formulaSegments(formula: string): FormulaSegment[] {
  return parseFormula(formula).segments;
}
