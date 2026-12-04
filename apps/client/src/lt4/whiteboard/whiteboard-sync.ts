// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Live-Abgleich eines Whiteboards über das Yjs-Dokument der Seite.
 *
 * Jedes Excalidraw-Element liegt als eigener Eintrag in einer Y.Map
 * (Schlüssel = Element-ID). Gewinnt immer die höhere Version, bei Gleichstand
 * die kleinere versionNonce, genau wie Excalidraws eigener Abgleich. Gelöschte
 * Elemente bleiben mit isDeleted stehen, damit das Löschen bei allen ankommt.
 *
 * Mauszeiger und "wer ist gerade im Board" laufen über die Awareness der
 * Seite (Feld lt4wb). Bilder werden als Anhang hochgeladen; in Yjs liegt nur
 * der Verweis.
 *
 * Nur relative Importe: die Datei wird auch von der Client-App gebaut.
 */
import type * as Y from "yjs";
import {
  whiteboardElementsKey,
  whiteboardFilesKey,
} from "@docmost/editor-ext";

export type BoardElement = {
  id: string;
  version: number;
  versionNonce: number;
  index?: string | null;
  isDeleted?: boolean;
  type?: string;
  fileId?: string | null;
  [key: string]: any;
};

export type BoardFileRef = {
  mimeType: string;
  /** Adresse des hochgeladenen Bildes */
  url: string;
  created: number;
};

export type BoardPointer = { x: number; y: number; tool: "pointer" | "laser" };

export type BoardPresence = {
  boardId: string;
  pointer?: BoardPointer | null;
  button?: "up" | "down";
  selectedElementIds?: Record<string, true>;
};

export type BoardPeer = {
  clientId: number;
  userId?: string;
  name: string;
  color: string;
  avatarUrl?: string | null;
  presence: BoardPresence;
};

type AwarenessLike = {
  clientID: number;
  getLocalState(): Record<string, any> | null;
  getStates(): Map<number, Record<string, any>>;
  setLocalStateField(field: string, value: any): void;
  on(event: "change", cb: (...args: any[]) => void): void;
  off(event: "change", cb: (...args: any[]) => void): void;
};

export const PRESENCE_FIELD = "lt4wb";

/** true, wenn das Element b das Element a ersetzen soll */
export function isNewer(b: BoardElement, a: BoardElement | undefined | null) {
  if (!a) return true;
  if (b.version !== a.version) return b.version > a.version;
  return b.versionNonce !== a.versionNonce && b.versionNonce < a.versionNonce;
}

export function sortElements<T extends BoardElement>(list: T[]): T[] {
  return list.sort((a, b) => {
    const ai = a.index ?? "";
    const bi = b.index ?? "";
    if (ai !== bi) return ai < bi ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Excalidraw-Elemente sind eingefroren und enthalten evtl. undefined; als JSON ablegen. */
function plain(el: BoardElement): BoardElement {
  return JSON.parse(JSON.stringify(el));
}

export type RemoteChange = { elements: BoardElement[]; files: boolean };

export class WhiteboardSync {
  readonly elements: Y.Map<BoardElement>;
  readonly files: Y.Map<BoardFileRef>;
  /** eigene Herkunft, damit eigene Schreibvorgänge nicht zurückgespielt werden */
  private readonly origin = {};
  private listeners = new Set<(change: RemoteChange) => void>();
  private peerListeners = new Set<() => void>();
  private uploading = new Set<string>();

  constructor(
    readonly doc: Y.Doc,
    readonly boardId: string,
    readonly awareness: AwarenessLike | null,
  ) {
    this.elements = doc.getMap<BoardElement>(whiteboardElementsKey(boardId));
    this.files = doc.getMap<BoardFileRef>(whiteboardFilesKey(boardId));
    this.elements.observe(this.onElements);
    this.files.observe(this.onFiles);
    awareness?.on("change", this.onAwareness);
  }

  destroy() {
    this.elements.unobserve(this.onElements);
    this.files.unobserve(this.onFiles);
    this.awareness?.off("change", this.onAwareness);
    this.listeners.clear();
    this.peerListeners.clear();
  }

  private onElements = (event: Y.YMapEvent<BoardElement>) => {
    if (event.transaction.origin === this.origin) return;
    const changed: BoardElement[] = [];
    event.keysChanged.forEach((key) => {
      const el = this.elements.get(key);
      if (el) changed.push(el);
    });
    if (!changed.length) return;
    this.listeners.forEach((cb) => cb({ elements: changed, files: false }));
  };

  private onFiles = (event: Y.YMapEvent<BoardFileRef>) => {
    if (event.transaction.origin === this.origin) return;
    this.listeners.forEach((cb) => cb({ elements: [], files: true }));
  };

  private onAwareness = () => {
    this.peerListeners.forEach((cb) => cb());
  };

  /** Änderungen von anderen (anderer Tab, andere Person, andere Ansicht) */
  subscribe(cb: (change: RemoteChange) => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** Jede Änderung an Elementen oder Bildern, auch eigene (für die Vorschau) */
  onAnyChange(cb: () => void) {
    const handler = () => cb();
    this.elements.observe(handler);
    this.files.observe(handler);
    return () => {
      this.elements.unobserve(handler);
      this.files.unobserve(handler);
    };
  }

  subscribePeers(cb: () => void) {
    this.peerListeners.add(cb);
    return () => {
      this.peerListeners.delete(cb);
    };
  }

  isEmpty() {
    return this.elements.size === 0;
  }

  getElements(includeDeleted = true): BoardElement[] {
    const list: BoardElement[] = [];
    this.elements.forEach((el) => {
      if (includeDeleted || !el.isDeleted) list.push(el);
    });
    return sortElements(list);
  }

  getFileRefs(): Record<string, BoardFileRef> {
    return this.files.toJSON() as Record<string, BoardFileRef>;
  }

  /** Lokale Elemente übernehmen; liefert true, wenn sich etwas geändert hat. */
  pushLocal(elements: readonly BoardElement[]): boolean {
    const changed: BoardElement[] = [];
    for (const el of elements) {
      if (isNewer(el, this.elements.get(el.id))) changed.push(el);
    }
    if (!changed.length) return false;
    this.doc.transact(() => {
      for (const el of changed) this.elements.set(el.id, plain(el));
    }, this.origin);
    return true;
  }

  /** Erstbefüllung (z. B. aus dem gespeicherten Bild), ohne Rückmeldung an andere Ansichten zu unterdrücken */
  seed(elements: readonly BoardElement[], files?: Record<string, BoardFileRef>) {
    this.doc.transact(() => {
      for (const el of elements) {
        if (isNewer(el, this.elements.get(el.id))) this.elements.set(el.id, plain(el));
      }
      for (const [id, ref] of Object.entries(files ?? {})) {
        if (!this.files.has(id)) this.files.set(id, ref);
      }
    });
  }

  /**
   * Neue Bilder hochladen und als Verweis ablegen. upload liefert die Adresse.
   * Bilder, die schon einen Verweis haben oder gerade hochladen, werden übersprungen.
   */
  async pushFiles(
    files: Record<string, { id: string; mimeType: string; dataURL: string; created?: number }>,
    upload: (file: { id: string; mimeType: string; dataURL: string }) => Promise<string>,
  ) {
    for (const file of Object.values(files)) {
      if (this.files.has(file.id) || this.uploading.has(file.id)) continue;
      this.uploading.add(file.id);
      try {
        const url = await upload(file);
        this.doc.transact(() => {
          this.files.set(file.id, {
            mimeType: file.mimeType,
            url,
            created: file.created ?? Date.now(),
          });
        }, this.origin);
      } catch (err) {
        console.error("Whiteboard: Bild konnte nicht hochgeladen werden", err);
      } finally {
        this.uploading.delete(file.id);
      }
    }
  }

  // ---------- Anwesenheit ----------

  setPresence(presence: Omit<BoardPresence, "boardId"> | null) {
    if (!this.awareness) return;
    this.awareness.setLocalStateField(
      PRESENCE_FIELD,
      presence ? { ...presence, boardId: this.boardId } : null,
    );
  }

  /** Andere Personen, die gerade in diesem Board sind (eine pro Person). */
  getPeers(): BoardPeer[] {
    if (!this.awareness) return [];
    const peers: BoardPeer[] = [];
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.awareness!.clientID) return;
      const presence = state?.[PRESENCE_FIELD] as BoardPresence | null;
      if (!presence || presence.boardId !== this.boardId) return;
      const user = state.user ?? {};
      peers.push({
        clientId,
        userId: user.id,
        name: user.name || "Unbekannt",
        color: user.color || "#868e96",
        avatarUrl: user.avatarUrl,
        presence,
      });
    });
    return peers;
  }
}

// ---------- Bilder laden ----------

const dataUrlCache = new Map<string, Promise<string | null>>();

/** Lädt ein Bild (mit Anmelde-Cookie) und liefert es als data:-URL. */
export function fetchDataUrl(url: string): Promise<string | null> {
  if (!dataUrlCache.has(url)) {
    const p = fetch(url, { credentials: "include" })
      .then((res) => (res.ok ? res.blob() : null))
      .then(
        (blob) =>
          blob &&
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          }),
      )
      .catch(() => null);
    dataUrlCache.set(url, p);
    p.then((v) => {
      if (!v) dataUrlCache.delete(url);
    });
  }
  return dataUrlCache.get(url)!;
}

export type BinaryFileLike = {
  id: string;
  mimeType: string;
  dataURL: string;
  created: number;
};

/** Alle Bilder eines Boards als Excalidraw-Dateien laden (fehlende werden übersprungen). */
export async function loadBoardFiles(
  refs: Record<string, BoardFileRef>,
  skip: Record<string, unknown> = {},
): Promise<BinaryFileLike[]> {
  const out: BinaryFileLike[] = [];
  await Promise.all(
    Object.entries(refs).map(async ([id, ref]) => {
      if (skip[id]) return;
      const dataURL = await fetchDataUrl(ref.url);
      if (dataURL) out.push({ id, mimeType: ref.mimeType, dataURL, created: ref.created });
    }),
  );
  return out;
}
