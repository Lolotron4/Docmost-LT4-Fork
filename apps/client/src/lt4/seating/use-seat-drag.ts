// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Ziehen mit Zeiger-Ereignissen (Maus, Stift, Finger). Kein HTML5-Drag&Drop,
// weil der Editor das abfängt und es auf Tablets nicht geht. Ziele werden
// über data-drop="<art>:<wert>" erkannt. Bewegung/Loslassen werden am
// Fenster verfolgt, damit ein Neuzeichnen des Blocks das Ziehen nicht abbricht.
import { useCallback, useEffect, useRef, useState } from "react";

export interface DragPayload {
  /** z. B. "seat:2:1", "person:abc", "member:abc" */
  source: string;
  label: string;
}

export interface DragState {
  payload: DragPayload;
  x: number;
  y: number;
  over: string | null;
}

const THRESHOLD = 6;

function dropAt(x: number, y: number): string | null {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const target = el?.closest?.("[data-drop]") as HTMLElement | null;
  return target?.dataset.drop ?? null;
}

/**
 * onDrop(source, target) beim Loslassen über einem Ziel; onClick(source),
 * wenn nicht gezogen wurde.
 */
export function useSeatDrag(opts: {
  onDrop: (source: string, target: string) => void;
  onClick?: (source: string) => void;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const cb = useRef(opts);
  cb.current = opts;
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanup.current?.(), []);

  const start = useCallback((payload: DragPayload, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault(); // keine Textauswahl beim Ziehen
    cleanup.current?.();
    const id = e.pointerId;
    const sx = e.clientX;
    const sy = e.clientY;
    let moved = false;
    const prevCursor = document.body.style.cursor;

    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < THRESHOLD) return;
      if (!moved) document.body.style.cursor = "grabbing";
      moved = true;
      ev.preventDefault();
      setDrag({ payload, x: ev.clientX, y: ev.clientY, over: dropAt(ev.clientX, ev.clientY) });
    };
    const end = (ev: PointerEvent, cancel: boolean) => {
      if (ev.pointerId !== id) return;
      stop();
      setDrag(null);
      if (cancel) return;
      if (moved) {
        const target = dropAt(ev.clientX, ev.clientY);
        if (target && target !== payload.source) cb.current.onDrop(payload.source, target);
      } else {
        cb.current.onClick?.(payload.source);
      }
    };
    const up = (ev: PointerEvent) => end(ev, false);
    const cancel = (ev: PointerEvent) => end(ev, true);
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.body.style.cursor = prevCursor;
      cleanup.current = null;
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    cleanup.current = stop;
  }, []);

  const bind = (payload: DragPayload) => ({
    onPointerDown: (e: React.PointerEvent) => start(payload, e),
  });

  return { drag, bind };
}
