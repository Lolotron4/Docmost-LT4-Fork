// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { fillMathText } from "@docmost/editor-ext";
import classes from "./mathtask.module.css";

/** Aufgabentext mit hervorgehobenen Zahlen. */
export function MathText({ text, values }: { text: string; values: Record<string, number> }) {
  const parts = fillMathText(text, values);
  return (
    <>
      {parts.map((p, i) =>
        p.error ? (
          <span key={i} className={classes.placeholderError}>
            {p.text}
          </span>
        ) : p.value !== undefined ? (
          <span key={i} className={classes.number}>
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

