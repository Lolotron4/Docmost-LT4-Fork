// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Minecraft-Status-Block im Seiten-Editor. Der LT4-Server fragt den
 * Minecraft-Server ab (mit Zwischenspeicher). Auf öffentlichen Freigaben
 * nennt der Browser nur Seite + Block, die Adresse liest der Server selbst.
 */
import { useCallback, useEffect, useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import type { McStatusResult } from "@docmost/editor-ext";
import api from "@/lib/api-client";
import MinecraftStatusBlock, { type McFetch } from "./minecraft-status-block";

/** Bearbeiten/Lesen umschalten löst keine Transaktion aus: Attribut beobachten. */
function useEditable(editor: NodeViewProps["editor"]) {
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

export default function MinecraftStatusView(props: NodeViewProps) {
  const { editor, extension } = props;
  const editable = useEditable(editor);
  const sharePageId: string | null = (extension.options as any)?.sharePageId ?? null;

  const fetchStatus: McFetch = useCallback(
    async (a, force) => {
      if (sharePageId) {
        const res = await api.post<McStatusResult>("/minecraft/share-status", {
          pageId: sharePageId,
          blockId: a.blockId,
        });
        return res.data;
      }
      const res = await api.post<McStatusResult>("/minecraft/status", {
        host: a.host,
        port: a.port || 0,
        edition: a.edition,
        force,
      });
      return res.data;
    },
    [sharePageId],
  );

  return (
    <MinecraftStatusBlock
      {...props}
      fetchStatus={fetchStatus}
      canEdit={editable && !sharePageId}
      privateHint
    />
  );
}
