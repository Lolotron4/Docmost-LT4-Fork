// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Timer-Block (Knoten "timer") wie in der Web-Version. In der App gilt die
// Gerätezeit; Einstellungen und Zustand wandern mit der Seite (.lt4docs /
// Server-Import).
import type { NodeViewProps } from "@tiptap/react";
import TimerBlock from "../../../client/src/lt4/timer/timer-block";

const now = () => Date.now();

export default function TimerView(props: NodeViewProps) {
  return <TimerBlock {...props} now={now} canControl={props.editor.isEditable} />;
}
