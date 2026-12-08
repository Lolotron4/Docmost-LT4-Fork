// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Mindmap-Block im Seiten-Editor (Web). Mit gemeinsamer Bearbeitung liegen
 * die Punkte live in einer Y.Map des Seiten-Dokuments; das Attribut
 * "topics" wird als Abbild nachgeführt (Export, Freigaben, Verlauf, Kopien).
 * Ohne gemeinsame Bearbeitung (Verlauf, Freigabe, Vorlagen) arbeitet der
 * Block direkt mit dem Attribut.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { NodeViewProps } from "@tiptap/react";
import { normalizeTopics, sameTopics, sortTopics, type MindmapTopic } from "@docmost/editor-ext";
import MindmapBlock from "./mindmap-block";
import { AttrMindmapStore } from "./mindmap-store";
import { YjsMindmapStore } from "./mindmap-yjs-store";

export default function MindmapView(props: NodeViewProps) {
  const { node, editor, getPos } = props;
  const attrTopics = node.attrs.topics as MindmapTopic[];
  const mapId = node.attrs.mapId as string | null;

  // Bearbeiten/Lesen-Umschalter der Seite ändert nur contenteditable
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    const check = () => setEditable(editor.isEditable);
    check();
    const dom = editor.view?.dom;
    if (!dom) return;
    const observer = new MutationObserver(check);
    observer.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    return () => observer.disconnect();
  }, [editor]);
  const canEdit = !!editable;

  const collab = useMemo(() => {
    const ext = editor.extensionManager.extensions.find((e) => e.name === "collaboration");
    const doc = ext?.options?.document;
    const provider = ext?.options?.provider;
    return doc ? { doc, provider } : null;
  }, [editor]);

  const latestTopics = useRef(attrTopics);
  latestTopics.current = attrTopics;

  // Abbild ins Attribut schreiben (ohne Rückgängig-Eintrag im Editor)
  const writeAttr = (topics: MindmapTopic[]) => {
    if (!editor.isEditable || editor.isDestroyed) return;
    const pos = typeof getPos === "function" ? getPos() : null;
    if (pos == null) return;
    const current = editor.state.doc.nodeAt(pos);
    if (!current || current.type.name !== "mindmap") return;
    if (sameTopics(current.attrs.topics ?? [], topics)) return;
    const tr = editor.state.tr.setNodeMarkup(pos, undefined, {
      ...current.attrs,
      topics: sortTopics(normalizeTopics(topics)),
    });
    tr.setMeta("addToHistory", false);
    editor.view.dispatch(tr);
  };
  const writeAttrRef = useRef(writeAttr);
  writeAttrRef.current = writeAttr;

  const store = useMemo(() => {
    if (collab && mapId) {
      return new YjsMindmapStore(
        collab.doc,
        mapId,
        collab.provider?.awareness ?? null,
        () => normalizeTopics(latestTopics.current),
      );
    }
    return new AttrMindmapStore(normalizeTopics(latestTopics.current), (topics) => writeAttrRef.current(topics));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collab, mapId]);
  useEffect(() => () => store.destroy(), [store]);

  // Attribut geändert (Verlauf, Rückgängig, andere Person ohne Live-Map)
  useEffect(() => {
    if (store instanceof AttrMindmapStore) store.reset(normalizeTopics(attrTopics));
    else if (store instanceof YjsMindmapStore) store.setFallback(() => normalizeTopics(latestTopics.current));
  }, [store, attrTopics]);

  // Leere Live-Map aus dem Abbild befüllen, sobald das Dokument geladen ist
  useEffect(() => {
    if (!(store instanceof YjsMindmapStore) || !canEdit) return;
    const provider = collab?.provider;
    const run = () => {
      if (store.isEmpty()) store.seed(normalizeTopics(latestTopics.current));
    };
    if (!provider || provider.isSynced) {
      run();
      return;
    }
    const onSynced = () => {
      provider.off?.("synced", onSynced);
      run();
    };
    provider.on?.("synced", onSynced);
    return () => provider.off?.("synced", onSynced);
  }, [store, canEdit, collab]);

  // Abbild nachführen: nach eigenen Änderungen schnell, nach fremden etwas
  // später (dann hat es meist schon die Person selbst erledigt).
  useEffect(() => {
    if (!(store instanceof YjsMindmapStore) || !canEdit) return;
    let timer: number | null = null;
    const schedule = (delay: number) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        if (!store.isEmpty()) writeAttrRef.current(store.getTopics());
      }, delay);
    };
    const handler = (_e: unknown, tr: { local: boolean }) => schedule(tr.local ? 1200 : 4000 + Math.random() * 2000);
    store.map.observe(handler as any);
    // Beim Öffnen einmal abgleichen
    schedule(3000);
    return () => {
      store.map.unobserve(handler as any);
      if (timer) {
        window.clearTimeout(timer);
        // Ausstehendes Abbild noch schreiben (z. B. Wechsel in den Lesemodus)
        try {
          if (!store.isEmpty()) writeAttrRef.current(store.getTopics());
        } catch {
          // Editor schon weg
        }
      }
    };
  }, [store, canEdit]);

  return <MindmapBlock {...props} store={store} canEdit={canEdit} />;
}
