// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Schaltungssimulator: Beispielschaltungen zum Einfügen. */
import type { CircuitElement, CircuitElType, Pt } from './circuit-model';

export interface CircuitExample {
  id: string;
  name: string;
  group: 'basics' | 'logic';
  title: string;
  elements: CircuitElement[];
  width?: number;
  height?: number;
  speed?: number;
}

function build(fn: (add: (type: CircuitElType, a: Pt, b: Pt, extra?: Partial<CircuitElement>) => void, wire: (...pts: Pt[]) => void) => void) {
  const list: CircuitElement[] = [];
  let n = 0;
  const add = (type: CircuitElType, a: Pt, b: Pt, extra: Partial<CircuitElement> = {}) => {
    n += 1;
    list.push({ id: `x${n}`, type, a, b, ...extra });
  };
  const wire = (...pts: Pt[]) => {
    for (let k = 0; k < pts.length - 1; k++) add('wire', pts[k], pts[k + 1]);
  };
  fn(add, wire);
  return list;
}

const EXAMPLES: Record<string, () => CircuitExample> = {
  series: () => ({
    id: 'series',
    name: 'Reihenschaltung',
    group: 'basics',
    title: 'Reihenschaltung',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 12 } });
      wire([4, 8], [4, 4], [8, 4]);
      add('ammeter', [8, 4], [12, 4]);
      wire([12, 4], [14, 4]);
      add('resistor', [14, 4], [18, 4], { v: { R: 100 } });
      wire([18, 4], [28, 4], [28, 8]);
      add('resistor', [28, 8], [28, 12], { v: { R: 200 } });
      wire([28, 12], [28, 16], [4, 16], [4, 12]);
      wire([28, 8], [34, 8]);
      wire([28, 12], [34, 12]);
      add('voltmeter', [34, 8], [34, 12]);
    }),
  }),
  parallel: () => ({
    id: 'parallel',
    name: 'Parallelschaltung',
    group: 'basics',
    title: 'Parallelschaltung',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 12 } });
      wire([4, 8], [4, 4], [6, 4]);
      add('switch', [6, 4], [10, 4], { v: { closed: 1 } });
      add('ammeter', [10, 4], [14, 4]);
      wire([14, 4], [20, 4], [28, 4]);
      wire([20, 4], [20, 8]);
      add('lamp', [20, 8], [20, 12], { v: { Un: 12, Pn: 6 } });
      wire([20, 12], [20, 16]);
      wire([28, 4], [28, 8]);
      add('lamp', [28, 8], [28, 12], { v: { Un: 12, Pn: 12 } });
      wire([28, 12], [28, 16], [20, 16], [4, 16], [4, 12]);
    }),
  }),
  led: () => ({
    id: 'led',
    name: 'LED mit Vorwiderstand',
    group: 'basics',
    title: 'LED mit Vorwiderstand',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 5 } });
      wire([4, 8], [4, 4], [8, 4]);
      add('resistor', [8, 4], [12, 4], { v: { R: 150 } });
      wire([12, 4], [20, 4], [20, 6]);
      add('led', [20, 6], [20, 10], { v: { color: 0, Imax: 0.02 } });
      add('ammeter', [20, 10], [20, 14]);
      wire([20, 14], [20, 16], [4, 16], [4, 12]);
    }),
  }),
  rc: () => ({
    id: 'rc',
    name: 'Kondensator laden',
    group: 'basics',
    title: 'Kondensator laden und entladen',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 10 } });
      wire([4, 8], [4, 4], [8, 4]);
      add('switch2', [12, 4], [8, 4], { v: { pos: 0 } });
      wire([12, 4], [14, 4]);
      add('resistor', [14, 4], [18, 4], { v: { R: 1000 } });
      wire([18, 4], [28, 4], [28, 8]);
      add('capacitor', [28, 8], [28, 12], { v: { C: 0.002 } });
      wire([28, 12], [28, 16], [8, 16], [4, 16], [4, 12]);
      wire([8, 6], [8, 16]);
      wire([28, 8], [32, 8]);
      wire([28, 12], [32, 12]);
      add('voltmeter', [32, 8], [32, 12]);
    }),
    width: 40,
    height: 20,
  }),
  staircase: () => ({
    id: 'staircase',
    name: 'Wechselschaltung',
    group: 'basics',
    title: 'Wechselschaltung',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 12 } });
      wire([4, 8], [4, 6], [8, 6]);
      add('switch2', [8, 6], [12, 6], { v: { pos: 0 } });
      wire([12, 6], [20, 6]);
      wire([12, 4], [16, 4], [16, 8], [20, 8]);
      add('switch2', [24, 6], [20, 6], { v: { pos: 0 } });
      wire([24, 6], [28, 6], [28, 8]);
      add('lamp', [28, 8], [28, 12], { v: { Un: 12, Pn: 5 } });
      wire([28, 12], [28, 16], [4, 16], [4, 12]);
    }),
  }),
  power: () => ({
    id: 'power',
    name: 'Leistung messen',
    group: 'basics',
    title: 'Leistung einer Lampe messen',
    elements: build((add, wire) => {
      add('battery', [4, 12], [4, 8], { v: { U: 12 } });
      wire([4, 8], [4, 6], [10, 6]);
      add('wattmeter', [10, 6], [14, 6]);
      wire([14, 6], [24, 6], [24, 8]);
      add('lamp', [24, 8], [24, 12], { v: { Un: 12, Pn: 10 } });
      wire([24, 12], [24, 16], [16, 16]);
      add('fuse', [16, 16], [12, 16], { v: { In: 2 } });
      wire([12, 16], [4, 16], [4, 12]);
      wire([10, 4], [10, 2], [30, 2], [30, 16], [24, 16]);
    }),
  }),
  and: () => ({
    id: 'and',
    name: 'UND-Gatter',
    group: 'logic',
    title: 'UND-Verknüpfung',
    elements: build((add, wire) => {
      add('logicin', [8, 6], [6, 6], { label: 'A' });
      add('logicin', [8, 10], [6, 10], { label: 'B' });
      wire([8, 6], [12, 6], [12, 7], [14, 7]);
      wire([8, 10], [12, 10], [12, 9], [14, 9]);
      add('and', [14, 8], [18, 8]);
      wire([18, 8], [24, 8]);
      add('logicout', [24, 8], [26, 8], { label: 'Y' });
    }),
    width: 32,
    height: 16,
  }),
  binary: () => ({
    id: 'binary',
    name: 'Binär → Dezimal',
    group: 'logic',
    title: 'Dualzahlen',
    elements: build((add, wire) => {
      // vier Logikeingänge (2³ … 2⁰) auf eine Dezimalanzeige
      ['D3', 'D2', 'D1', 'D0'].forEach((label, k) => {
        const y = 6 + 2 * k;
        add('logicin', [12, y], [10, y], { label });
        wire([12, y], [22, y]);
      });
      add('display', [22, 6], [28, 6], { v: { bits: 4, mode: 0 } });
    }),
    width: 36,
    height: 18,
  }),
  halfadder: () => ({
    id: 'halfadder',
    name: 'Halbaddierer',
    group: 'logic',
    title: 'Halbaddierer',
    elements: build((add, wire) => {
      add('logicin', [6, 6], [4, 6], { label: 'A' });
      add('logicin', [6, 12], [4, 12], { label: 'B' });
      wire([6, 6], [10, 6], [10, 5], [14, 5]);
      wire([10, 6], [10, 13], [14, 13]);
      wire([6, 12], [12, 12], [12, 7], [14, 7]);
      wire([12, 12], [12, 15], [14, 15]);
      add('xor', [14, 6], [18, 6]);
      add('and', [14, 14], [18, 14]);
      wire([18, 6], [24, 6]);
      wire([18, 14], [24, 14]);
      add('logicout', [24, 6], [26, 6], { label: 'S' });
      add('logicout', [24, 14], [26, 14], { label: 'C' });
    }),
    width: 32,
    height: 20,
  }),
  chip7408: () => ({
    id: 'chip7408',
    name: '7408 mit Versorgung',
    group: 'logic',
    title: 'UND mit dem 7408',
    elements: build((add, wire) => {
      add('chip', [16, 4], [24, 4], { chip: '7408', v: { pins: 14 } });
      add('logicin', [10, 4], [8, 4], { label: 'A' });
      add('logicin', [10, 6], [8, 6], { label: 'B' });
      wire([10, 4], [16, 4]);
      wire([10, 6], [16, 6]);
      wire([16, 8], [12, 8], [12, 10]);
      add('logicout', [12, 10], [10, 10], { label: 'Y' });
      wire([16, 16], [16, 18]);
      add('ground', [16, 18], [16, 20]);
      add('battery', [32, 18], [32, 12], { v: { U: 5 } });
      wire([32, 12], [32, 4], [24, 4]);
      add('ground', [32, 18], [32, 20]);
    }),
    width: 40,
    height: 22,
  }),
};

export const CIRCUIT_EXAMPLES: { id: string; name: string; group: 'basics' | 'logic' }[] = Object.values(EXAMPLES).map((f) => {
  const e = f();
  return { id: e.id, name: e.name, group: e.group };
});

export function circuitExample(id: string): CircuitExample | null {
  if (id === 'empty') return { id: 'empty', name: 'Leer', group: 'basics', title: '', elements: [] };
  return EXAMPLES[id]?.() ?? null;
}
