// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Geometrie-Block (Knoten "geometry") wie in der Web-Version. Eigene
// Konstruktionen von Lesenden bleiben auf diesem Gerät; die Konstruktion
// selbst wandert mit der Seite (.lt4docs / Server-Import).
import type { NodeViewProps } from "@tiptap/react";
import GeometryBlock from "../../../client/src/lt4/geometry/geometry-block";

export default function GeometryView(props: NodeViewProps) {
  return <GeometryBlock {...props} canControl={props.editor.isEditable} />;
}
