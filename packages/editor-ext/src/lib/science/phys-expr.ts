// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Kleiner Formel-Parser für Physik-Formeln (kein eval): Zahlen mit Komma,
 * Variablen mit Indizes und griechischen Buchstaben (E_kin, v_0, ρ, Δt),
 * + − · × / : ^ ² ³ √, Klammern, Funktionen (sqrt, sin, cos, tan, ln, log,
 * exp, abs, asin, acos, atan), π. Mal-Zeichen zwischen Faktoren darf fehlen.
 */

export type PhysNode =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: PhysNode }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: PhysNode; b: PhysNode }
  | { t: 'fn'; name: string; a: PhysNode };

const FUNCS = new Set(['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'lg', 'exp', 'abs', 'asin', 'acos', 'atan', 'arcsin', 'arccos', 'arctan']);
const CONSTS: Record<string, number> = { 'π': Math.PI, pi: Math.PI };

type Tok = { k: 'num' | 'id' | 'op' | '(' | ')'; v: string };

const ID_START = /[A-Za-zÄÖÜäöüßα-ωΑ-ΩµΔ]/;
const ID_CHAR = /[A-Za-zÄÖÜäöüßα-ωΑ-ΩµΔ0-9_']/;

function tokenize(src: string): Tok[] {
  const s = src.replace(/²/g, '^2').replace(/³/g, '^3').replace(/[−–]/g, '-').replace(/[·×⋅∙]/g, '*').replace(/:/g, '/');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(c) || ((c === ',' || c === '.') && /[0-9]/.test(s[i + 1] ?? ''))) {
      let n = '';
      while (i < s.length && /[0-9.,]/.test(s[i])) n += s[i++];
      if (/^[eE][-+]?\d/.test(s.slice(i)) && !ID_CHAR.test(s[i + 2] ?? '')) {
        const m = s.slice(i).match(/^[eE][-+]?\d+/)!;
        n += m[0];
        i += m[0].length;
      }
      out.push({ k: 'num', v: n.replace(',', '.') });
      continue;
    }
    if (c === '√') {
      out.push({ k: 'id', v: 'sqrt' });
      i++;
      continue;
    }
    if (ID_START.test(c)) {
      let n = '';
      while (i < s.length && ID_CHAR.test(s[i])) n += s[i++];
      // Index in Klammern: v_{max}
      if (n.endsWith('_') && s[i] === '{') {
        const end = s.indexOf('}', i);
        if (end > 0) {
          n += s.slice(i + 1, end);
          i = end + 1;
        }
      }
      out.push({ k: 'id', v: n });
      continue;
    }
    if ('+-*/^'.includes(c)) {
      out.push({ k: 'op', v: c });
      i++;
      continue;
    }
    if (c === '(' || c === '[') {
      out.push({ k: '(', v: '(' });
      i++;
      continue;
    }
    if (c === ')' || c === ']') {
      out.push({ k: ')', v: ')' });
      i++;
      continue;
    }
    throw new Error(`Unerwartetes Zeichen „${c}“`);
  }
  return out;
}

export function parsePhysExpr(src: string): PhysNode {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const expr = (): PhysNode => {
    let a = term();
    while (peek()?.k === 'op' && (peek().v === '+' || peek().v === '-')) {
      const op = toks[p++].v as '+' | '-';
      a = { t: 'bin', op, a, b: term() };
    }
    return a;
  };
  const startsFactor = (t: Tok | undefined) => !!t && (t.k === 'num' || t.k === 'id' || t.k === '(');
  const term = (): PhysNode => {
    let a = unary();
    for (;;) {
      const t = peek();
      if (t?.k === 'op' && (t.v === '*' || t.v === '/')) {
        p++;
        a = { t: 'bin', op: t.v as '*' | '/', a, b: unary() };
      } else if (startsFactor(t)) {
        a = { t: 'bin', op: '*', a, b: power() };
      } else return a;
    }
  };
  const unary = (): PhysNode => {
    const t = peek();
    if (t?.k === 'op' && t.v === '-') {
      p++;
      return { t: 'neg', a: unary() };
    }
    if (t?.k === 'op' && t.v === '+') {
      p++;
      return unary();
    }
    return power();
  };
  const power = (): PhysNode => {
    const base = atom();
    if (peek()?.k === 'op' && peek().v === '^') {
      p++;
      return { t: 'bin', op: '^', a: base, b: unary() };
    }
    return base;
  };
  const atom = (): PhysNode => {
    const t = toks[p++];
    if (!t) throw new Error('Formel endet zu früh');
    if (t.k === 'num') {
      const v = Number(t.v);
      if (!Number.isFinite(v)) throw new Error(`Zahl „${t.v}“ nicht lesbar`);
      return { t: 'num', v };
    }
    if (t.k === '(') {
      const e = expr();
      if (toks[p++]?.k !== ')') throw new Error('Klammer nicht geschlossen');
      return e;
    }
    if (t.k === 'id') {
      if (FUNCS.has(t.v)) {
        if (peek()?.k === '(') {
          p++;
          const e = expr();
          if (toks[p++]?.k !== ')') throw new Error('Klammer nicht geschlossen');
          return { t: 'fn', name: t.v, a: e };
        }
        return { t: 'fn', name: t.v, a: power() };
      }
      if (t.v in CONSTS) return { t: 'num', v: CONSTS[t.v] };
      return { t: 'var', name: t.v };
    }
    throw new Error(`Unerwartetes „${t.v}“`);
  };
  if (!toks.length) throw new Error('Leere Formel');
  const e = expr();
  if (p < toks.length) throw new Error(`Unerwartetes „${toks[p].v}“`);
  return e;
}

export function evalPhys(n: PhysNode, env: Record<string, number>): number {
  switch (n.t) {
    case 'num':
      return n.v;
    case 'var': {
      const v = env[n.name];
      return v === undefined ? NaN : v;
    }
    case 'neg':
      return -evalPhys(n.a, env);
    case 'bin': {
      const a = evalPhys(n.a, env);
      const b = evalPhys(n.b, env);
      switch (n.op) {
        case '+':
          return a + b;
        case '-':
          return a - b;
        case '*':
          return a * b;
        case '/':
          return a / b;
        case '^':
          return Math.pow(a, b);
      }
      return NaN;
    }
    case 'fn': {
      const a = evalPhys(n.a, env);
      switch (n.name) {
        case 'sqrt':
          return Math.sqrt(a);
        case 'sin':
          return Math.sin(a);
        case 'cos':
          return Math.cos(a);
        case 'tan':
          return Math.tan(a);
        case 'asin':
        case 'arcsin':
          return Math.asin(a);
        case 'acos':
        case 'arccos':
          return Math.acos(a);
        case 'atan':
        case 'arctan':
          return Math.atan(a);
        case 'ln':
          return Math.log(a);
        case 'log':
        case 'lg':
          return Math.log10(a);
        case 'exp':
          return Math.exp(a);
        case 'abs':
          return Math.abs(a);
      }
      return NaN;
    }
  }
}

export function physVars(n: PhysNode, out: string[] = []): string[] {
  if (n.t === 'var' && !out.includes(n.name)) out.push(n.name);
  if (n.t === 'neg' || n.t === 'fn') physVars(n.a, out);
  if (n.t === 'bin') {
    physVars(n.a, out);
    physVars(n.b, out);
  }
  return out;
}

/**
 * Nullstelle von f in x (numerisch): Raster über viele Größenordnungen
 * (zuerst positive Werte), dann Bisektion. Liefert null, wenn nichts gefunden.
 */
export function solveNumeric(f: (x: number) => number, hint?: number): number | null {
  const candidates: number[] = [];
  const pushRange = (sign: number) => {
    for (let e = -30; e <= 30; e += 0.25) candidates.push(sign * Math.pow(10, e));
  };
  pushRange(1);
  const tryBracket = (xs: number[]): number | null => {
    let px = xs[0];
    let pf = f(px);
    if (pf === 0) return px;
    for (let i = 1; i < xs.length; i++) {
      const x = xs[i];
      const fx = f(x);
      if (fx === 0) return x;
      if (Number.isFinite(pf) && Number.isFinite(fx) && Math.sign(pf) !== Math.sign(fx)) {
        const r = bisect(f, px, x, pf);
        if (r !== null) return r;
      }
      px = x;
      pf = fx;
    }
    return null;
  };
  if (hint !== undefined && Number.isFinite(hint) && hint !== 0) {
    const local: number[] = [];
    for (let k = -40; k <= 40; k++) local.push(hint * Math.pow(10, k / 10));
    const r = tryBracket(local);
    if (r !== null) return r;
  }
  let r = tryBracket(candidates);
  if (r !== null) return r;
  const neg: number[] = [];
  for (let e = 30; e >= -30; e -= 0.25) neg.push(-Math.pow(10, e));
  neg.push(0);
  r = tryBracket(neg);
  return r;
}

function bisect(f: (x: number) => number, a: number, b: number, fa: number): number | null {
  const scale = Math.min(Math.abs(fa), Math.abs(f(b)));
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (!Number.isFinite(fm)) return null;
    if (fm === 0) return m;
    if (Math.abs(b - a) <= Math.abs(m) * 1e-14) break;
    if (Math.sign(fm) === Math.sign(fa)) {
      a = m;
      fa = fm;
    } else b = m;
  }
  const m = (a + b) / 2;
  // Polstellen (Vorzeichenwechsel ohne Nullstelle) aussortieren
  return Math.abs(f(m)) <= scale ? m : null;
}
