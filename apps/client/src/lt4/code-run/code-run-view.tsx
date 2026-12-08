// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Code-Block im Seiten-Editor (Web). Im Bearbeitungsmodus ändert man den Code
 * im Dokument, sonst (wenn erlaubt) eine eigene Kopie im Browser.
 */
import { useMemo, useRef, useState } from "react";
import { useEditable } from "./use-editable";
import type { NodeViewProps } from "@tiptap/react";
import CodeRunBlock from "./code-run-block";
import { createCodeTaskServerApi } from "./code-task-service";
import { makeUseCodeSubmission } from "./code-task-submission";

export default function CodeRunView(props: NodeViewProps) {
  const editable = useEditable(props.editor);
  // Programmieraufgaben: Server-Anbindung (versteckte Tests, Abgabe) nur auf Seiten
  const pageId: string | null = (props.editor.storage as any)?.pageId ?? null;
  const server = useMemo(() => (pageId ? createCodeTaskServerApi(pageId) : null), [pageId]);
  // Hook einmal pro Block festlegen (Hook-Regeln)
  const serverRef = useRef(server);
  serverRef.current = server;
  const [useSubmission] = useState(() => makeUseCodeSubmission(() => serverRef.current));
  return <CodeRunBlock {...props} canEdit={editable} server={server} useSubmission={useSubmission} />;
}

export { useEditable } from "./use-editable";
