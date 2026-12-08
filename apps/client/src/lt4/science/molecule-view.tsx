// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Molekül im Seiten-Editor (Web): Antworten der Aufgabe über /cloze/*. */
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import { type MoleculeAttributes, moleculeInfo, normalizeMoleculeTask } from "@docmost/editor-ext";
import { getClozeGroups } from "../cloze/cloze-service";
import MoleculeBlock from "./molecule-block";
import SciResultsModal from "./sci-results-modal";
import { useSciTaskWeb } from "./use-sci-task-web";

export default function MoleculeView(props: NodeViewProps) {
  const { editor, node } = props;
  const attrs = node.attrs as MoleculeAttributes;
  const kind = normalizeMoleculeTask(attrs.task);
  const canControl = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  const { api, resultsOpen, closeResults, pageId } = useSciTaskWeb({
    editor,
    blockId: attrs.moleculeId || "",
    saveMode: attrs.saveMode,
    groupIds: attrs.groupIds,
    active: kind !== "none",
  });
  return (
    <>
      <MoleculeBlock {...props} canControl={!!canControl} task={api} loadGroups={getClozeGroups} />
      {resultsOpen && pageId && (
        <SciResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={attrs.moleculeId || ""}
          title={attrs.name}
          onClose={closeResults}
          columns={[
            {
              key: "answer",
              label: kind === "name" ? "Name" : "Formel",
              tip: kind === "name" ? attrs.name : moleculeInfo(attrs.smiles).formula,
            },
          ]}
        />
      )}
    </>
  );
}
