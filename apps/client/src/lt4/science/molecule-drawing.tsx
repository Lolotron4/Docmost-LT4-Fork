// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Strukturformel aus SMILES zeichnen (Bibliothek smiles-drawer, MIT, wird
 * erst bei Bedarf geladen). Web + App, nur relative Importe.
 */
import { useEffect, useRef, useState } from "react";
import { Loader, Text, useComputedColorScheme } from "@mantine/core";
import { smilesFormula } from "@docmost/editor-ext";
import classes from "./science.module.css";

let loader: Promise<any> | null = null;
const loadSmilesDrawer = () => {
  if (!loader) loader = import("smiles-drawer").then((m: any) => m.default ?? m);
  return loader;
};

export default function MoleculeDrawing(props: {
  smiles: string;
  explicitAtoms: boolean;
  height: number;
  onError?: (msg: string | null) => void;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const scheme = useComputedColorScheme("light");
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const height = Math.max(120, Math.min(600, Number(props.height) || 220));

  useEffect(() => {
    let cancelled = false;
    const src = props.smiles.trim();
    if (!src) {
      setState("error");
      setError("Kein SMILES angegeben");
      return;
    }
    const info = smilesFormula(src);
    if (info.error) {
      setState("error");
      setError(info.error);
      props.onError?.(info.error);
      return;
    }
    const smiles = props.explicitAtoms ? info.explicit : src;
    setState("loading");
    loadSmilesDrawer()
      .then((SD) => {
        if (cancelled || !ref.current) return;
        const svg = ref.current;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        const drawer = new SD.SvgDrawer({
          width: height * 2,
          height,
          bondThickness: 1.4,
          bondLength: 30,
          fontSizeLarge: 12,
          fontSizeSmall: 7,
          padding: 16,
          compactDrawing: false,
          terminalCarbons: props.explicitAtoms,
          explicitHydrogens: true,
        });
        SD.parse(
          smiles,
          (tree: any) => {
            if (cancelled) return;
            try {
              drawer.draw(tree, svg, scheme === "dark" ? "dark" : "light");
              svg.removeAttribute("width");
              svg.removeAttribute("height");
              svg.style.width = "100%";
              // kleine Moleküle nicht riesig aufblasen
              const heavy = Object.entries(info.atoms).reduce((n, [k, v]) => (k === "H" ? n : n + v), 0);
              svg.style.maxWidth = `${Math.min(height * 2, 90 + heavy * 34)}px`;
              svg.style.maxHeight = `${height}px`;
              setState("ok");
              setError(null);
              props.onError?.(null);
            } catch (e: any) {
              setState("error");
              setError(String(e?.message || e));
              props.onError?.(String(e?.message || e));
            }
          },
          (e: any) => {
            if (cancelled) return;
            setState("error");
            const msg = String(e?.message || e || "SMILES nicht lesbar");
            setError(msg);
            props.onError?.(msg);
          },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setState("error");
          setError("Zeichenbibliothek konnte nicht geladen werden");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [props.smiles, props.explicitAtoms, height, scheme]);

  return (
    <div className={classes.moleculeBox} style={{ minHeight: height, position: "relative" }}>
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" style={{ display: state === "error" ? "none" : undefined }} />
      {state === "loading" && <Loader size="sm" style={{ position: "absolute" }} />}
      {state === "error" && (
        <Text size="sm" c="red">
          {error}
        </Text>
      )}
    </div>
  );
}
