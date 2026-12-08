// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Periodensystem: alle 118 Elemente mit deutschem Namen, Atommasse (IUPAC,
 * gerundet; [x] = Massenzahl des langlebigsten Isotops), Kategorie,
 * Gruppe/Periode, Elektronegativität (Pauling) und Zustand bei 20 °C.
 */

export type ElementCategory =
  | 'nonmetal'
  | 'noble'
  | 'alkali'
  | 'alkaline'
  | 'metalloid'
  | 'halogen'
  | 'transition'
  | 'post'
  | 'lanthanoid'
  | 'actinoid';

export type ElementState = 'solid' | 'liquid' | 'gas';

export interface ChemElement {
  z: number;
  symbol: string;
  name: string;
  /** Atommasse in u (g/mol) */
  mass: number;
  /** true: keine stabilen Isotope, Masse = Massenzahl */
  massApprox: boolean;
  category: ElementCategory;
  /** 1–18; Lanthanoide/Actinoide: 3 */
  group: number;
  period: number;
  /** Elektronegativität nach Pauling (null = unbekannt) */
  en: number | null;
  state: ElementState;
}

export const ELEMENT_CATEGORY_LABELS: Record<ElementCategory, string> = {
  alkali: 'Alkalimetalle',
  alkaline: 'Erdalkalimetalle',
  transition: 'Übergangsmetalle',
  post: 'Metalle (Hauptgruppen)',
  metalloid: 'Halbmetalle',
  nonmetal: 'Nichtmetalle',
  halogen: 'Halogene',
  noble: 'Edelgase',
  lanthanoid: 'Lanthanoide',
  actinoid: 'Actinoide',
};

// z|Symbol|Name|Masse|Kategorie|Gruppe|Periode|EN
const RAW = `1|H|Wasserstoff|1.008|nonmetal|1|1|2.20
2|He|Helium|4.0026|noble|18|1|
3|Li|Lithium|6.94|alkali|1|2|0.98
4|Be|Beryllium|9.0122|alkaline|2|2|1.57
5|B|Bor|10.81|metalloid|13|2|2.04
6|C|Kohlenstoff|12.011|nonmetal|14|2|2.55
7|N|Stickstoff|14.007|nonmetal|15|2|3.04
8|O|Sauerstoff|15.999|nonmetal|16|2|3.44
9|F|Fluor|18.998|halogen|17|2|3.98
10|Ne|Neon|20.180|noble|18|2|
11|Na|Natrium|22.990|alkali|1|3|0.93
12|Mg|Magnesium|24.305|alkaline|2|3|1.31
13|Al|Aluminium|26.982|post|13|3|1.61
14|Si|Silicium|28.085|metalloid|14|3|1.90
15|P|Phosphor|30.974|nonmetal|15|3|2.19
16|S|Schwefel|32.06|nonmetal|16|3|2.58
17|Cl|Chlor|35.45|halogen|17|3|3.16
18|Ar|Argon|39.948|noble|18|3|
19|K|Kalium|39.098|alkali|1|4|0.82
20|Ca|Calcium|40.078|alkaline|2|4|1.00
21|Sc|Scandium|44.956|transition|3|4|1.36
22|Ti|Titan|47.867|transition|4|4|1.54
23|V|Vanadium|50.942|transition|5|4|1.63
24|Cr|Chrom|51.996|transition|6|4|1.66
25|Mn|Mangan|54.938|transition|7|4|1.55
26|Fe|Eisen|55.845|transition|8|4|1.83
27|Co|Cobalt|58.933|transition|9|4|1.88
28|Ni|Nickel|58.693|transition|10|4|1.91
29|Cu|Kupfer|63.546|transition|11|4|1.90
30|Zn|Zink|65.38|transition|12|4|1.65
31|Ga|Gallium|69.723|post|13|4|1.81
32|Ge|Germanium|72.630|metalloid|14|4|2.01
33|As|Arsen|74.922|metalloid|15|4|2.18
34|Se|Selen|78.971|nonmetal|16|4|2.55
35|Br|Brom|79.904|halogen|17|4|2.96
36|Kr|Krypton|83.798|noble|18|4|3.00
37|Rb|Rubidium|85.468|alkali|1|5|0.82
38|Sr|Strontium|87.62|alkaline|2|5|0.95
39|Y|Yttrium|88.906|transition|3|5|1.22
40|Zr|Zirconium|91.224|transition|4|5|1.33
41|Nb|Niob|92.906|transition|5|5|1.6
42|Mo|Molybdän|95.95|transition|6|5|2.16
43|Tc|Technetium|98|transition|7|5|1.9
44|Ru|Ruthenium|101.07|transition|8|5|2.2
45|Rh|Rhodium|102.91|transition|9|5|2.28
46|Pd|Palladium|106.42|transition|10|5|2.20
47|Ag|Silber|107.87|transition|11|5|1.93
48|Cd|Cadmium|112.41|transition|12|5|1.69
49|In|Indium|114.82|post|13|5|1.78
50|Sn|Zinn|118.71|post|14|5|1.96
51|Sb|Antimon|121.76|metalloid|15|5|2.05
52|Te|Tellur|127.60|metalloid|16|5|2.1
53|I|Iod|126.90|halogen|17|5|2.66
54|Xe|Xenon|131.29|noble|18|5|2.6
55|Cs|Caesium|132.91|alkali|1|6|0.79
56|Ba|Barium|137.33|alkaline|2|6|0.89
57|La|Lanthan|138.91|lanthanoid|3|6|1.10
58|Ce|Cer|140.12|lanthanoid|3|6|1.12
59|Pr|Praseodym|140.91|lanthanoid|3|6|1.13
60|Nd|Neodym|144.24|lanthanoid|3|6|1.14
61|Pm|Promethium|145|lanthanoid|3|6|1.13
62|Sm|Samarium|150.36|lanthanoid|3|6|1.17
63|Eu|Europium|151.96|lanthanoid|3|6|1.2
64|Gd|Gadolinium|157.25|lanthanoid|3|6|1.2
65|Tb|Terbium|158.93|lanthanoid|3|6|1.1
66|Dy|Dysprosium|162.50|lanthanoid|3|6|1.22
67|Ho|Holmium|164.93|lanthanoid|3|6|1.23
68|Er|Erbium|167.26|lanthanoid|3|6|1.24
69|Tm|Thulium|168.93|lanthanoid|3|6|1.25
70|Yb|Ytterbium|173.05|lanthanoid|3|6|1.1
71|Lu|Lutetium|174.97|lanthanoid|3|6|1.27
72|Hf|Hafnium|178.49|transition|4|6|1.3
73|Ta|Tantal|180.95|transition|5|6|1.5
74|W|Wolfram|183.84|transition|6|6|2.36
75|Re|Rhenium|186.21|transition|7|6|1.9
76|Os|Osmium|190.23|transition|8|6|2.2
77|Ir|Iridium|192.22|transition|9|6|2.20
78|Pt|Platin|195.08|transition|10|6|2.28
79|Au|Gold|196.97|transition|11|6|2.54
80|Hg|Quecksilber|200.59|transition|12|6|2.00
81|Tl|Thallium|204.38|post|13|6|1.62
82|Pb|Blei|207.2|post|14|6|2.33
83|Bi|Bismut|208.98|post|15|6|2.02
84|Po|Polonium|209|post|16|6|2.0
85|At|Astat|210|halogen|17|6|2.2
86|Rn|Radon|222|noble|18|6|2.2
87|Fr|Francium|223|alkali|1|7|0.7
88|Ra|Radium|226|alkaline|2|7|0.9
89|Ac|Actinium|227|actinoid|3|7|1.1
90|Th|Thorium|232.04|actinoid|3|7|1.3
91|Pa|Protactinium|231.04|actinoid|3|7|1.5
92|U|Uran|238.03|actinoid|3|7|1.38
93|Np|Neptunium|237|actinoid|3|7|1.36
94|Pu|Plutonium|244|actinoid|3|7|1.28
95|Am|Americium|243|actinoid|3|7|1.13
96|Cm|Curium|247|actinoid|3|7|1.28
97|Bk|Berkelium|247|actinoid|3|7|1.3
98|Cf|Californium|251|actinoid|3|7|1.3
99|Es|Einsteinium|252|actinoid|3|7|1.3
100|Fm|Fermium|257|actinoid|3|7|1.3
101|Md|Mendelevium|258|actinoid|3|7|1.3
102|No|Nobelium|259|actinoid|3|7|1.3
103|Lr|Lawrencium|266|actinoid|3|7|
104|Rf|Rutherfordium|267|transition|4|7|
105|Db|Dubnium|268|transition|5|7|
106|Sg|Seaborgium|269|transition|6|7|
107|Bh|Bohrium|270|transition|7|7|
108|Hs|Hassium|269|transition|8|7|
109|Mt|Meitnerium|278|transition|9|7|
110|Ds|Darmstadtium|281|transition|10|7|
111|Rg|Roentgenium|282|transition|11|7|
112|Cn|Copernicium|285|transition|12|7|
113|Nh|Nihonium|286|post|13|7|
114|Fl|Flerovium|289|post|14|7|
115|Mc|Moscovium|290|post|15|7|
116|Lv|Livermorium|293|post|16|7|
117|Ts|Tenness|294|halogen|17|7|
118|Og|Oganesson|294|noble|18|7|`;

const GASES = new Set(['H', 'He', 'N', 'O', 'F', 'Ne', 'Cl', 'Ar', 'Kr', 'Xe', 'Rn']);
const LIQUIDS = new Set(['Br', 'Hg']);
/** Elemente ohne stabile Isotope (Masse ist eine Massenzahl) */
const UNSTABLE_FROM = 84;

export const ELEMENTS: ChemElement[] = RAW.split('\n').map((line) => {
  const [z, symbol, name, mass, category, group, period, en] = line.split('|');
  const zn = Number(z);
  return {
    z: zn,
    symbol,
    name,
    mass: Number(mass),
    massApprox: (zn >= UNSTABLE_FROM && zn !== 90 && zn !== 91 && zn !== 92) || zn === 43 || zn === 61,
    category: category as ElementCategory,
    group: Number(group),
    period: Number(period),
    en: en ? Number(en) : null,
    state: GASES.has(symbol) ? 'gas' : LIQUIDS.has(symbol) ? 'liquid' : 'solid',
  };
});

export const ELEMENT_BY_SYMBOL: Record<string, ChemElement> = Object.fromEntries(
  ELEMENTS.map((e) => [e.symbol, e]),
);

/** Position im Periodensystem (Spalte 1–18, Zeile 1–7; Lanthanoide/Actinoide in Zeile 9/10). */
export function elementGridPosition(el: ChemElement): { col: number; row: number } {
  if (el.category === 'lanthanoid') return { col: 3 + (el.z - 57), row: 9 };
  if (el.category === 'actinoid') return { col: 3 + (el.z - 89), row: 10 };
  return { col: el.group, row: el.period };
}

// ---------------------------------------------------------------------------
// Elektronenkonfiguration (Energieniveauschema nach Madelung + bekannte Ausnahmen)
// ---------------------------------------------------------------------------

const ORBITALS: [number, string, number][] = [
  [1, 's', 2], [2, 's', 2], [2, 'p', 6], [3, 's', 2], [3, 'p', 6], [4, 's', 2], [3, 'd', 10],
  [4, 'p', 6], [5, 's', 2], [4, 'd', 10], [5, 'p', 6], [6, 's', 2], [4, 'f', 14], [5, 'd', 10],
  [6, 'p', 6], [7, 's', 2], [5, 'f', 14], [6, 'd', 10], [7, 'p', 6],
];

/** Ausnahmen: Verschiebungen gegenüber Madelung, z. B. Cr: 4s1 3d5 */
const EXCEPTIONS: Record<number, Record<string, number>> = {
  24: { '4s': 1, '3d': 5 },
  29: { '4s': 1, '3d': 10 },
  41: { '5s': 1, '4d': 4 },
  42: { '5s': 1, '4d': 5 },
  44: { '5s': 1, '4d': 7 },
  45: { '5s': 1, '4d': 8 },
  46: { '5s': 0, '4d': 10 },
  47: { '5s': 1, '4d': 10 },
  57: { '4f': 0, '5d': 1 },
  58: { '4f': 1, '5d': 1 },
  64: { '4f': 7, '5d': 1 },
  78: { '6s': 1, '5d': 9 },
  79: { '6s': 1, '5d': 10 },
  89: { '5f': 0, '6d': 1 },
  90: { '5f': 0, '6d': 2 },
  91: { '5f': 2, '6d': 1 },
  92: { '5f': 3, '6d': 1 },
  93: { '5f': 4, '6d': 1 },
  96: { '5f': 7, '6d': 1 },
};

export interface ElectronConfig {
  /** Besetzung je Unterschale in Madelung-Reihenfolge */
  subshells: { n: number; l: string; count: number }[];
  /** Elektronen je Schale K, L, M, … */
  shells: number[];
  /** z. B. "[Ar] 3d¹⁰ 4s¹" */
  short: string;
  /** Valenzelektronen (Hauptgruppen; sonst Elektronen der äußersten Schale) */
  valence: number;
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻' };
export const toSuperscript = (s: string) => s.split('').map((c) => SUP[c] ?? c).join('');

const NOBLE_CORES: [number, string][] = [[86, 'Rn'], [54, 'Xe'], [36, 'Kr'], [18, 'Ar'], [10, 'Ne'], [2, 'He']];

export function electronConfig(z: number): ElectronConfig {
  let left = z;
  const occ = new Map<string, number>();
  for (const [n, l, cap] of ORBITALS) {
    if (left <= 0) break;
    const c = Math.min(cap, left);
    occ.set(`${n}${l}`, c);
    left -= c;
  }
  const ex = EXCEPTIONS[z];
  if (ex) for (const [k, v] of Object.entries(ex)) occ.set(k, v);
  const subshells = ORBITALS.filter(([n, l]) => (occ.get(`${n}${l}`) ?? 0) > 0).map(([n, l]) => ({
    n,
    l,
    count: occ.get(`${n}${l}`)!,
  }));
  const shells: number[] = [];
  for (const s of subshells) shells[s.n - 1] = (shells[s.n - 1] ?? 0) + s.count;
  for (let i = 0; i < shells.length; i++) shells[i] = shells[i] ?? 0;

  const core = NOBLE_CORES.find(([cz]) => cz < z);
  let rest = subshells;
  let prefix = '';
  if (core) {
    const coreCfg = electronConfig(core[0]).subshells;
    const coreKeys = new Map(coreCfg.map((s) => [`${s.n}${s.l}`, s.count]));
    rest = subshells.filter((s) => coreKeys.get(`${s.n}${s.l}`) !== s.count);
    prefix = `[${core[1]}] `;
  }
  // übliche Schreibweise: nach Hauptquantenzahl sortiert
  const order = 'spdf';
  const sorted = [...rest].sort((a, b) => a.n - b.n || order.indexOf(a.l) - order.indexOf(b.l));
  const short = (prefix + sorted.map((s) => `${s.n}${s.l}${toSuperscript(String(s.count))}`).join(' ')).trim();

  const el = ELEMENTS[z - 1];
  let valence = shells[shells.length - 1] ?? 0;
  if (el && el.group >= 13 && el.category !== 'lanthanoid' && el.category !== 'actinoid') valence = el.group - 10;
  if (el && el.group <= 2) valence = el.group;
  if (z === 2) valence = 2;
  return { subshells, shells, short, valence };
}
