// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Vorschau eines Whiteboards im Dokument. Im Live-Modus wird das Bild aus
 * den Elementen im Seiten-Dokument gezeichnet und folgt den Änderungen aller
 * (gedrosselt). Sonst zeigt sie das zuletzt gespeicherte Bild.
 *
 * Nur relative Importe: wird auch von der Client-App gebaut.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadExcalidraw } from "./whiteboard-board";
import { loadBoardFiles, type BoardElement, type WhiteboardSync } from "./whiteboard-sync";

export type WhiteboardPreviewProps = {
  sync?: WhiteboardSync | null;
  /** zuletzt gespeichertes Bild (Adresse) */
  src?: string | null;
  /** Elemente ohne Live-Modus (z. B. frisch gezeichnet in der Client-App) */
  elements?: readonly BoardElement[] | null;
  height: number;
  theme: "light" | "dark";
  empty: ReactNode;
};

export default function WhiteboardPreview({
  sync,
  src,
  elements,
  height,
  theme,
  empty,
}: WhiteboardPreviewProps) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"live" | "image" | "empty">(() =>
    sync && !sync.isEmpty() ? "live" : src ? "image" : "empty",
  );

  useEffect(() => {
    if (!sync && !elements) {
      setState(src ? "image" : "empty");
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let running = false;
    let again = false;

    const render = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const list = (sync ? sync.getElements(false) : (elements ?? []).filter((e) => !e.isDeleted)) as any[];
        if (!list.length) {
          if (alive) setState(sync && !sync.isEmpty() ? "empty" : src ? "image" : "empty");
          return;
        }
        const m = await loadExcalidraw();
        const files: Record<string, any> = {};
        if (sync) {
          for (const f of await loadBoardFiles(sync.getFileRefs())) files[f.id] = f;
        }
        const svg = await m.exportScene({
          type: "svg",
          data: { elements: list, files },
          config: { theme, padding: 16 },
        } as any);
        if (!alive || !box.current) return;
        const el = svg as unknown as SVGSVGElement;
        // kleine Zeichnungen nicht riesig aufblasen, große einpassen
        const w = parseFloat(el.getAttribute("width") || "0");
        const h = parseFloat(el.getAttribute("height") || "0");
        el.removeAttribute("width");
        el.removeAttribute("height");
        el.style.width = w ? `${w}px` : "100%";
        el.style.height = h ? `${h}px` : "100%";
        el.style.maxWidth = "100%";
        el.style.maxHeight = "100%";
        el.style.display = "block";
        box.current.replaceChildren(el);
        setState("live");
      } catch (err) {
        console.error("Whiteboard-Vorschau fehlgeschlagen", err);
      } finally {
        running = false;
        if (again && alive) {
          again = false;
          schedule();
        }
      }
    };

    const schedule = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        void render();
      }, 400);
    };

    void render();
    const unsubscribe = sync?.onAnyChange(schedule);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      unsubscribe?.();
    };
  }, [sync, elements, theme, src]);

  return (
    <div style={{ height, position: "relative", overflow: "hidden" }}>
      <div
        ref={box}
        style={{
          position: "absolute",
          inset: 0,
          padding: 8,
          display: state === "live" ? "flex" : "none",
          alignItems: "center",
          justifyContent: "center",
        }}
      />
      {state === "image" && src && (
        <img
          src={src}
          alt=""
          draggable={false}
          style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
        />
      )}
      {state === "empty" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {empty}
        </div>
      )}
    </div>
  );
}
