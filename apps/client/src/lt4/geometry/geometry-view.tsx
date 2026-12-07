// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Geometrie-Block im Seiten-Editor (Web). Die gespeicherte Ansicht darf
 * ändern, wer die Seite bearbeiten darf – auch im Lesemodus.
 */
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import GeometryBlock from "./geometry-block";

export default function GeometryView(props: NodeViewProps) {
  const canControl = useEditorState({
    editor: props.editor,
    selector: (ctx) => !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });
  return <GeometryBlock {...props} canControl={!!canControl} />;
}
