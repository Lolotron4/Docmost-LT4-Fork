// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Live-Datenquelle des Mindmap-Blocks: jeder Punkt ist ein Eintrag einer
 * Y.Map im Seiten-Dokument (Schlüssel = Punkt-ID). So können mehrere
 * Personen gleichzeitig verschiedene Punkte anlegen und ändern; bei
 * demselben Punkt gewinnt die letzte Änderung.
 *
 * Wer welchen Punkt gerade ausgewählt hat oder bearbeitet, läuft über die
 * Awareness der Seite (Feld lt4mm).
 */
import type * as Y from "yjs";
import { mindmapTopicsKey, type MindmapTopic } from "@docmost/editor-ext";
import { MindmapStore, type MindmapPeer } from "./mindmap-store";

type AwarenessLike = {
  clientID: number;
  getStates(): Map<number, Record<string, any>>;
  setLocalStateField(field: string, value: any): void;
  on(event: "change", cb: (...args: any[]) => void): void;
  off(event: "change", cb: (...args: any[]) => void): void;
};

export const MINDMAP_PRESENCE_FIELD = "lt4mm";

type Presence = { mapId: string; selectedId: string | null; editingId: string | null };

export class YjsMindmapStore extends MindmapStore {
  readonly live = true;
  readonly map: Y.Map<MindmapTopic>;
  private readonly origin = {};
  private peerListeners = new Set<() => void>();
  private cache: MindmapTopic[] | null = null;

  constructor(
    readonly doc: Y.Doc,
    readonly mapId: string,
    private readonly awareness: AwarenessLike | null,
    /** Abbild aus dem Attribut, solange die Y.Map leer ist */
    private fallback: () => MindmapTopic[],
  ) {
    super();
    this.map = doc.getMap<MindmapTopic>(mindmapTopicsKey(mapId));
    this.map.observe(this.onMap);
    awareness?.on("change", this.onAwareness);
  }

  destroy() {
    this.map.unobserve(this.onMap);
    this.awareness?.off("change", this.onAwareness);
    this.peerListeners.clear();
    super.destroy();
  }

  setFallback(fn: () => MindmapTopic[]) {
    this.fallback = fn;
    if (this.map.size === 0) {
      this.cache = null;
      this.notify();
    }
  }

  private onMap = () => {
    this.cache = null;
    this.notify();
  };

  private onAwareness = () => {
    this.peerListeners.forEach((cb) => cb());
  };

  isEmpty() {
    return this.map.size === 0;
  }

  getTopics(): MindmapTopic[] {
    if (this.map.size === 0) return this.fallback();
    if (!this.cache) {
      const list: MindmapTopic[] = [];
      this.map.forEach((t) => list.push(t));
      this.cache = list;
    }
    return this.cache;
  }

  /** Leere Y.Map aus dem gespeicherten Abbild befüllen (Kopie, Import, neu) */
  seed(topics: MindmapTopic[]) {
    if (this.map.size > 0) return;
    this.doc.transact(() => {
      for (const t of topics) if (!this.map.has(t.id)) this.map.set(t.id, { ...t });
    });
  }

  protected write(set: MindmapTopic[], del: string[]) {
    // Erste Änderung an einer noch leeren Map: vorher das Abbild übernehmen
    const seedFirst = this.map.size === 0 ? this.fallback() : [];
    this.doc.transact(() => {
      for (const t of seedFirst) if (!this.map.has(t.id)) this.map.set(t.id, { ...t });
      for (const id of del) this.map.delete(id);
      for (const t of set) this.map.set(t.id, JSON.parse(JSON.stringify(t)));
    }, this.origin);
  }

  // ---------- Anwesenheit ----------

  setPresence(p: { selectedId: string | null; editingId: string | null } | null) {
    if (!this.awareness) return;
    this.awareness.setLocalStateField(
      MINDMAP_PRESENCE_FIELD,
      p ? ({ ...p, mapId: this.mapId } satisfies Presence) : null,
    );
  }

  getPeers(): MindmapPeer[] {
    if (!this.awareness) return [];
    const peers: MindmapPeer[] = [];
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.awareness!.clientID) return;
      const p = state?.[MINDMAP_PRESENCE_FIELD] as Presence | null;
      if (!p || p.mapId !== this.mapId) return;
      const user = state.user ?? {};
      peers.push({
        clientId,
        name: user.name || "Unbekannt",
        color: user.color || "#868e96",
        avatarUrl: user.avatarUrl,
        selectedId: p.selectedId ?? null,
        editingId: p.editingId ?? null,
      });
    });
    return peers;
  }

  subscribePeers(cb: () => void) {
    this.peerListeners.add(cb);
    return () => {
      this.peerListeners.delete(cb);
    };
  }
}
