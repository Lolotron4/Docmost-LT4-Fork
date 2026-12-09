// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltungssimulator: Rechenkern. Knotenpotentialverfahren (modifizierte
 * Knotenanalyse) mit Rückwärts-Euler für Kondensator und Spule und
 * Newton-Verfahren für Dioden/LEDs. Drähte und geschlossene Schalter legen
 * Rasterpunkte zu einem Knoten zusammen; ihre Ströme ergeben sich danach aus
 * der Knotenregel über einen Spannbaum.
 *
 * Läuft im Browser (Animation) und auf dem Server (Aufgaben auswerten):
 * `dt = null` rechnet den Gleichstrom-Endzustand (Kondensator offen,
 * Spule leitend, Wechselquellen 0 V).
 */
import {
  type CircuitElement,
  CIRCUIT_TYPES,
  elTerminals,
  displayPinPoints,
  elValue,
  isGateType,
  LED_COLORS,
  LOGIC_HIGH,
  ptKey,
  thirdPoint,
} from './circuit-model';

/** Zustände, die Lesende verändern (Schalter, Taster, Regler) */
export interface CircuitControls {
  /** Schalter geschlossen (1/0) bzw. Wechselschalter-Stellung (0/1) */
  switches?: Record<string, number>;
  /** gedrückte Taster */
  pressed?: Record<string, boolean>;
  /** eingestellter Widerstand der Regler */
  rheostat?: Record<string, number>;
}

export interface CircuitState {
  t: number;
  vCap: Record<string, number>;
  iInd: Record<string, number>;
  vDiode: Record<string, number>;
  fuseHeat: Record<string, number>;
  broken: Record<string, string>;
  /** gleitende Effektivwerte (Wechselspannung) */
  rms: Record<string, { u2: number; i2: number; p: number }>;
  /** Ausgänge der Logikgatter (aus dem letzten Schritt) */
  logic: Record<string, boolean>;
}

export interface ElementReading {
  /** Spannung a − b (Messgeräte: Anzeige) */
  u: number;
  /** Strom von a nach b durch das Bauteil */
  i: number;
  /** Leistung (verbraucht > 0, abgegeben < 0) */
  p: number;
  /** Lampe/LED: Helligkeit 0…1 */
  glow?: number;
  /** Dezimalanzeige: Eingangsbits (MSB zuerst) */
  bits?: number[];
  /** Effektivwerte bei Wechselspannung */
  uRms?: number;
  iRms?: number;
  pAvg?: number;
}

export type CircuitWarning = { id: string; kind: 'short' | 'overload' | 'blown' | 'broken' | 'reverse' };

export interface CircuitResult {
  ok: boolean;
  error?: string;
  /** Potential je Rasterpunkt (nur verbundene Punkte) */
  pointV: Record<string, number>;
  readings: Record<string, ElementReading>;
  warnings: CircuitWarning[];
  /** Spannungsbereich (für Farben) */
  vMin: number;
  vMax: number;
  hasAC: boolean;
  /** braucht die Schaltung Zeitschritte (C, L, Wechselquelle) */
  dynamic: boolean;
}

export function createCircuitState(): CircuitState {
  return { t: 0, vCap: {}, iInd: {}, vDiode: {}, fuseHeat: {}, broken: {}, rms: {}, logic: {} };
}

const VT = 0.025852;
const GMIN = 1e-12;
const R_SOURCE_MIN = 1e-3;
const R_FUSE = 0.01;
/** Ausgangswiderstand der Logikgatter/-eingänge */
const R_LOGIC = 100;

/** Ist der Schalter (im Simulator) geschlossen? */
export function switchClosed(el: CircuitElement, c?: CircuitControls): boolean {
  if (el.type === 'switch') return (c?.switches?.[el.id] ?? elValue(el, 'closed')) >= 0.5;
  if (el.type === 'button') return !!c?.pressed?.[el.id];
  return false;
}

export function switch2Pos(el: CircuitElement, c?: CircuitControls): number {
  return (c?.switches?.[el.id] ?? elValue(el, 'pos')) >= 0.5 ? 1 : 0;
}

export function rheostatValue(el: CircuitElement, c?: CircuitControls): number {
  const rmin = Math.max(1e-3, Math.min(elValue(el, 'Rmin'), elValue(el, 'Rmax')));
  const rmax = Math.max(elValue(el, 'Rmin'), elValue(el, 'Rmax'));
  const v = c?.rheostat?.[el.id] ?? elValue(el, 'R');
  return Math.max(rmin, Math.min(rmax, v));
}

function diodeParams(el: CircuitElement) {
  const led = el.type === 'led';
  const n = led ? 2 : 1;
  const nvt = n * VT;
  const iref = led ? 0.02 : 0.01;
  let uf = elValue(el, 'Uf');
  if (led && el.v?.Uf === undefined) uf = LED_COLORS[Math.round(elValue(el, 'color'))]?.uf ?? uf;
  const is = iref / (Math.exp(uf / nvt) - 1);
  // oberhalb dieses Stroms linear weiter (begrenzt die Zahlen bei Kurzschluss)
  const ilin = led ? 0.5 : 1;
  const vlin = nvt * Math.log(ilin / is + 1);
  const vcrit = nvt * Math.log(nvt / (Math.SQRT2 * is));
  return { nvt, is, vlin, vcrit };
}

function diodeEval(p: ReturnType<typeof diodeParams>, v: number): { i: number; g: number } {
  if (v > p.vlin) {
    const e = Math.exp(p.vlin / p.nvt);
    const i0 = p.is * (e - 1);
    const g = (p.is * e) / p.nvt;
    return { i: i0 + g * (v - p.vlin), g: g + GMIN };
  }
  if (v < -40 * p.nvt) return { i: -p.is, g: GMIN };
  const e = Math.exp(v / p.nvt);
  return { i: p.is * (e - 1), g: (p.is * e) / p.nvt + GMIN };
}

/** Spannungsbegrenzung für das Newton-Verfahren (wie in SPICE) */
function limitJunction(vnew: number, vold: number, p: ReturnType<typeof diodeParams>): number {
  if (vnew > p.vcrit && Math.abs(vnew - vold) > 2 * p.nvt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / p.nvt;
      return arg > 0 ? vold + p.nvt * Math.log(arg) : p.vcrit;
    }
    return p.nvt * Math.log(vnew / p.nvt);
  }
  return vnew;
}

/** Gauß-Elimination mit Spaltenpivotsuche; null = nicht lösbar */
function solveLinear(A: Float64Array[], b: Float64Array): Float64Array | null {
  const n = b.length;
  let scale = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(A[i][j]));
  const eps = Math.max(scale, 1) * 1e-17;
  for (let k = 0; k < n; k++) {
    let piv = k;
    let best = Math.abs(A[k][k]);
    for (let i = k + 1; i < n; i++) {
      const v = Math.abs(A[i][k]);
      if (v > best) {
        best = v;
        piv = i;
      }
    }
    if (best <= eps) return null;
    if (piv !== k) {
      const t = A[k];
      A[k] = A[piv];
      A[piv] = t;
      const tb = b[k];
      b[k] = b[piv];
      b[piv] = tb;
    }
    const rowK = A[k];
    const d = rowK[k];
    for (let i = k + 1; i < n; i++) {
      const row = A[i];
      const f = row[k] / d;
      if (f === 0) continue;
      for (let j = k; j < n; j++) row[j] -= f * rowK[j];
      b[i] -= f * b[k];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    const row = A[i];
    for (let j = i + 1; j < n; j++) s -= row[j] * x[j];
    x[i] = s / row[i];
  }
  return x;
}

class UnionFind {
  parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x);
    if (p === undefined) {
      this.parent.set(x, x);
      return x;
    }
    if (p === x) return x;
    p = this.find(p);
    this.parent.set(x, p);
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

/** Verbindende Elemente (Draht, geschlossener Schalter): Paare von Punkten */
function linksOf(el: CircuitElement, c: CircuitControls | undefined, state: CircuitState): [string, string][] {
  if (el.type === 'wire') return [[ptKey(el.a), ptKey(el.b)]];
  if (el.type === 'switch' || el.type === 'button') return switchClosed(el, c) ? [[ptKey(el.a), ptKey(el.b)]] : [];
  if (el.type === 'switch2') {
    const out = switch2Pos(el, c) ? thirdPoint(el) : el.b;
    return [[ptKey(el.a), ptKey(out)]];
  }
  void state;
  return [];
}

const isLinkType = (t: string) => t === 'wire' || t === 'switch' || t === 'button' || t === 'switch2';

/**
 * Einen Zeitschritt (dt in s) bzw. den Gleichstrom-Endzustand (dt = null)
 * rechnen. Bei Zeitschritten wird `state` fortgeschrieben.
 */
function simulateCore(
  elements: CircuitElement[],
  state: CircuitState,
  opts: { dt: number | null; controls?: CircuitControls },
  logicOut: Record<string, boolean>,
): { res: CircuitResult; nextLogic: Record<string, boolean> } {
  const { dt } = opts;
  const c = opts.controls;
  const dc = dt === null;
  const tNow = dc ? 0 : state.t + (dt as number);
  const hasAC = elements.some((e) => e.type === 'acsource');
  const dynamic = elements.some((e) => e.type === 'capacitor' || e.type === 'inductor' || e.type === 'acsource');
  const warnings: CircuitWarning[] = [];
  const empty: CircuitResult = { ok: true, pointV: {}, readings: {}, warnings, vMin: 0, vMax: 0, hasAC, dynamic };
  const nextLogic: Record<string, boolean> = {};
  if (!elements.length) return { res: empty, nextLogic };

  // 1) Punkte zu Knoten zusammenfassen
  const uf = new UnionFind();
  for (const el of elements) for (const p of elTerminals(el)) uf.find(ptKey(p));
  for (const el of elements) for (const [p, q] of linksOf(el, c, state)) uf.union(p, q);

  // 2) Bezugsknoten: Masse, sonst Minuspol der ersten Quelle
  const groundGroups = new Set(elements.filter((e) => e.type === 'ground').map((e) => uf.find(ptKey(e.a))));
  let refGroup: string | null = groundGroups.size ? [...groundGroups][0] : null;
  if (!refGroup) {
    const src = elements.find((e) => e.type === 'battery' || e.type === 'acsource');
    // ohne Masse und Quelle: eigener Bezugspunkt (Logikschaltungen)
    refGroup = src ? uf.find(ptKey(src.a)) : uf.find('__ref');
  }
  const refPoint = (() => {
    for (const el of elements) for (const p of elTerminals(el)) if (uf.find(ptKey(p)) === refGroup) return ptKey(p);
    return '';
  })();
  const nodeOfGroup = new Map<string, number>();
  for (const g of groundGroups) nodeOfGroup.set(g, 0);
  nodeOfGroup.set(refGroup, 0);
  let nodeCount = 1;
  const nodeOf = (p: string) => {
    const g = uf.find(p);
    let n = nodeOfGroup.get(g);
    if (n === undefined) {
      n = nodeCount++;
      nodeOfGroup.set(g, n);
    }
    return n;
  };
  for (const el of elements) for (const p of elTerminals(el)) nodeOf(ptKey(p));

  // Strommesser (ideal, 0 V): eigene Unbekannte, wenn die Anschlüsse verschieden sind
  const vsrc: { el: CircuitElement; na: number; nb: number }[] = [];
  for (const el of elements) {
    if (state.broken[el.id]) continue;
    if (el.type === 'ammeter' || el.type === 'wattmeter') {
      const na = nodeOf(ptKey(el.a));
      const nb = nodeOf(ptKey(el.b));
      if (na !== nb) vsrc.push({ el, na, nb });
    }
  }
  const nv = nodeCount - 1;
  const size = nv + vsrc.length;

  type Lin = { el: CircuitElement; na: number; nb: number; pa: string; pb: string; g: number; i0: number };
  const diodes = elements.filter((e) => (e.type === 'diode' || e.type === 'led') && !state.broken[e.id]);
  const dParams = new Map(diodes.map((d) => [d.id, diodeParams(d)]));
  const vd = new Map(diodes.map((d) => [d.id, state.vDiode[d.id] ?? 0]));

  const acValue = (el: CircuitElement) => {
    if (dc) return 0;
    const f = elValue(el, 'f');
    return elValue(el, 'U') * Math.SQRT2 * Math.sin(2 * Math.PI * f * tNow);
  };

  /** lineare Ersatzleitwerte: i_ab = g·(va − vb) + i0 */
  const linear = (): Lin[] => {
    const out: Lin[] = [];
    for (const el of elements) {
      if (state.broken[el.id]) continue;
      // Logik: Ausgang gegen Masse bzw. Versorgung des Bausteins
      if (isGateType(el.type) || el.type === 'logicin' || el.type === 'clock') {
        const pts = elTerminals(el);
        const o = ptKey(pts[pts.length - 1]);
        const no = nodeOf(o);
        let high = false;
        if (el.type === 'logicin') high = (c?.switches?.[el.id] ?? elValue(el, 'on')) >= 0.5;
        else if (el.type === 'clock') high = !dc && Math.floor(tNow * elValue(el, 'f') * 2) % 2 === 1;
        else high = !!logicOut[el.id];
        const gl = 1 / R_LOGIC;
        if (el.pw) {
          const target = ptKey(high ? el.pw[0] : el.pw[1]);
          const nt = nodeOf(target);
          out.push({ el, na: no, nb: nt, pa: o, pb: target, g: no === nt ? 0 : gl, i0: 0 });
        } else {
          const ref = refPoint;
          out.push({ el, na: no, nb: 0, pa: o, pb: ref, g: no === 0 ? 0 : gl, i0: no === 0 ? 0 : high ? -LOGIC_HIGH * gl : 0 });
        }
        continue;
      }
      const na = nodeOf(ptKey(el.a));
      const nb = nodeOf(ptKey(el.b));
      const pa = ptKey(el.a);
      const pb = ptKey(el.b);
      let g = 0;
      let i0 = 0;
      switch (el.type) {
        case 'resistor':
          g = 1 / elValue(el, 'R');
          break;
        case 'rheostat':
          g = 1 / rheostatValue(el, c);
          break;
        case 'lamp': {
          const un = elValue(el, 'Un');
          g = elValue(el, 'Pn') / (un * un);
          break;
        }
        case 'fuse':
          g = 1 / R_FUSE;
          break;
        case 'battery':
        case 'acsource': {
          const r = Math.max(el.type === 'battery' ? elValue(el, 'Ri') : 0, R_SOURCE_MIN);
          g = 1 / r;
          i0 = (el.type === 'battery' ? elValue(el, 'U') : acValue(el)) * g;
          break;
        }
        case 'capacitor': {
          if (dc) break;
          g = elValue(el, 'C') / (dt as number);
          i0 = -g * (state.vCap[el.id] ?? 0);
          break;
        }
        case 'inductor': {
          const r = elValue(el, 'R');
          if (dc) {
            g = 1 / Math.max(r, 1e-4);
            break;
          }
          const k = (dt as number) / elValue(el, 'L');
          const den = 1 + k * r;
          g = k / den;
          i0 = (state.iInd[el.id] ?? 0) / den;
          break;
        }
        default:
          continue;
      }
      if (na === nb) {
        out.push({ el, na, nb, pa, pb, g: 0, i0: 0 });
        continue;
      }
      out.push({ el, na, nb, pa, pb, g, i0 });
    }
    return out;
  };
  const lin = linear();

  let x: Float64Array | null = null;
  const maxIter = diodes.length ? 80 : 1;
  for (let iter = 0; iter < maxIter; iter++) {
    const A: Float64Array[] = Array.from({ length: size }, () => new Float64Array(size));
    const b = new Float64Array(size);
    const stamp = (na: number, nb: number, g: number, i0: number) => {
      const ia = na - 1;
      const ib = nb - 1;
      if (ia >= 0) {
        A[ia][ia] += g;
        b[ia] -= i0;
      }
      if (ib >= 0) {
        A[ib][ib] += g;
        b[ib] += i0;
      }
      if (ia >= 0 && ib >= 0) {
        A[ia][ib] -= g;
        A[ib][ia] -= g;
      }
    };
    for (let i = 0; i < nv; i++) A[i][i] += GMIN;
    for (const l of lin) if (l.na !== l.nb) stamp(l.na, l.nb, l.g, l.i0);
    for (const d of diodes) {
      const na = nodeOf(ptKey(d.a));
      const nb = nodeOf(ptKey(d.b));
      if (na === nb) continue;
      const v0 = vd.get(d.id) ?? 0;
      const { i, g } = diodeEval(dParams.get(d.id)!, v0);
      stamp(na, nb, g, i - g * v0);
    }
    vsrc.forEach((s, k) => {
      const row = nv + k;
      if (s.na > 0) {
        A[s.na - 1][row] += 1;
        A[row][s.na - 1] += 1;
      }
      if (s.nb > 0) {
        A[s.nb - 1][row] -= 1;
        A[row][s.nb - 1] -= 1;
      }
    });
    x = size ? solveLinear(A, b) : new Float64Array(0);
    if (!x) break;
    if (!diodes.length) break;
    let converged = true;
    for (const d of diodes) {
      const na = nodeOf(ptKey(d.a));
      const nb = nodeOf(ptKey(d.b));
      const va = na > 0 ? x[na - 1] : 0;
      const vb = nb > 0 ? x[nb - 1] : 0;
      const old = vd.get(d.id) ?? 0;
      const next = limitJunction(va - vb, old, dParams.get(d.id)!);
      if (Math.abs(next - old) > 1e-7 + 1e-6 * Math.abs(next)) converged = false;
      vd.set(d.id, next);
    }
    if (converged) break;
  }
  if (!x) {
    return {
      res: {
        ...empty,
        ok: false,
        error: 'Die Schaltung lässt sich nicht berechnen (z. B. Strommesser direkt parallel oder im Kreis).',
      },
      nextLogic: { ...logicOut },
    };
  }

  const vNode = (n: number) => (n > 0 ? (x as Float64Array)[n - 1] : 0);
  const vPt = (p: [number, number]) => vNode(nodeOf(ptKey(p)));
  const readings: Record<string, ElementReading> = {};

  // 3) Ströme der Bauteile
  // Strom-Bilanz je Punkt (für Drähte): Punktpaare mit Strom a → b
  const flows: { pa: string; pb: string; i: number }[] = [];
  for (const l of lin) {
    const u = vNode(l.na) - vNode(l.nb);
    const i = l.na === l.nb ? 0 : l.g * u + l.i0;
    flows.push({ pa: l.pa, pb: l.pb, i });
    if (isGateType(l.el.type) || l.el.type === 'logicin' || l.el.type === 'clock') {
      readings[l.el.id] = { u: vNode(l.na), i, p: 0 };
      continue;
    }
    readings[l.el.id] = { u, i, p: u * i };
  }
  for (const d of diodes) {
    const u = vPt(d.a) - vPt(d.b);
    const same = nodeOf(ptKey(d.a)) === nodeOf(ptKey(d.b));
    const i = same ? 0 : diodeEval(dParams.get(d.id)!, u).i;
    readings[d.id] = { u, i, p: u * i };
    flows.push({ pa: ptKey(d.a), pb: ptKey(d.b), i });
    if (!dc) state.vDiode[d.id] = u;
  }
  vsrc.forEach((s, k) => {
    const i = (x as Float64Array)[nv + k];
    const u = vPt(s.el.a) - vPt(s.el.b);
    readings[s.el.id] = { u, i, p: 0 };
    flows.push({ pa: ptKey(s.el.a), pb: ptKey(s.el.b), i });
  });
  for (const el of elements) {
    if (readings[el.id]) continue;
    if (el.type === 'voltmeter') {
      const u = vPt(el.a) - vPt(el.b);
      readings[el.id] = { u, i: 0, p: 0 };
    } else if (el.type === 'logicout') {
      const u = vPt(el.a);
      readings[el.id] = { u, i: 0, p: 0, glow: u > LOGIC_HIGH / 2 ? 1 : 0 };
    } else if (el.type === 'display') {
      const bits = displayPinPoints(el).map((p) => (vPt(p) > LOGIC_HIGH / 2 ? 1 : 0));
      readings[el.id] = { u: bits.reduce<number>((acc, b) => acc * 2 + b, 0), i: 0, p: 0, bits };
    } else if (el.type === 'pin') {
      readings[el.id] = { u: vPt(el.a), i: 0, p: 0 };
    } else if (!isLinkType(el.type) && el.type !== 'ground') {
      // defekt oder kurzgeschlossen
      readings[el.id] = { u: vPt(el.a) - vPt(el.b), i: 0, p: 0 };
    }
  }
  // Leistungsmesser: Strompfad a → b, Spannungspfad a → dritter Anschluss
  for (const el of elements) {
    if (el.type !== 'wattmeter') continue;
    const r = readings[el.id] ?? { u: 0, i: 0, p: 0 };
    const u = vPt(el.a) - vPt(thirdPoint(el));
    readings[el.id] = { u, i: r.i, p: u * r.i };
  }

  // 4) Ströme in Drähten/Schaltern über einen Spannbaum je Knoten
  const demand = new Map<string, number>();
  const addDemand = (p: string, v: number) => demand.set(p, (demand.get(p) ?? 0) + v);
  for (const f of flows) {
    if (!f.i) continue;
    addDemand(f.pa, f.i);
    addDemand(f.pb, -f.i);
  }
  const adj = new Map<string, { to: string; el: CircuitElement; from: string }[]>();
  const links: { el: CircuitElement; p: string; q: string }[] = [];
  for (const el of elements) {
    if (!isLinkType(el.type)) continue;
    for (const [p, q] of linksOf(el, c, state)) {
      if (p === q) continue;
      links.push({ el, p, q });
      if (!adj.has(p)) adj.set(p, []);
      if (!adj.has(q)) adj.set(q, []);
      adj.get(p)!.push({ to: q, el, from: p });
      adj.get(q)!.push({ to: p, el, from: q });
    }
  }
  const visited = new Set<string>();
  const linkCurrent = new Map<string, number>();
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const order: string[] = [];
    const parent = new Map<string, { from: string; el: CircuitElement }>();
    visited.add(start);
    const queue = [start];
    while (queue.length) {
      const p = queue.shift()!;
      order.push(p);
      for (const e of adj.get(p) ?? []) {
        if (visited.has(e.to)) continue;
        visited.add(e.to);
        parent.set(e.to, { from: p, el: e.el });
        queue.push(e.to);
      }
    }
    const sub = new Map<string, number>();
    for (let k = order.length - 1; k >= 0; k--) {
      const p = order[k];
      const s = (sub.get(p) ?? 0) + (demand.get(p) ?? 0);
      sub.set(p, s);
      const par = parent.get(p);
      if (!par) continue;
      sub.set(par.from, (sub.get(par.from) ?? 0) + s);
      // Fluss von par.from nach p = s; Richtung des Elements: a → b
      const el = par.el;
      const aKey = ptKey(el.a);
      const dir = aKey === par.from ? 1 : aKey === p ? -1 : par.from === ptKey(el.b) ? -1 : 1;
      linkCurrent.set(el.id, (linkCurrent.get(el.id) ?? 0) + dir * s);
    }
  }
  for (const el of elements) {
    if (!isLinkType(el.type)) continue;
    const i = linkCurrent.get(el.id) ?? 0;
    readings[el.id] = { u: vPt(el.a) - vPt(el.b), i, p: 0 };
  }

  // 5) Zustand fortschreiben, Helligkeit, Warnungen
  for (const el of elements) {
    const r = readings[el.id];
    if (!r) continue;
    if (el.type === 'lamp') {
      const pn = elValue(el, 'Pn');
      r.glow = Math.min(1.4, Math.abs(r.p) / pn);
      if (Math.abs(r.p) > pn * 1.3) warnings.push({ id: el.id, kind: 'overload' });
      if (!dc && Math.abs(r.p) > pn * 2.5) state.broken[el.id] = 'burnt';
    } else if (el.type === 'led') {
      const imax = elValue(el, 'Imax');
      r.glow = r.i > 0 ? Math.min(1.4, Math.sqrt(r.i / imax)) : 0;
      if (r.i > imax * 1.2) warnings.push({ id: el.id, kind: 'overload' });
      if (!dc && r.i > imax * 3) state.broken[el.id] = 'burnt';
    } else if (el.type === 'fuse' && !dc) {
      const ratio = r.i / elValue(el, 'In');
      const heat = Math.max(0, (state.fuseHeat[el.id] ?? 0) + (ratio * ratio - 1) * (dt as number));
      state.fuseHeat[el.id] = heat;
      if (heat > 0.5 || Math.abs(ratio) > 10) state.broken[el.id] = 'blown';
      else if (Math.abs(ratio) > 1) warnings.push({ id: el.id, kind: 'overload' });
    } else if (el.type === 'battery' || el.type === 'acsource') {
      const u0 = el.type === 'battery' ? elValue(el, 'U') : elValue(el, 'U') * Math.SQRT2;
      if (Math.abs(r.i) > 50 && Math.abs(r.u) < Math.abs(u0) * 0.5) warnings.push({ id: el.id, kind: 'short' });
    } else if ((el.type === 'ammeter' || el.type === 'wattmeter') && Math.abs(r.i) > 100) {
      warnings.push({ id: el.id, kind: 'short' });
    }
    if (!dc) {
      if (el.type === 'capacitor') state.vCap[el.id] = r.u;
      if (el.type === 'inductor') state.iInd[el.id] = r.i;
    }
    if (state.broken[el.id]) {
      warnings.push({ id: el.id, kind: state.broken[el.id] === 'blown' ? 'blown' : 'broken' });
    }
  }
  if (!dc) state.t = tNow;

  // Effektivwerte (gleitend, etwa über zwei Perioden der kleinsten Frequenz)
  if (hasAC) {
    const fMin = Math.min(...elements.filter((e) => e.type === 'acsource').map((e) => elValue(e, 'f')));
    const tau = 2 / Math.max(fMin, 1e-3);
    const k = dc ? 1 : Math.min(1, (dt as number) / tau);
    for (const el of elements) {
      const r = readings[el.id];
      if (!r) continue;
      const prev = state.rms[el.id] ?? { u2: r.u * r.u, i2: r.i * r.i, p: r.p };
      const next = {
        u2: prev.u2 + (r.u * r.u - prev.u2) * k,
        i2: prev.i2 + (r.i * r.i - prev.i2) * k,
        p: prev.p + (r.p - prev.p) * k,
      };
      state.rms[el.id] = next;
      r.uRms = Math.sqrt(next.u2);
      r.iRms = Math.sqrt(next.i2);
      r.pAvg = next.p;
      if (el.type === 'lamp') r.glow = Math.min(1.4, Math.abs(next.p) / elValue(el, 'Pn'));
      if (el.type === 'led') r.glow = Math.min(1.4, Math.sqrt(Math.max(0, r.i) / elValue(el, 'Imax')));
    }
  }

  const pointV: Record<string, number> = {};
  let vMin = 0;
  let vMax = 0;
  for (const el of elements) {
    for (const p of elTerminals(el)) {
      const k = ptKey(p);
      if (k in pointV) continue;
      const v = vNode(nodeOf(k));
      pointV[k] = v;
      vMin = Math.min(vMin, v);
      vMax = Math.max(vMax, v);
    }
  }
  // 6) Logikgatter auswerten (wirken im nächsten Schritt)
  for (const el of elements) {
    if (!isGateType(el.type)) continue;
    const pts = elTerminals(el);
    const ins = pts.slice(0, pts.length - 1).map((p) => vPt(p));
    const vg = el.pw ? vPt(el.pw[1]) : 0;
    const vc = el.pw ? vPt(el.pw[0]) : LOGIC_HIGH;
    const powered = vc - vg > 3;
    const th = vg + (vc - vg) / 2;
    const bits = ins.map((v) => v > th);
    nextLogic[el.id] = powered && gateOutput(el.type, bits);
  }
  return { res: { ok: true, pointV, readings, warnings, vMin, vMax, hasAC, dynamic }, nextLogic };
}

export function gateOutput(type: string, bits: boolean[]): boolean {
  const ones = bits.filter(Boolean).length;
  switch (type) {
    case 'and':
      return ones === bits.length;
    case 'nand':
      return ones !== bits.length;
    case 'or':
      return ones > 0;
    case 'nor':
      return ones === 0;
    case 'xor':
      return ones % 2 === 1;
    case 'xnor':
      return ones % 2 === 0;
    case 'not':
      return !bits[0];
    default:
      return false;
  }
}

/**
 * Einen Zeitschritt (dt in s) bzw. den Gleichstrom-Endzustand (dt = null)
 * rechnen. Bei Zeitschritten wird `state` fortgeschrieben. Logikgatter
 * schalten im Zeitbetrieb einen Schritt verzögert (Rückkopplungen wie
 * Flipflops funktionieren), im Endzustand bis sich nichts mehr ändert.
 */
export function simulateCircuit(
  elements: CircuitElement[],
  state: CircuitState,
  opts: { dt: number | null; controls?: CircuitControls },
): CircuitResult {
  const hasLogic = elements.some((e) => isGateType(e.type));
  if (opts.dt !== null || !hasLogic) {
    const { res, nextLogic } = simulateCore(elements, state, opts, state.logic);
    if (opts.dt !== null) state.logic = nextLogic;
    return res;
  }
  let logic = { ...state.logic };
  let last: CircuitResult | null = null;
  for (let k = 0; k < 64; k++) {
    const { res, nextLogic } = simulateCore(elements, state, opts, logic);
    last = res;
    const same = Object.keys(nextLogic).every((id) => !!nextLogic[id] === !!logic[id]);
    logic = nextLogic;
    if (same) break;
  }
  state.logic = logic;
  return last as CircuitResult;
}

/** Gleichstrom-Endzustand mit den gespeicherten Schalterstellungen (Aufgaben). */
export function circuitOperatingPoint(elements: CircuitElement[], controls?: CircuitControls): CircuitResult {
  return simulateCircuit(elements, createCircuitState(), { dt: null, controls });
}

/** Gibt es Bauteile mit Zustand (Kondensator, Spule, Wechselquelle)? */
export function circuitIsDynamic(elements: CircuitElement[]): boolean {
  return elements.some((e) => e.type === 'capacitor' || e.type === 'inductor' || e.type === 'acsource');
}

export const isMeterType = (t: string) => t === 'ammeter' || t === 'voltmeter' || t === 'wattmeter';

export const hasCircuitProps = (t: string) => (CIRCUIT_TYPES as any)[t]?.props?.length > 0;
