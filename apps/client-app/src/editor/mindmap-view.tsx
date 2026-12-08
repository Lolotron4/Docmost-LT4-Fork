// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Mindmap-Block (Knoten "mindmap") in der Client-App. Ohne Server gibt es
// kein gemeinsames Bearbeiten: die Punkte stehen direkt im Attribut "topics"
// (gleiches Format wie auf dem Server, darum klappen .lt4docs-Export/-Import
// und der Server-Import in beide Richtungen).
import { useEffect, useMemo, useRef } from "react";
import type { NodeViewProps } from "@tiptap/react";
import { save } from "@tauri-apps/plugin-dialog";
import { notifications } from "@mantine/notifications";
import { normalizeTopics, type MindmapTopic } from "@docmost/editor-ext";
import MindmapBlock from "../../../client/src/lt4/mindmap/mindmap-block";
import { AttrMindmapStore } from "../../../client/src/lt4/mindmap/mindmap-store";
import { bytesToBase64, errorText, exportWrite } from "../lib/native";

async function saveImage(blob: Blob, fileName: string) {
  const ext = fileName.split(".").pop() || "png";
  try {
    const path = await save({
      title: "Mindmap speichern",
      defaultPath: fileName,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (!path) return;
    await exportWrite(path, bytesToBase64(new Uint8Array(await blob.arrayBuffer())));
    notifications.show({ message: "Mindmap gespeichert." });
  } catch (err) {
    notifications.show({ color: "red", message: `Speichern fehlgeschlagen: ${errorText(err)}` });
  }
}

export default function MindmapView(props: NodeViewProps) {
  const { node, updateAttributes, editor } = props;
  const topics = node.attrs.topics as MindmapTopic[];
  const update = useRef(updateAttributes);
  update.current = updateAttributes;

  const store = useMemo(
    () => new AttrMindmapStore(normalizeTopics(topics), (next) => update.current({ topics: next })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => store.reset(normalizeTopics(topics)), [store, topics]);
  useEffect(() => () => store.destroy(), [store]);

  return <MindmapBlock {...props} store={store} canEdit={editor.isEditable} onDownload={saveImage} />;
}
