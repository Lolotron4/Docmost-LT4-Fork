// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Präsentationsmodus "live": Die Folien hängen am selben Yjs-Dokument wie der
 * Seiten-Editor. Dadurch laufen Timer, Umfragen, Whiteboards usw. in der
 * Präsentation mit, und Änderungen an der Seite erscheinen sofort auf den Folien.
 *
 * Mitverfolgen: Wer die Seite bearbeiten darf, kann "live präsentieren". Die
 * aktuelle Folie wird über die Yjs-Awareness (flüchtig, nichts wird gespeichert)
 * an alle verteilt, die gerade dieselbe Seite offen haben.
 */
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type * as Y from "yjs";
import { useEffect, useState } from "react";
import type { SlideSplitMode } from "@/features/editor/components/presentation/presentation.utils";

// ---------- Folien im selben Editor ein-/ausblenden ----------

export const lt4SlideVisibilityKey = new PluginKey<{ visible: number[] | null }>(
  "lt4SlideVisibility",
);

/**
 * Blendet alle Blöcke der obersten Ebene aus, die nicht zur aktuellen Folie
 * gehören (nur Darstellung, das Dokument bleibt unverändert).
 */
export const Lt4SlideVisibility = Extension.create({
  name: "lt4SlideVisibility",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: lt4SlideVisibilityKey,
        state: {
          init: () => ({ visible: null as number[] | null }),
          apply(tr, value) {
            const meta = tr.getMeta(lt4SlideVisibilityKey);
            return meta !== undefined ? { visible: meta as number[] | null } : value;
          },
        },
        props: {
          decorations(state) {
            const visible = lt4SlideVisibilityKey.getState(state)?.visible;
            if (!visible) return null;
            const keep = new Set(visible);
            const decorations: Decoration[] = [];
            state.doc.forEach((node, offset, index) => {
              if (!keep.has(index)) {
                decorations.push(
                  Decoration.node(offset, offset + node.nodeSize, {
                    class: "lt4-slide-hidden",
                  }),
                );
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

export function showSlideNodes(editor: Editor | null, indexes: number[] | null) {
  if (!editor || editor.isDestroyed) return;
  const current = lt4SlideVisibilityKey.getState(editor.state)?.visible ?? null;
  if (JSON.stringify(current) === JSON.stringify(indexes)) return;
  editor.view.dispatch(
    editor.state.tr
      .setMeta(lt4SlideVisibilityKey, indexes)
      .setMeta("addToHistory", false),
  );
}

// ---------- Verbindung zum Seiten-Editor ----------

export type AwarenessLike = {
  clientID: number;
  getStates(): Map<number, Record<string, any>>;
  getLocalState(): Record<string, any> | null;
  setLocalStateField(field: string, value: unknown): void;
  on(event: "change", cb: () => void): void;
  off(event: "change", cb: () => void): void;
};

export type LiveCollab = {
  document: Y.Doc;
  awareness: AwarenessLike | null;
};

/** Yjs-Dokument und Awareness des Seiten-Editors, falls verbunden. */
export function getLiveCollab(editor: Editor | null | undefined): LiveCollab | null {
  if (!editor || editor.isDestroyed) return null;
  const ext = editor.extensionManager.extensions.find(
    (e) => e.name === "collaboration",
  );
  const document = ext?.options?.document as Y.Doc | undefined;
  if (!document) return null;
  const provider = ext?.options?.provider as { awareness?: AwarenessLike | null } | undefined;
  return { document, awareness: provider?.awareness ?? null };
}

/** Darf diese Person auf der Seite schreiben (auch im Lesemodus)? */
export function canWriteInEditor(editor: Editor | null | undefined): boolean {
  if (!editor || editor.isDestroyed) return false;
  return !!editor.isEditable || !!(editor.storage as any)?.lt4CanWrite;
}

// ---------- Live präsentieren / mitverfolgen ----------

const PRESENT_FIELD = "lt4Present";
const FOLLOW_FIELD = "lt4Follow";
const LASER_FIELD = "lt4Laser";

export type PresentState = {
  pageId: string;
  /** erster Block der aktuellen Folie, -1 = Titelfolie */
  anchor: number;
  split: SlideSplitMode;
  since: number;
};

/** Laserpointer als Anteil der Fensterbreite/-höhe (0..1). */
export type LaserPosition = { x: number; y: number };

export type RemotePresenter = PresentState & {
  clientId: number;
  name: string;
  laser: LaserPosition | null;
};

export function publishPresent(awareness: AwarenessLike | null, state: PresentState | null) {
  awareness?.setLocalStateField(PRESENT_FIELD, state);
}

export function publishLaser(awareness: AwarenessLike | null, laser: LaserPosition | null) {
  awareness?.setLocalStateField(LASER_FIELD, laser);
}

export function publishFollow(
  awareness: AwarenessLike | null,
  follow: { pageId: string; presenter: number } | null,
) {
  awareness?.setLocalStateField(FOLLOW_FIELD, follow);
}

function findPresenter(awareness: AwarenessLike, pageId: string): RemotePresenter | null {
  let best: RemotePresenter | null = null;
  awareness.getStates().forEach((state, clientId) => {
    if (clientId === awareness.clientID) return;
    const present = state?.[PRESENT_FIELD] as PresentState | null | undefined;
    if (!present || present.pageId !== pageId) return;
    // bei mehreren gleichzeitig: wer zuerst angefangen hat
    if (best && best.since <= present.since) return;
    best = {
      ...present,
      clientId,
      name: state.user?.name || "Jemand",
      laser: (state[LASER_FIELD] as LaserPosition | null) ?? null,
    };
  });
  return best;
}

function countFollowers(awareness: AwarenessLike, pageId: string): number {
  let count = 0;
  awareness.getStates().forEach((state, clientId) => {
    if (clientId === awareness.clientID) return;
    const follow = state?.[FOLLOW_FIELD];
    if (follow?.pageId === pageId && follow.presenter === awareness.clientID) count++;
  });
  return count;
}

function useAwarenessValue<T>(
  awareness: AwarenessLike | null | undefined,
  read: (awareness: AwarenessLike) => T,
  fallback: T,
  deps: unknown[],
): T {
  const [value, setValue] = useState<T>(() => (awareness ? read(awareness) : fallback));
  useEffect(() => {
    if (!awareness) {
      setValue(fallback);
      return;
    }
    const update = () => setValue(read(awareness));
    update();
    awareness.on("change", update);
    return () => awareness.off("change", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [awareness, ...deps]);
  return value;
}

/** Jemand anderes präsentiert diese Seite gerade live. */
export function useRemotePresenter(
  awareness: AwarenessLike | null | undefined,
  pageId: string | undefined,
): RemotePresenter | null {
  return useAwarenessValue(
    awareness,
    (a) => (pageId ? findPresenter(a, pageId) : null),
    null,
    [pageId],
  );
}

/** Wie viele folgen meiner Live-Präsentation? */
export function useFollowerCount(
  awareness: AwarenessLike | null | undefined,
  pageId: string | undefined,
  enabled: boolean,
): number {
  return useAwarenessValue(
    awareness,
    (a) => (enabled && pageId ? countFollowers(a, pageId) : 0),
    0,
    [pageId, enabled],
  );
}

// ---------- Einstellungen ----------

const SPLIT_STORAGE_KEY = "lt4-presentation-split";

export function loadSplitMode(): SlideSplitMode {
  try {
    const value = localStorage.getItem(SPLIT_STORAGE_KEY);
    if (value === "h1" || value === "h2" || value === "hr") return value;
  } catch {
    /* ignorieren */
  }
  return "h1";
}

export function saveSplitMode(mode: SlideSplitMode) {
  try {
    localStorage.setItem(SPLIT_STORAGE_KEY, mode);
  } catch {
    /* ignorieren */
  }
}
