// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Timer-Block im Seiten-Editor. Steuern darf, wer die Seite bearbeiten darf –
 * auch im Lesemodus, damit die Lehrkraft nicht erst umschalten muss. Alle
 * anderen sehen den Countdown live mitlaufen.
 */
import { useEffect, useState } from "react";
import { type NodeViewProps, useEditorState } from "@tiptap/react";
import TimerBlock from "./timer-block";
import { onServerClockChange, serverNow, syncServerClock } from "./server-clock";

export default function TimerView(props: NodeViewProps) {
  const { editor } = props;
  const [, setClock] = useState(0);

  useEffect(() => {
    syncServerClock();
    return onServerClockChange(() => setClock((v) => v + 1));
  }, []);

  const canControl = useEditorState({
    editor,
    selector: (ctx) =>
      !!ctx.editor?.isEditable || !!(ctx.editor?.storage as any)?.lt4CanWrite,
  });

  return <TimerBlock {...props} now={serverNow} canControl={!!canControl} />;
}
