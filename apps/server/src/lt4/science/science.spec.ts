// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Tests für den Chemie-/Physik-Rechenkern (Reaktionsgleichungen, SMILES,
// Einheiten, Formelrechner) und die Bewertung der Aufgaben.
import {
  balanceEquation,
  balanceReport,
  checkCoefficients,
  compileFormula,
  electronConfig,
  encodeSciAnswers,
  formatEquation,
  hillFormula,
  molarMass,
  parseEquation,
  parseFormula,
  parseUnit,
  physItems,
  physPreset,
  scoreChemEq,
  scoreMolecule,
  scorePhysCalc,
  scoreScienceBlock,
  smilesFormula,
  solvePhys,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';

describe('LT4 Chemie', () => {
  it('liest Formeln mit Klammern, Hydraten und Ladungen', () => {
    expect(parseFormula('Ca(OH)2').atoms).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula('CuSO4·5H2O').atoms).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula('SO4^2-').charge).toBe(-2);
    expect(parseFormula('Fe3+').charge).toBe(3);
    expect(parseFormula('NH4+').atoms).toEqual({ N: 1, H: 4 });
    expect(parseFormula('Xy').error).toBeTruthy();
  });

  it('gleicht Reaktionsgleichungen aus', () => {
    const cases: [string, number[]][] = [
      ['H2 + O2 -> H2O', [2, 1, 2]],
      ['C3H8 + O2 -> CO2 + H2O', [1, 5, 3, 4]],
      ['Cu + HNO3 -> Cu(NO3)2 + NO + H2O', [3, 8, 3, 2, 4]],
      ['MnO4^- + Fe^2+ + H^+ -> Mn^2+ + Fe^3+ + H2O', [1, 5, 8, 1, 5, 4]],
    ];
    for (const [text, coefs] of cases) {
      const eq = parseEquation(text);
      expect(balanceEquation(eq).coefs).toEqual(coefs);
      expect(balanceReport(eq, coefs).balanced).toBe(true);
    }
    expect(formatEquation(parseEquation('H2 + O2 -> H2O'), [2, 1, 2])).toBe('2 H2 + O2 → 2 H2O');
  });

  it('prüft eingetragene Koeffizienten', () => {
    const eq = parseEquation('2 H2 + O2 -> 2 H2O');
    expect(checkCoefficients(eq, ['2', '', '2'], true).ok).toBe(true);
    expect(checkCoefficients(eq, ['4', '2', '4'], true).ok).toBe(false);
    expect(checkCoefficients(eq, ['4', '2', '4'], false).ok).toBe(true);
    expect(checkCoefficients(eq, ['1', '1', '1'], true).ok).toBe(false);
  });

  it('bewertet Reaktionsgleichungs-Aufgaben', () => {
    const attrs = {
      equations: [
        { id: 'a', text: '2 H2 + O2 -> 2 H2O', task: true },
        { id: 'b', text: 'CH4 + 2 O2 -> CO2 + 2 H2O', task: true },
        { id: 'c', text: 'N2 + 3 H2 <=> 2 NH3', task: false },
      ],
    };
    expect(scoreChemEq(attrs, ['a=2,,2', 'b=1,2,1,1'])).toMatchObject({ correct: 1, total: 2, filled: 2 });
    expect(scoreScienceBlock('chemeq', attrs, [])).toMatchObject({ correct: 0, total: 2, filled: 0 });
  });

  it('berechnet Summenformeln aus SMILES', () => {
    expect(hillFormula(smilesFormula('CCO').atoms)).toBe('C2H6O');
    expect(hillFormula(smilesFormula('c1ccccc1').atoms)).toBe('C6H6');
    expect(hillFormula(smilesFormula('CN1C=NC2=C1C(=O)N(C(=O)N2C)C').atoms)).toBe('C8H10N4O2');
    expect(molarMass(smilesFormula('OCC1OC(O)C(O)C(O)C1O').atoms)).toBeCloseTo(180.16, 1);
    expect(smilesFormula('CCO').explicit).toBe('[CH3][CH2][OH]');
  });

  it('bewertet Molekül-Aufgaben', () => {
    expect(scoreMolecule({ smiles: 'CC(=O)O', name: 'Ethansäure', acceptedNames: 'Essigsäure', task: 'name' }, ['answer=essigsäure']).correct).toBe(1);
    expect(scoreMolecule({ smiles: 'CCO', task: 'formula' }, ['answer=C2H5OH']).correct).toBe(1);
    expect(scoreMolecule({ smiles: 'CCO', task: 'formula' }, ['answer=C2H4O']).correct).toBe(0);
  });

  it('kennt die Elektronenkonfiguration', () => {
    expect(electronConfig(11).shells).toEqual([2, 8, 1]);
    expect(electronConfig(29).short).toBe('[Ar] 3d¹⁰ 4s¹');
    expect(electronConfig(17).valence).toBe(7);
  });
});

describe('LT4 Physik', () => {
  it('liest Einheiten', () => {
    expect(parseUnit('km/h')!.factor).toBeCloseTo(1 / 3.6);
    expect(parseUnit('kWh')!.factor).toBe(3.6e6);
    expect(parseUnit('J/(mol·K)')!.dim).toEqual([2, 1, -2, 0, -1, -1, 0]);
    expect(parseUnit('xyz')).toBeNull();
  });

  it('löst Formeln nach jeder Größe', () => {
    const c = compileFormula('E_kin = 1/2 · m · v²');
    expect(solvePhys(c, { m: 2, v: 3 }, 'E_kin').si).toBeCloseTo(9);
    expect(solvePhys(c, { m: 2, E_kin: 9 }, 'v').si).toBeCloseTo(3);
    const lens = compileFormula('1/f = 1/g + 1/b');
    expect(solvePhys(lens, { f: 0.1, g: 0.3 }, 'b').si).toBeCloseTo(0.15);
  });

  it('bewertet Formel- und Umrechnungsaufgaben mit Toleranz', () => {
    const p = physPreset('newton')!;
    const attrs = { ...p, taskMode: true, tasks: 'm = 1,2 t; a = 2,5 m/s²; ? F in kN', tolerance: 2 } as any;
    expect(physItems(attrs)[0].si).toBeCloseTo(3000);
    expect(scorePhysCalc(attrs, encodeSciAnswers({ t1: '3' })).correct).toBe(1);
    expect(scorePhysCalc(attrs, encodeSciAnswers({ t1: '3000 N' })).correct).toBe(1);
    expect(scorePhysCalc(attrs, encodeSciAnswers({ t1: '3,2' })).correct).toBe(0);
    expect(scorePhysCalc(attrs, encodeSciAnswers({ t1: '3 kg' })).correct).toBe(0);
    const conv = { kind: 'convert', taskMode: true, conversions: '72 km/h -> m/s\n20 °C -> K', tolerance: 1 } as any;
    expect(scorePhysCalc(conv, encodeSciAnswers({ c1: '20', c2: '293,15' }))).toMatchObject({ correct: 2, total: 2 });
  });
});

describe('LT4 Chemie/Physik im Dokument', () => {
  it('behält alle Attribute beim Umwandeln HTML <-> JSON', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'chemeq', attrs: { chemEqId: 'c1', title: 'Gl', equations: [{ id: 'a', text: '2 H2 + O2 -> 2 H2O', task: true, label: 'K' }], saveMode: 'group', groupIds: ['g1'], showStoich: true } },
        { type: 'molecule', attrs: { moleculeId: 'm1', smiles: 'CCO', name: 'Ethanol', task: 'name', acceptedNames: 'Alkohol', height: 300 } },
        { type: 'physcalc', attrs: { physId: 'p1', kind: 'formula', formula: 'F = m · a', variables: [{ name: 'F', label: 'Kraft', unit: 'N', value: '', fixed: false }], taskMode: true, tasks: 'm = 2 kg; a = 3 m/s²; ? F', tolerance: 5 } },
        { type: 'periodic', attrs: { periodicId: 'e1', highlight: ['Na', 'K'], colorBy: 'en', mainGroupsOnly: true } },
      ],
    };
    const back = htmlToJson(jsonToHtml(doc as any)) as any;
    const [c, m, p, e] = back.content;
    expect(c.type).toBe('chemeq');
    expect(c.attrs.equations[0]).toMatchObject({ id: 'a', task: true, label: 'K' });
    expect(c.attrs.groupIds).toEqual(['g1']);
    expect(c.attrs.showStoich).toBe(true);
    expect(m.attrs).toMatchObject({ smiles: 'CCO', task: 'name', acceptedNames: 'Alkohol', height: 300 });
    expect(p.attrs).toMatchObject({ formula: 'F = m · a', taskMode: true, tolerance: 5 });
    expect(p.attrs.variables[0].label).toBe('Kraft');
    expect(e.attrs).toMatchObject({ highlight: ['Na', 'K'], colorBy: 'en', mainGroupsOnly: true });
  });
});
