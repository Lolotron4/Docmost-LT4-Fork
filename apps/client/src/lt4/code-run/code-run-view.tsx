// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Code-Block im Seiten-Editor (Web). Im Bearbeitungsmodus ändert man den Code
 * im Dokument, sonst (wenn erlaubt) eine eigene Kopie im Browser.
 */
import { useEffect, useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import CodeRunBlock from "./code-run-block";

export default function CodeRunView(props: NodeViewProps) {
  const editable = useEditable(props.editor);
  return <CodeRunBlock {...props} canEdit={editable} />;
}

/**
 * Bearbeiten/Lesen: setEditable(…, false) löst keine Transaktion aus, darum
 * das contenteditable-Attribut des Editors beobachten.
 */
export function useEditable(editor: NodeViewProps["editor"]) {
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    let dom: HTMLElement | null = null;
    try {
      dom = editor.view.dom as HTMLElement;
    } catch {
      return;
    }
    const sync = () => setEditable(editor.isEditable);
    const mo = new MutationObserver(sync);
    mo.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    editor.on("transaction", sync);
    sync();
    return () => {
      mo.disconnect();
      editor.off("transaction", sync);
    };
  }, [editor]);
  return editable;
}
