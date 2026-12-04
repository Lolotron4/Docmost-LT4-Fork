// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lernkarten (Karteikarten) mit Wiederholung nach Lernstand.
 *
 * Gelernt wird nach dem Karteikasten-Prinzip (Leitner) mit fünf Fächern:
 * Neue Karten liegen in Fach 0. "Gewusst" schiebt eine Karte ein Fach weiter,
 * sie kommt dann erst nach 1, 3, 7, 14 bzw. 30 Tagen wieder dran.
 * "Nicht gewusst" legt sie zurück in Fach 1 und sie kommt in derselben Runde
 * noch einmal. "Unsicher" lässt sie im Fach und fragt sie morgen wieder ab.
 *
 * Editor (Web + Client-App) und Server nutzen diese Funktionen gemeinsam, damit
 * Auswertung und Fälligkeit überall gleich gerechnet werden.
 */

export interface Flashcard {
  id: string;
  front: string;
  back: string;
}

/** Abfragerichtung: Vorderseite zuerst, Rückseite zuerst oder beides. */
export type FlashcardDirection = 'front' | 'back' | 'both';
export const FLASHCARD_DIRECTIONS: FlashcardDirection[] = ['front', 'back', 'both'];

/** Lernstand: pro Person speichern oder gar nicht (nur für diese Sitzung). */
export type FlashcardSaveMode = 'person' | 'none';
export const FLASHCARD_SAVE_MODES: FlashcardSaveMode[] = ['person', 'none'];

export type FlashcardRating = 'again' | 'hard' | 'good';

/** Lernstand einer Karte (bzw. einer Richtung einer Karte). */
export interface FlashcardProgressEntry {
  /** Fach 0 (neu) bis 5 */
  b: number;
  /** fällig ab (Datum JJJJ-MM-TT) */
  d: string;
  /** Anzahl Abfragen */
  n: number;
  /** davon "Nicht gewusst" */
  w: number;
  /** zuletzt gelernt (ISO-Zeitpunkt) – entscheidet beim Zusammenführen */
  l: string;
}

export type FlashcardProgress = Record<string, FlashcardProgressEntry>;

/** Eine abzufragende Seite: Karte + Richtung (reverse = Rückseite zuerst). */
export interface FlashcardItem {
  key: string;
  card: Flashcard;
  reverse: boolean;
}

export const FLASHCARD_MAX_CARDS = 300;
export const FLASHCARD_MAX_TEXT = 2000;
export const FLASHCARD_BOXES = 5;
/** Tage bis zur nächsten Wiederholung, Index = Fach */
export const FLASHCARD_INTERVALS = [0, 1, 3, 7, 14, 30];

export function createFlashcardShortId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function createFlashcardDeckId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function newFlashcard(front = '', back = ''): Flashcard {
  return { id: createFlashcardShortId(), front, back };
}

const cleanId = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : '';

/** Karten aus dem Knoten-Attribut sicher lesen (fremde/kaputte Daten abfangen). */
export function normalizeFlashcards(value: unknown): Flashcard[] {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Flashcard[] = [];
  for (const c of raw.slice(0, FLASHCARD_MAX_CARDS)) {
    if (!c || typeof c !== 'object') continue;
    let id = cleanId((c as any).id);
    if (!id || seen.has(id)) id = createFlashcardShortId();
    seen.add(id);
    out.push({
      id,
      front: String((c as any).front ?? '').slice(0, FLASHCARD_MAX_TEXT),
      back: String((c as any).back ?? '').slice(0, FLASHCARD_MAX_TEXT),
    });
  }
  return out;
}

/** Nur Karten, auf denen vorne und hinten etwas steht. */
export function flashcardUsableCards(cards: Flashcard[]) {
  return cards.filter((c) => c.front.trim() && c.back.trim());
}

/** Alle abzufragenden Seiten je nach Richtung. */
export function flashcardItems(cards: Flashcard[], direction: FlashcardDirection): FlashcardItem[] {
  const items: FlashcardItem[] = [];
  for (const card of flashcardUsableCards(cards)) {
    if (direction !== 'back') items.push({ key: card.id, card, reverse: false });
    if (direction !== 'front') items.push({ key: `${card.id}~r`, card, reverse: true });
  }
  return items;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Heutiges Datum (lokale Zeit) als JJJJ-MM-TT. */
export function flashcardToday(now: Date = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function flashcardAddDays(day: string, days: number) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  date.setUTCDate(date.getUTCDate() + days);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Neuer Lernstand nach einer Antwort. */
export function rateFlashcard(
  entry: FlashcardProgressEntry | null | undefined,
  rating: FlashcardRating,
  today: string = flashcardToday(),
  now: Date = new Date(),
): FlashcardProgressEntry {
  const box = entry ? Math.max(0, Math.min(FLASHCARD_BOXES, entry.b)) : 0;
  const n = (entry?.n ?? 0) + 1;
  const w = (entry?.w ?? 0) + (rating === 'again' ? 1 : 0);
  const l = now.toISOString();
  if (rating === 'again') return { b: 1, d: today, n, w, l };
  if (rating === 'hard') return { b: Math.max(1, box), d: flashcardAddDays(today, 1), n, w, l };
  // Heute schon einmal nicht gewusst: auch wenn sie jetzt sitzt, erst morgen
  // wieder (kein Sprung in Fach 2 am selben Tag).
  if (entry && entry.b === 1 && entry.d === today && entry.w > 0 && flashcardToday(new Date(entry.l)) === today) {
    return { b: 1, d: flashcardAddDays(today, 1), n, w, l };
  }
  const next = Math.min(FLASHCARD_BOXES, box + 1);
  return { b: next, d: flashcardAddDays(today, FLASHCARD_INTERVALS[next]), n, w, l };
}

export function isFlashcardDue(entry: FlashcardProgressEntry | null | undefined, today: string) {
  return !!entry && entry.b > 0 && entry.d <= today;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Lernstand sicher lesen (vom Server, aus dem Browser-Speicher). */
export function normalizeFlashcardProgress(value: unknown): FlashcardProgress {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const out: FlashcardProgress = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [key, e] of Object.entries(raw as Record<string, any>)) {
    if (count >= FLASHCARD_MAX_CARDS * 2) break;
    if (!/^[A-Za-z0-9_-]{1,32}(~r)?$/.test(key) || !e || typeof e !== 'object') continue;
    const b = Number(e.b);
    const d = typeof e.d === 'string' && DAY_RE.test(e.d) ? e.d : null;
    const l = typeof e.l === 'string' && !Number.isNaN(Date.parse(e.l)) ? e.l : null;
    if (!Number.isFinite(b) || !d || !l) continue;
    out[key] = {
      b: Math.max(0, Math.min(FLASHCARD_BOXES, Math.round(b))),
      d,
      n: Math.max(0, Math.min(1e6, Math.round(Number(e.n) || 0))),
      w: Math.max(0, Math.min(1e6, Math.round(Number(e.w) || 0))),
      l: new Date(l).toISOString(),
    };
    count += 1;
  }
  return out;
}

/** Zwei Stände zusammenführen: pro Karte gewinnt der zuletzt gelernte. */
export function mergeFlashcardProgress(a: FlashcardProgress, b: FlashcardProgress): FlashcardProgress {
  const out: FlashcardProgress = { ...a };
  for (const [key, e] of Object.entries(b)) {
    const cur = out[key];
    if (!cur || Date.parse(e.l) > Date.parse(cur.l)) out[key] = e;
  }
  return out;
}

/** Hat b Einträge, die in a fehlen oder neuer sind? (dann hochladen) */
export function flashcardProgressNewer(a: FlashcardProgress, b: FlashcardProgress) {
  return Object.entries(b).some(([key, e]) => !a[key] || Date.parse(e.l) > Date.parse(a[key].l));
}

export interface FlashcardStats {
  total: number;
  /** noch nie gelernt */
  fresh: number;
  /** heute fällig (schon gelernt) */
  due: number;
  /** Anzahl pro Fach, Index 0..5 (0 = neu) */
  boxes: number[];
  /** in Fach 5 */
  mastered: number;
  /** Lernfortschritt 0..100 */
  percent: number;
  /** nächste Fälligkeit, wenn heute nichts fällig ist */
  nextDue: string | null;
  reviews: number;
  wrong: number;
}

export function flashcardStats(
  items: FlashcardItem[],
  progress: FlashcardProgress,
  today: string = flashcardToday(),
): FlashcardStats {
  const boxes = new Array(FLASHCARD_BOXES + 1).fill(0);
  let due = 0;
  let nextDue: string | null = null;
  let reviews = 0;
  let wrong = 0;
  let sum = 0;
  for (const item of items) {
    const e = progress[item.key];
    const b = e ? e.b : 0;
    boxes[b] += 1;
    sum += b;
    if (e) {
      reviews += e.n;
      wrong += e.w;
      if (isFlashcardDue(e, today)) due += 1;
      else if (e.b > 0 && (!nextDue || e.d < nextDue)) nextDue = e.d;
    }
  }
  return {
    total: items.length,
    fresh: boxes[0],
    due,
    boxes,
    mastered: boxes[FLASHCARD_BOXES],
    percent: items.length ? Math.round((sum / (items.length * FLASHCARD_BOXES)) * 100) : 0,
    nextDue: due ? today : nextDue,
    reviews,
    wrong,
  };
}

/** Kleiner, stabiler Zufallsgenerator (gleiche Reihenfolge bei gleichem Seed). */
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

export function shuffleFlashcards<T>(items: T[], seed: string): T[] {
  const list = [...items];
  const rnd = seededRandom(seed || 'lt4');
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * Reihenfolge für eine Lernrunde: erst fällige Karten (niedrigstes Fach
 * zuerst), dann neue. Bei "alle üben" einfach alle Karten.
 */
export function buildFlashcardSession(
  items: FlashcardItem[],
  progress: FlashcardProgress,
  opts: { today?: string; shuffle?: boolean; seed?: string; all?: boolean; maxNew?: number } = {},
): FlashcardItem[] {
  const today = opts.today ?? flashcardToday();
  const seed = opts.seed ?? String(Date.now());
  const order = (list: FlashcardItem[]) => (opts.shuffle ? shuffleFlashcards(list, seed) : list);
  if (opts.all) return order(items);
  const due = items
    .filter((i) => isFlashcardDue(progress[i.key], today))
    .sort((a, b) => progress[a.key].b - progress[b.key].b || progress[a.key].d.localeCompare(progress[b.key].d));
  let fresh = order(items.filter((i) => !progress[i.key] || progress[i.key].b === 0));
  if (opts.maxNew != null && opts.maxNew >= 0) fresh = fresh.slice(0, opts.maxNew);
  return [...(opts.shuffle ? shuffleFlashcards(due, seed) : due), ...fresh];
}

/**
 * Text aus mehreren Zeilen in Karten umwandeln (z. B. aus Excel, Quizlet,
 * Anki). Trenner pro Zeile: Tab, " ; ", " - ", " – ", "=" oder ":".
 */
export function parseFlashcardBulk(text: string): Flashcard[] {
  const out: Flashcard[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    let parts: string[] | null = null;
    for (const sep of ['\t', ';', ' – ', ' - ', '=', ':']) {
      const i = line.indexOf(sep);
      if (i > 0) {
        parts = [line.slice(0, i), line.slice(i + sep.length)];
        break;
      }
    }
    if (!parts) continue;
    const front = parts[0].trim();
    const back = parts[1].trim();
    if (front && back) out.push(newFlashcard(front.slice(0, FLASHCARD_MAX_TEXT), back.slice(0, FLASHCARD_MAX_TEXT)));
    if (out.length >= FLASHCARD_MAX_CARDS) break;
  }
  return out;
}

/** Lesbare Fassung (Suche, Export, Druck). */
export function flashcardsToPlainText(title: string, instruction: string, cards: Flashcard[]) {
  const lines: string[] = [];
  if (title) lines.push(title);
  if (instruction) lines.push(instruction);
  flashcardUsableCards(cards).forEach((c, i) => lines.push(`${i + 1}. ${c.front} – ${c.back}`));
  return lines.join('\n');
}
