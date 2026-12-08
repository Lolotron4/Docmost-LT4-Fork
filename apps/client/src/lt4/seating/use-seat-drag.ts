// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Ziehen mit Zeiger-Ereignissen (Maus, Stift, Finger). Kein HTML5-Drag&Drop,
// weil der Editor das abfängt und es auf Tablets nicht geht. Ziele werden
// über data-drop="<art>:<wert>" erkannt.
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
  const start = useRef<{ payload: DragPayload; x: number; y: number; id: number; moved: boolean } | null>(null);
  const cb = useRef(opts);
  cb.current = opts;

  const onPointerDown = useCallback(
    (payload: DragPayload) => (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      start.current = { payload, x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    },
    [],
  );

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < THRESHOLD) return;
    s.moved = true;
    e.preventDefault();
    setDrag({ payload: s.payload, x: e.clientX, y: e.clientY, over: dropAt(e.clientX, e.clientY) });
  }, []);

  const finish = useCallback((e: React.PointerEvent, cancel = false) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
    setDrag(null);
    if (cancel) return;
    if (s.moved) {
      const target = dropAt(e.clientX, e.clientY);
      if (target && target !== s.payload.source) cb.current.onDrop(s.payload.source, target);
    } else {
      cb.current.onClick?.(s.payload.source);
    }
  }, []);

  useEffect(() => {
    if (!drag) return;
    const prev = document.body.style.cursor;
    document.body.style.cursor = "grabbing";
    return () => {
      document.body.style.cursor = prev;
    };
  }, [!!drag]);

  const bind = (payload: DragPayload) => ({
    onPointerDown: onPointerDown(payload),
    onPointerMove,
    onPointerUp: (e: React.PointerEvent) => finish(e),
    onPointerCancel: (e: React.PointerEvent) => finish(e, true),
  });

  return { drag, bind };
}
