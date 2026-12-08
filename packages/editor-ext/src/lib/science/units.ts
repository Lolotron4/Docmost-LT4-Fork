// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einheiten für den Physik-Block: SI-Basisdimensionen, Vorsätze (k, m, µ …),
 * abgeleitete und gebräuchliche Einheiten (km/h, kWh, bar, °C …),
 * Einheitenausdrücke ("m/s²", "kg·m/s^2", "J/(mol·K)") und Größen mit
 * deutscher Zahlenschreibweise ("3,5·10³ km/h").
 */

/** Exponenten von m, kg, s, A, K, mol, cd */
export type Dim = [number, number, number, number, number, number, number];
export const DIM_NONE: Dim = [0, 0, 0, 0, 0, 0, 0];

export interface UnitDef {
  factor: number;
  dim: Dim;
  /** Nullpunktverschiebung (°C, °F): SI = (Wert + offset) · factor */
  offset?: number;
  prefix?: boolean;
}

const d = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0, cd = 0): Dim => [m, kg, s, A, K, mol, cd];

export const UNITS: Record<string, UnitDef> = {
  m: { factor: 1, dim: d(1), prefix: true },
  g: { factor: 1e-3, dim: d(0, 1), prefix: true },
  s: { factor: 1, dim: d(0, 0, 1), prefix: true },
  A: { factor: 1, dim: d(0, 0, 0, 1), prefix: true },
  K: { factor: 1, dim: d(0, 0, 0, 0, 1), prefix: true },
  mol: { factor: 1, dim: d(0, 0, 0, 0, 0, 1), prefix: true },
  cd: { factor: 1, dim: d(0, 0, 0, 0, 0, 0, 1) },
  Hz: { factor: 1, dim: d(0, 0, -1), prefix: true },
  N: { factor: 1, dim: d(1, 1, -2), prefix: true },
  Pa: { factor: 1, dim: d(-1, 1, -2), prefix: true },
  J: { factor: 1, dim: d(2, 1, -2), prefix: true },
  W: { factor: 1, dim: d(2, 1, -3), prefix: true },
  C: { factor: 1, dim: d(0, 0, 1, 1), prefix: true },
  V: { factor: 1, dim: d(2, 1, -3, -1), prefix: true },
  'Ω': { factor: 1, dim: d(2, 1, -3, -2), prefix: true },
  Ohm: { factor: 1, dim: d(2, 1, -3, -2), prefix: true },
  F: { factor: 1, dim: d(-2, -1, 4, 2), prefix: true },
  S: { factor: 1, dim: d(-2, -1, 3, 2), prefix: true },
  T: { factor: 1, dim: d(0, 1, -2, -1), prefix: true },
  Wb: { factor: 1, dim: d(2, 1, -2, -1), prefix: true },
  H: { factor: 1, dim: d(2, 1, -2, -2), prefix: true },
  Bq: { factor: 1, dim: d(0, 0, -1), prefix: true },
  Gy: { factor: 1, dim: d(2, 0, -2), prefix: true },
  Sv: { factor: 1, dim: d(2, 0, -2), prefix: true },
  dpt: { factor: 1, dim: d(-1) },
  l: { factor: 1e-3, dim: d(3), prefix: true },
  L: { factor: 1e-3, dim: d(3), prefix: true },
  min: { factor: 60, dim: d(0, 0, 1) },
  h: { factor: 3600, dim: d(0, 0, 1) },
  d: { factor: 86400, dim: d(0, 0, 1) },
  a: { factor: 31557600, dim: d(0, 0, 1) },
  t: { factor: 1000, dim: d(0, 1), prefix: true },
  u: { factor: 1.66053906660e-27, dim: d(0, 1) },
  bar: { factor: 1e5, dim: d(-1, 1, -2), prefix: true },
  atm: { factor: 101325, dim: d(-1, 1, -2) },
  mmHg: { factor: 133.322, dim: d(-1, 1, -2) },
  eV: { factor: 1.602176634e-19, dim: d(2, 1, -2), prefix: true },
  cal: { factor: 4.184, dim: d(2, 1, -2), prefix: true },
  Wh: { factor: 3600, dim: d(2, 1, -2), prefix: true },
  Ah: { factor: 3600, dim: d(0, 0, 1, 1), prefix: true },
  PS: { factor: 735.49875, dim: d(2, 1, -3) },
  ha: { factor: 1e4, dim: d(2) },
  ar: { factor: 100, dim: d(2) },
  AE: { factor: 1.495978707e11, dim: d(1) },
  Lj: { factor: 9.4607304725808e15, dim: d(1) },
  ly: { factor: 9.4607304725808e15, dim: d(1) },
  pc: { factor: 3.0856775814913673e16, dim: d(1) },
  'Å': { factor: 1e-10, dim: d(1) },
  M: { factor: 1000, dim: d(-3, 0, 0, 0, 0, 1) },
  '°C': { factor: 1, dim: d(0, 0, 0, 0, 1), offset: 273.15 },
  '°F': { factor: 5 / 9, dim: d(0, 0, 0, 0, 1), offset: 459.67 },
  '°': { factor: Math.PI / 180, dim: DIM_NONE },
  rad: { factor: 1, dim: DIM_NONE },
  '%': { factor: 0.01, dim: DIM_NONE },
  '‰': { factor: 0.001, dim: DIM_NONE },
  ppm: { factor: 1e-6, dim: DIM_NONE },
};

const PREFIXES: Record<string, number> = {
  Q: 1e30, R: 1e27, Y: 1e24, Z: 1e21, E: 1e18, P: 1e15, T: 1e12, G: 1e9, M: 1e6, k: 1e3, h: 1e2, da: 1e1,
  d: 1e-1, c: 1e-2, m: 1e-3, 'µ': 1e-6, 'μ': 1e-6, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18, z: 1e-21, y: 1e-24,
};

export interface UnitValue {
  factor: number;
  dim: Dim;
  offset: number;
}

function lookupUnit(name: string): UnitValue | null {
  const direct = UNITS[name];
  if (direct) return { factor: direct.factor, dim: direct.dim, offset: direct.offset ?? 0 };
  for (const [p, f] of Object.entries(PREFIXES).sort((a, b) => b[0].length - a[0].length)) {
    if (!name.startsWith(p)) continue;
    const base = UNITS[name.slice(p.length)];
    if (base?.prefix) return { factor: base.factor * f, dim: base.dim, offset: 0 };
  }
  return null;
}

const SUP_MAP: Record<string, string> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-' };
const normSup = (s: string) => s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^' + m.split('').map((c) => SUP_MAP[c]).join(''));

/** Einheitenausdruck lesen. Leer = dimensionslos. */
export function parseUnit(raw: string): UnitValue | null {
  const s = normSup(String(raw ?? '').trim()).replace(/\s*([·*•⋅/])\s*/g, '$1');
  if (!s || s === '1') return { factor: 1, dim: [...DIM_NONE] as Dim, offset: 0 };
  // Temperaturen mit Nullpunkt nur allein
  const single = lookupUnit(s);
  if (single) return single;
  let i = 0;
  const parseFactor = (): UnitValue | null => {
    if (s[i] === '(') {
      i++;
      const inner = parseProduct();
      if (!inner || s[i] !== ')') return null;
      i++;
      return applyPow(inner);
    }
    let name = '';
    while (i < s.length && !'·*•⋅/()^ '.includes(s[i]) && !/[0-9-]/.test(s[i])) name += s[i++];
    if (!name) {
      // "1/s"
      if (s[i] === '1') {
        i++;
        return { factor: 1, dim: [...DIM_NONE] as Dim, offset: 0 };
      }
      return null;
    }
    const u = lookupUnit(name);
    if (!u) return null;
    return applyPow({ factor: u.factor, dim: [...u.dim] as Dim, offset: 0 });
  };
  const applyPow = (u: UnitValue): UnitValue => {
    let p: number | null = null;
    const m = s.slice(i).match(/^\^?(-?\d+)/);
    if (m && (m[0].startsWith('^') || /\d/.test(m[0][0]))) {
      p = Number(m[1]);
      i += m[0].length;
    }
    if (p === null) return u;
    return { factor: Math.pow(u.factor, p), dim: u.dim.map((x) => x * p!) as Dim, offset: 0 };
  };
  const parseProduct = (): UnitValue | null => {
    let acc = parseFactor();
    if (!acc) return null;
    while (i < s.length && s[i] !== ')') {
      const op = s[i];
      if ('·*•⋅ '.includes(op)) {
        i++;
        const f = parseFactor();
        if (!f) return null;
        acc = { factor: acc.factor * f.factor, dim: acc.dim.map((x, k) => x + f.dim[k]) as Dim, offset: 0 };
      } else if (op === '/') {
        i++;
        const f = parseFactor();
        if (!f) return null;
        acc = { factor: acc.factor / f.factor, dim: acc.dim.map((x, k) => x - f.dim[k]) as Dim, offset: 0 };
      } else return null;
    }
    return acc;
  };
  const r = parseProduct();
  return r && i === s.length ? r : null;
}

export const sameDim = (a: Dim, b: Dim) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

/** Wert in einer Einheit → SI */
export const toSI = (v: number, u: UnitValue) => (v + u.offset) * u.factor;
/** SI → Wert in einer Einheit */
export const fromSI = (v: number, u: UnitValue) => v / u.factor - u.offset;

// ---------------------------------------------------------------------------
// Zahlen
// ---------------------------------------------------------------------------

/** Zahl in deutscher oder englischer Schreibweise: "3,5", "1.200,5", "2,5·10^3", "4e-3", "1,6·10⁻¹⁹". */
export function parseNumber(raw: string): number | null {
  let s = normSup(String(raw ?? '').trim()).replace(/\s+/g, '');
  if (!s) return null;
  let exp = 0;
  const em = s.match(/(?:[·*×x]10\^?\(?(-?\d+)\)?)$/);
  if (em) {
    exp = Number(em[1]);
    s = s.slice(0, s.length - em[0].length);
  }
  // Tausenderpunkte ("1.200,5") vs. Dezimalpunkt
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
  s = s.replace(',', '.');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const v = Number(s) * Math.pow(10, exp);
  return Number.isFinite(v) ? v : null;
}

/** Größe "72 km/h" → Zahl + Einheitentext */
export function splitQuantity(raw: string): { value: number | null; unit: string } {
  const s = String(raw ?? '').trim();
  const m = s.match(/^([-+]?[\d.,]+(?:\s*(?:[eE][-+]?\d+|[·*×x]\s*10\s*\^?\(?-?\d+\)?|[·*×x]\s*10[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+))?)\s*(.*)$/);
  if (!m) return { value: null, unit: s };
  return { value: parseNumber(m[1]), unit: m[2].trim() };
}

const SUP_OUT: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };

/** Deutsche Ausgabe mit signifikanten Stellen, sehr groß/klein als "1,23·10⁵". */
export function formatNumber(v: number, sig = 4): string {
  if (!Number.isFinite(v)) return '–';
  if (v === 0) return '0';
  const abs = Math.abs(v);
  const e = Math.floor(Math.log10(abs));
  if (e >= 6 || e <= -4) {
    const mant = v / Math.pow(10, e);
    let ms = Number(mant.toPrecision(sig)).toString();
    let ee = e;
    if (Math.abs(Number(ms)) >= 10) {
      ms = Number((Number(ms) / 10).toPrecision(sig)).toString();
      ee++;
    }
    return `${ms.replace('.', ',')}·10${String(ee).split('').map((c) => SUP_OUT[c]).join('')}`;
  }
  const r = Number(v.toPrecision(sig));
  const str = r.toLocaleString('de-DE', { maximumFractionDigits: 12, useGrouping: abs >= 10000 });
  return str;
}

// ---------------------------------------------------------------------------
// Vorschläge je Größe (für Auswahllisten)
// ---------------------------------------------------------------------------

export const UNIT_SUGGESTIONS: { label: string; units: string[] }[] = [
  { label: 'Länge', units: ['m', 'km', 'cm', 'mm', 'µm', 'nm', 'dm', 'AE', 'Lj'] },
  { label: 'Masse', units: ['kg', 'g', 'mg', 't', 'u'] },
  { label: 'Zeit', units: ['s', 'ms', 'min', 'h', 'd', 'a'] },
  { label: 'Geschwindigkeit', units: ['m/s', 'km/h', 'km/s'] },
  { label: 'Beschleunigung', units: ['m/s²'] },
  { label: 'Kraft', units: ['N', 'kN', 'mN'] },
  { label: 'Energie', units: ['J', 'kJ', 'MJ', 'Wh', 'kWh', 'eV', 'cal', 'kcal'] },
  { label: 'Leistung', units: ['W', 'kW', 'MW', 'mW', 'PS'] },
  { label: 'Druck', units: ['Pa', 'hPa', 'kPa', 'bar', 'mbar', 'atm'] },
  { label: 'Fläche', units: ['m²', 'cm²', 'mm²', 'km²', 'ha'] },
  { label: 'Volumen', units: ['m³', 'l', 'ml', 'cm³', 'dm³'] },
  { label: 'Dichte', units: ['kg/m³', 'g/cm³', 'g/l'] },
  { label: 'Temperatur', units: ['K', '°C', '°F'] },
  { label: 'Stromstärke', units: ['A', 'mA', 'kA'] },
  { label: 'Spannung', units: ['V', 'mV', 'kV'] },
  { label: 'Widerstand', units: ['Ω', 'kΩ', 'MΩ'] },
  { label: 'Ladung', units: ['C', 'mAh', 'Ah'] },
  { label: 'Frequenz', units: ['Hz', 'kHz', 'MHz'] },
  { label: 'Stoffmenge', units: ['mol', 'mmol'] },
  { label: 'Molare Masse', units: ['g/mol', 'kg/mol'] },
  { label: 'Konzentration', units: ['mol/l', 'mmol/l', 'g/l'] },
  { label: 'Winkel', units: ['°', 'rad'] },
  { label: 'Brechkraft', units: ['dpt'] },
];

/** Passende Einheiten zu einer Dimension (für die Auswahl beim Eingeben). */
export function unitsForDim(dim: Dim): string[] {
  const out: string[] = [];
  for (const g of UNIT_SUGGESTIONS) {
    for (const u of g.units) {
      const p = parseUnit(u);
      if (p && sameDim(p.dim, dim) && !out.includes(u)) out.push(u);
    }
  }
  return out;
}

/** Name der Größe zu einer Dimension ("Kraft"), falls bekannt. */
export function dimLabel(dim: Dim): string | null {
  for (const g of UNIT_SUGGESTIONS) {
    const p = parseUnit(g.units[0]);
    if (p && sameDim(p.dim, dim)) return g.label;
  }
  return sameDim(dim, DIM_NONE) ? 'ohne Einheit' : null;
}
