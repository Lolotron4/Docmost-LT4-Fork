// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Reaktionsgleichungs-Block ("chemeq"): Einstellungen, Aufgaben, Bewertung. */
import {
  type ChemEquation,
  checkCoefficients,
  formatEquation,
  parseEquation,
} from './chem-utils';
import { createSciId, decodeSciAnswers, type SciSaveMode } from './science-common';

export interface ChemEqItem {
  id: string;
  /** Gleichung als Text, z. B. "2 H2 + O2 -> 2 H2O" */
  text: string;
  /** Aufgabe: Lesende tragen die Koeffizienten ein */
  task: boolean;
  /** Beschriftung, z. B. "Verbrennung von Propan" */
  label: string;
}

export interface ChemEqAttrsLike {
  chemEqId?: string | null;
  title?: string;
  prompt?: string;
  equations?: unknown;
  showBalance?: boolean;
  showMolarMass?: boolean;
  showStoich?: boolean;
  requireMinimal?: boolean;
  saveMode?: SciSaveMode;
  groupIds?: string[];
  allowCheck?: boolean;
  allowSolution?: boolean;
}

export function defaultChemEqItem(text = '', task = false): ChemEqItem {
  return { id: createSciId(), text, task, label: '' };
}

export function normalizeChemEqItems(raw: unknown): ChemEqItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x) => x && typeof x === 'object')
    .slice(0, 40)
    .map((x: any) => ({
      id: typeof x.id === 'string' && x.id ? x.id.slice(0, 40) : createSciId(),
      text: String(x.text ?? '').slice(0, 500),
      task: !!x.task,
      label: String(x.label ?? '').slice(0, 200),
    }));
}

/** Koeffizienten-Eingaben einer Gleichung: "2,,2" → ["2", "", "2"] */
export function decodeCoefAnswer(raw: string | undefined, count: number): string[] {
  const parts = String(raw ?? '').split(',');
  return Array.from({ length: count }, (_, i) => (parts[i] ?? '').trim());
}

export const encodeCoefAnswer = (values: string[]) => values.map((v) => String(v ?? '').trim()).join(',');

export interface ChemEqTaskItem {
  item: ChemEqItem;
  eq: ChemEquation;
  count: number;
}

export function chemEqTasks(attrs: ChemEqAttrsLike): ChemEqTaskItem[] {
  return normalizeChemEqItems(attrs.equations)
    .filter((i) => i.task)
    .map((item) => {
      const eq = parseEquation(item.text);
      return { item, eq, count: eq.left.length + eq.right.length };
    })
    .filter((t) => !t.eq.error);
}

export function scoreChemEq(
  attrs: ChemEqAttrsLike,
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  const tasks = chemEqTasks(attrs);
  const given = decodeSciAnswers(answers);
  const requireMinimal = attrs.requireMinimal !== false;
  let correct = 0;
  let filled = 0;
  const results = tasks.map((t) => {
    const values = decodeCoefAnswer(given[t.item.id], t.count);
    const c = checkCoefficients(t.eq, values, requireMinimal);
    if (!c.empty) filled++;
    if (c.ok) correct++;
    return c.ok;
  });
  return { correct, total: tasks.length, filled, results };
}

export const chemEqTotal = (attrs: ChemEqAttrsLike) => chemEqTasks(attrs).length;

export function chemEqToPlainText(attrs: ChemEqAttrsLike): string {
  const lines: string[] = [];
  if (attrs.title) lines.push(attrs.title);
  if (attrs.prompt) lines.push(attrs.prompt);
  for (const it of normalizeChemEqItems(attrs.equations)) {
    const eq = parseEquation(it.text);
    const text = eq.error
      ? it.text
      : it.task
        ? formatEquation(eq, [...eq.left, ...eq.right].map(() => '__'))
        : formatEquation(eq);
    lines.push(`${it.label ? `${it.label}: ` : ''}${text}`);
  }
  return lines.join('\n');
}

/** Beispiele für das Einfügen-Menü */
export const CHEM_EQ_EXAMPLES: { label: string; text: string }[] = [
  { label: 'Knallgasreaktion', text: '2 H2 + O2 -> 2 H2O' },
  { label: 'Verbrennung von Methan', text: 'CH4 + 2 O2 -> CO2 + 2 H2O' },
  { label: 'Verbrennung von Propan', text: 'C3H8 + 5 O2 -> 3 CO2 + 4 H2O' },
  { label: 'Fotosynthese', text: '6 CO2 + 6 H2O -> C6H12O6 + 6 O2' },
  { label: 'Rosten von Eisen', text: '4 Fe + 3 O2 -> 2 Fe2O3' },
  { label: 'Neutralisation', text: 'HCl + NaOH -> NaCl + H2O' },
  { label: 'Ammoniaksynthese', text: 'N2 + 3 H2 <=> 2 NH3' },
  { label: 'Fällung', text: 'Ba^2+ + SO4^2- -> BaSO4(s) ↓' },
  { label: 'Thermitreaktion', text: 'Fe2O3 + 2 Al -> Al2O3 + 2 Fe' },
  { label: 'Kalkbrennen', text: 'CaCO3 -> CaO + CO2 ↑' },
];
