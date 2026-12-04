// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zuordnungs- und Reihenfolge-Aufgaben: Hilfsfunktionen, die Editor (Web +
 * Client-App) und Server gemeinsam nutzen, damit die Auswertung überall gleich
 * rechnet.
 *
 * Drei Arten:
 *  - "pairs":      Paare zuordnen (jedem Begriff links genau eine Karte)
 *  - "categories": Karten in Gruppen/Kategorien sortieren (mehrere pro Gruppe)
 *  - "order":      Karten in die richtige Reihenfolge bringen
 *
 * Antworten werden wie beim Lückentext als Liste von Texten gespeichert:
 *  - Zuordnen: eine Zeile pro abgelegter Karte "<KartenId>=<ZielId>"
 *  - Reihenfolge: eine Zeile pro Karte "<KartenId>=<Position>" (ab 0)
 * So bleiben Antworten richtig zugeordnet, wenn der Block später umgebaut wird.
 */

export type MatchingKind = 'pairs' | 'categories' | 'order';
export const MATCHING_KINDS: MatchingKind[] = ['pairs', 'categories', 'order'];

export interface MatchingTarget {
  id: string;
  text: string;
}

export interface MatchingItem {
  id: string;
  text: string;
  /**
   * Zuordnen: ID des richtigen Ziels, null = Ablenker (gehört nirgends hin).
   * Reihenfolge: ungenutzt (die Reihenfolge der Liste ist die Lösung).
   */
  targetId: string | null;
}

/** Zuordnen: KartenId -> ZielId. Reihenfolge: Liste der KartenIds. */
export interface MatchingAnswer {
  placed: Record<string, string>;
  order: string[];
}

export const MATCHING_MAX_TARGETS = 30;
export const MATCHING_MAX_ITEMS = 60;
export const MATCHING_MAX_TEXT = 300;

export function createMatchingShortId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function createMatchingId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const cleanId = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : '';

const cleanText = (v: unknown) => String(v ?? '').slice(0, MATCHING_MAX_TEXT);

function parseList(value: unknown): unknown[] {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  return Array.isArray(raw) ? raw : [];
}

export function normalizeMatchingKind(value: unknown): MatchingKind {
  return MATCHING_KINDS.includes(value as MatchingKind) ? (value as MatchingKind) : 'pairs';
}

/** Ziele (Begriffe links bzw. Kategorien) sicher lesen. */
export function normalizeMatchingTargets(value: unknown): MatchingTarget[] {
  const seen = new Set<string>();
  const out: MatchingTarget[] = [];
  for (const t of parseList(value).slice(0, MATCHING_MAX_TARGETS)) {
    if (!t || typeof t !== 'object') continue;
    let id = cleanId((t as any).id);
    if (!id || seen.has(id)) id = createMatchingShortId();
    seen.add(id);
    out.push({ id, text: cleanText((t as any).text) });
  }
  return out;
}

/** Karten sicher lesen. Ziel-IDs, die es nicht (mehr) gibt, werden zu Ablenkern. */
export function normalizeMatchingItems(value: unknown, targets?: MatchingTarget[]): MatchingItem[] {
  const valid = targets ? new Set(targets.map((t) => t.id)) : null;
  const seen = new Set<string>();
  const out: MatchingItem[] = [];
  for (const it of parseList(value).slice(0, MATCHING_MAX_ITEMS)) {
    if (!it || typeof it !== 'object') continue;
    let id = cleanId((it as any).id);
    if (!id || seen.has(id)) id = createMatchingShortId();
    seen.add(id);
    const tid = cleanId((it as any).targetId) || null;
    out.push({
      id,
      text: cleanText((it as any).text),
      targetId: tid && (!valid || valid.has(tid)) ? tid : null,
    });
  }
  return out;
}

export interface MatchingTask {
  kind: MatchingKind;
  targets: MatchingTarget[];
  items: MatchingItem[];
}

/**
 * Aufgabe so, wie Lesende sie sehen: leere Ziele/Karten weg. Bei Paaren hat
 * jedes Ziel höchstens eine richtige Karte (weitere zählen als Ablenker).
 */
export function matchingTask(attrs: { kind?: unknown; targets?: unknown; items?: unknown }): MatchingTask {
  const kind = normalizeMatchingKind(attrs.kind);
  if (kind === 'order') {
    const items = normalizeMatchingItems(attrs.items)
      .filter((i) => i.text.trim())
      .map((i) => ({ ...i, targetId: null }));
    return { kind, targets: [], items };
  }
  const targets = normalizeMatchingTargets(attrs.targets).filter((t) => t.text.trim());
  let items = normalizeMatchingItems(attrs.items, targets).filter((i) => i.text.trim());
  if (kind === 'pairs') {
    const used = new Set<string>();
    items = items.map((i) => {
      if (!i.targetId) return i;
      if (used.has(i.targetId)) return { ...i, targetId: null };
      used.add(i.targetId);
      return i;
    });
  }
  return { kind, targets, items };
}

/** Karten, die wirklich bewertet werden (ohne Ablenker). */
export function matchingScoredItems(task: MatchingTask) {
  return task.kind === 'order' ? task.items : task.items.filter((i) => i.targetId);
}

export function encodeMatchingAnswer(task: MatchingTask, answer: MatchingAnswer): string[] {
  if (task.kind === 'order') {
    return answer.order.slice(0, MATCHING_MAX_ITEMS).map((id, pos) => `${id}=${pos}`);
  }
  return Object.entries(answer.placed)
    .filter(([iid, tid]) => iid && tid)
    .slice(0, MATCHING_MAX_ITEMS)
    .map(([iid, tid]) => `${iid}=${tid}`.slice(0, 80));
}

export function decodeMatchingAnswer(
  task: MatchingTask,
  answers: (string | null | undefined)[] | null | undefined,
): MatchingAnswer {
  const placed: Record<string, string> = {};
  const positions: { id: string; pos: number }[] = [];
  const itemIds = new Set(task.items.map((i) => i.id));
  const targetIds = new Set(task.targets.map((t) => t.id));
  for (const line of answers ?? []) {
    if (typeof line !== 'string') continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const iid = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (!itemIds.has(iid)) continue;
    if (task.kind === 'order') {
      const pos = Number(val);
      if (Number.isFinite(pos)) positions.push({ id: iid, pos });
    } else if (targetIds.has(val)) {
      placed[iid] = val;
    }
  }
  if (task.kind === 'pairs') {
    // Pro Ziel nur eine Karte (falls die Daten doch doppelt sind)
    const used = new Set<string>();
    for (const [iid, tid] of Object.entries(placed)) {
      if (used.has(tid)) delete placed[iid];
      else used.add(tid);
    }
  }
  let order: string[] = [];
  if (task.kind === 'order' && positions.length) {
    positions.sort((a, b) => a.pos - b.pos);
    const seen = new Set<string>();
    for (const p of positions) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        order.push(p.id);
      }
    }
    // Neu hinzugekommene Karten hinten anhängen
    for (const i of task.items) if (!seen.has(i.id)) order.push(i.id);
  } else if (task.kind === 'order') {
    order = [];
  }
  return { placed, order };
}

export interface MatchingScore {
  correct: number;
  total: number;
  filled: number;
  /** pro bewerteter Karte (Reihenfolge wie im Block) */
  results: boolean[];
  /** Ablenker, die fälschlich abgelegt wurden (ziehen Punkte ab) */
  wrongDistractors: number;
}

export function scoreMatching(task: MatchingTask, answers: MatchingAnswer | string[]): MatchingScore {
  const a = Array.isArray(answers) ? decodeMatchingAnswer(task, answers) : answers;
  const scored = matchingScoredItems(task);
  if (task.kind === 'order') {
    const moved = a.order.length > 0;
    const results = scored.map((it, idx) => moved && a.order[idx] === it.id);
    const correct = results.filter(Boolean).length;
    return {
      correct,
      total: scored.length,
      filled: moved ? scored.length : 0,
      results,
      wrongDistractors: 0,
    };
  }
  const results = scored.map((it) => a.placed[it.id] === it.targetId);
  const wrongDistractors = task.items.filter((i) => !i.targetId && a.placed[i.id]).length;
  const filled = scored.filter((it) => !!a.placed[it.id]).length;
  return {
    correct: Math.max(0, results.filter(Boolean).length - wrongDistractors),
    total: scored.length,
    filled,
    results,
    wrongDistractors,
  };
}

/** Kleiner, stabiler Zufallsgenerator, damit die Reihenfolge nicht springt. */
function seededRandom(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleMatching<T>(items: T[], seed: string): T[] {
  const list = [...items];
  const rnd = seededRandom(seed || 'lt4');
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Startreihenfolge der Karten für Lesende: gemischt, aber für alle gleich.
 * Bei "Reihenfolge" nie zufällig schon richtig (sonst wäre nichts zu tun).
 */
export function matchingStartOrder(task: MatchingTask, seed: string): MatchingItem[] {
  if (task.items.length < 2) return [...task.items];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const mixed = shuffleMatching(task.items, `${seed}:${attempt}`);
    if (task.kind !== 'order' || mixed.some((it, i) => it.id !== task.items[i].id)) return mixed;
  }
  // Notfalls einfach umdrehen
  return [...task.items].reverse();
}

export function matchingKindLabel(kind: MatchingKind) {
  return kind === 'order' ? 'Reihenfolge' : kind === 'categories' ? 'Zuordnen in Gruppen' : 'Paare zuordnen';
}

/** Lesbare Fassung ohne Lösungen (Suche, Export, Druck). */
export function matchingToPlainLines(title: string, instruction: string, task: MatchingTask): string[] {
  const lines: string[] = [];
  lines.push(title || matchingKindLabel(task.kind));
  if (instruction) lines.push(instruction);
  const cards = matchingStartOrder(task, 'export');
  if (task.kind === 'order') {
    cards.forEach((it) => lines.push(`☐ ___  ${it.text}`));
  } else if (task.kind === 'pairs') {
    task.targets.forEach((t, i) => lines.push(`${i + 1}. ${t.text}  →  ________`));
    lines.push(`Karten: ${cards.map((c) => c.text).join(' · ')}`);
  } else {
    lines.push(`Gruppen: ${task.targets.map((t) => t.text).join(' · ')}`);
    lines.push(`Karten: ${cards.map((c) => c.text).join(' · ')}`);
  }
  return lines;
}

export function matchingToPlainText(title: string, instruction: string, task: MatchingTask) {
  return matchingToPlainLines(title, instruction, task).join('\n');
}

/** Die richtige Lösung als Antwort (z. B. für "Nicht speichern – nur Lösungen"). */
export function matchingSolutionAnswer(task: MatchingTask): MatchingAnswer {
  if (task.kind === 'order') return { placed: {}, order: task.items.map((i) => i.id) };
  const placed: Record<string, string> = {};
  for (const i of task.items) if (i.targetId) placed[i.id] = i.targetId;
  return { placed, order: [] };
}
