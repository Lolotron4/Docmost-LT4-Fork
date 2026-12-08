// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Von Web und LT4-Docs-App genutzt (nur relative Importe).
import { useEffect, useState } from "react";
import type { NodeViewProps } from "@tiptap/react";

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
