// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Rechenaufgaben (Knoten "mathtask") wie in der Web-Version. In der App
// bleiben die Antworten auf diesem Gerät; die Zufallszahlen hängen an einer
// Gerätekennung (auf dem Server an der Person).
import { useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import {
  type MathAnswers,
  type MathTaskAttributes,
  createMathTaskId,
  decodeMathAnswers,
  encodeMathAnswers,
  normalizeMathSaveMode,
} from "@docmost/editor-ext";
import MathTaskBlock, { type MathTaskApi } from "../../../client/src/lt4/mathtask/mathtask-block";

const key = (id: string) => `lt4-app-mathtask:${id}`;
const EMPTY: MathAnswers = { variant: 0, values: {} };

function deviceId(): string {
  try {
    let id = localStorage.getItem("lt4-app-device-id");
    if (!id) {
      id = createMathTaskId() + createMathTaskId();
      localStorage.setItem("lt4-app-device-id", id);
    }
    return id;
  } catch {
    return "app";
  }
}

function read(id: string): MathAnswers {
  try {
    return decodeMathAnswers(JSON.parse(localStorage.getItem(key(id)) || "[]"));
  } catch {
    return EMPTY;
  }
}
function write(id: string, v: MathAnswers | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(encodeMathAnswers(v)));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function MathTaskView(props: NodeViewProps) {
  const attrs = props.node.attrs as MathTaskAttributes;
  const id = attrs.mathTaskId || "";
  const mode = normalizeMathSaveMode(attrs.saveMode);
  const solutionOnly = mode === "all";
  const persist = mode !== "none" && !solutionOnly;
  const [answers, setAnswers] = useState<MathAnswers>(() => (persist ? read(id) : EMPTY));
  const [checked, setChecked] = useState(false);
  const update = (next: MathAnswers) => {
    setAnswers(next);
    if (persist) write(id, next);
  };

  const api: MathTaskApi = {
    answers,
    seedScope: mode === "all" || mode === "allEdit" ? "all" : `u:${deviceId()}`,
    checked,
    readOnly: solutionOnly,
    solutionOnly,
    setAnswer: (k, value) => {
      setChecked(false);
      update({ ...answers, values: { ...answers.values, [k]: value } });
    },
    check: () => setChecked(true),
    newNumbers: () => {
      setChecked(false);
      update({ variant: answers.variant + 1, values: {} });
    },
    clear: () => {
      setChecked(false);
      update({ variant: answers.variant, values: {} });
    },
    status: persist ? "Antworten bleiben auf diesem Gerät" : "Antworten werden nicht gespeichert",
  };

  return <MathTaskBlock {...props} canControl={props.editor.isEditable} task={api} />;
}
