// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Datenquelle des Mindmap-Blocks. Die Ansicht arbeitet nur mit diesem
 * Interface; dahinter steckt entweder das Yjs-Dokument der Seite (Web, live
 * mit allen) oder das Knoten-Attribut (Client-App, Verlauf, Freigaben).
 *
 * Rückgängig/Wiederholen betrifft nur die eigenen Änderungen: zu jeder
 * Änderung wird der vorherige Stand der betroffenen Punkte gemerkt.
 *
 * Nur relative Importe: die Datei wird auch von der Client-App gebaut.
 */
import type { MindmapTopic } from "@docmost/editor-ext";

export type MindmapPeer = {
  clientId: number;
  name: string;
  color: string;
  avatarUrl?: string | null;
  selectedId: string | null;
  editingId: string | null;
};

type Change = {
  /** vorheriger Stand je ID (null = gab es nicht) */
  before: Map<string, MindmapTopic | null>;
  after: Map<string, MindmapTopic | null>;
  mergeKey?: string;
  at: number;
};

export abstract class MindmapStore {
  private listeners = new Set<() => void>();
  private undoStack: Change[] = [];
  private redoStack: Change[] = [];

  abstract getTopics(): MindmapTopic[];
  /** Punkte setzen und löschen (eine Transaktion) */
  protected abstract write(set: MindmapTopic[], del: string[]): void;

  /** Kann gemeinsam live bearbeitet werden? */
  readonly live: boolean = false;

  subscribe(cb: () => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  protected notify() {
    this.listeners.forEach((cb) => cb());
  }

  /**
   * Änderung übernehmen. Gleicher mergeKey innerhalb kurzer Zeit (Tippen in
   * einem Punkt) ergibt einen einzigen Rückgängig-Schritt.
   */
  apply(set: MindmapTopic[], del: string[] = [], opts: { mergeKey?: string } = {}) {
    if (!set.length && !del.length) return;
    const current = new Map(this.getTopics().map((t) => [t.id, t]));
    const before = new Map<string, MindmapTopic | null>();
    const after = new Map<string, MindmapTopic | null>();
    for (const t of set) {
      before.set(t.id, current.get(t.id) ?? null);
      after.set(t.id, t);
    }
    for (const id of del) {
      if (!current.has(id)) continue;
      before.set(id, current.get(id)!);
      after.set(id, null);
    }
    const now = Date.now();
    const last = this.undoStack[this.undoStack.length - 1];
    if (opts.mergeKey && last && last.mergeKey === opts.mergeKey && now - last.at < 1500) {
      for (const [id, v] of after) {
        if (!last.before.has(id)) last.before.set(id, before.get(id) ?? null);
        last.after.set(id, v);
      }
      last.at = now;
    } else {
      this.undoStack.push({ before, after, mergeKey: opts.mergeKey, at: now });
      if (this.undoStack.length > 200) this.undoStack.shift();
    }
    this.redoStack = [];
    this.write(set, del.filter((id) => current.has(id)));
  }

  private replay(states: Map<string, MindmapTopic | null>) {
    const set: MindmapTopic[] = [];
    const del: string[] = [];
    const current = new Set(this.getTopics().map((t) => t.id));
    for (const [id, v] of states) {
      if (v) set.push(v);
      else if (current.has(id)) del.push(id);
    }
    this.write(set, del);
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  undo() {
    const c = this.undoStack.pop();
    if (!c) return;
    this.redoStack.push(c);
    this.replay(c.before);
  }

  redo() {
    const c = this.redoStack.pop();
    if (!c) return;
    this.undoStack.push({ ...c, mergeKey: undefined });
    this.replay(c.after);
  }

  // ---------- Anwesenheit (nur live) ----------
  setPresence(_p: { selectedId: string | null; editingId: string | null } | null) {}
  getPeers(): MindmapPeer[] {
    return [];
  }
  subscribePeers(_cb: () => void): () => void {
    return () => undefined;
  }

  destroy() {
    this.listeners.clear();
  }
}

/**
 * Punkte im Knoten-Attribut "topics". Neue Werte von außen (Verlauf,
 * Rückgängig im Editor, gemeinsame Bearbeitung) per reset() übernehmen.
 */
export class AttrMindmapStore extends MindmapStore {
  private topics: MindmapTopic[];

  constructor(
    topics: MindmapTopic[],
    private readonly onWrite: ((topics: MindmapTopic[]) => void) | null,
  ) {
    super();
    this.topics = topics;
  }

  getTopics() {
    return this.topics;
  }

  reset(topics: MindmapTopic[]) {
    if (topics === this.topics) return;
    this.topics = topics;
    this.notify();
  }

  protected write(set: MindmapTopic[], del: string[]) {
    const map = new Map(this.topics.map((t) => [t.id, t]));
    for (const id of del) map.delete(id);
    for (const t of set) map.set(t.id, t);
    this.topics = [...map.values()];
    this.notify();
    this.onWrite?.(this.topics);
  }
}
