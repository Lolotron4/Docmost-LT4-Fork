// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Tests für den Schaltungssimulator: Gleichstrom, Zeitverlauf, Logik,
// Bausteine, Aufgaben-Bewertung und Prüfungsmodus.
import {
  circuitExample,
  circuitOperatingPoint,
  circuitTaskItems,
  circuitTruthTable,
  displayText,
  createCircuitState,
  customChipPins,
  encodeSciAnswers,
  flattenCircuit,
  normalizeElements,
  scoreCircuit,
  scoreScienceBlock,
  simulateCircuit,
  type CircuitElement,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';
import { sanitizeExamContent } from '../exam/exam-sanitize';

const byType = (els: CircuitElement[], type: string) => els.filter((e) => e.type === type);

describe('LT4 Schaltungssimulator – Gleichstrom', () => {
  it('Reihenschaltung: Ohmsches Gesetz und Spannungsteilung', () => {
    const els = circuitExample('series')!.elements;
    const r = circuitOperatingPoint(els);
    expect(r.ok).toBe(true);
    const [r1, r2] = byType(els, 'resistor');
    expect(Math.abs(r.readings[r1.id].i)).toBeCloseTo(0.04, 5);
    expect(Math.abs(r.readings[r2.id].u)).toBeCloseTo(8, 3);
    expect(Math.abs(r.readings[byType(els, 'voltmeter')[0].id].u)).toBeCloseTo(8, 3);
    expect(Math.abs(r.readings[byType(els, 'ammeter')[0].id].i)).toBeCloseTo(0.04, 5);
  });

  it('Parallelschaltung: Ströme addieren sich, offener Schalter trennt', () => {
    const els = circuitExample('parallel')!.elements;
    const r = circuitOperatingPoint(els);
    const [l1, l2] = byType(els, 'lamp');
    expect(Math.abs(r.readings[l1.id].i)).toBeCloseTo(0.5, 2);
    expect(Math.abs(r.readings[l2.id].i)).toBeCloseTo(1, 2);
    expect(Math.abs(r.readings[byType(els, 'ammeter')[0].id].i)).toBeCloseTo(1.5, 2);
    const sw = byType(els, 'switch')[0];
    const off = circuitOperatingPoint(els, { switches: { [sw.id]: 0 } });
    expect(Math.abs(off.readings[l1.id].i)).toBeLessThan(1e-6);
  });

  it('LED mit Vorwiderstand: ca. 20 mA, ohne Widerstand Überlast', () => {
    const els = circuitExample('led')!.elements;
    const led = byType(els, 'led')[0];
    const r = circuitOperatingPoint(els);
    expect(r.readings[led.id].i).toBeGreaterThan(0.018);
    expect(r.readings[led.id].i).toBeLessThan(0.022);
    // Widerstand durch Draht ersetzen
    const shorted = els.map((e) => (e.type === 'resistor' ? { ...e, type: 'wire' as const } : e));
    const state = createCircuitState();
    const s = simulateCircuit(shorted, state, { dt: 0.01 });
    expect(s.warnings.some((w) => w.id === led.id)).toBe(true);
    expect(state.broken[led.id]).toBe('burnt');
  });

  it('Wechselschaltung schaltet von beiden Seiten', () => {
    const els = circuitExample('staircase')!.elements;
    const [s1, s2] = byType(els, 'switch2');
    const lamp = byType(els, 'lamp')[0];
    const on = (a: number, b: number) =>
      Math.abs(circuitOperatingPoint(els, { switches: { [s1.id]: a, [s2.id]: b } }).readings[lamp.id].i) > 0.1;
    expect(on(0, 0)).toBe(true);
    expect(on(1, 0)).toBe(false);
    expect(on(0, 1)).toBe(false);
    expect(on(1, 1)).toBe(true);
  });

  it('Kurzschluss: Sicherung löst aus', () => {
    const els = normalizeElements([
      { id: 'g', type: 'battery', a: [0, 4], b: [0, 0], v: { U: 12 } },
      { id: 'w1', type: 'wire', a: [0, 0], b: [4, 0] },
      { id: 'f', type: 'fuse', a: [4, 0], b: [8, 0], v: { In: 1 } },
      { id: 'w2', type: 'wire', a: [8, 0], b: [8, 4] },
      { id: 'w3', type: 'wire', a: [8, 4], b: [0, 4] },
    ]);
    const state = createCircuitState();
    const r = simulateCircuit(els, state, { dt: 0.001 });
    expect(r.warnings.some((w) => w.kind === 'short' || w.kind === 'blown')).toBe(true);
    expect(state.broken.f).toBe('blown');
    const after = simulateCircuit(els, state, { dt: 0.001 });
    expect(Math.abs(after.readings.g.i)).toBeLessThan(1e-6);
  });

  it('Drahtströme folgen der Knotenregel', () => {
    const els = circuitExample('parallel')!.elements;
    const r = circuitOperatingPoint(els);
    const firstWire = els.find((e) => e.type === 'wire')!;
    expect(Math.abs(r.readings[firstWire.id].i)).toBeCloseTo(1.5, 2);
  });
});

describe('LT4 Schaltungssimulator – Zeitverlauf', () => {
  it('Kondensator lädt mit τ = R·C', () => {
    const els = circuitExample('rc')!.elements;
    const c = byType(els, 'capacitor')[0];
    const state = createCircuitState();
    let r: any;
    for (let k = 0; k < 2000; k++) r = simulateCircuit(els, state, { dt: 0.001 });
    // τ = 1 kΩ · 2 mF = 2 s → nach 2 s ca. 63 %
    expect(Math.abs(r.readings[c.id].u)).toBeGreaterThan(6.1);
    expect(Math.abs(r.readings[c.id].u)).toBeLessThan(6.5);
  });

  it('Wechselspannung: Effektivwert am Widerstand', () => {
    const els = normalizeElements([
      { id: 'g', type: 'acsource', a: [0, 4], b: [0, 0], v: { U: 10, f: 50 } },
      { id: 'w1', type: 'wire', a: [0, 0], b: [4, 0] },
      { id: 'r', type: 'resistor', a: [4, 0], b: [4, 4], v: { R: 100 } },
      { id: 'w2', type: 'wire', a: [4, 4], b: [0, 4] },
    ]);
    const state = createCircuitState();
    let res: any;
    for (let k = 0; k < 4000; k++) res = simulateCircuit(els, state, { dt: 0.0001 });
    expect(res.readings.r.uRms).toBeGreaterThan(9.5);
    expect(res.readings.r.uRms).toBeLessThan(10.5);
  });
});

describe('LT4 Schaltungssimulator – Logik und Bausteine', () => {
  it('Halbaddierer: Wahrheitstabelle', () => {
    const tt = circuitTruthTable(circuitExample('halfadder')!.elements, {});
    expect(tt.inputs.map((i) => i.label)).toEqual(['A', 'B']);
    expect(tt.outputs.map((o) => o.label)).toEqual(['C', 'S']);
    expect(tt.rows.map((r) => r.out)).toEqual([
      [0, 0],
      [0, 1],
      [0, 1],
      [1, 0],
    ]);
  });

  it('7408 arbeitet nur mit Versorgung an Pin 14 und Pin 7', () => {
    const els = circuitExample('chip7408')!.elements;
    expect(circuitTruthTable(els, {}).rows.map((r) => r.out[0])).toEqual([0, 0, 0, 1]);
    const unpowered = els.filter((e) => e.type !== 'battery');
    expect(circuitTruthTable(unpowered, {}).rows.map((r) => r.out[0])).toEqual([0, 0, 0, 0]);
  });

  it('eigener Baustein: Pins nach DIP-Reihenfolge und Auflösung', () => {
    const inner = circuitExample('and')!.elements.map((e) =>
      e.type === 'logicin' ? { ...e, type: 'pin' as const } : e.type === 'logicout' ? { ...e, type: 'pin' as const } : e,
    );
    const pins = customChipPins(inner);
    expect(pins.map((p) => p.label)).toEqual(['A', 'B', 'Y']);
    const def = { id: 'lib:x', name: 'Mein UND', pins: ['A', 'B', 'Y'], elements: inner };
    const outer = normalizeElements([
      { id: 'ic', type: 'chip', chip: 'lib:x', a: [10, 2], b: [18, 2], v: { pins: 4 } },
      { id: 'a', type: 'logicin', a: [6, 2], b: [4, 2], label: 'A' },
      { id: 'b', type: 'logicin', a: [6, 4], b: [4, 4], label: 'B' },
      { id: 'w1', type: 'wire', a: [6, 2], b: [10, 2] },
      { id: 'w2', type: 'wire', a: [6, 4], b: [10, 4] },
      // Pin 3 (Y) liegt rechts unten, Pin 4 ist frei
      { id: 'w3', type: 'wire', a: [18, 4], b: [22, 4] },
      { id: 'y', type: 'logicout', a: [22, 4], b: [24, 4], label: 'Y' },
    ]);
    const flat = flattenCircuit(outer, { 'lib:x': def });
    expect(flat.some((e) => e.type === 'and')).toBe(true);
    const tt = circuitTruthTable(outer, { 'lib:x': def });
    expect(tt.rows.map((r) => r.out[0])).toEqual([0, 0, 0, 1]);
  });

  it('Eigene Pin-Reihenfolge eines Bausteins', () => {
    const inner = normalizeElements([
      { id: 'pa', type: 'pin', a: [4, 2], b: [2, 2], label: 'A' },
      { id: 'pb', type: 'pin', a: [4, 4], b: [2, 4], label: 'B' },
      { id: 'py', type: 'pin', a: [10, 3], b: [12, 3], label: 'Y' },
      { id: 'pv', type: 'pin', a: [10, 6], b: [12, 6], label: 'VCC' },
    ]);
    expect(customChipPins(inner).map((p) => p.label)).toEqual(['A', 'B', 'VCC', 'Y']);
    expect(customChipPins(inner, ['pv', 'pa', 'pb', 'py']).map((p) => p.label)).toEqual(['VCC', 'A', 'B', 'Y']);
    // unbekannte/fehlende IDs: Rest automatisch dahinter
    expect(customChipPins(inner, ['py']).map((p) => p.label)).toEqual(['Y', 'A', 'B', 'VCC']);
  });

  it('Dezimalanzeige zeigt die Eingänge als Zahl (dezimal, hex, BCD)', () => {
    const base = circuitExample('binary')!.elements;
    const set = (on: number[]) =>
      base.map((e) => (e.type === 'logicin' ? { ...e, v: { on: on[['D3', 'D2', 'D1', 'D0'].indexOf(e.label!)] } } : e));
    const d = base.find((e) => e.type === 'display')!;
    const r = circuitOperatingPoint(set([1, 1, 0, 1]));
    expect(r.readings[d.id].bits).toEqual([1, 1, 0, 1]);
    expect(r.readings[d.id].u).toBe(13);
    expect(displayText(d, [1, 1, 0, 1]).trim()).toBe('13');
    expect(displayText({ ...d, v: { bits: 4, mode: 1 } }, [1, 1, 0, 1])).toBe('D');
    expect(displayText({ ...d, v: { bits: 8, mode: 2 } }, [0, 1, 0, 0, 0, 1, 1, 1])).toBe('47');
    expect(displayText({ ...d, v: { bits: 4, mode: 2 } }, [1, 1, 0, 0])).toBe('E');
  });

  it('NOR-Flipflop speichert im Zeitbetrieb', () => {
    const els = normalizeElements([
      { id: 's', type: 'logicin', a: [2, 2], b: [0, 2], label: 'S' },
      { id: 'r', type: 'logicin', a: [2, 10], b: [0, 10], label: 'R' },
      { id: 'n1', type: 'nor', a: [8, 3], b: [12, 3] },
      { id: 'n2', type: 'nor', a: [8, 9], b: [12, 9] },
      { id: 'w1', type: 'wire', a: [2, 2], b: [8, 2] },
      { id: 'w2', type: 'wire', a: [2, 10], b: [8, 10] },
      { id: 'w3', type: 'wire', a: [12, 3], b: [14, 3] },
      { id: 'w4', type: 'wire', a: [14, 3], b: [14, 6] },
      { id: 'w5', type: 'wire', a: [14, 6], b: [6, 6] },
      { id: 'w6', type: 'wire', a: [6, 6], b: [6, 8] },
      { id: 'w7', type: 'wire', a: [6, 8], b: [8, 8] },
      { id: 'w8', type: 'wire', a: [12, 9], b: [16, 9] },
      { id: 'w9', type: 'wire', a: [16, 9], b: [16, 5] },
      { id: 'w10', type: 'wire', a: [16, 5], b: [7, 5] },
      { id: 'w11', type: 'wire', a: [7, 5], b: [7, 4] },
      { id: 'w12', type: 'wire', a: [7, 4], b: [8, 4] },
      { id: 'q', type: 'logicout', a: [16, 9], b: [18, 9], label: 'Q' },
    ]);
    const state = createCircuitState();
    const run = (s: number, r: number) => {
      let res: any;
      for (let k = 0; k < 10; k++) res = simulateCircuit(els, state, { dt: 0.001, controls: { switches: { s, r } } });
      return res.readings.q.glow;
    };
    // n2-Ausgang = Q (R am oberen Gatter? hier: S setzt Q über n1 → n2)
    const set = run(1, 0);
    const hold = run(0, 0);
    const resetQ = run(0, 1);
    const hold2 = run(0, 0);
    expect(set).toBe(hold);
    expect(resetQ).toBe(hold2);
    expect(set).not.toBe(resetQ);
  });
});

describe('LT4 Schaltungssimulator – Aufgaben', () => {
  const series = circuitExample('series')!.elements;
  const [r1, r2] = byType(series, 'resistor');
  const battery = byType(series, 'battery')[0];
  const attrs = {
    elements: series,
    taskMode: true,
    tolerance: 2,
    questions: [
      { id: 'q1', kind: 'value', el: r1.id, q: 'I', unit: 'mA' },
      { id: 'q2', kind: 'value', el: r2.id, q: 'U', unit: 'V' },
      { id: 'q3', kind: 'value', el: battery.id, q: 'R', unit: 'Ω' },
      { id: 'q4', kind: 'value', el: r1.id, q: 'P', unit: 'mW' },
    ],
  };

  it('berechnet die Lösungen selbst', () => {
    const items = circuitTaskItems(attrs);
    expect(items.map((i) => i.expected)).toEqual([
      expect.closeTo(0.04, 5),
      expect.closeTo(8, 3),
      expect.closeTo(300, 1),
      expect.closeTo(0.16, 4),
    ]);
  });

  it('bewertet mit Einheiten und Toleranz', () => {
    const s = scoreCircuit(attrs, encodeSciAnswers({ q1: '40', q2: '8,0 V', q3: '0,3 kΩ', q4: '0,2 W' }));
    expect(s).toMatchObject({ correct: 3, total: 4, filled: 4 });
    expect(scoreScienceBlock('circuit', attrs, encodeSciAnswers({ q1: '0,04 A' })).correct).toBe(1);
  });

  it('Wahrheitstabelle: ein Punkt je Feld', () => {
    const els = circuitExample('and')!.elements;
    const a = { elements: els, taskMode: true, questions: [{ id: 't', kind: 'truth' }] };
    expect(circuitTaskItems(a).length).toBe(4);
    const s = scoreCircuit(a, encodeSciAnswers({ 't.0.0': '0', 't.1.0': '0', 't.2.0': '1', 't.3.0': '1' }));
    expect(s).toMatchObject({ correct: 3, total: 4 });
  });
});

describe('LT4 Schaltungssimulator im Dokument', () => {
  it('behält alle Attribute beim Umwandeln HTML <-> JSON', () => {
    const els = circuitExample('chip7408')!.elements;
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'circuit',
          attrs: {
            circuitId: 'c1',
            title: 'UND',
            elements: els,
            chips: {},
            width: 36,
            height: 20,
            taskMode: true,
            questions: [{ id: 't', kind: 'truth' }],
            hideReadings: true,
            saveMode: 'group',
            groupIds: ['g1'],
          },
        },
      ],
    };
    const back = htmlToJson(jsonToHtml(doc as any)) as any;
    const c = back.content[0];
    expect(c.type).toBe('circuit');
    expect(c.attrs.elements.length).toBe(els.length);
    expect(c.attrs.elements.find((e: any) => e.type === 'chip').chip).toBe('7408');
    expect(c.attrs).toMatchObject({ width: 36, height: 20, taskMode: true, hideReadings: true, saveMode: 'group', groupIds: ['g1'] });
    expect(c.attrs.questions[0]).toMatchObject({ id: 't', kind: 'truth' });
  });

  it('Prüfungsmodus: keine Messwerte, kein Ausprobieren', () => {
    const doc = { type: 'doc', content: [{ type: 'circuit', attrs: { circuitId: 'c', taskMode: true, allowCheck: true, allowSolution: true, allowExplore: true, hideReadings: false } }] };
    const a = sanitizeExamContent(doc).content[0].attrs;
    expect(a).toMatchObject({ allowCheck: false, allowSolution: false, allowExplore: false, hideReadings: true });
  });
});
