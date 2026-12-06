// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Funktionen-Block (Knoten "plot") wie in der Web-Version. In der App bleiben
// die Antworten des Aufgabenmodus auf diesem Gerät; Funktionen, Regler und
// Einstellungen wandern mit der Seite (.lt4docs / Server-Import).
import { useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import { decodePlotAnswers, encodePlotAnswers, normalizePlotTask, type PlotAttributes } from "@docmost/editor-ext";
import PlotBlock, { type PlotTaskApi } from "../../../client/src/lt4/plot/plot-block";

const key = (id: string) => `lt4-app-plot:${id}`;

function read(id: string): Record<string, string> {
  try {
    return decodePlotAnswers(JSON.parse(localStorage.getItem(key(id)) || "[]"));
  } catch {
    return {};
  }
}
function write(id: string, v: Record<string, string> | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(encodePlotAnswers(v)));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function PlotView(props: NodeViewProps) {
  const attrs = props.node.attrs as PlotAttributes;
  const id = attrs.plotId || "";
  const task = normalizePlotTask(attrs.task);
  const solutionOnly = task.saveMode === "all";
  const persist = task.saveMode !== "none" && !solutionOnly;
  const taskMode = Array.isArray(attrs.functions) && attrs.functions.some((f) => f.task);
  const [answers, setAnswers] = useState<Record<string, string>>(() => (persist ? read(id) : {}));
  const [checked, setChecked] = useState(false);

  const api: PlotTaskApi = {
    answers,
    checked,
    readOnly: solutionOnly,
    solutionOnly,
    setAnswer: (fnId, expr) => {
      const next = { ...answers, [fnId]: expr };
      setAnswers(next);
      setChecked(false);
      if (persist) write(id, next);
    },
    check: () => setChecked(true),
    clear: () => {
      setAnswers({});
      setChecked(false);
      write(id, null);
    },
    status: persist ? "Antworten bleiben auf diesem Gerät" : "Antworten werden nicht gespeichert",
  };

  return <PlotBlock {...props} canControl={props.editor.isEditable} task={taskMode ? api : undefined} />;
}
