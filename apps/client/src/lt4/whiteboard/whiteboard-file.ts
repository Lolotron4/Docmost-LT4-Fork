// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Whiteboard als SVG-Datei mit eingebetteter Szene: so bleibt das Bild überall
 * sichtbar (Export, Freigabe, Verlauf, Client-App) und lässt sich jederzeit
 * wieder als bearbeitbares Board öffnen.
 *
 * Nur relative Importe: wird auch von der Client-App gebaut.
 */
import { loadExcalidraw } from "./whiteboard-board";
import type { BinaryFileLike, BoardElement } from "./whiteboard-sync";

export const WHITEBOARD_FILE_NAME = "whiteboard.excalidraw.svg";

export async function exportBoardSvg(
  elements: readonly BoardElement[],
  files: Record<string, BinaryFileLike>,
): Promise<string> {
  const m = await loadExcalidraw();
  const svg = await m.exportScene({
    type: "svg",
    data: {
      elements: elements.filter((e) => !e.isDeleted) as any,
      files: files as any,
    },
    config: { embedScene: true, theme: "light", padding: 16 },
  } as any);
  return new XMLSerializer().serializeToString(svg as unknown as Node);
}

/** Szene aus einem gespeicherten Board-SVG lesen (leer, wenn keine eingebettet ist). */
export async function readBoardSvg(
  blob: Blob,
): Promise<{ elements: BoardElement[]; files: Record<string, BinaryFileLike> }> {
  const m = await loadExcalidraw();
  try {
    const typed = blob.type ? blob : new Blob([blob], { type: "image/svg+xml" });
    const scene = await m.loadFromBlob(typed, null, null);
    return {
      elements: (scene.elements ?? []) as any,
      files: (scene.files ?? {}) as any,
    };
  } catch (err) {
    console.warn("Whiteboard: keine Szene im Bild gefunden", err);
    return { elements: [], files: {} };
  }
}
