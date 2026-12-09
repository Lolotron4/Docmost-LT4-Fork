// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltungssimulator: Datenmodell. Bauteile liegen zwischen zwei
 * Rasterpunkten (a → b), Drähte verbinden Rasterpunkte. Alle Werte in
 * SI-Einheiten (Ω, V, A, F, H, W, Hz).
 */
import { formatNumber, parseNumber, splitQuantity } from '../science/units';

export type Pt = [number, number];

export type CircuitElType =
  | 'wire'
  | 'battery'
  | 'acsource'
  | 'resistor'
  | 'rheostat'
  | 'lamp'
  | 'switch'
  | 'button'
  | 'switch2'
  | 'diode'
  | 'led'
  | 'capacitor'
  | 'inductor'
  | 'fuse'
  | 'ammeter'
  | 'voltmeter'
  | 'wattmeter'
  | 'ground'
  | 'and'
  | 'or'
  | 'not'
  | 'nand'
  | 'nor'
  | 'xor'
  | 'xnor'
  | 'logicin'
  | 'clock'
  | 'logicout'
  | 'display'
  | 'pin'
  | 'chip';

export type GateType = 'and' | 'or' | 'not' | 'nand' | 'nor' | 'xor' | 'xnor';
export const GATE_TYPES: GateType[] = ['and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor'];
export const isGateType = (t: string): t is GateType => (GATE_TYPES as string[]).includes(t);

export interface CircuitElement {
  id: string;
  type: CircuitElType;
  a: Pt;
  b: Pt;
  /** Kennzeichen wie "R1" (leer = automatisch) */
  label?: string;
  /** Wert für Lesende ausblenden (z. B. gesuchter Widerstand) */
  hideValue?: boolean;
  /** Bauteilwerte (SI) bzw. Zustände (Schalter) */
  v?: Record<string, number>;
  /** Baustein: Verweis auf die Bausteinbeschreibung (attrs.chips) */
  chip?: string;
  /** nur intern (aufgelöste Bausteine): feste Anschlusspunkte und Versorgung */
  pts?: Pt[];
  pw?: [Pt, Pt];
}

/**
 * Baustein (IC): fertige Logik-Chips (gates + vcc/gnd) oder eigene
 * Schaltungen (elements mit Pin-Elementen, deren Kennzeichen = Pin-Name).
 */
export interface CircuitChipDef {
  id: string;
  name: string;
  description?: string;
  /** Pin-Namen, Index = Pin-Nummer − 1 */
  pins: string[];
  gates?: { type: GateType; in: number[]; out: number }[];
  vcc?: number;
  gnd?: number;
  elements?: CircuitElement[];
  /** in eigenen Bausteinen verwendete Bausteine */
  chips?: Record<string, CircuitChipDef>;
  /** eigene Pin-Reihenfolge (IDs der Pin-Elemente, Index = Pin-Nummer − 1) */
  pinOrder?: string[];
}

export interface CircuitPropDef {
  key: string;
  label: string;
  unit: string;
  def: number;
  min?: number;
  max?: number;
  /** Anzeige im Bauteil-Text */
  main?: boolean;
}

export interface CircuitTypeDef {
  type: CircuitElType;
  name: string;
  prefix: string;
  props: CircuitPropDef[];
  /** Standardlänge in Rasterpunkten */
  len: number;
  /** nur waagerecht/senkrecht (dritter Anschluss liegt im Raster) */
  axisOnly?: boolean;
  /** nur ein Anschluss (Masse) */
  single?: boolean;
}

export const CIRCUIT_TYPES: Record<CircuitElType, CircuitTypeDef> = {
  wire: { type: 'wire', name: 'Draht', prefix: '', props: [], len: 2 },
  battery: {
    type: 'battery',
    name: 'Gleichspannungsquelle',
    prefix: 'G',
    len: 4,
    props: [
      { key: 'U', label: 'Spannung', unit: 'V', def: 12, min: -1e6, max: 1e6, main: true },
      { key: 'Ri', label: 'Innenwiderstand', unit: 'Ω', def: 0, min: 0, max: 1e6 },
    ],
  },
  acsource: {
    type: 'acsource',
    name: 'Wechselspannungsquelle',
    prefix: 'G',
    len: 4,
    props: [
      { key: 'U', label: 'Effektivwert', unit: 'V', def: 12, min: 0, max: 1e6, main: true },
      { key: 'f', label: 'Frequenz', unit: 'Hz', def: 50, min: 0.001, max: 1e6, main: true },
    ],
  },
  resistor: {
    type: 'resistor',
    name: 'Widerstand',
    prefix: 'R',
    len: 4,
    props: [{ key: 'R', label: 'Widerstand', unit: 'Ω', def: 100, min: 1e-3, max: 1e12, main: true }],
  },
  rheostat: {
    type: 'rheostat',
    name: 'Einstellbarer Widerstand',
    prefix: 'R',
    len: 4,
    props: [
      { key: 'R', label: 'Widerstand', unit: 'Ω', def: 500, min: 1e-3, max: 1e12, main: true },
      { key: 'Rmin', label: 'Kleinster Wert', unit: 'Ω', def: 10, min: 1e-3, max: 1e12 },
      { key: 'Rmax', label: 'Größter Wert', unit: 'Ω', def: 1000, min: 1e-3, max: 1e12 },
    ],
  },
  lamp: {
    type: 'lamp',
    name: 'Lampe',
    prefix: 'E',
    len: 4,
    props: [
      { key: 'Un', label: 'Nennspannung', unit: 'V', def: 12, min: 0.01, max: 1e6, main: true },
      { key: 'Pn', label: 'Nennleistung', unit: 'W', def: 6, min: 1e-4, max: 1e6, main: true },
    ],
  },
  switch: {
    type: 'switch',
    name: 'Schalter',
    prefix: 'S',
    len: 4,
    props: [{ key: 'closed', label: 'Geschlossen', unit: '', def: 0 }],
  },
  button: { type: 'button', name: 'Taster', prefix: 'S', len: 4, props: [] },
  switch2: {
    type: 'switch2',
    name: 'Wechselschalter',
    prefix: 'S',
    len: 4,
    axisOnly: true,
    props: [{ key: 'pos', label: 'Stellung', unit: '', def: 0 }],
  },
  diode: {
    type: 'diode',
    name: 'Diode',
    prefix: 'D',
    len: 4,
    props: [{ key: 'Uf', label: 'Durchlassspannung (bei 10 mA)', unit: 'V', def: 0.7, min: 0.05, max: 10 }],
  },
  led: {
    type: 'led',
    name: 'LED',
    prefix: 'LED',
    len: 4,
    props: [
      { key: 'Uf', label: 'Durchlassspannung (bei 20 mA)', unit: 'V', def: 2, min: 0.5, max: 10 },
      { key: 'Imax', label: 'Höchststrom', unit: 'A', def: 0.02, min: 1e-4, max: 10, main: true },
      { key: 'color', label: 'Farbe', unit: '', def: 0 },
    ],
  },
  capacitor: {
    type: 'capacitor',
    name: 'Kondensator',
    prefix: 'C',
    len: 4,
    props: [{ key: 'C', label: 'Kapazität', unit: 'F', def: 1e-3, min: 1e-12, max: 1e3, main: true }],
  },
  inductor: {
    type: 'inductor',
    name: 'Spule',
    prefix: 'L',
    len: 4,
    props: [
      { key: 'L', label: 'Induktivität', unit: 'H', def: 1, min: 1e-9, max: 1e4, main: true },
      { key: 'R', label: 'Drahtwiderstand', unit: 'Ω', def: 0, min: 0, max: 1e6 },
    ],
  },
  fuse: {
    type: 'fuse',
    name: 'Sicherung',
    prefix: 'F',
    len: 4,
    props: [{ key: 'In', label: 'Nennstrom', unit: 'A', def: 1, min: 1e-3, max: 1e4, main: true }],
  },
  ammeter: { type: 'ammeter', name: 'Strommesser', prefix: 'A', len: 4, props: [] },
  voltmeter: { type: 'voltmeter', name: 'Spannungsmesser', prefix: 'V', len: 4, props: [] },
  wattmeter: { type: 'wattmeter', name: 'Leistungsmesser', prefix: 'P', len: 4, axisOnly: true, props: [] },
  ground: { type: 'ground', name: 'Masse (0 V)', prefix: '', len: 2, single: true, props: [] },
  and: { type: 'and', name: 'UND-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  or: { type: 'or', name: 'ODER-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  not: { type: 'not', name: 'NICHT-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  nand: { type: 'nand', name: 'NAND-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  nor: { type: 'nor', name: 'NOR-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  xor: { type: 'xor', name: 'XOR-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  xnor: { type: 'xnor', name: 'XNOR-Gatter', prefix: 'U', len: 4, axisOnly: true, props: [] },
  logicin: {
    type: 'logicin',
    name: 'Logikeingang',
    prefix: 'E',
    len: 2,
    single: true,
    props: [{ key: 'on', label: 'Zustand', unit: '', def: 0 }],
  },
  clock: {
    type: 'clock',
    name: 'Takt',
    prefix: 'T',
    len: 2,
    single: true,
    props: [{ key: 'f', label: 'Frequenz', unit: 'Hz', def: 1, min: 0.01, max: 1e6, main: true }],
  },
  logicout: { type: 'logicout', name: 'Logiksonde', prefix: 'Y', len: 2, single: true, props: [] },
  display: {
    type: 'display',
    name: 'Dezimalanzeige',
    prefix: 'LCD',
    len: 6,
    props: [
      { key: 'bits', label: 'Bits', unit: '', def: 4, min: 1, max: 8 },
      { key: 'mode', label: 'Anzeige', unit: '', def: 0, min: 0, max: 2 },
    ],
  },
  pin: { type: 'pin', name: 'Baustein-Pin', prefix: 'P', len: 2, single: true, props: [] },
  chip: {
    type: 'chip',
    name: 'Baustein',
    prefix: 'IC',
    len: 8,
    props: [],
  },
};

/** Logikpegel: High = 5 V (ideale Gatter) */
export const LOGIC_HIGH = 5;
/** Breite eines Bausteins in Rasterpunkten */
export const CHIP_WIDTH = 8;

/** Fertige 74xx-Bausteine (14 Pins, VCC 14, GND 7) */
const quad = (type: GateType, outsFirst = false): CircuitChipDef['gates'] =>
  outsFirst
    ? [
        { type, in: [2, 3], out: 1 },
        { type, in: [5, 6], out: 4 },
        { type, in: [8, 9], out: 10 },
        { type, in: [11, 12], out: 13 },
      ]
    : [
        { type, in: [1, 2], out: 3 },
        { type, in: [4, 5], out: 6 },
        { type, in: [9, 10], out: 8 },
        { type, in: [12, 13], out: 11 },
      ];
const quadPins = ['1A', '1B', '1Y', '2A', '2B', '2Y', 'GND', '3Y', '3A', '3B', '4Y', '4A', '4B', 'VCC'];
const norPins = ['1Y', '1A', '1B', '2Y', '2A', '2B', 'GND', '3A', '3B', '3Y', '4A', '4B', '4Y', 'VCC'];
const hexPins = ['1A', '1Y', '2A', '2Y', '3A', '3Y', 'GND', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'VCC'];

export const BUILTIN_CHIPS: CircuitChipDef[] = [
  { id: '7400', name: '7400', description: '4× NAND (2 Eingänge)', pins: quadPins, gates: quad('nand'), vcc: 14, gnd: 7 },
  { id: '7402', name: '7402', description: '4× NOR (2 Eingänge)', pins: norPins, gates: quad('nor', true), vcc: 14, gnd: 7 },
  {
    id: '7404',
    name: '7404',
    description: '6× NICHT (Inverter)',
    pins: hexPins,
    gates: [
      { type: 'not', in: [1], out: 2 },
      { type: 'not', in: [3], out: 4 },
      { type: 'not', in: [5], out: 6 },
      { type: 'not', in: [9], out: 8 },
      { type: 'not', in: [11], out: 10 },
      { type: 'not', in: [13], out: 12 },
    ],
    vcc: 14,
    gnd: 7,
  },
  { id: '7408', name: '7408', description: '4× UND (2 Eingänge)', pins: quadPins, gates: quad('and'), vcc: 14, gnd: 7 },
  { id: '7432', name: '7432', description: '4× ODER (2 Eingänge)', pins: quadPins, gates: quad('or'), vcc: 14, gnd: 7 },
  { id: '7486', name: '7486', description: '4× XOR (2 Eingänge)', pins: quadPins, gates: quad('xor'), vcc: 14, gnd: 7 },
];

export const builtinChip = (id: string | undefined) => BUILTIN_CHIPS.find((c) => c.id === id) ?? null;

/** Farben der LED (Index in v.color) */
export const LED_COLORS: { name: string; color: string; uf: number }[] = [
  { name: 'Rot', color: '#ff3b30', uf: 2 },
  { name: 'Grün', color: '#34c759', uf: 2.2 },
  { name: 'Gelb', color: '#ffcc00', uf: 2.1 },
  { name: 'Blau', color: '#0a84ff', uf: 3.1 },
  { name: 'Weiß', color: '#f5f5f5', uf: 3.2 },
];

export const CIRCUIT_MAX_ELEMENTS = 300;
export const CIRCUIT_MIN_SIZE = 8;
export const CIRCUIT_MAX_SIZE = 120;

export const ptKey = (p: Pt) => `${p[0]},${p[1]}`;
export const samePt = (p: Pt, q: Pt) => p[0] === q[0] && p[1] === q[1];

export function createCircuitId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function createElementId(): string {
  return 'e' + Math.random().toString(36).slice(2, 9);
}

/** Wert eines Bauteils (mit Standardwert) */
export function elValue(el: CircuitElement, key: string): number {
  const def = CIRCUIT_TYPES[el.type]?.props.find((p) => p.key === key);
  const v = el.v?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (def?.min !== undefined && v < def.min) return def.min;
    if (def?.max !== undefined && v > def.max) return def.max;
    return v;
  }
  return def?.def ?? 0;
}

/**
 * Dritter Anschluss (Wechselschalter: zweiter Ausgang, Leistungsmesser:
 * Spannungspfad) – zwei Rasterpunkte neben b bzw. a, rechtwinklig zur Achse.
 */
export function thirdPoint(el: CircuitElement): Pt {
  const dx = Math.sign(el.b[0] - el.a[0]);
  const dy = Math.sign(el.b[1] - el.a[1]);
  // Senkrechte (links der Laufrichtung)
  const px = dy;
  const py = -dx;
  const base = el.type === 'wattmeter' ? el.a : el.b;
  return [base[0] + px * 2, base[1] + py * 2];
}

/** Alle Anschlusspunkte eines Bauteils */
export function elTerminals(el: CircuitElement): Pt[] {
  if (el.pts) return el.pts;
  if (el.type === 'display') return displayPinPoints(el);
  const t = CIRCUIT_TYPES[el.type];
  if (t?.single) return [el.a];
  if (el.type === 'chip') return chipPinPoints(el);
  if (isGateType(el.type)) return gateTerminals(el);
  if (el.type === 'switch2' || el.type === 'wattmeter') return [el.a, el.b, thirdPoint(el)];
  return [el.a, el.b];
}

/** Dezimalanzeige: Breite in Rasterpunkten */
export const DISPLAY_WIDTH = 6;
export const DISPLAY_MODES = ['Dezimal', 'Hexadezimal', 'BCD'] as const;

/** Anzahl Eingänge (1…8) */
export function displayBits(el: CircuitElement): number {
  return Math.max(1, Math.min(8, Math.round(el.v?.bits ?? 4)));
}

/** Eingänge links untereinander, höchstwertiges Bit oben */
export function displayPinPoints(el: CircuitElement): Pt[] {
  const n = displayBits(el);
  return Array.from({ length: n }, (_, k) => [el.a[0], el.a[1] + 2 * k] as Pt);
}

/** Anzeigetext aus den Bits (MSB zuerst) */
export function displayText(el: CircuitElement, bits: number[]): string {
  const n = bits.length;
  const value = bits.reduce((acc, b) => acc * 2 + (b ? 1 : 0), 0);
  const mode = Math.round(el.v?.mode ?? 0);
  if (mode === 1) return value.toString(16).toUpperCase().padStart(Math.ceil(n / 4), '0');
  if (mode === 2) {
    // BCD: je 4 Bits eine Ziffer, ungültige Tetraden als „E“
    const digits: string[] = [];
    for (let end = n; end > 0; end -= 4) {
      const start = Math.max(0, end - 4);
      const v = bits.slice(start, end).reduce((acc, b) => acc * 2 + (b ? 1 : 0), 0);
      digits.unshift(v > 9 ? 'E' : String(v));
    }
    return digits.join('');
  }
  return String(value).padStart(String(2 ** n - 1).length, ' ');
}

/** Gatter: Eingänge links (1 bzw. 2), Ausgang an b */
export function gateTerminals(el: CircuitElement): Pt[] {
  if (el.type === 'not') return [el.a, el.b];
  const dx = Math.sign(el.b[0] - el.a[0]);
  const dy = Math.sign(el.b[1] - el.a[1]);
  return [
    [el.a[0] + dy, el.a[1] - dx],
    [el.a[0] - dy, el.a[1] + dx],
    el.b,
  ];
}

/** Anzahl Pins eines Bausteins (gerade, 2…40) */
export function chipPinCount(el: CircuitElement): number {
  const n = Math.round(el.v?.pins ?? 14);
  return Math.max(2, Math.min(40, n + (n % 2)));
}

/** Pins wie beim DIP-Gehäuse: links 1…n/2 von oben, rechts weiter von unten */
export function chipPinPoints(el: CircuitElement): Pt[] {
  const n = chipPinCount(el);
  const half = n / 2;
  const out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    if (k < half) out.push([el.a[0], el.a[1] + 2 * k]);
    else out.push([el.a[0] + CHIP_WIDTH, el.a[1] + 2 * (n - 1 - k)]);
  }
  return out;
}

function isPt(p: unknown): p is Pt {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 10_000)
  );
}

export function normalizeElements(raw: unknown): CircuitElement[] {
  let list = raw;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: CircuitElement[] = [];
  const seen = new Set<string>();
  for (const e of list.slice(0, CIRCUIT_MAX_ELEMENTS)) {
    if (!e || typeof e !== 'object') continue;
    const type = (e as any).type;
    if (!CIRCUIT_TYPES[type as CircuitElType]) continue;
    const a = (e as any).a;
    const b = (e as any).b;
    if (!isPt(a) || !isPt(b)) continue;
    let id = typeof (e as any).id === 'string' && (e as any).id ? String((e as any).id).slice(0, 40) : createElementId();
    if (seen.has(id)) id = createElementId();
    seen.add(id);
    const v: Record<string, number> = {};
    const rawV = (e as any).v;
    if (rawV && typeof rawV === 'object') {
      for (const [k, val] of Object.entries(rawV)) {
        if (typeof val === 'number' && Number.isFinite(val)) v[k.slice(0, 20)] = val;
      }
    }
    const el: CircuitElement = {
      id,
      type,
      a: [Math.round(a[0]), Math.round(a[1])],
      b: [Math.round(b[0]), Math.round(b[1])],
    };
    if (type === 'chip') {
      if (typeof (e as any).chip !== 'string' || !(e as any).chip) continue;
      el.chip = String((e as any).chip).slice(0, 60);
      el.b = [el.a[0] + CHIP_WIDTH, el.a[1]];
    }
    if (typeof (e as any).label === 'string' && (e as any).label.trim()) el.label = (e as any).label.trim().slice(0, 20);
    if ((e as any).hideValue) el.hideValue = true;
    if (Object.keys(v).length) el.v = v;
    out.push(el);
  }
  return out;
}

/** Automatische Kennzeichen (R1, R2, E1 …) für Bauteile ohne eigenes */
export function circuitLabels(elements: CircuitElement[]): Record<string, string> {
  const count: Record<string, number> = {};
  const used = new Set(elements.map((e) => e.label).filter(Boolean) as string[]);
  const out: Record<string, string> = {};
  for (const el of elements) {
    const prefix = CIRCUIT_TYPES[el.type]?.prefix;
    if (!prefix) continue;
    if (el.label) {
      out[el.id] = el.label;
      continue;
    }
    let n = count[prefix] ?? 0;
    let label = '';
    do {
      n += 1;
      label = `${prefix}${n}`;
    } while (used.has(label));
    count[prefix] = n;
    used.add(label);
    out[el.id] = label;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Zahlen mit Vorsätzen
// ---------------------------------------------------------------------------

const PREFIXES: [number, string][] = [
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
];

/** 0,0213 A → "21,3 mA" */
export function formatSI(value: number, unit: string, sig = 3): string {
  if (!Number.isFinite(value)) return '–';
  if (Math.abs(value) < 1e-15) return `0 ${unit}`.trim();
  const abs = Math.abs(value);
  // Ohm, Farad, Henry, Hertz, Watt, Volt, Ampere: Vorsatz wählen
  let pick = PREFIXES[PREFIXES.length - 1];
  for (const p of PREFIXES) {
    if (abs >= p[0] * 0.9995) {
      pick = p;
      break;
    }
  }
  // Volt und Watt nicht über k hinaus, Hertz nicht unter 1
  if ((unit === 'Hz' || unit === 's') && pick[0] < 1) pick = [1, ''];
  return `${formatNumber(value / pick[0], sig)} ${pick[1]}${unit}`.trim();
}

/** "4,7k", "4,7 kΩ", "100m", "2.2µF" → SI-Zahl (Einheit optional) */
export function parseSI(raw: string, unit: string): number | null {
  const s = String(raw ?? '').trim().replace(/Ohm$/i, 'Ω');
  if (!s) return null;
  const q = splitQuantity(s);
  if (q.value === null) return null;
  let rest = q.unit.trim();
  if (unit && rest.endsWith(unit)) rest = rest.slice(0, rest.length - unit.length).trim();
  if (!rest) return q.value;
  const map: Record<string, number> = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, m: 1e-3, µ: 1e-6, u: 1e-6, μ: 1e-6, n: 1e-9, p: 1e-12 };
  if (rest.length === 1 && map[rest] !== undefined) return q.value * map[rest];
  return null;
}

export { parseNumber };

/** Haupttext eines Bauteils ("100 Ω", "12 V", "12 V / 6 W") */
export function elValueText(el: CircuitElement): string {
  const def = CIRCUIT_TYPES[el.type];
  if (!def) return '';
  if (el.type === 'lamp') return `${formatSI(elValue(el, 'Un'), 'V')} / ${formatSI(elValue(el, 'Pn'), 'W')}`;
  if (el.type === 'acsource') return `${formatSI(elValue(el, 'U'), 'V')} ~ ${formatSI(elValue(el, 'f'), 'Hz')}`;
  if (el.type === 'led') return LED_COLORS[Math.round(elValue(el, 'color'))]?.name ?? '';
  if (el.type === 'chip') return el.chip ?? '';
  if (el.type === 'display') return `${displayBits(el)} Bit, ${DISPLAY_MODES[Math.round(elValue(el, 'mode'))] ?? ''}`;
  if (el.type === 'logicin') return elValue(el, 'on') >= 0.5 ? '1' : '0';
  const main = def.props.filter((p) => p.main);
  return main.map((p) => formatSI(elValue(el, p.key), p.unit)).join(' / ');
}

/** Text-Fassung (Export, Suche) */
export function circuitToPlainText(attrs: { title?: string; prompt?: string; elements?: unknown }): string {
  const elements = normalizeElements(attrs?.elements);
  const labels = circuitLabels(elements);
  const parts = elements
    .filter((e) => CIRCUIT_TYPES[e.type].prefix)
    .map((e) => {
      const val = e.hideValue ? '?' : elValueText(e);
      return `${labels[e.id]}${val ? ` (${CIRCUIT_TYPES[e.type].name}, ${val})` : ` (${CIRCUIT_TYPES[e.type].name})`}`;
    });
  const head = [attrs?.title, attrs?.prompt].filter((x) => typeof x === 'string' && x.trim()).join(' – ');
  return [head || 'Schaltung', parts.join(', ')].filter(Boolean).join(': ');
}

// ---------------------------------------------------------------------------
// Bausteine
// ---------------------------------------------------------------------------

export const CIRCUIT_MAX_CHIPS = 40;

function normalizeChipDef(raw: any, depth: number): CircuitChipDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = typeof raw.id === 'string' ? raw.id.slice(0, 60) : '';
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!id || !name) return null;
  const pins = Array.isArray(raw.pins) ? raw.pins.slice(0, 40).map((p: unknown) => String(p ?? '').slice(0, 12)) : [];
  if (pins.length < 1) return null;
  const def: CircuitChipDef = { id, name, pins };
  if (typeof raw.description === 'string' && raw.description.trim()) def.description = raw.description.trim().slice(0, 200);
  const pinOk = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= pins.length;
  if (Array.isArray(raw.gates)) {
    def.gates = raw.gates
      .filter((g: any) => g && isGateType(g.type) && pinOk(g.out) && Array.isArray(g.in) && g.in.length >= 1 && g.in.every(pinOk))
      .slice(0, 40)
      .map((g: any) => ({ type: g.type, in: g.in.slice(0, 2), out: g.out }));
    if (pinOk(raw.vcc)) def.vcc = raw.vcc;
    if (pinOk(raw.gnd)) def.gnd = raw.gnd;
  }
  if (Array.isArray(raw.elements)) {
    def.elements = normalizeElements(raw.elements);
    if (Array.isArray(raw.pinOrder)) {
      const ids = raw.pinOrder.filter((x: unknown) => typeof x === 'string').slice(0, 40).map((x: string) => x.slice(0, 40));
      if (ids.length) def.pinOrder = ids;
    }
    if (depth < 3 && raw.chips && typeof raw.chips === 'object') {
      const inner = normalizeChips(raw.chips, depth + 1);
      if (Object.keys(inner).length) def.chips = inner;
    }
  }
  return def;
}

/** Bausteinbeschreibungen aus den Block-Attributen (id → Beschreibung) */
export function normalizeChips(raw: unknown, depth = 0): Record<string, CircuitChipDef> {
  let obj = raw;
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      return {};
    }
  }
  const out: Record<string, CircuitChipDef> = {};
  if (!obj || typeof obj !== 'object') return out;
  const list = Array.isArray(obj) ? obj : Object.values(obj as object);
  for (const r of list.slice(0, CIRCUIT_MAX_CHIPS)) {
    const def = normalizeChipDef(r, depth);
    if (def) out[def.id] = def;
  }
  return out;
}

export function chipDefFor(el: CircuitElement, chips: Record<string, CircuitChipDef>): CircuitChipDef | null {
  if (!el.chip) return null;
  return chips[el.chip] ?? builtinChip(el.chip);
}

/** Pins eines eigenen Bausteins: Pin-Elemente der Schaltung in Pin-Reihenfolge */
export function customChipPins(elements: CircuitElement[], pinOrder?: string[]): CircuitElement[] {
  const labels = circuitLabels(elements);
  const rank = (e: CircuitElement) => {
    const i = pinOrder ? pinOrder.indexOf(e.id) : -1;
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return elements
    .filter((e) => e.type === 'pin')
    .sort((p, q) => {
      // eigene Reihenfolge hat Vorrang
      if (rank(p) !== rank(q)) return rank(p) - rank(q);
      // Symbol links vom Anschluss (Eingänge) = linke Seite von oben,
      // die übrigen = rechte Seite von unten (wie DIP)
      const left = (e: CircuitElement) => e.b[0] <= e.a[0];
      if (left(p) !== left(q)) return left(p) ? -1 : 1;
      return left(p) ? p.a[1] - q.a[1] || p.a[0] - q.a[0] : q.a[1] - p.a[1] || p.a[0] - q.a[0];
    })
    .map((e) => ({ ...e, label: labels[e.id] }));
}

/**
 * Bausteine in einzelne Bauteile auflösen. Innere Bauteile bekommen eigene,
 * weit entfernte Rasterpunkte; Pins werden per Draht mit den äußeren
 * Anschlüssen verbunden.
 */
export function flattenCircuit(elements: CircuitElement[], chips: Record<string, CircuitChipDef>): CircuitElement[] {
  if (!elements.some((e) => e.type === 'chip')) return elements;
  const out: CircuitElement[] = [];
  let slot = 0;
  const expand = (list: CircuitElement[], defs: Record<string, CircuitChipDef>, prefix: string, depth: number) => {
    for (const el of list) {
      if (el.type !== 'chip') {
        out.push(prefix ? { ...el, id: prefix + el.id } : el);
        continue;
      }
      const def = chipDefFor(el, defs);
      if (!def || depth > 4 || out.length > 4000) continue;
      const pinPts = chipPinPoints(el);
      const id = prefix + el.id;
      if (def.gates) {
        const pw: [Pt, Pt] | undefined =
          def.vcc && def.gnd && pinPts[def.vcc - 1] && pinPts[def.gnd - 1] ? [pinPts[def.vcc - 1], pinPts[def.gnd - 1]] : undefined;
        def.gates.forEach((g, k) => {
          const ins = g.in.map((n) => pinPts[n - 1]).filter(Boolean);
          const o = pinPts[g.out - 1];
          if (!o || !ins.length) return;
          out.push({ id: `${id}/g${k}`, type: g.type, a: ins[0], b: o, pts: [...ins.slice(0, g.type === 'not' ? 1 : 2), o], pw });
        });
        continue;
      }
      if (!def.elements) continue;
      slot += 1;
      const dx = 100_000 * slot;
      const shift = (p: Pt): Pt => [p[0] + dx, p[1] + 100_000 * (depth + 1)];
      const inner = def.elements.map((e) => ({
        ...e,
        a: shift(e.a),
        b: shift(e.b),
        ...(e.pts ? { pts: e.pts.map(shift) } : {}),
        ...(e.pw ? { pw: [shift(e.pw[0]), shift(e.pw[1])] as [Pt, Pt] } : {}),
      }));
      const pins = customChipPins(def.elements, def.pinOrder);
      pins.forEach((p, k) => {
        const outer = pinPts[k];
        if (!outer) return;
        out.push({ id: `${id}/pin${k}`, type: 'wire', a: shift(p.a), b: outer });
      });
      expand(
        inner.filter((e) => e.type !== 'pin'),
        { ...defs, ...(def.chips ?? {}) },
        `${id}/`,
        depth + 1,
      );
    }
  };
  expand(elements, chips, '', 0);
  return out;
}
