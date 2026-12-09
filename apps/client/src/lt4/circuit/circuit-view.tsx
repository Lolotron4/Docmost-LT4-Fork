// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Schaltungssimulator im Seiten-Editor (Web): Aufgaben über /cloze/*, Bausteine über /circuit-chips/*. */
import { useMemo } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import { useAtom } from "jotai";
import {
  type CircuitAttributes,
  CIRCUIT_QUANTITY_UNIT,
  circuitTaskItems,
  formatSI,
  normalizeChips,
  normalizeCircuitQuestions,
  normalizeElements,
  circuitLabels,
} from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import { getClozeGroups } from "../cloze/cloze-service";
import SciResultsModal from "../science/sci-results-modal";
import { useSciTaskWeb } from "../science/use-sci-task-web";
import CircuitBlock from "./circuit-block";
import { webChipLibrary } from "./circuit-library";

export default function CircuitView(props: NodeViewProps) {
  const { editor, node } = props;
  const attrs = node.attrs as CircuitAttributes;
  const [currentUser] = useAtom(currentUserAtom);
  const items = useMemo(
    () =>
      attrs.taskMode
        ? circuitTaskItems(attrs).filter((i) => i.expected !== null)
        : [],
    [attrs.taskMode, attrs.questions, attrs.elements, attrs.chips],
  );
  const canControl = useEditorState({
    editor,
    selector: (ctx) =>
      !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  const { api, resultsOpen, closeResults, pageId } = useSciTaskWeb({
    editor,
    blockId: attrs.circuitId || "",
    saveMode: attrs.saveMode,
    groupIds: attrs.groupIds,
    active: items.length > 0,
  });
  const columns = useMemo(() => {
    const questions = normalizeCircuitQuestions(attrs.questions);
    const elements = normalizeElements(attrs.elements);
    const labels = circuitLabels(elements);
    void normalizeChips;
    return items.map((it) => {
      const q = questions.find((x) => x.id === it.questionId);
      const qi = questions.findIndex((x) => x.id === it.questionId) + 1;
      if (it.kind === "truth") {
        const [, r, o] = it.key.split(".");
        return {
          key: it.key,
          label: `${qi}.${Number(r) + 1}/${Number(o) + 1}`,
          tip: `= ${it.expected}`,
        };
      }
      const name = q?.el ? (labels[q.el] ?? "?") : "?";
      const sol =
        it.kind === "logic"
          ? String(it.expected)
          : formatSI(it.expected ?? 0, CIRCUIT_QUANTITY_UNIT[q?.q ?? "U"], 4);
      return {
        key: it.key,
        label: `${qi}.`,
        tip: `${it.kind === "logic" ? "Pegel" : q?.q} ${name} = ${sol}`,
      };
    });
  }, [items, attrs.questions, attrs.elements]);
  return (
    <>
      <CircuitBlock
        {...props}
        canControl={!!canControl}
        task={api}
        loadGroups={getClozeGroups}
        library={currentUser?.user?.id ? webChipLibrary : undefined}
      />
      {resultsOpen && pageId && (
        <SciResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={attrs.circuitId || ""}
          title={attrs.title}
          onClose={closeResults}
          columns={columns}
        />
      )}
    </>
  );
}
