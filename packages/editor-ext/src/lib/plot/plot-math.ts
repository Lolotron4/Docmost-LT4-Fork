// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Kleiner, sicherer Formel-Parser für den Funktionen-Block (kein eval).
 * Versteht Schulschreibweise: 2x + 1, x², 3(x-1)^2, 0,5x (Komma als
 * Dezimalzeichen), sin, cos, tan, sqrt/wurzel, ln, log, exp, |x|, π, e,
 * Parameter (einzelne Buchstaben wie a, b, c) und Verweise auf andere
 * Funktionen des Blocks inklusive Ableitungen: f(x+1), f'(x), g''(x).
 */

export type PlotNode =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'neg'; a: PlotNode }
  | { t: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: PlotNode; b: PlotNode }
  | { t: 'call'; name: string; args: PlotNode[] }
  | { t: 'ufn'; name: string; primes: number; arg: PlotNode };

export class PlotParseError extends Error {
  constructor(message: string, public pos: number) {
    super(message);
  }
}

/** Eingebaute Funktionen (deutsche Namen als Synonyme). */
const BUILTINS: Record<string, { n: number | [number, number]; f: (...a: number[]) => number }> = {
  sin: { n: 1, f: Math.sin },
  cos: { n: 1, f: Math.cos },
  tan: { n: 1, f: Math.tan },
  asin: { n: 1, f: Math.asin },
  acos: { n: 1, f: Math.acos },
  atan: { n: 1, f: Math.atan },
  arcsin: { n: 1, f: Math.asin },
  arccos: { n: 1, f: Math.acos },
  arctan: { n: 1, f: Math.atan },
  sinh: { n: 1, f: Math.sinh },
  cosh: { n: 1, f: Math.cosh },
  tanh: { n: 1, f: Math.tanh },
  sqrt: { n: 1, f: Math.sqrt },
  wurzel: { n: 1, f: Math.sqrt },
  cbrt: { n: 1, f: Math.cbrt },
  nrt: { n: 2, f: (x, n) => nthRoot(x, n) },
  ln: { n: 1, f: Math.log },
  lg: { n: 1, f: Math.log10 },
  // log(x) = Zehnerlogarithmus, log(b; x) = Logarithmus zur Basis b
  log: { n: [1, 2], f: (a, b) => (b === undefined ? Math.log10(a) : Math.log(b) / Math.log(a)) },
  exp: { n: 1, f: Math.exp },
  abs: { n: 1, f: Math.abs },
  betrag: { n: 1, f: Math.abs },
  sgn: { n: 1, f: Math.sign },
  sign: { n: 1, f: Math.sign },
  floor: { n: 1, f: Math.floor },
  ceil: { n: 1, f: Math.ceil },
  round: { n: 1, f: Math.round },
  min: { n: [2, 2], f: Math.min },
  max: { n: [2, 2], f: Math.max },
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, 'π': Math.PI, e: Math.E };

/** Längste Namen zuerst, damit "asin" nicht als a·sin gelesen wird. */
const WORDS = [...Object.keys(BUILTINS), 'pi'].sort((a, b) => b.length - a.length);

function nthRoot(x: number, n: number) {
  if (x < 0 && Math.abs(n % 2) === 1) return -Math.pow(-x, 1 / n);
  return Math.pow(x, 1 / n);
}

type Tok =
  | { k: 'num'; v: number; p: number }
  | { k: 'id'; v: string; p: number }
  | { k: 'op'; v: string; p: number };

const SUPERSCRIPT: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-',
};

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const s = src;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    // Hochgestellte Exponenten (x², x⁻¹)
    if (SUPERSCRIPT[c] !== undefined) {
      let j = i;
      let txt = '';
      while (j < s.length && SUPERSCRIPT[s[j]] !== undefined) txt += SUPERSCRIPT[s[j++]];
      out.push({ k: 'op', v: '^', p: i });
      if (txt.startsWith('-')) {
        out.push({ k: 'op', v: '(', p: i }, { k: 'op', v: '-', p: i });
        out.push({ k: 'num', v: Number(txt.slice(1) || '1'), p: i }, { k: 'op', v: ')', p: i });
      } else {
        out.push({ k: 'num', v: Number(txt), p: i });
      }
      i = j;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(s[i + 1] ?? ''))) {
      // Dezimalpunkt oder -komma (2,5 = 2.5). Für mehrere Argumente darum
      // Semikolon oder Komma mit Leerzeichen: max(x; 2), max(1, 2).
      // Keine 1e-3-Schreibweise: 2e-3 ist hier 2·e − 3.
      let j = i;
      let txt = '';
      while (j < s.length) {
        const d = s[j];
        if (/[0-9]/.test(d)) txt += d;
        else if ((d === '.' || d === ',') && !txt.includes('.') && /[0-9]/.test(s[j + 1] ?? '')) txt += '.';
        else break;
        j++;
      }
      out.push({ k: 'num', v: Number(txt.startsWith('.') ? `0${txt}` : txt), p: i });
      i = j;
      continue;
    }
    if (/[A-Za-zÄÖÜäöüß_πα-ωΑ-Ω]/.test(c)) {
      const rest = s.slice(i).toLowerCase();
      const word = WORDS.find((w) => rest.startsWith(w));
      if (word) {
        out.push({ k: 'id', v: word, p: i });
        i += word.length;
        continue;
      }
      // Einzelner Buchstabe, optional mit Index: a_1 oder a1 nicht (wäre a·1)
      let name = c;
      if (s[i + 1] === '_' && /[0-9A-Za-z]/.test(s[i + 2] ?? '')) {
        name = s.slice(i, i + 3);
        i += 3;
      } else {
        i += 1;
      }
      out.push({ k: 'id', v: name, p: i - name.length });
      continue;
    }
    if (c === '·' || c === '×' || c === '⋅') {
      out.push({ k: 'op', v: '*', p: i++ });
      continue;
    }
    if (c === '÷' || c === ':') {
      out.push({ k: 'op', v: '/', p: i++ });
      continue;
    }
    if (c === '−' || c === '–') {
      out.push({ k: 'op', v: '-', p: i++ });
      continue;
    }
    if (c === '*' && s[i + 1] === '*') {
      out.push({ k: 'op', v: '^', p: i });
      i += 2;
      continue;
    }
    if (c === '√') {
      out.push({ k: 'id', v: 'sqrt', p: i++ });
      continue;
    }
    if ('+-*/^()[]|,;\''.includes(c) || c === '’' || c === '′') {
      const v = c === '[' ? '(' : c === ']' ? ')' : c === '’' || c === '′' ? "'" : c;
      out.push({ k: 'op', v, p: i++ });
      continue;
    }
    throw new PlotParseError(`Unbekanntes Zeichen „${c}“`, i);
  }
  return out;
}

class Parser {
  private i = 0;
  private absDepth = 0;
  constructor(private toks: Tok[], private fnNames: Set<string>, private srcLen: number) {}

  parse(): PlotNode {
    if (!this.toks.length) throw new PlotParseError('Leerer Term', 0);
    const n = this.sum();
    if (this.i < this.toks.length) {
      const t = this.toks[this.i];
      throw new PlotParseError(`Unerwartet: „${t.v}“`, t.p);
    }
    return n;
  }

  private peek() {
    return this.toks[this.i];
  }
  private isOp(v: string) {
    const t = this.peek();
    return !!t && t.k === 'op' && t.v === v;
  }
  private expect(v: string) {
    const t = this.peek();
    if (!t || t.k !== 'op' || t.v !== v) {
      throw new PlotParseError(`„${v}“ fehlt`, t ? t.p : this.srcLen);
    }
    this.i++;
  }

  private sum(): PlotNode {
    let a = this.product();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.toks[this.i++].v as '+' | '-';
      a = { t: 'bin', op, a, b: this.product() };
    }
    return a;
  }

  private startsPrimary() {
    const t = this.peek();
    if (!t) return false;
    if (t.k !== 'op') return true;
    if (t.v === '(') return true;
    if (t.v === '|' && this.absDepth === 0) return true;
    return false;
  }

  private product(): PlotNode {
    let a = this.unary();
    for (;;) {
      if (this.isOp('*') || this.isOp('/')) {
        const op = this.toks[this.i++].v as '*' | '/';
        a = { t: 'bin', op, a, b: this.unary() };
      } else if (this.startsPrimary()) {
        // Implizite Multiplikation: 2x, 3(x+1), ax, x sin(x)
        a = { t: 'bin', op: '*', a, b: this.power() };
      } else break;
    }
    return a;
  }

  private unary(): PlotNode {
    if (this.isOp('-')) {
      this.i++;
      return { t: 'neg', a: this.unary() };
    }
    if (this.isOp('+')) {
      this.i++;
      return this.unary();
    }
    return this.power();
  }

  private power(): PlotNode {
    const base = this.primary();
    if (this.isOp('^')) {
      this.i++;
      // rechtsassoziativ, -x^2 = -(x^2), 2^-x erlaubt
      return { t: 'bin', op: '^', a: base, b: this.unary() };
    }
    return base;
  }

  private args(): PlotNode[] {
    this.expect('(');
    const list: PlotNode[] = [];
    const saved = this.absDepth;
    this.absDepth = 0;
    if (!this.isOp(')')) {
      list.push(this.sum());
      while (this.isOp(',') || this.isOp(';')) {
        this.i++;
        list.push(this.sum());
      }
    }
    this.absDepth = saved;
    this.expect(')');
    return list;
  }

  private primary(): PlotNode {
    const t = this.peek();
    if (!t) throw new PlotParseError('Term endet unerwartet', this.srcLen);
    if (t.k === 'num') {
      this.i++;
      return { t: 'num', v: t.v };
    }
    if (t.k === 'op' && t.v === '(') {
      this.i++;
      const saved = this.absDepth;
      this.absDepth = 0;
      const n = this.sum();
      this.absDepth = saved;
      this.expect(')');
      return n;
    }
    if (t.k === 'op' && t.v === '|') {
      this.i++;
      this.absDepth++;
      const n = this.sum();
      this.absDepth--;
      this.expect('|');
      return { t: 'call', name: 'abs', args: [n] };
    }
    if (t.k === 'id') {
      this.i++;
      const name = t.v;
      const b = BUILTINS[name];
      if (b) {
        // sin x ohne Klammer: nur das nächste Glied (sin 2x = sin(2x) wäre mehrdeutig)
        let args: PlotNode[];
        if (this.isOp('(')) args = this.args();
        else if (this.isOp('^')) {
          // sin^2(x) = (sin(x))^2
          this.i++;
          const ex = this.unary();
          const inner = this.isOp('(') ? this.args() : [this.power()];
          this.check(name, b.n, inner.length, t.p);
          return { t: 'bin', op: '^', a: { t: 'call', name, args: inner }, b: ex };
        } else args = [this.power()];
        this.check(name, b.n, args.length, t.p);
        return { t: 'call', name, args };
      }
      // Verweis auf eine andere Funktion: f(x), f'(x), g''(2)
      if (this.fnNames.has(name) && (this.isOp('(') || this.isOp("'"))) {
        let primes = 0;
        while (this.isOp("'")) {
          this.i++;
          primes++;
        }
        const args = this.args();
        if (args.length !== 1) throw new PlotParseError(`${name} erwartet ein Argument`, t.p);
        return { t: 'ufn', name, primes, arg: args[0] };
      }
      if (CONSTANTS[name] !== undefined && name !== 'e') return { t: 'num', v: CONSTANTS[name] };
      return { t: 'var', name };
    }
    throw new PlotParseError(`Unerwartet: „${t.v}“`, t.p);
  }

  private check(name: string, n: number | [number, number], got: number, pos: number) {
    const [lo, hi] = typeof n === 'number' ? [n, n] : n;
    if (got < lo || got > hi) {
      throw new PlotParseError(
        lo === hi ? `${name} erwartet ${lo} Argument${lo === 1 ? '' : 'e'}` : `${name} erwartet ${lo}–${hi} Argumente`,
        pos,
      );
    }
  }
}

export type ParsedDefinition = {
  /** Name aus "f(x) = ..." bzw. null bei "y = ..." oder nur Term */
  name: string | null;
  /** Variable aus "f(t) = ..." (Standard x) */
  variable: string;
  body: string;
  bodyOffset: number;
};

/** Trennt "f(x) = 2x+1" bzw. "y = ..." vom eigentlichen Term. */
export function splitDefinition(src: string): ParsedDefinition {
  const m = /^\s*([A-Za-z])\s*(?:_\s*([0-9A-Za-z]))?\s*\(\s*([A-Za-z])\s*\)\s*=/.exec(src);
  if (m) {
    const name = m[2] ? `${m[1]}_${m[2]}` : m[1];
    return { name, variable: m[3], body: src.slice(m[0].length), bodyOffset: m[0].length };
  }
  const y = /^\s*y\s*=/.exec(src);
  if (y) return { name: null, variable: 'x', body: src.slice(y[0].length), bodyOffset: y[0].length };
  return { name: null, variable: 'x', body: src, bodyOffset: 0 };
}

export function parsePlotExpression(src: string, fnNames: Iterable<string> = []): PlotNode {
  const toks = tokenize(src);
  return new Parser(toks, new Set(fnNames), src.length).parse();
}

/** Alle freien Variablen (außer der Funktionsvariable und e). */
export function collectVariables(node: PlotNode, into = new Set<string>()): Set<string> {
  switch (node.t) {
    case 'var':
      into.add(node.name);
      break;
    case 'neg':
      collectVariables(node.a, into);
      break;
    case 'bin':
      collectVariables(node.a, into);
      collectVariables(node.b, into);
      break;
    case 'call':
      node.args.forEach((a) => collectVariables(a, into));
      break;
    case 'ufn':
      collectVariables(node.arg, into);
      break;
  }
  return into;
}

export function collectFunctionRefs(node: PlotNode, into = new Set<string>()): Set<string> {
  switch (node.t) {
    case 'neg':
      collectFunctionRefs(node.a, into);
      break;
    case 'bin':
      collectFunctionRefs(node.a, into);
      collectFunctionRefs(node.b, into);
      break;
    case 'call':
      node.args.forEach((a) => collectFunctionRefs(a, into));
      break;
    case 'ufn':
      into.add(node.name);
      collectFunctionRefs(node.arg, into);
      break;
  }
  return into;
}

export type PlotScope = {
  vars: Record<string, number>;
  fns: Record<string, (x: number) => number>;
};

export type CompiledFn = (x: number) => number;

/** Numerische Ableitung (zentraler Differenzenquotient, n-fach). */
export function derivative(f: CompiledFn, order = 1): CompiledFn {
  if (order <= 0) return f;
  const g: CompiledFn = (x) => {
    const h = 1e-4 * Math.max(1, Math.abs(x));
    return (f(x + h) - f(x - h)) / (2 * h);
  };
  return derivative(g, order - 1);
}

/** Wandelt den Baum in eine schnelle JS-Funktion um (ohne eval). */
export function compilePlotNode(node: PlotNode, variable: string, scope: PlotScope): CompiledFn {
  const c = (n: PlotNode): ((x: number) => number) => {
    switch (n.t) {
      case 'num': {
        const v = n.v;
        return () => v;
      }
      case 'var': {
        if (n.name === variable) return (x) => x;
        if (n.name === 'e' && scope.vars.e === undefined) return () => Math.E;
        const name = n.name;
        return () => {
          const v = scope.vars[name];
          return v === undefined ? NaN : v;
        };
      }
      case 'neg': {
        const a = c(n.a);
        return (x) => -a(x);
      }
      case 'bin': {
        const a = c(n.a);
        const b = c(n.b);
        switch (n.op) {
          case '+':
            return (x) => a(x) + b(x);
          case '-':
            return (x) => a(x) - b(x);
          case '*':
            return (x) => a(x) * b(x);
          case '/':
            return (x) => a(x) / b(x);
          case '^':
            return (x) => {
              const base = a(x);
              const ex = b(x);
              // Ungerade Wurzeln negativer Zahlen: (-8)^(1/3) = -2
              if (base < 0 && !Number.isInteger(ex)) {
                const inv = 1 / ex;
                const r = Math.round(inv);
                if (Math.abs(inv - r) < 1e-9 && Math.abs(r % 2) === 1) return -Math.pow(-base, ex);
              }
              return Math.pow(base, ex);
            };
        }
        break;
      }
      case 'call': {
        const f = BUILTINS[n.name].f;
        const args = n.args.map(c);
        if (args.length === 1) {
          const a0 = args[0];
          return (x) => f(a0(x));
        }
        return (x) => f(...args.map((a) => a(x)));
      }
      case 'ufn': {
        const name = n.name;
        const primes = n.primes;
        const arg = c(n.arg);
        let cache: CompiledFn | null = null;
        let cacheBase: CompiledFn | null = null;
        return (x) => {
          const base = scope.fns[name];
          if (!base) return NaN;
          if (cacheBase !== base) {
            cacheBase = base;
            cache = derivative(base, primes);
          }
          return cache!(arg(x));
        };
      }
    }
    return () => NaN;
  };
  return c(node);
}

/** Wertet einen Ausdruck ohne Variable aus (z. B. für Punkte "f(2)"). */
export function evaluateConstant(src: string, scope: PlotScope): number {
  const node = parsePlotExpression(src, Object.keys(scope.fns));
  return compilePlotNode(node, '\u0000', scope)(0);
}

const SUP_DIGITS = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

/** Zahl in deutscher Schreibweise (Komma), höchstens `digits` Nachkommastellen. */
export function formatPlotNumber(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–';
  const f = Math.pow(10, digits);
  let r = Math.round(v * f) / f;
  if (Object.is(r, -0) || Math.abs(r) < 1 / f / 2) r = 0;
  const txt = String(r);
  if (/e/.test(txt)) return txt.replace('.', ',');
  return txt.replace('.', ',').replace('-', '−');
}

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };

/** Lesbare Schreibweise eines Terms: 2x² + 3x − 1, √(x), |x|. */
export function prettyPlotNode(node: PlotNode, parent = 0, right = false): string {
  const wrap = (s: string, p: number) => (p < parent || (p === parent && right) ? `(${s})` : s);
  switch (node.t) {
    case 'num':
      return node.v === Math.PI ? 'π' : formatPlotNumber(node.v, 6);
    case 'var':
      return node.name;
    case 'neg':
      return wrap(`−${prettyPlotNode(node.a, 3)}`, 3);
    case 'call': {
      if (node.name === 'abs' || node.name === 'betrag') return `|${prettyPlotNode(node.args[0])}|`;
      if (node.name === 'sqrt' || node.name === 'wurzel') return `√(${prettyPlotNode(node.args[0])})`;
      return `${node.name}(${node.args.map((a) => prettyPlotNode(a)).join('; ')})`;
    }
    case 'ufn':
      return `${node.name}${"'".repeat(node.primes)}(${prettyPlotNode(node.arg)})`;
    case 'bin': {
      const p = PREC[node.op];
      if (node.op === '^') {
        const base = prettyPlotNode(node.a, 5);
        if (node.b.t === 'num' && Number.isInteger(node.b.v) && node.b.v >= 0 && node.b.v < 1000) {
          return wrap(base + String(node.b.v).split('').map((d) => SUP_DIGITS[Number(d)]).join(''), p);
        }
        return wrap(`${base}^${prettyPlotNode(node.b, 5)}`, p);
      }
      if (node.op === '*') {
        const l = prettyPlotNode(node.a, p);
        const r = prettyPlotNode(node.b, p, true);
        // 2·x -> 2x, 2·(x+1) -> 2(x+1); zwischen Zahlen den Punkt behalten
        const implicit =
          (node.a.t === 'num' ||
            node.a.t === 'var' ||
            (node.a.t === 'neg' && (node.a.a.t === 'num' || node.a.a.t === 'var')) ||
            (node.a.t === 'bin' && node.a.op === '^')) &&
          !/^[0-9−]/.test(r) &&
          !(node.a.t === 'var' && node.b.t === 'num');
        return wrap(implicit ? `${l}${r}` : `${l} · ${r}`, p);
      }
      const l = prettyPlotNode(node.a, p);
      let r = prettyPlotNode(node.b, p, true);
      if (node.op === '/') return wrap(`${l} / ${r}`, p);
      if (node.op === '+' && r.startsWith('−')) return wrap(`${l} − ${r.slice(1)}`, p);
      if (node.op === '-' && r.startsWith('−') && node.b.t === 'num') r = `(${r})`;
      return wrap(`${l} ${node.op === '-' ? '−' : '+'} ${r}`, p);
    }
  }
}
