// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Reaktionsgleichungen im Seiten-Editor (Web): Antworten über /cloze/*. */
import { useMemo } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import { type ChemEqAttributes, chemEqTasks, formatEquation } from "@docmost/editor-ext";
import { getClozeGroups } from "../cloze/cloze-service";
import ChemEqBlock from "./chemeq-block";
import SciResultsModal from "./sci-results-modal";
import { useSciTaskWeb } from "./use-sci-task-web";

export default function ChemEqView(props: NodeViewProps) {
  const { editor, node } = props;
  const attrs = node.attrs as ChemEqAttributes;
  const tasks = useMemo(() => chemEqTasks(attrs), [attrs.equations]);
  const canControl = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  const { api, resultsOpen, closeResults, pageId } = useSciTaskWeb({
    editor,
    blockId: attrs.chemEqId || "",
    saveMode: attrs.saveMode,
    groupIds: attrs.groupIds,
    active: tasks.length > 0,
  });
  return (
    <>
      <ChemEqBlock {...props} canControl={!!canControl} task={api} loadGroups={getClozeGroups} />
      {resultsOpen && pageId && (
        <SciResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={attrs.chemEqId || ""}
          title={attrs.title}
          onClose={closeResults}
          columns={tasks.map((x, i) => ({
            key: x.item.id,
            label: `${i + 1}.`,
            tip: `${x.item.label ? `${x.item.label}: ` : ""}${formatEquation(x.eq)}`,
            format: (raw) => raw.split(",").map((v) => v.trim() || "1").join(" | "),
          }))}
        />
      )}
    </>
  );
}
