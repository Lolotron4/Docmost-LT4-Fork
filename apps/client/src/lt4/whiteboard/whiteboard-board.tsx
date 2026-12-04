// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Die eigentliche Zeichenfläche (Excalidraw). Mit `sync` arbeitet sie live
 * auf dem Yjs-Dokument der Seite (mehrere Personen gleichzeitig, Mauszeiger
 * der anderen sichtbar), ohne `sync` ist sie eine normale Zeichenfläche,
 * deren Inhalt der Aufrufer selbst speichert (Client-App, Vorlagen).
 *
 * Nur relative Importe: wird auch von der Client-App gebaut.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import "@excalidraw/excalidraw/index.css";
import type {
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import {
  type BoardElement,
  loadBoardFiles,
  type WhiteboardSync,
} from "./whiteboard-sync";

type ExcalidrawModule = typeof import("@excalidraw/excalidraw");
let modulePromise: Promise<ExcalidrawModule> | null = null;
export function loadExcalidraw() {
  if (!modulePromise) modulePromise = import("@excalidraw/excalidraw");
  return modulePromise;
}

const Excalidraw = lazy(() => loadExcalidraw().then((m) => ({ default: m.Excalidraw })));

/** Sprache der Oberfläche auf Excalidraw-Sprachcodes abbilden */
export function excalidrawLang(lang?: string | null) {
  if (!lang) return "en";
  const l = lang.toLowerCase();
  if (l.startsWith("de")) return "de-DE";
  if (l.startsWith("fr")) return "fr-FR";
  if (l.startsWith("es")) return "es-ES";
  if (l.startsWith("it")) return "it-IT";
  if (l.startsWith("nl")) return "nl-NL";
  if (l.startsWith("pt")) return "pt-PT";
  if (l.startsWith("ru")) return "ru-RU";
  if (l.startsWith("zh")) return "zh-CN";
  if (l.startsWith("ja")) return "ja-JP";
  if (l.startsWith("ko")) return "ko-KR";
  return "en";
}

export type UploadBoardFile = (file: {
  id: string;
  mimeType: string;
  dataURL: string;
}) => Promise<string>;

export type WhiteboardBoardProps = {
  /** Live-Modus: Abgleich über das Seiten-Dokument */
  sync?: WhiteboardSync | null;
  /** Startinhalt ohne Live-Modus */
  initialElements?: readonly BoardElement[] | null;
  initialFiles?: BinaryFiles | null;
  viewMode?: boolean;
  theme: "light" | "dark";
  langCode?: string;
  onApi?: (api: ExcalidrawImperativeAPI | null) => void;
  /** Eigene Änderung (zum Speichern des Bildes) */
  onLocalChange?: () => void;
  /** Bilder im Live-Modus hochladen, liefert die Adresse */
  uploadFile?: UploadBoardFile;
};

function fingerprint(elements: readonly BoardElement[], files: BinaryFiles) {
  let sum = 0;
  for (const e of elements) sum += e.version || 0;
  return `${elements.length}:${sum}:${Object.keys(files).length}`;
}

export default function WhiteboardBoard({
  sync,
  initialElements,
  initialFiles,
  viewMode,
  theme,
  langCode,
  onApi,
  onLocalChange,
  uploadFile,
}: WhiteboardBoardProps) {
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const lastFingerprint = useRef<string | null>(null);
  const pending = useRef<readonly BoardElement[] | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPointer = useRef<any>(null);
  const loadingFiles = useRef(new Set<string>());
  const callbacks = useRef({ onLocalChange, uploadFile, viewMode });
  callbacks.current = { onLocalChange, uploadFile, viewMode };

  const initialData = useMemo(
    () => ({
      elements: (sync ? sync.getElements() : initialElements ?? []) as any,
      files: sync ? undefined : initialFiles ?? undefined,
      scrollToContent: true,
    }),
    // nur beim ersten Anzeigen
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handleApi = useCallback(
    (a: ExcalidrawImperativeAPI | null) => {
      setApi(a);
      onApi?.(a);
    },
    [onApi],
  );

  // Bilder aus dem Live-Board nachladen
  const loadMissingFiles = useCallback(async () => {
    if (!sync || !api) return;
    const have = api.getFiles();
    const refs = sync.getFileRefs();
    const skip: Record<string, true> = {};
    for (const id of Object.keys(refs)) {
      if (have[id] || loadingFiles.current.has(id)) skip[id] = true;
      else loadingFiles.current.add(id);
    }
    try {
      const files = await loadBoardFiles(refs, skip);
      if (files.length) api.addFiles(files as any);
    } finally {
      for (const id of Object.keys(refs)) if (!skip[id]) loadingFiles.current.delete(id);
    }
  }, [sync, api]);

  // Änderungen der anderen einspielen, Mauszeiger der anderen anzeigen
  useEffect(() => {
    if (!sync || !api) return;
    let alive = true;
    let mod: ExcalidrawModule | null = null;

    const updateCollaborators = () => {
      const map = new Map<SocketId, Collaborator>();
      for (const peer of sync.getPeers()) {
        map.set(String(peer.clientId) as SocketId, {
          id: peer.userId,
          socketId: String(peer.clientId) as SocketId,
          username: peer.name,
          avatarUrl: peer.avatarUrl ?? undefined,
          color: { background: peer.color, stroke: peer.color },
          pointer: peer.presence.pointer ?? undefined,
          button: peer.presence.button,
          selectedElementIds: peer.presence.selectedElementIds,
        } as Collaborator);
      }
      api.updateScene({ collaborators: map });
    };

    const unsubscribe = sync.subscribe((change) => {
      if (!alive) return;
      if (change.elements.length && mod) {
        const merged = mod.reconcileElements(
          api.getSceneElementsIncludingDeleted() as any,
          change.elements as any,
          api.getAppState(),
        );
        api.updateScene({
          elements: merged,
          captureUpdate: mod.CaptureUpdateAction.NEVER,
        });
      }
      if (change.files) void loadMissingFiles();
    });
    const unsubscribePeers = sync.subscribePeers(() => alive && updateCollaborators());

    loadExcalidraw().then((m) => {
      if (!alive) return;
      mod = m;
      // Was in der Zwischenzeit (Laden der Bibliothek) passiert ist, nachziehen
      const merged = m.reconcileElements(
        api.getSceneElementsIncludingDeleted() as any,
        sync.getElements() as any,
        api.getAppState(),
      );
      api.updateScene({ elements: merged, captureUpdate: m.CaptureUpdateAction.NEVER });
      updateCollaborators();
    });
    void loadMissingFiles();
    sync.setPresence({ pointer: null, button: "up" });

    return () => {
      alive = false;
      unsubscribe();
      unsubscribePeers();
      sync.setPresence(null);
    };
  }, [sync, api, loadMissingFiles]);

  // Ausstehende Änderungen beim Schließen nicht verlieren
  useEffect(
    () => () => {
      if (flushTimer.current) clearTimeout(flushTimer.current);
      if (pointerTimer.current) clearTimeout(pointerTimer.current);
      if (sync && pending.current && !callbacks.current.viewMode) {
        if (sync.pushLocal(pending.current)) callbacks.current.onLocalChange?.();
      }
      pending.current = null;
    },
    [sync],
  );

  const flush = useCallback(() => {
    flushTimer.current = null;
    const elements = pending.current;
    pending.current = null;
    if (!sync || !elements) return;
    if (sync.pushLocal(elements)) callbacks.current.onLocalChange?.();
    const upload = callbacks.current.uploadFile;
    if (upload && api) {
      const files = api.getFiles() as any;
      if (Object.keys(files).length) void sync.pushFiles(files, upload);
    }
  }, [sync, api]);

  const handleChange = useCallback(
    (elements: readonly BoardElement[], _appState: unknown, files: BinaryFiles) => {
      if (callbacks.current.viewMode) return;
      if (sync) {
        pending.current = elements;
        if (!flushTimer.current) flushTimer.current = setTimeout(flush, 60);
        return;
      }
      const fp = fingerprint(elements, files);
      if (lastFingerprint.current === null) {
        lastFingerprint.current = fp;
        return;
      }
      if (fp !== lastFingerprint.current) {
        lastFingerprint.current = fp;
        callbacks.current.onLocalChange?.();
      }
    },
    [sync, flush],
  );

  const handlePointer = useCallback(
    (payload: { pointer: { x: number; y: number; tool: "pointer" | "laser" }; button: "down" | "up" }) => {
      if (!sync) return;
      pendingPointer.current = payload;
      if (pointerTimer.current) return;
      pointerTimer.current = setTimeout(() => {
        pointerTimer.current = null;
        const p = pendingPointer.current;
        if (!p) return;
        sync.setPresence({
          pointer: p.pointer,
          button: p.button,
          selectedElementIds: api?.getAppState().selectedElementIds as any,
        });
      }, 50);
    },
    [sync, api],
  );

  return (
    <Suspense fallback={null}>
      <Excalidraw
        onExcalidrawAPI={handleApi}
        initialData={initialData}
        onChange={handleChange as any}
        onPointerUpdate={handlePointer}
        isCollaborating={!!sync}
        viewModeEnabled={!!viewMode}
        theme={theme}
        langCode={langCode}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false } }}
      />
    </Suspense>
  );
}
