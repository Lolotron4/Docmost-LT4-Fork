// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Physik-Block ("physcalc"): Formelrechner mit Einheiten (jede Größe der
 * Formel kann gesucht sein, numerisch gelöst in SI) und Einheitenrechner.
 * Aufgaben: Ergebnis mit Einheit eingeben, Toleranz in Prozent.
 */
import { evalPhys, parsePhysExpr, physVars, solveNumeric, type PhysNode } from './phys-expr';
import {
  DIM_NONE,
  type Dim,
  type UnitValue,
  formatNumber,
  fromSI,
  parseUnit,
  sameDim,
  splitQuantity,
  toSI,
} from './units';
import { normalizeSciSaveMode, type SciSaveMode, decodeSciAnswers } from './science-common';

export interface PhysVar {
  name: string;
  /** Bezeichnung, z. B. "Kraft" */
  label: string;
  /** Einheit, in der die Größe angezeigt wird */
  unit: string;
  /** Startwert mit oder ohne Einheit ("72 km/h", "2") */
  value: string;
  /** Konstante (Lesende können sie nicht ändern) */
  fixed: boolean;
}

export type PhysKind = 'formula' | 'convert';

export interface PhysCalcAttrsLike {
  physId?: string | null;
  title?: string;
  prompt?: string;
  kind?: PhysKind;
  formula?: string;
  variables?: unknown;
  unknown?: string;
  allowChooseUnknown?: boolean;
  /** Formel-Aufgaben, eine pro Zeile */
  tasks?: string;
  /** Umrechnungen, eine pro Zeile ("72 km/h -> m/s") */
  conversions?: string;
  taskMode?: boolean;
  tolerance?: number;
  sigDigits?: number;
  saveMode?: SciSaveMode;
  groupIds?: string[];
  allowCheck?: boolean;
  allowSolution?: boolean;
}

/** Vorschläge für Konstanten, wenn der Name in einer Formel auftaucht. */
export const PHYS_CONSTANTS: Record<string, { label: string; value: string; unit: string }> = {
  g: { label: 'Fallbeschleunigung', value: '9,81', unit: 'm/s²' },
  c: { label: 'Lichtgeschwindigkeit', value: '299792458', unit: 'm/s' },
  N_A: { label: 'Avogadro-Konstante', value: '6,02214076·10^23', unit: '1/mol' },
  R: { label: 'Gaskonstante', value: '8,314', unit: 'J/(mol·K)' },
  k_B: { label: 'Boltzmann-Konstante', value: '1,380649·10^-23', unit: 'J/K' },
  'ε_0': { label: 'elektrische Feldkonstante', value: '8,8541878·10^-12', unit: 'F/m' },
  'μ_0': { label: 'magnetische Feldkonstante', value: '1,25663706·10^-6', unit: 'N/A²' },
  e_0: { label: 'Elementarladung', value: '1,602176634·10^-19', unit: 'C' },
  h_P: { label: 'Planck-Konstante', value: '6,62607015·10^-34', unit: 'J·s' },
  G_N: { label: 'Gravitationskonstante', value: '6,674·10^-11', unit: 'N·m²/kg²' },
  V_m: { label: 'molares Volumen (0 °C, 1013 hPa)', value: '22,414', unit: 'l/mol' },
};

/** Typische Beschriftungen und Einheiten für neue Variablen. */
const VAR_HINTS: Record<string, [string, string]> = {
  F: ['Kraft', 'N'], m: ['Masse', 'kg'], a: ['Beschleunigung', 'm/s²'], v: ['Geschwindigkeit', 'm/s'],
  s: ['Weg', 'm'], t: ['Zeit', 's'], E: ['Energie', 'J'], W: ['Arbeit', 'J'], P: ['Leistung', 'W'],
  p: ['Druck', 'Pa'], A: ['Fläche', 'm²'], V: ['Volumen', 'm³'], U: ['Spannung', 'V'], I: ['Stromstärke', 'A'],
  R: ['Widerstand', 'Ω'], Q: ['Ladung', 'C'], 'ρ': ['Dichte', 'kg/m³'], h: ['Höhe', 'm'], T: ['Temperatur', 'K'],
  f: ['Frequenz', 'Hz'], 'λ': ['Wellenlänge', 'm'], n: ['Stoffmenge', 'mol'], M: ['molare Masse', 'g/mol'],
  c: ['Konzentration', 'mol/l'], E_kin: ['kinetische Energie', 'J'], E_pot: ['Lageenergie', 'J'], F_G: ['Gewichtskraft', 'N'],
  'Δt': ['Zeitspanne', 's'], 'Δs': ['Strecke', 'm'], 'η': ['Wirkungsgrad', '%'], k: ['Federkonstante', 'N/m'],
  r: ['Radius', 'm'], d: ['Durchmesser', 'm'], l: ['Länge', 'm'], D: ['Federkonstante', 'N/m'],
};

export function defaultPhysVar(name: string): PhysVar {
  const c = PHYS_CONSTANTS[name];
  if (c) return { name, label: c.label, unit: c.unit, value: c.value, fixed: true };
  const h = VAR_HINTS[name];
  return { name, label: h?.[0] ?? '', unit: h?.[1] ?? '', value: '', fixed: false };
}

export function normalizePhysVars(raw: unknown): PhysVar[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v === 'object' && typeof (v as any).name === 'string')
    .slice(0, 30)
    .map((v: any) => ({
      name: String(v.name).slice(0, 30),
      label: String(v.label ?? '').slice(0, 80),
      unit: String(v.unit ?? '').slice(0, 30),
      value: String(v.value ?? '').slice(0, 60),
      fixed: !!v.fixed,
    }));
}

export interface CompiledFormula {
  lhs: PhysNode | null;
  rhs: PhysNode | null;
  names: string[];
  error: string | null;
}

export function compileFormula(formula: string): CompiledFormula {
  const parts = String(formula ?? '').split('=');
  if (parts.length !== 2) return { lhs: null, rhs: null, names: [], error: 'Die Formel braucht genau ein „=“' };
  try {
    const lhs = parsePhysExpr(parts[0]);
    const rhs = parsePhysExpr(parts[1]);
    const names = physVars(lhs, physVars(rhs));
    return { lhs, rhs, names, error: null };
  } catch (e: any) {
    return { lhs: null, rhs: null, names: [], error: e?.message || 'Formel nicht lesbar' };
  }
}

/** Variablenliste an die Formel anpassen (vorhandene behalten). */
export function syncPhysVars(formula: string, vars: PhysVar[]): PhysVar[] {
  const c = compileFormula(formula);
  if (c.error) return vars;
  return c.names.map((n) => vars.find((v) => v.name === n) ?? defaultPhysVar(n));
}

export function varUnit(v: PhysVar): UnitValue {
  return parseUnit(v.unit) ?? { factor: 1, dim: [...DIM_NONE] as Dim, offset: 0 };
}

export interface QuantityParse {
  si: number | null;
  error: string | null;
  empty: boolean;
}

/** Eingabe ("72 km/h" oder "20") für eine Größe in SI umrechnen. */
export function parseQuantityFor(text: string, defaultUnit: string, expected?: Dim): QuantityParse {
  const raw = String(text ?? '').trim();
  if (!raw) return { si: null, error: null, empty: true };
  const q = splitQuantity(raw);
  if (q.value === null) return { si: null, error: 'Zahl nicht lesbar', empty: false };
  const unitText = q.unit || defaultUnit;
  const u = parseUnit(unitText);
  if (!u) return { si: null, error: `Einheit „${q.unit}“ unbekannt`, empty: false };
  const exp = expected ?? parseUnit(defaultUnit)?.dim;
  if (exp && !sameDim(u.dim, exp)) return { si: null, error: `Einheit „${unitText}“ passt nicht`, empty: false };
  return { si: toSI(q.value, u), error: null, empty: false };
}

export interface SolveResult {
  si: number | null;
  error: string | null;
}

/** Gesuchte Größe aus den übrigen (SI-Werte) berechnen. */
export function solvePhys(c: CompiledFormula, known: Record<string, number>, unknown: string): SolveResult {
  if (c.error || !c.lhs || !c.rhs) return { si: null, error: c.error };
  if (!c.names.includes(unknown)) return { si: null, error: 'Gesuchte Größe kommt nicht vor' };
  const missing = c.names.filter((n) => n !== unknown && !(n in known));
  if (missing.length) return { si: null, error: `Es fehlt: ${missing.join(', ')}` };
  const lhs = c.lhs;
  const rhs = c.rhs;
  // Direkt ausrechnen, wenn links nur die gesuchte Größe steht
  if (lhs.t === 'var' && lhs.name === unknown && !physVars(rhs).includes(unknown)) {
    const v = evalPhys(rhs, known);
    return Number.isFinite(v) ? { si: v, error: null } : { si: null, error: 'Nicht berechenbar' };
  }
  if (rhs.t === 'var' && rhs.name === unknown && !physVars(lhs).includes(unknown)) {
    const v = evalPhys(lhs, known);
    return Number.isFinite(v) ? { si: v, error: null } : { si: null, error: 'Nicht berechenbar' };
  }
  const f = (x: number) => {
    const env = { ...known, [unknown]: x };
    return evalPhys(lhs, env) - evalPhys(rhs, env);
  };
  const r = solveNumeric(f);
  return r === null ? { si: null, error: 'Keine Lösung gefunden' } : { si: r, error: null };
}

export function formatQuantity(si: number, unit: string, sig = 4): string {
  const u = parseUnit(unit);
  if (!u) return formatNumber(si, sig);
  return `${formatNumber(fromSI(si, u), sig)}${unit ? ` ${unit}` : ''}`;
}

// ---------------------------------------------------------------------------
// Aufgaben
// ---------------------------------------------------------------------------

export interface PhysFormulaTask {
  key: string;
  text: string;
  /** gegebene Größen als Text ("72 km/h") */
  given: Record<string, string>;
  unknown: string;
  /** Einheit, in der das Ergebnis erwartet wird */
  unit: string;
  error: string | null;
}

/**
 * Eine Aufgabe pro Zeile: "Text | m = 2 kg; a = 3 m/s²; ? F in N".
 * Der Text vor "|" ist optional.
 */
export function parsePhysTasks(raw: string, vars: PhysVar[]): PhysFormulaTask[] {
  return String(raw ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map((line, i) => {
      let text = '';
      let body = line;
      const bar = line.lastIndexOf('|');
      if (bar >= 0) {
        text = line.slice(0, bar).trim();
        body = line.slice(bar + 1);
      }
      const given: Record<string, string> = {};
      let unknown = '';
      let unit = '';
      let error: string | null = null;
      for (const part of body.split(';').map((p) => p.trim()).filter(Boolean)) {
        const q = part.match(/^(?:\?|gesucht:?)\s*([^\s]+)(?:\s+in\s+(.+))?$/i);
        if (q) {
          unknown = q[1];
          unit = (q[2] ?? '').trim();
          continue;
        }
        const g = part.match(/^([^=]+)=(.+)$/);
        if (g) given[g[1].trim()] = g[2].trim();
        else error = `„${part}“ nicht verstanden`;
      }
      const uv = vars.find((v) => v.name === unknown);
      if (!unknown) error = error ?? 'Gesuchte Größe fehlt („? F in N“)';
      else if (!uv) error = error ?? `„${unknown}“ kommt in der Formel nicht vor`;
      if (!unit && uv) unit = uv.unit;
      return { key: `t${i + 1}`, text, given, unknown, unit, error };
    });
}

export interface PhysConversionTask {
  key: string;
  value: number | null;
  fromUnit: string;
  toUnit: string;
  si: number | null;
  error: string | null;
}

/** Umrechnungen: "72 km/h -> m/s" (auch "in" oder "→"). */
export function parseConversions(raw: string): PhysConversionTask[] {
  return String(raw ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 40)
    .map((line, i) => {
      const m = line.match(/^(.+?)\s*(?:->|→|=>|\s+in\s+)\s*(.+)$/);
      const key = `c${i + 1}`;
      if (!m) return { key, value: null, fromUnit: '', toUnit: '', si: null, error: 'Format: „72 km/h -> m/s“' };
      const q = splitQuantity(m[1]);
      const from = parseUnit(q.unit);
      const to = parseUnit(m[2].trim());
      let error: string | null = null;
      if (q.value === null) error = 'Zahl nicht lesbar';
      else if (!from) error = `Einheit „${q.unit}“ unbekannt`;
      else if (!to) error = `Einheit „${m[2].trim()}“ unbekannt`;
      else if (!sameDim(from.dim, to.dim)) error = 'Einheiten passen nicht zusammen';
      return {
        key,
        value: q.value,
        fromUnit: q.unit,
        toUnit: m[2].trim(),
        si: !error && from && q.value !== null ? toSI(q.value, from) : null,
        error,
      };
    });
}

export interface PhysItem {
  key: string;
  /** Lösung in SI */
  si: number | null;
  /** erwartete Einheit */
  unit: string;
  /** Dimension der Lösung */
  dim: Dim;
  error: string | null;
}

/** Alle bewertbaren Aufgaben des Blocks mit Lösung. */
export function physItems(attrs: PhysCalcAttrsLike): PhysItem[] {
  if (attrs.kind === 'convert') {
    return parseConversions(attrs.conversions ?? '').map((c) => ({
      key: c.key,
      si: c.si,
      unit: c.toUnit,
      dim: parseUnit(c.toUnit)?.dim ?? ([...DIM_NONE] as Dim),
      error: c.error,
    }));
  }
  const vars = normalizePhysVars(attrs.variables);
  const comp = compileFormula(attrs.formula ?? '');
  return parsePhysTasks(attrs.tasks ?? '', vars).map((t) => {
    const uv = vars.find((v) => v.name === t.unknown);
    const dim = parseUnit(t.unit)?.dim ?? (uv ? varUnit(uv).dim : ([...DIM_NONE] as Dim));
    if (t.error || !uv) return { key: t.key, si: null, unit: t.unit, dim, error: t.error };
    const known: Record<string, number> = {};
    let error: string | null = null;
    for (const v of vars) {
      if (v.name === t.unknown) continue;
      const src = t.given[v.name] ?? (v.fixed || v.value ? v.value : '');
      const q = parseQuantityFor(src, v.unit, varUnit(v).dim);
      if (q.si === null) {
        error = q.empty ? `Wert für ${v.name} fehlt` : `${v.name}: ${q.error}`;
        break;
      }
      known[v.name] = q.si;
    }
    if (error) return { key: t.key, si: null, unit: t.unit, dim, error };
    const r = solvePhys(comp, known, t.unknown);
    return { key: t.key, si: r.si, unit: t.unit, dim, error: r.error };
  });
}

export function normalizeTolerance(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n : 2;
}

export interface PhysCheck {
  empty: boolean;
  ok: boolean;
  error: string | null;
}

/** Eingabe für eine Aufgabe prüfen (Toleranz in %, Einheit optional = erwartete Einheit). */
export function checkPhysAnswer(item: PhysItem, text: string, tolerancePct: number): PhysCheck {
  const q = parseQuantityFor(text, item.unit, item.dim);
  if (q.empty) return { empty: true, ok: false, error: null };
  if (q.si === null || item.si === null) return { empty: false, ok: false, error: q.error };
  const tol = Math.max(Math.abs(item.si) * (tolerancePct / 100), 1e-300);
  return { empty: false, ok: Math.abs(q.si - item.si) <= tol, error: null };
}

export function scorePhysCalc(
  attrs: PhysCalcAttrsLike,
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  if (!attrs.taskMode) return { correct: 0, total: 0, filled: 0, results: [] };
  const items = physItems(attrs).filter((i) => i.si !== null);
  const given = decodeSciAnswers(answers);
  const tol = normalizeTolerance(attrs.tolerance);
  let correct = 0;
  let filled = 0;
  const results = items.map((it) => {
    const c = checkPhysAnswer(it, given[it.key] ?? '', tol);
    if (!c.empty) filled++;
    if (c.ok) correct++;
    return c.ok;
  });
  return { correct, total: items.length, filled, results };
}

export function physCalcTotal(attrs: PhysCalcAttrsLike): number {
  return attrs.taskMode ? physItems(attrs).filter((i) => i.si !== null).length : 0;
}

export function normalizePhysKind(raw: unknown): PhysKind {
  return raw === 'convert' ? 'convert' : 'formula';
}

export function physSaveMode(raw: unknown): SciSaveMode {
  return normalizeSciSaveMode(raw);
}

// ---------------------------------------------------------------------------
// Vorlagen
// ---------------------------------------------------------------------------

export interface PhysPreset {
  id: string;
  group: string;
  name: string;
  formula: string;
  unknown: string;
  vars: Partial<PhysVar>[];
}

const v = (name: string, label: string, unit: string, value = '', fixed = false): Partial<PhysVar> => ({ name, label, unit, value, fixed });

export const PHYS_PRESETS: PhysPreset[] = [
  { id: 'speed', group: 'Mechanik', name: 'Geschwindigkeit v = s / t', formula: 'v = s / t', unknown: 'v', vars: [v('v', 'Geschwindigkeit', 'km/h'), v('s', 'Weg', 'km', '120'), v('t', 'Zeit', 'h', '1,5')] },
  { id: 'accel', group: 'Mechanik', name: 'Beschleunigung a = Δv / Δt', formula: 'a = Δv / Δt', unknown: 'a', vars: [v('a', 'Beschleunigung', 'm/s²'), v('Δv', 'Geschwindigkeitsänderung', 'km/h', '100'), v('Δt', 'Zeitspanne', 's', '8')] },
  { id: 'newton', group: 'Mechanik', name: 'Kraft F = m · a', formula: 'F = m · a', unknown: 'F', vars: [v('F', 'Kraft', 'N'), v('m', 'Masse', 'kg', '1200'), v('a', 'Beschleunigung', 'm/s²', '2,5')] },
  { id: 'weight', group: 'Mechanik', name: 'Gewichtskraft F_G = m · g', formula: 'F_G = m · g', unknown: 'F_G', vars: [v('F_G', 'Gewichtskraft', 'N'), v('m', 'Masse', 'kg', '70'), v('g', 'Fallbeschleunigung', 'm/s²', '9,81', true)] },
  { id: 'freefall', group: 'Mechanik', name: 'Freier Fall s = ½ · g · t²', formula: 's = 1/2 · g · t²', unknown: 't', vars: [v('s', 'Fallhöhe', 'm', '20'), v('g', 'Fallbeschleunigung', 'm/s²', '9,81', true), v('t', 'Fallzeit', 's')] },
  { id: 'ekin', group: 'Mechanik', name: 'Kinetische Energie E_kin = ½ · m · v²', formula: 'E_kin = 1/2 · m · v²', unknown: 'E_kin', vars: [v('E_kin', 'kinetische Energie', 'kJ'), v('m', 'Masse', 'kg', '1000'), v('v', 'Geschwindigkeit', 'km/h', '50')] },
  { id: 'epot', group: 'Mechanik', name: 'Lageenergie E_pot = m · g · h', formula: 'E_pot = m · g · h', unknown: 'E_pot', vars: [v('E_pot', 'Lageenergie', 'J'), v('m', 'Masse', 'kg', '2'), v('g', 'Fallbeschleunigung', 'm/s²', '9,81', true), v('h', 'Höhe', 'm', '10')] },
  { id: 'power', group: 'Mechanik', name: 'Leistung P = W / t', formula: 'P = W / t', unknown: 'P', vars: [v('P', 'Leistung', 'W'), v('W', 'Arbeit', 'kJ', '30'), v('t', 'Zeit', 's', '60')] },
  { id: 'hooke', group: 'Mechanik', name: 'Federkraft F = D · s', formula: 'F = D · s', unknown: 'F', vars: [v('F', 'Kraft', 'N'), v('D', 'Federkonstante', 'N/m', '200'), v('s', 'Auslenkung', 'cm', '5')] },
  { id: 'density', group: 'Mechanik', name: 'Dichte ρ = m / V', formula: 'ρ = m / V', unknown: 'ρ', vars: [v('ρ', 'Dichte', 'g/cm³'), v('m', 'Masse', 'g', '540'), v('V', 'Volumen', 'cm³', '200')] },
  { id: 'pressure', group: 'Mechanik', name: 'Druck p = F / A', formula: 'p = F / A', unknown: 'p', vars: [v('p', 'Druck', 'hPa'), v('F', 'Kraft', 'N', '500'), v('A', 'Fläche', 'cm²', '250')] },
  { id: 'ohm', group: 'Elektrizität', name: 'Ohmsches Gesetz U = R · I', formula: 'U = R · I', unknown: 'I', vars: [v('U', 'Spannung', 'V', '230'), v('R', 'Widerstand', 'Ω', '46'), v('I', 'Stromstärke', 'A')] },
  { id: 'epower', group: 'Elektrizität', name: 'Elektrische Leistung P = U · I', formula: 'P = U · I', unknown: 'P', vars: [v('P', 'Leistung', 'W'), v('U', 'Spannung', 'V', '230'), v('I', 'Stromstärke', 'A', '0,5')] },
  { id: 'eenergy', group: 'Elektrizität', name: 'Elektrische Energie E = P · t', formula: 'E = P · t', unknown: 'E', vars: [v('E', 'Energie', 'kWh'), v('P', 'Leistung', 'W', '2000'), v('t', 'Zeit', 'min', '30')] },
  { id: 'charge', group: 'Elektrizität', name: 'Ladung Q = I · t', formula: 'Q = I · t', unknown: 'Q', vars: [v('Q', 'Ladung', 'C'), v('I', 'Stromstärke', 'mA', '200'), v('t', 'Zeit', 'min', '5')] },
  { id: 'heat', group: 'Wärme', name: 'Wärme Q = c · m · ΔT', formula: 'Q = c · m · ΔT', unknown: 'Q', vars: [v('Q', 'Wärme', 'kJ'), v('c', 'spez. Wärmekapazität', 'J/(kg·K)', '4190'), v('m', 'Masse', 'kg', '1,5'), v('ΔT', 'Temperaturänderung', 'K', '80')] },
  { id: 'gas', group: 'Wärme', name: 'Ideales Gas p · V = n · R · T', formula: 'p · V = n · R · T', unknown: 'V', vars: [v('p', 'Druck', 'hPa', '1013'), v('V', 'Volumen', 'l'), v('n', 'Stoffmenge', 'mol', '1'), v('R', 'Gaskonstante', 'J/(mol·K)', '8,314', true), v('T', 'Temperatur', '°C', '25')] },
  { id: 'wave', group: 'Wellen und Optik', name: 'Welle c = λ · f', formula: 'c = λ · f', unknown: 'λ', vars: [v('c', 'Ausbreitungsgeschwindigkeit', 'm/s', '343'), v('λ', 'Wellenlänge', 'm'), v('f', 'Frequenz', 'Hz', '440')] },
  { id: 'lens', group: 'Wellen und Optik', name: 'Linsengleichung 1/f = 1/g + 1/b', formula: '1/f = 1/g + 1/b', unknown: 'b', vars: [v('f', 'Brennweite', 'cm', '10'), v('g', 'Gegenstandsweite', 'cm', '30'), v('b', 'Bildweite', 'cm')] },
  { id: 'molar', group: 'Chemie-Rechnen', name: 'Stoffmenge n = m / M', formula: 'n = m / M', unknown: 'n', vars: [v('n', 'Stoffmenge', 'mol'), v('m', 'Masse', 'g', '36'), v('M', 'molare Masse', 'g/mol', '18,02')] },
  { id: 'conc', group: 'Chemie-Rechnen', name: 'Konzentration c = n / V', formula: 'c = n / V', unknown: 'c', vars: [v('c', 'Konzentration', 'mol/l'), v('n', 'Stoffmenge', 'mmol', '250'), v('V', 'Volumen', 'ml', '500')] },
  { id: 'molvol', group: 'Chemie-Rechnen', name: 'Gasvolumen V = n · V_m', formula: 'V = n · V_m', unknown: 'V', vars: [v('V', 'Volumen', 'l'), v('n', 'Stoffmenge', 'mol', '0,5'), v('V_m', 'molares Volumen', 'l/mol', '22,414', true)] },
];

export function physPreset(id: string): Partial<PhysCalcAttrsLike> | null {
  const p = PHYS_PRESETS.find((x) => x.id === id);
  if (!p) return null;
  return {
    kind: 'formula',
    title: p.name.replace(/\s+[^\s]+ = .*$/, '') || p.name,
    formula: p.formula,
    unknown: p.unknown,
    variables: p.vars.map((x) => ({ ...defaultPhysVar(x.name!), ...x })),
  };
}

export function physCalcToPlainText(attrs: PhysCalcAttrsLike): string {
  const lines: string[] = [];
  if (attrs.title) lines.push(attrs.title);
  if (attrs.prompt) lines.push(attrs.prompt);
  if (attrs.kind === 'convert') {
    for (const c of parseConversions(attrs.conversions ?? '')) {
      lines.push(`${c.value !== null ? formatNumber(c.value, 8) : '?'} ${c.fromUnit} = ? ${c.toUnit}`);
    }
  } else {
    lines.push(String(attrs.formula ?? ''));
    for (const v of normalizePhysVars(attrs.variables)) {
      lines.push(`${v.name}${v.label ? ` (${v.label})` : ''}${v.value ? ` = ${v.value}${/[a-zA-Zµ°Ω%]/.test(v.value) ? '' : ` ${v.unit}`}` : ''}`);
    }
  }
  return lines.join('\n');
}
