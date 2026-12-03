// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Lückentext: Hilfsfunktionen, die Editor (Web + Client-App) und Server
 * gemeinsam nutzen, damit Auswertung überall gleich rechnet.
 *
 * Schreibweise im Text:
 *   [Stromfluss]              eine Lücke mit genau einer richtigen Antwort
 *   [Loch|Defektelektron]     mehrere richtige Antworten (die erste ist die "Lösung")
 *   \[ und \]                 eckige Klammer als normales Zeichen
 */

export type ClozeSegment =
  | { type: 'text'; value: string }
  | { type: 'gap'; index: number; answers: string[] };

export interface ClozeSettings {
  caseSensitive?: boolean;
}

export const CLOZE_MAX_GAPS = 200;
export const CLOZE_MAX_ANSWER_LENGTH = 500;

/** Zerlegt den Lückentext in Text- und Lückenstücke. */
export function parseCloze(text: string | null | undefined): ClozeSegment[] {
  const source = String(text ?? '');
  const segments: ClozeSegment[] = [];
  let buffer = '';
  let gapIndex = 0;
  let i = 0;

  const pushText = () => {
    if (buffer) segments.push({ type: 'text', value: buffer });
    buffer = '';
  };

  while (i < source.length) {
    const ch = source[i];
    if (ch === '\\' && (source[i + 1] === '[' || source[i + 1] === ']')) {
      buffer += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === '[' && gapIndex < CLOZE_MAX_GAPS) {
      // passende schließende Klammer suchen (ohne Zeilenumbruch dazwischen)
      let j = i + 1;
      let inner = '';
      let closed = false;
      while (j < source.length) {
        const c = source[j];
        if (c === '\n') break;
        if (c === '\\' && (source[j + 1] === '[' || source[j + 1] === ']')) {
          inner += source[j + 1];
          j += 2;
          continue;
        }
        if (c === '[') break;
        if (c === ']') {
          closed = true;
          break;
        }
        inner += c;
        j += 1;
      }
      const answers = closed
        ? inner
            .split('|')
            .map((a) => a.trim())
            .filter(Boolean)
        : [];
      if (closed && answers.length) {
        pushText();
        segments.push({ type: 'gap', index: gapIndex, answers });
        gapIndex += 1;
        i = j + 1;
        continue;
      }
    }
    buffer += ch;
    i += 1;
  }
  pushText();
  return segments;
}

export function clozeGaps(text: string | null | undefined) {
  return parseCloze(text).filter(
    (s): s is Extract<ClozeSegment, { type: 'gap' }> => s.type === 'gap',
  );
}

/** Vergleichsform: Leerzeichen zusammenfassen, Groß/klein optional egal. */
export function normalizeClozeAnswer(value: string, caseSensitive = false) {
  const v = String(value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
  return caseSensitive ? v : v.toLocaleLowerCase('de-DE');
}

export function isClozeAnswerCorrect(
  given: string | null | undefined,
  answers: string[],
  caseSensitive = false,
) {
  const g = normalizeClozeAnswer(given ?? '', caseSensitive);
  if (!g) return false;
  return answers.some((a) => normalizeClozeAnswer(a, caseSensitive) === g);
}

export interface ClozeScore {
  correct: number;
  total: number;
  filled: number;
  results: boolean[];
}

export function scoreCloze(
  text: string | null | undefined,
  given: (string | null | undefined)[],
  settings: ClozeSettings = {},
): ClozeScore {
  const gaps = clozeGaps(text);
  const results = gaps.map((gap) =>
    isClozeAnswerCorrect(given?.[gap.index], gap.answers, !!settings.caseSensitive),
  );
  return {
    correct: results.filter(Boolean).length,
    total: gaps.length,
    filled: gaps.filter((g) => String(given?.[g.index] ?? '').trim()).length,
    results,
  };
}

/** Kleiner, stabiler Zufallsgenerator, damit die Wortliste nicht springt. */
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

export function splitClozeWords(value: string | null | undefined): string[] {
  return String(value ?? '')
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Wortliste: die erste Antwort jeder Lücke plus Zusatzwörter (Ablenker),
 * ohne Doppelte, gemischt mit festem Startwert (z. B. die Block-ID).
 */
export function clozeWordBank(
  text: string | null | undefined,
  extraWords: string | null | undefined,
  seed: string,
  order: 'shuffle' | 'alpha' = 'shuffle',
): string[] {
  const words: string[] = [];
  const seen = new Set<string>();
  const add = (w: string) => {
    const key = normalizeClozeAnswer(w, true);
    if (!key || seen.has(key)) return;
    seen.add(key);
    words.push(w.trim());
  };
  for (const gap of clozeGaps(text)) add(gap.answers[0]);
  for (const w of splitClozeWords(extraWords)) add(w);

  if (order === 'alpha') {
    return words.sort((a, b) => a.localeCompare(b, 'de'));
  }
  const rnd = seededRandom(seed || 'lt4');
  for (let i = words.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [words[i], words[j]] = [words[j], words[i]];
  }
  return words;
}

/** Text ohne Lösungen (für Suche, Export, Vorschau). */
export function clozeToBlankText(text: string | null | undefined, blank = '________') {
  return parseCloze(text)
    .map((s) => (s.type === 'text' ? s.value : blank))
    .join('');
}

export function createClozeId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
