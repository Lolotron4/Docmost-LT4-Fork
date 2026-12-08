// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Darstellung chemischer Formeln und Gleichungen (Web + App, nur relative Importe). */
import type { ReactNode } from "react";
import { type ChemEquation, type ChemSpecies, type FormulaSegment, parseFormula } from "@docmost/editor-ext";
import classes from "./science.module.css";

export function FormulaSegments({ segments }: { segments: FormulaSegment[] }) {
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "sub" ? <sub key={i}>{s.text}</sub> : s.kind === "sup" ? <sup key={i}>{s.text}</sup> : <span key={i}>{s.text}</span>,
      )}
    </>
  );
}

/** Summenformel als Text ("C6H12O6", "SO4^2-") schön setzen. */
export function ChemFormula({ formula, className }: { formula: string; className?: string }) {
  const p = parseFormula(formula);
  return (
    <span className={`${classes.formula} ${className ?? ""}`}>
      <FormulaSegments segments={p.segments} />
    </span>
  );
}

const STATE_LABEL: Record<string, string> = { s: "s", l: "l", g: "g", aq: "aq", sol: "sol" };

export function SpeciesView({ sp, coef }: { sp: ChemSpecies; coef?: ReactNode }) {
  return (
    <span className={classes.species}>
      {coef}
      <span className={classes.formula}>
        <FormulaSegments segments={sp.formula.segments} />
        {sp.state && <span className={classes.state}>({STATE_LABEL[sp.state] ?? sp.state})</span>}
        {sp.mark && <span> {sp.mark}</span>}
      </span>
    </span>
  );
}

/**
 * Ganze Gleichung. renderCoef(i, sp) liefert für Stoff i den Koeffizienten
 * (Zahl, Eingabefeld …); ohne Angabe die Koeffizienten aus dem Text.
 */
export function EquationView({
  eq,
  renderCoef,
}: {
  eq: ChemEquation;
  renderCoef?: (index: number, sp: ChemSpecies) => ReactNode;
}) {
  const coef = (i: number, sp: ChemSpecies) =>
    renderCoef ? renderCoef(i, sp) : sp.coefText && sp.coefText !== "1" ? <span className={classes.coef}>{sp.coefText}</span> : null;
  const side = (list: ChemSpecies[], offset: number) =>
    list.map((sp, i) => (
      <span key={offset + i} className={classes.species}>
        {i > 0 && <span className={classes.plus}>+</span>}
        <SpeciesView sp={sp} coef={coef(offset + i, sp)} />
      </span>
    ));
  return (
    <div className={classes.equation}>
      {side(eq.left, 0)}
      <span className={classes.arrow}>
        {eq.arrowLabel && <span className={classes.arrowLabel}>{eq.arrowLabel}</span>}
        <span className={classes.arrowSymbol}>{eq.arrow === "⇌" ? "⇌" : eq.arrow === "⇄" ? "⇄" : "⟶"}</span>
      </span>
      {side(eq.right, eq.left.length)}
    </div>
  );
}
