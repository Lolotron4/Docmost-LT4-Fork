// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator im Seiten-Editor (Web): Aufgaben über /cloze/*. */
import { useMemo } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { type NetworkAttributes, networkTaskItems, normalizeNetDevices, normalizeNetQuestions } from "@docmost/editor-ext";
import { getClozeGroups } from "../cloze/cloze-service";
import SciResultsModal from "../science/sci-results-modal";
import { useSciTaskWeb } from "../science/use-sci-task-web";
import NetworkBlock from "./network-block";
import { describeQuestion } from "./network-texts";

export default function NetworkView(props: NodeViewProps) {
  const { editor, node } = props;
  const attrs = node.attrs as NetworkAttributes;
  const { t } = useTranslation();
  const items = useMemo(
    () => (attrs.taskMode ? networkTaskItems(attrs).filter((i) => i.expected !== null) : []),
    [attrs.taskMode, attrs.questions, attrs.devices, attrs.links, attrs.advanced],
  );
  const canControl = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  const { api, resultsOpen, closeResults, pageId } = useSciTaskWeb({
    editor,
    blockId: attrs.networkId || "",
    saveMode: attrs.saveMode,
    groupIds: attrs.groupIds,
    active: items.length > 0,
  });
  const columns = useMemo(() => {
    const questions = normalizeNetQuestions(attrs.questions);
    const devices = normalizeNetDevices(attrs.devices);
    return items.map((it) => {
      const q = questions.find((x) => x.id === it.questionId);
      const qi = questions.findIndex((x) => x.id === it.questionId) + 1;
      const what = q ? describeQuestion(t, q, devices) : "";
      // Zufallszahlen: Lösung ist je Person verschieden
      const random = (q?.kind === "subnet" && !!q.random) || (q?.kind === "vlsm" && (!q.base || !q.hosts));
      return {
        key: it.key,
        label: it.kind === "vlsm" ? `${qi}.${it.part}` : `${qi}.`,
        tip:
          it.kind === "vlsm"
            ? `${what} ${t("Subnet {{n}}: {{hosts}} hosts", { n: it.part, hosts: random && !q?.hosts ? "?" : it.hosts })}`
            : it.kind === "reach" || random
            ? what
            : `${what} = ${it.kind === "predict" ? (it.expected === "1" ? t("Yes") : t("No")) : it.expected}`,
        format: it.kind === "predict" ? (raw: string) => (raw === "1" ? t("Yes") : raw === "0" ? t("No") : raw) : undefined,
        // Erreichbarkeit hat keine Texteingabe: Ergebnis der Simulation zeigen
        show: it.kind === "reach" ? (values: Record<string, string>, ok: boolean) => (Object.keys(values).some((k) => /^[crshnxwp]\./.test(k)) ? (ok ? t("reached") : t("not reached")) : "") : undefined,
      };
    });
  }, [items, attrs.questions, attrs.devices, t]);
  return (
    <>
      <NetworkBlock {...props} canControl={!!canControl} task={api} loadGroups={getClozeGroups} />
      {resultsOpen && pageId && (
        <SciResultsModal
          opened={resultsOpen}
          pageId={pageId}
          blockId={attrs.networkId || ""}
          title={attrs.title}
          onClose={closeResults}
          columns={columns}
        />
      )}
    </>
  );
}
