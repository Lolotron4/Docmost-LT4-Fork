// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Chemie- und Physik-Blöcke wie in der Web-Version. In der App bleiben die
// Antworten der Aufgaben auf diesem Gerät.
import { useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import { decodeSciAnswers, encodeSciAnswers, normalizeSciSaveMode } from "@docmost/editor-ext";
import ChemEqBlock from "../../../client/src/lt4/science/chemeq-block";
import MoleculeBlock from "../../../client/src/lt4/science/molecule-block";
import PhysCalcBlock from "../../../client/src/lt4/science/physcalc-block";
import PeriodicBlock from "../../../client/src/lt4/science/periodic-block";
import type { SciTaskApi } from "../../../client/src/lt4/science/sci-task";

const key = (id: string) => `lt4-app-science:${id}`;

function read(id: string): Record<string, string> {
  try {
    return decodeSciAnswers(JSON.parse(localStorage.getItem(key(id)) || "[]"));
  } catch {
    return {};
  }
}
function write(id: string, v: Record<string, string> | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(encodeSciAnswers(v)));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export function useLocalTask(id: string, saveMode: unknown): SciTaskApi {
  const mode = normalizeSciSaveMode(saveMode);
  const solutionOnly = mode === "all";
  const persist = mode !== "none" && !solutionOnly;
  const [values, setValues] = useState<Record<string, string>>(() => (persist ? read(id) : {}));
  const [checked, setChecked] = useState(false);
  return {
    values,
    checked,
    readOnly: solutionOnly,
    solutionOnly,
    setValue: (k, v) => {
      setChecked(false);
      const next = { ...values, [k]: v };
      setValues(next);
      if (persist) write(id, next);
    },
    setValues: (patch) => {
      setChecked(false);
      const next = { ...values, ...patch };
      for (const k of Object.keys(next)) if (next[k] === "") delete next[k];
      setValues(next);
      if (persist) write(id, next);
    },
    scopeKey: "local",
    check: () => setChecked(true),
    clear: () => {
      setChecked(false);
      setValues({});
      write(id, null);
    },
    status: persist ? "Antworten bleiben auf diesem Gerät" : "Antworten werden nicht gespeichert",
  };
}

export function ChemEqView(props: NodeViewProps) {
  const a = props.node.attrs as any;
  const task = useLocalTask(a.chemEqId || "", a.saveMode);
  return <ChemEqBlock {...props} canControl={props.editor.isEditable} task={task} />;
}

export function MoleculeView(props: NodeViewProps) {
  const a = props.node.attrs as any;
  const task = useLocalTask(a.moleculeId || "", a.saveMode);
  return <MoleculeBlock {...props} canControl={props.editor.isEditable} task={task} />;
}

export function PhysCalcView(props: NodeViewProps) {
  const a = props.node.attrs as any;
  const task = useLocalTask(a.physId || "", a.saveMode);
  return <PhysCalcBlock {...props} canControl={props.editor.isEditable} task={task} />;
}

export { PeriodicBlock as PeriodicView };
