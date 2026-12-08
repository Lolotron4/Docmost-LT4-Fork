// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sitzplan-Block im Seiten-Editor. Sitzplan, Personen und Gruppen ändern
 * darf, wer die Seite bearbeiten darf – auch im Lesemodus. Die Anwesenheit
 * liegt auf dem Server; ob man sie sieht, entscheidet der Server (Schreibrecht
 * oder Rollenrecht "Anwesenheit").
 */
import { useEffect, useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps, useEditorState } from "@tiptap/react";
import { useAtom } from "jotai";
import { normalizeSeatingAttrs } from "@docmost/editor-ext";
import { currentUserAtom } from "@/features/user/atoms/current-user-atom.ts";
import clozeClasses from "../cloze/cloze.module.css";
import SeatingBlock from "./seating-block";
import { offlineSeatingBackend, serverSeatingBackend } from "./seating-service";

export default function SeatingView(props: NodeViewProps) {
  const { node, editor, updateAttributes, selected } = props;
  const attrs = useMemo(() => normalizeSeatingAttrs(node.attrs), [node.attrs]);
  // @ts-ignore – wird vom Seiten-Editor gesetzt
  const pageId: string | null = editor.storage?.pageId ?? null;
  const [currentUser] = useAtom(currentUserAtom);
  const userId = currentUser?.user?.id ?? null;
  const canEdit = useEditorState({
    editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });

  const backend = useMemo(
    () =>
      pageId && userId && attrs.seatingId
        ? serverSeatingBackend(pageId, attrs.seatingId)
        : offlineSeatingBackend(),
    [pageId, userId, attrs.seatingId],
  );

  // Nach dem Einfügen per Slash-Befehl: Einstellungen öffnen / Reiter wählen
  const [{ autoOpen, initialTab }] = useState(() => {
    const st = (editor.storage as any)?.seating;
    const open = !!st?.autoOpenId && st.autoOpenId === attrs.seatingId;
    return { autoOpen: open, initialTab: open ? (st.autoTab as string | null) : null };
  });
  useEffect(() => {
    const st = (editor.storage as any)?.seating;
    if (autoOpen && st) {
      st.autoOpenId = null;
      st.autoTab = null;
    }
  }, []);

  return (
    <NodeViewWrapper
      className={[clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected]
        .filter(Boolean)
        .join(" ")}
      contentEditable={false}
    >
      <SeatingBlock
        attrs={attrs}
        updateAttributes={(a) => updateAttributes(a as any)}
        canEdit={!!canEdit}
        backend={backend}
        autoOpenSettings={autoOpen && !!canEdit && attrs.people.length === 0}
        initialTab={initialTab}
        userId={userId}
      />
    </NodeViewWrapper>
  );
}
