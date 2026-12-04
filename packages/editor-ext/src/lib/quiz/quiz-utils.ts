// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Auswahlfragen (Single/Multiple Choice): Hilfsfunktionen, die Editor (Web +
 * Client-App) und Server gemeinsam nutzen, damit die Auswertung überall gleich
 * rechnet.
 *
 * Antworten werden als Liste von Texten gespeichert (wie beim Lückentext),
 * eine Zeile pro beantworteter Frage: "<FrageId>=<OptionId>,<OptionId>".
 * So bleiben Antworten auch dann richtig zugeordnet, wenn Fragen oder
 * Antworten später umsortiert werden.
 */

export interface QuizOption {
  id: string;
  text: string;
  correct: boolean;
}

export interface QuizQuestion {
  id: string;
  text: string;
  /** false = Single Choice (genau eine Antwort), true = Multiple Choice */
  multiple: boolean;
  options: QuizOption[];
  /** Optionale Erklärung, die mit der Lösung erscheint */
  explanation?: string;
}

export type QuizSelection = Record<string, string[]>;

export const QUIZ_MAX_QUESTIONS = 100;
export const QUIZ_MAX_OPTIONS = 20;

export function createQuizShortId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function createQuizId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function newQuizQuestion(multiple = false): QuizQuestion {
  return {
    id: createQuizShortId(),
    text: '',
    multiple,
    options: [
      { id: createQuizShortId(), text: '', correct: true },
      { id: createQuizShortId(), text: '', correct: false },
      { id: createQuizShortId(), text: '', correct: false },
    ],
    explanation: '',
  };
}

const cleanId = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : '';

/** Fragen aus dem Knoten-Attribut sicher lesen (fremde/kaputte Daten abfangen). */
export function normalizeQuizQuestions(value: unknown): QuizQuestion[] {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const seenQ = new Set<string>();
  const out: QuizQuestion[] = [];
  for (const q of raw.slice(0, QUIZ_MAX_QUESTIONS)) {
    if (!q || typeof q !== 'object') continue;
    let id = cleanId((q as any).id);
    if (!id || seenQ.has(id)) id = createQuizShortId();
    seenQ.add(id);
    const seenO = new Set<string>();
    const options: QuizOption[] = [];
    const rawOptions = Array.isArray((q as any).options) ? (q as any).options : [];
    for (const o of rawOptions.slice(0, QUIZ_MAX_OPTIONS)) {
      if (!o || typeof o !== 'object') continue;
      let oid = cleanId((o as any).id);
      if (!oid || seenO.has(oid)) oid = createQuizShortId();
      seenO.add(oid);
      options.push({
        id: oid,
        text: String((o as any).text ?? ''),
        correct: !!(o as any).correct,
      });
    }
    out.push({
      id,
      text: String((q as any).text ?? ''),
      multiple: !!(q as any).multiple,
      options,
      explanation: String((q as any).explanation ?? ''),
    });
  }
  return out;
}

/** Nur Antworten mit Text zählen (leere Zeilen im Dialog ignorieren). */
export function quizVisibleOptions(q: QuizQuestion) {
  return q.options.filter((o) => o.text.trim());
}

/** Fragen, die man beantworten kann (Text oder mindestens zwei Antworten). */
export function quizAnswerableQuestions(questions: QuizQuestion[]) {
  return questions.filter((q) => quizVisibleOptions(q).length > 0);
}

export function encodeQuizSelection(sel: QuizSelection): string[] {
  return Object.entries(sel)
    .filter(([qid, ids]) => qid && Array.isArray(ids) && ids.length)
    .map(([qid, ids]) => `${qid}=${ids.join(',')}`)
    .slice(0, 200)
    .map((s) => s.slice(0, 500));
}

export function decodeQuizSelection(answers: (string | null | undefined)[] | null | undefined): QuizSelection {
  const sel: QuizSelection = {};
  for (const line of answers ?? []) {
    if (typeof line !== 'string') continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const qid = line.slice(0, eq);
    const ids = line
      .slice(eq + 1)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (ids.length) sel[qid] = ids;
  }
  return sel;
}

/** Eine Frage gilt als richtig, wenn genau die richtigen Antworten gewählt sind. */
export function isQuizQuestionCorrect(q: QuizQuestion, chosen: string[] | null | undefined) {
  const valid = new Set(quizVisibleOptions(q).map((o) => o.id));
  const picked = new Set((chosen ?? []).filter((id) => valid.has(id)));
  if (!picked.size) return false;
  const correct = quizVisibleOptions(q).filter((o) => o.correct).map((o) => o.id);
  if (!correct.length) return false;
  if (picked.size !== correct.length) return false;
  return correct.every((id) => picked.has(id));
}

export interface QuizScore {
  correct: number;
  total: number;
  filled: number;
  /** pro Frage (Reihenfolge wie im Block) */
  results: boolean[];
}

export function scoreQuiz(questions: QuizQuestion[], answers: QuizSelection | string[]): QuizScore {
  const sel = Array.isArray(answers) ? decodeQuizSelection(answers) : answers;
  const qs = quizAnswerableQuestions(questions);
  const results = qs.map((q) => isQuizQuestionCorrect(q, sel[q.id]));
  const filled = qs.filter((q) => {
    const valid = new Set(quizVisibleOptions(q).map((o) => o.id));
    return (sel[q.id] ?? []).some((id) => valid.has(id));
  }).length;
  return { correct: results.filter(Boolean).length, total: qs.length, filled, results };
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

export function shuffleQuizOptions<T>(items: T[], seed: string): T[] {
  const list = [...items];
  const rnd = seededRandom(seed || 'lt4');
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** Buchstaben für Antworten: A, B, C ... */
export function quizLetter(index: number) {
  return index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
}

/** Lesbare Fassung ohne Lösungen (Suche, Export, Druck). */
export function quizToPlainText(title: string, instruction: string, questions: QuizQuestion[]) {
  const lines: string[] = [];
  if (title) lines.push(title);
  if (instruction) lines.push(instruction);
  quizAnswerableQuestions(questions).forEach((q, i) => {
    lines.push(`${i + 1}. ${q.text}${q.multiple ? ' (Mehrfachauswahl)' : ''}`);
    quizVisibleOptions(q).forEach((o, j) => lines.push(`   ☐ ${quizLetter(j)}) ${o.text}`));
  });
  return lines.join('\n');
}
