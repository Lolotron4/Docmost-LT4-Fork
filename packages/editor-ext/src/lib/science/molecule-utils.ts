// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Molekül-Block ("molecule"): Bibliothek, Aufgaben (Name / Summenformel), Bewertung. */
import { hillFormula, molarMass, parseFormula, sameAtoms, smilesFormula } from './chem-utils';
import { decodeSciAnswers, type SciSaveMode } from './science-common';

export type MoleculeTask = 'none' | 'name' | 'formula';

export interface MoleculeAttrsLike {
  moleculeId?: string | null;
  smiles?: string;
  name?: string;
  caption?: string;
  showName?: boolean;
  showFormula?: boolean;
  showMass?: boolean;
  /** alle Atome (auch C und H) statt Skelettformel */
  explicitAtoms?: boolean;
  task?: MoleculeTask;
  /** weitere richtige Namen, einer pro Zeile */
  acceptedNames?: string;
  saveMode?: SciSaveMode;
  groupIds?: string[];
  allowCheck?: boolean;
  allowSolution?: boolean;
}

export const normalizeMoleculeTask = (raw: unknown): MoleculeTask =>
  raw === 'name' || raw === 'formula' ? raw : 'none';

/** Häufige Stoffe im Chemieunterricht (deutsche Namen, SMILES). */
export const MOLECULE_LIBRARY: { group: string; name: string; smiles: string; aliases?: string[] }[] = [
  { group: 'Anorganisch', name: 'Wasser', smiles: 'O', aliases: ['Diwasserstoffmonoxid'] },
  { group: 'Anorganisch', name: 'Kohlenstoffdioxid', smiles: 'O=C=O', aliases: ['Kohlendioxid'] },
  { group: 'Anorganisch', name: 'Ammoniak', smiles: 'N' },
  { group: 'Anorganisch', name: 'Schwefelsäure', smiles: 'OS(=O)(=O)O' },
  { group: 'Anorganisch', name: 'Salpetersäure', smiles: 'O[N+](=O)[O-]' },
  { group: 'Anorganisch', name: 'Phosphorsäure', smiles: 'OP(=O)(O)O' },
  { group: 'Anorganisch', name: 'Kohlensäure', smiles: 'OC(=O)O' },
  { group: 'Anorganisch', name: 'Wasserstoffperoxid', smiles: 'OO' },
  { group: 'Alkane', name: 'Methan', smiles: 'C' },
  { group: 'Alkane', name: 'Ethan', smiles: 'CC' },
  { group: 'Alkane', name: 'Propan', smiles: 'CCC' },
  { group: 'Alkane', name: 'Butan', smiles: 'CCCC', aliases: ['n-Butan'] },
  { group: 'Alkane', name: '2-Methylpropan', smiles: 'CC(C)C', aliases: ['Isobutan'] },
  { group: 'Alkane', name: 'Pentan', smiles: 'CCCCC' },
  { group: 'Alkane', name: 'Hexan', smiles: 'CCCCCC' },
  { group: 'Alkane', name: 'Octan', smiles: 'CCCCCCCC' },
  { group: 'Alkane', name: 'Cyclohexan', smiles: 'C1CCCCC1' },
  { group: 'Alkene und Alkine', name: 'Ethen', smiles: 'C=C', aliases: ['Ethylen'] },
  { group: 'Alkene und Alkine', name: 'Propen', smiles: 'CC=C' },
  { group: 'Alkene und Alkine', name: 'But-2-en', smiles: 'CC=CC', aliases: ['2-Buten'] },
  { group: 'Alkene und Alkine', name: 'Ethin', smiles: 'C#C', aliases: ['Acetylen'] },
  { group: 'Alkohole', name: 'Methanol', smiles: 'CO' },
  { group: 'Alkohole', name: 'Ethanol', smiles: 'CCO' },
  { group: 'Alkohole', name: 'Propan-1-ol', smiles: 'CCCO', aliases: ['1-Propanol'] },
  { group: 'Alkohole', name: 'Propan-2-ol', smiles: 'CC(C)O', aliases: ['2-Propanol', 'Isopropanol'] },
  { group: 'Alkohole', name: 'Glycerin', smiles: 'OCC(O)CO', aliases: ['Propan-1,2,3-triol', 'Glycerol'] },
  { group: 'Carbonylverbindungen', name: 'Methanal', smiles: 'C=O', aliases: ['Formaldehyd'] },
  { group: 'Carbonylverbindungen', name: 'Ethanal', smiles: 'CC=O', aliases: ['Acetaldehyd'] },
  { group: 'Carbonylverbindungen', name: 'Propanon', smiles: 'CC(C)=O', aliases: ['Aceton'] },
  { group: 'Carbonsäuren und Ester', name: 'Methansäure', smiles: 'OC=O', aliases: ['Ameisensäure'] },
  { group: 'Carbonsäuren und Ester', name: 'Ethansäure', smiles: 'CC(=O)O', aliases: ['Essigsäure'] },
  { group: 'Carbonsäuren und Ester', name: 'Milchsäure', smiles: 'CC(O)C(=O)O', aliases: ['2-Hydroxypropansäure'] },
  { group: 'Carbonsäuren und Ester', name: 'Citronensäure', smiles: 'OC(=O)CC(O)(CC(=O)O)C(=O)O' },
  { group: 'Carbonsäuren und Ester', name: 'Stearinsäure', smiles: 'CCCCCCCCCCCCCCCCCC(=O)O', aliases: ['Octadecansäure'] },
  { group: 'Carbonsäuren und Ester', name: 'Ethansäureethylester', smiles: 'CCOC(C)=O', aliases: ['Essigsäureethylester', 'Ethylacetat'] },
  { group: 'Aromaten', name: 'Benzol', smiles: 'c1ccccc1' },
  { group: 'Aromaten', name: 'Toluol', smiles: 'Cc1ccccc1', aliases: ['Methylbenzol'] },
  { group: 'Aromaten', name: 'Phenol', smiles: 'Oc1ccccc1' },
  { group: 'Aromaten', name: 'Acetylsalicylsäure', smiles: 'CC(=O)Oc1ccccc1C(=O)O', aliases: ['Aspirin', 'ASS'] },
  { group: 'Naturstoffe', name: 'Glucose', smiles: 'OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O', aliases: ['Traubenzucker'] },
  { group: 'Naturstoffe', name: 'Fructose', smiles: 'OC[C@@H]1O[C@](O)(CO)[C@@H](O)[C@@H]1O', aliases: ['Fruchtzucker'] },
  { group: 'Naturstoffe', name: 'Harnstoff', smiles: 'NC(N)=O' },
  { group: 'Naturstoffe', name: 'Glycin', smiles: 'NCC(=O)O', aliases: ['Aminoethansäure'] },
  { group: 'Naturstoffe', name: 'Alanin', smiles: 'C[C@@H](C(=O)O)N', aliases: ['2-Aminopropansäure'] },
  { group: 'Naturstoffe', name: 'Coffein', smiles: 'CN1C=NC2=C1C(=O)N(C(=O)N2C)C', aliases: ['Koffein'] },
  { group: 'Naturstoffe', name: 'Isopren', smiles: 'CC(=C)C=C', aliases: ['2-Methylbuta-1,3-dien'] },
];

export function normalizeChemName(s: string): string {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, '')
    .replace(/ß/g, 'ss');
}

export function moleculeAcceptedNames(attrs: MoleculeAttrsLike): string[] {
  const out = [attrs.name ?? '', ...String(attrs.acceptedNames ?? '').split(/\n|;/)]
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(out)];
}

export interface MoleculeInfo {
  formula: string;
  mass: number | null;
  charge: number;
  error: string | null;
}

export function moleculeInfo(smiles: string): MoleculeInfo {
  const r = smilesFormula(smiles);
  if (r.error) return { formula: '', mass: null, charge: 0, error: r.error };
  return { formula: hillFormula(r.atoms), mass: molarMass(r.atoms), charge: r.charge, error: null };
}

export function checkMoleculeAnswer(attrs: MoleculeAttrsLike, answer: string): { empty: boolean; ok: boolean } {
  const a = String(answer ?? '').trim();
  if (!a) return { empty: true, ok: false };
  const task = normalizeMoleculeTask(attrs.task);
  if (task === 'name') {
    const n = normalizeChemName(a);
    return { empty: false, ok: moleculeAcceptedNames(attrs).some((x) => normalizeChemName(x) === n) };
  }
  if (task === 'formula') {
    const target = smilesFormula(attrs.smiles ?? '');
    const given = parseFormula(a);
    if (target.error || given.error) return { empty: false, ok: false };
    return { empty: false, ok: sameAtoms(target.atoms, given.atoms) && target.charge === given.charge };
  }
  return { empty: false, ok: false };
}

export function scoreMolecule(
  attrs: MoleculeAttrsLike,
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  if (normalizeMoleculeTask(attrs.task) === 'none') return { correct: 0, total: 0, filled: 0, results: [] };
  const c = checkMoleculeAnswer(attrs, decodeSciAnswers(answers).answer ?? '');
  return { correct: c.ok ? 1 : 0, total: 1, filled: c.empty ? 0 : 1, results: [c.ok] };
}

export function moleculeToPlainText(attrs: MoleculeAttrsLike): string {
  const info = moleculeInfo(attrs.smiles ?? '');
  const task = normalizeMoleculeTask(attrs.task);
  const parts = [
    task === 'name' ? 'Molekül: ____' : attrs.name || 'Molekül',
    task !== 'formula' && info.formula ? info.formula : '',
    attrs.caption ?? '',
  ].filter(Boolean);
  return parts.join(' – ');
}
