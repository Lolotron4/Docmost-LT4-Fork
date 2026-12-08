// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Physik-Block im Seiten-Editor (Web): Aufgaben-Antworten über /cloze/*. */
import { useMemo } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import {
  type PhysCalcAttributes,
  formatQuantity,
  normalizePhysVars,
  parseConversions,
  parsePhysTasks,
  physItems,
} from "@docmost/editor-ext";
import { getClozeGroups } from "../cloze/cloze-service";
import PhysCalcBlock from "./physcalc-block";
import SciResultsModal from "./sci-results-modal";
import { useSciTaskWeb } from "./use-sci-task-web";

export default function PhysCalcView(props: NodeViewProps) {
  const { editor, node } = props;
  const attrs = node.attrs as PhysCalcAttributes;
  const items = useMemo(() => (attrs.taskMode ? physItems(attrs) : []), [attrs]);
  const canControl = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  const { api, resultsOpen, closeResults, pageId } = useSciTaskWeb({
    editor,
    blockId: attrs.physId || "",
    saveMode: attrs.saveMode,
    groupIds: attrs.groupIds,
    active: items.some((i) => i.si !== null),
  });
  const columns = useMemo(() => {
    const conv = parseConversions(attrs.conversions);
    const tasks = parsePhysTasks(attrs.tasks, normalizePhysVars(attrs.variables));
    return items
      .map((it, i) => ({ it, i }))
      .filter(({ it }) => it.si !== null)
      .map(({ it, i }) => {
        const q = attrs.kind === "convert" ? `${conv[i]?.value} ${conv[i]?.fromUnit} → ${it.unit}` : `${tasks[i]?.text || ""} ? ${tasks[i]?.unknown}`;
        return { key: it.key, label: `${i + 1}.`, tip: `${q.trim()} = ${formatQuantity(it.si as number, it.unit, 4)}` };
      });
  }, [items, attrs.conversions, attrs.tasks, attrs.variables, attrs.kind]);
  return (
    <>
      <PhysCalcBlock {...props} canControl={!!canControl} task={api} loadGroups={getClozeGroups} />
      {resultsOpen && pageId && (
        <SciResultsModal opened={resultsOpen} pageId={pageId} blockId={attrs.physId || ""} title={attrs.title} onClose={closeResults} columns={columns} />
      )}
    </>
  );
}
