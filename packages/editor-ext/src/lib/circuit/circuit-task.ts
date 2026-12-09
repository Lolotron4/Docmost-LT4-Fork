// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltungssimulator: Aufgaben. Die Lösungen rechnet der Simulator selbst
 * (Gleichstrom-Endzustand mit den gespeicherten Schalterstellungen), auch
 * auf dem Server beim Bewerten.
 *
 * - "value": Spannung/Strom/Leistung/Widerstand eines Bauteils berechnen
 * - "logic": Pegel (0/1) an einer Logiksonde
 * - "truth": Wahrheitstabelle aller Logikeingänge → Logiksonden
 */
import { decodeSciAnswers } from '../science/science-common';
import { parseQuantityFor } from '../science/physcalc-utils';
import { parseUnit, sameDim } from '../science/units';
import {
  type CircuitChipDef,
  type CircuitElement,
  circuitLabels,
  flattenCircuit,
  normalizeChips,
  normalizeElements,
} from './circuit-model';
import { type CircuitControls, circuitOperatingPoint } from './circuit-sim';

export type CircuitQuantity = 'U' | 'I' | 'P' | 'R';

export interface CircuitQuestion {
  id: string;
  kind: 'value' | 'logic' | 'truth';
  /** Bauteil (value/logic) */
  el?: string;
  q?: CircuitQuantity;
  unit?: string;
  text?: string;
}

export const CIRCUIT_QUANTITY_UNIT: Record<CircuitQuantity, string> = { U: 'V', I: 'A', P: 'W', R: 'Ω' };
export const CIRCUIT_QUANTITY_NAME: Record<CircuitQuantity, string> = {
  U: 'Spannung',
  I: 'Stromstärke',
  P: 'Leistung',
  R: 'Widerstand',
};

export const CIRCUIT_MAX_QUESTIONS = 30;
const MAX_TRUTH_INPUTS = 5;
const MAX_TRUTH_OUTPUTS = 4;

export function normalizeCircuitQuestions(raw: unknown): CircuitQuestion[] {
  let list = raw;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: CircuitQuestion[] = [];
  const seen = new Set<string>();
  for (const q of list.slice(0, CIRCUIT_MAX_QUESTIONS)) {
    if (!q || typeof q !== 'object') continue;
    const kind = ['value', 'logic', 'truth'].includes((q as any).kind) ? (q as any).kind : null;
    if (!kind) continue;
    let id = typeof (q as any).id === 'string' && /^[a-z0-9]{1,12}$/i.test((q as any).id) ? (q as any).id : '';
    if (!id || seen.has(id)) id = 'q' + Math.random().toString(36).slice(2, 8);
    seen.add(id);
    const item: CircuitQuestion = { id, kind };
    if (typeof (q as any).el === 'string') item.el = (q as any).el.slice(0, 40);
    if (kind === 'value') {
      item.q = (['U', 'I', 'P', 'R'] as const).includes((q as any).q) ? (q as any).q : 'U';
      const unit = typeof (q as any).unit === 'string' ? (q as any).unit.trim().slice(0, 10) : '';
      const pu = unit ? parseUnit(unit) : null;
      const base = parseUnit(CIRCUIT_QUANTITY_UNIT[item.q!]);
      item.unit = pu && base && sameDim(pu.dim, base.dim) ? unit : CIRCUIT_QUANTITY_UNIT[item.q!];
    }
    if (typeof (q as any).text === 'string' && (q as any).text.trim()) item.text = (q as any).text.trim().slice(0, 300);
    out.push(item);
  }
  return out;
}

export interface CircuitTaskAttrsLike {
  elements?: unknown;
  chips?: unknown;
  questions?: unknown;
  taskMode?: boolean;
  tolerance?: unknown;
}

export interface CircuitTaskItem {
  key: string;
  questionId: string;
  kind: 'value' | 'logic' | 'truth';
  /** value: SI-Wert; logic/truth: 0/1; null = nicht berechenbar */
  expected: number | null;
  unit: string;
  error?: string;
}

export interface TruthTable {
  inputs: { id: string; label: string }[];
  outputs: { id: string; label: string }[];
  /** Zeilen: Eingangsbits und erwartete Ausgänge */
  rows: { bits: number[]; out: (number | null)[] }[];
}

function sortedByLabel(elements: CircuitElement[], type: string, labels: Record<string, string>) {
  return elements
    .filter((e) => e.type === type)
    .map((e) => ({ id: e.id, label: labels[e.id] ?? e.id }))
    .sort((a, b) => a.label.localeCompare(b.label, 'de', { numeric: true }));
}

/** Wahrheitstabelle: alle Kombinationen der Logikeingänge durchrechnen */
export function circuitTruthTable(elements: CircuitElement[], chips: Record<string, CircuitChipDef>): TruthTable {
  const labels = circuitLabels(elements);
  const inputs = sortedByLabel(elements, 'logicin', labels).slice(0, MAX_TRUTH_INPUTS);
  const outputs = sortedByLabel(elements, 'logicout', labels).slice(0, MAX_TRUTH_OUTPUTS);
  const flat = flattenCircuit(elements, chips);
  const rows: TruthTable['rows'] = [];
  const n = inputs.length;
  for (let r = 0; r < 1 << n; r++) {
    const bits = inputs.map((_, k) => (r >> (n - 1 - k)) & 1);
    const switches: Record<string, number> = {};
    inputs.forEach((inp, k) => (switches[inp.id] = bits[k]));
    const res = circuitOperatingPoint(flat, { switches });
    rows.push({
      bits,
      out: outputs.map((o) => (res.ok && res.readings[o.id] ? (res.readings[o.id].glow ? 1 : 0) : null)),
    });
  }
  return { inputs, outputs, rows };
}

/** Bewertbare Einträge der Aufgabe mit den richtigen Werten */
export function circuitTaskItems(attrs: CircuitTaskAttrsLike, controls?: CircuitControls): CircuitTaskItem[] {
  if (!attrs?.taskMode) return [];
  const questions = normalizeCircuitQuestions(attrs.questions);
  if (!questions.length) return [];
  const elements = normalizeElements(attrs.elements);
  const chips = normalizeChips(attrs.chips);
  const flat = flattenCircuit(elements, chips);
  const op = circuitOperatingPoint(flat, controls);
  const items: CircuitTaskItem[] = [];
  let truth: TruthTable | null = null;
  for (const q of questions) {
    if (q.kind === 'truth') {
      truth = truth ?? circuitTruthTable(elements, chips);
      if (!truth.inputs.length || !truth.outputs.length) {
        items.push({ key: q.id, questionId: q.id, kind: 'truth', expected: null, unit: '', error: 'Logikeingänge und -sonden fehlen' });
        continue;
      }
      truth.rows.forEach((row, r) =>
        row.out.forEach((v, o) => items.push({ key: `${q.id}.${r}.${o}`, questionId: q.id, kind: 'truth', expected: v, unit: '' })),
      );
      continue;
    }
    const el = elements.find((e) => e.id === q.el);
    const reading = el && op.ok ? op.readings[el.id] : undefined;
    if (!el || !reading) {
      items.push({ key: q.id, questionId: q.id, kind: q.kind, expected: null, unit: q.unit ?? '', error: 'Bauteil fehlt' });
      continue;
    }
    if (q.kind === 'logic') {
      items.push({ key: q.id, questionId: q.id, kind: 'logic', expected: (reading.glow ?? (reading.u > 2.5 ? 1 : 0)) ? 1 : 0, unit: '' });
      continue;
    }
    let v: number | null = null;
    if (q.q === 'U') v = Math.abs(reading.u);
    else if (q.q === 'I') v = Math.abs(reading.i);
    else if (q.q === 'P') v = Math.abs(el.type === 'wattmeter' ? reading.p : reading.u * reading.i);
    else if (q.q === 'R') v = Math.abs(reading.i) > 1e-15 ? Math.abs(reading.u / reading.i) : null;
    items.push({ key: q.id, questionId: q.id, kind: 'value', expected: v, unit: q.unit ?? CIRCUIT_QUANTITY_UNIT[q.q ?? 'U'] });
  }
  return items;
}

export function normalizeCircuitTolerance(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(50, n)) : 2;
}

export function checkCircuitAnswer(
  item: CircuitTaskItem,
  text: string,
  tolerancePct: number,
): { empty: boolean; ok: boolean; error: string | null } {
  const raw = String(text ?? '').trim();
  if (!raw) return { empty: true, ok: false, error: null };
  if (item.expected === null) return { empty: false, ok: false, error: null };
  if (item.kind !== 'value') {
    const b = raw === '1' || /^(h|high|wahr|true|an)$/i.test(raw) ? 1 : raw === '0' || /^(l|low|falsch|false|aus)$/i.test(raw) ? 0 : null;
    if (b === null) return { empty: false, ok: false, error: '0 oder 1 eingeben' };
    return { empty: false, ok: b === item.expected, error: null };
  }
  const base = parseUnit(item.unit);
  const q = parseQuantityFor(raw, item.unit, base?.dim);
  if (q.si === null) return { empty: false, ok: false, error: q.error };
  const tol = Math.max(Math.abs(item.expected) * (tolerancePct / 100), 1e-12);
  return { empty: false, ok: Math.abs(Math.abs(q.si) - item.expected) <= tol, error: null };
}

export function scoreCircuit(
  attrs: CircuitTaskAttrsLike,
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  const items = circuitTaskItems(attrs).filter((i) => i.expected !== null);
  const given = decodeSciAnswers(answers);
  const tol = normalizeCircuitTolerance(attrs.tolerance);
  let correct = 0;
  let filled = 0;
  const results = items.map((it) => {
    const c = checkCircuitAnswer(it, given[it.key] ?? '', tol);
    if (!c.empty) filled++;
    if (c.ok) correct++;
    return c.ok;
  });
  return { correct, total: items.length, filled, results };
}

export function circuitTotal(attrs: CircuitTaskAttrsLike): number {
  return circuitTaskItems(attrs).filter((i) => i.expected !== null).length;
}
