// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Schaltungssimulator wie in der Web-Version. In der App bleiben Antworten
// und eigene Bausteine auf diesem Gerät.
import type { NodeViewProps } from "@tiptap/react";
import { type CircuitChipDef, normalizeChips } from "@docmost/editor-ext";
import CircuitBlock, { type ChipLibraryApi, type ChipLibraryItem } from "../../../client/src/lt4/circuit/circuit-block";
import { useLocalTask } from "./science-views";

const LIB_KEY = "lt4-app-circuit-chips";

function readLib(): ChipLibraryItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LIB_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

const appLibrary: ChipLibraryApi = {
  scopeHint: "Der Baustein wird auf diesem Gerät gespeichert.",
  list: async () => readLib(),
  save: async (input) => {
    const id = Math.random().toString(36).slice(2, 10);
    const pins = (await import("@docmost/editor-ext")).customChipPins(input.definition.elements, input.definition.pinOrder).map((p) => p.label || "");
    const def: CircuitChipDef | undefined = normalizeChips([
      { ...input.definition, id: `app:${id}`, name: input.name, description: input.description, pins },
    ])[`app:${id}`];
    if (!def) throw new Error("Baustein ungültig");
    const items = [...readLib(), { id, name: def.name, description: def.description, definition: def, canEdit: true }];
    localStorage.setItem(LIB_KEY, JSON.stringify(items));
    return def;
  },
  update: async (input) => {
    const pins = (await import("@docmost/editor-ext")).customChipPins(input.definition.elements, input.definition.pinOrder).map((p) => p.label || "");
    const defId = `app:${input.id}`;
    const def: CircuitChipDef | undefined = normalizeChips([
      { ...input.definition, id: defId, name: input.name, description: input.description, pins },
    ])[defId];
    if (!def) throw new Error("Baustein ungültig");
    localStorage.setItem(
      LIB_KEY,
      JSON.stringify(readLib().map((i) => (i.id === input.id ? { ...i, name: def.name, description: def.description, definition: def } : i))),
    );
    return def;
  },
  remove: async (id) => {
    localStorage.setItem(LIB_KEY, JSON.stringify(readLib().filter((i) => i.id !== id)));
  },
};

export default function CircuitView(props: NodeViewProps) {
  const a = props.node.attrs as any;
  const task = useLocalTask(a.circuitId || "", a.saveMode);
  return <CircuitBlock {...props} canControl={props.editor.isEditable} task={task} library={appLibrary} />;
}
