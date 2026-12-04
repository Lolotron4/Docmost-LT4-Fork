// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Freitext-Antworten: Hilfsfunktionen, die Editor (Web + Client-App) und
 * Server gemeinsam nutzen.
 *
 * Ablauf einer Antwort (Tabelle lt4_freetext_answers):
 *   draft      Lernende schreiben (wird automatisch gespeichert)
 *   submitted  abgegeben, für Lernende gesperrt
 *   returned   von der Lehrkraft mit Feedback zur Überarbeitung zurückgegeben
 *   graded     bewertet (Punkte und/oder Feedback), für Lernende gesperrt
 */

export type FreetextStatus = 'draft' | 'submitted' | 'returned' | 'graded';
export const FREETEXT_STATUSES: FreetextStatus[] = ['draft', 'submitted', 'returned', 'graded'];

/** pro Person oder pro Gruppe (eine gemeinsame Antwort der Gruppe) */
export type FreetextSaveMode = 'person' | 'group';
export const FREETEXT_SAVE_MODES: FreetextSaveMode[] = ['person', 'group'];

/** Wann Lernende die Musterlösung sehen */
export type FreetextSolutionMode = 'never' | 'afterGrading' | 'always';
export const FREETEXT_SOLUTION_MODES: FreetextSolutionMode[] = ['never', 'afterGrading', 'always'];

export const FREETEXT_MAX_ANSWER_LENGTH = 20000;
export const FREETEXT_MAX_FEEDBACK_LENGTH = 5000;
export const FREETEXT_MAX_POINTS = 1000;

export function createFreetextId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Wörter zählen (für Wortgrenzen und Anzeige). */
export function freetextWordCount(text: unknown): number {
  if (typeof text !== 'string') return 0;
  // Wort = durch Leerraum getrennt und mit mindestens einem Buchstaben/einer Ziffer
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Punkte auf halbe Punkte runden und begrenzen; ungültig = null. */
export function normalizeFreetextPoints(value: unknown, max?: number | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  let v = Math.round(n * 2) / 2;
  if (v < 0) v = 0;
  const limit = typeof max === 'number' && max > 0 ? max : FREETEXT_MAX_POINTS;
  if (v > limit) v = limit;
  return v;
}

/** Maximalpunkte aus den Knoten-Attributen (0 = ohne Punkte). */
export function freetextMaxPoints(attrs: { maxPoints?: unknown } | null | undefined): number {
  const v = normalizeFreetextPoints(attrs?.maxPoints, FREETEXT_MAX_POINTS);
  return v ?? 0;
}

/** Punkte für die Anzeige, z. B. "7,5". */
export function formatFreetextPoints(value: number | null | undefined, locale = 'de-DE'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  return value.toLocaleString(locale, { maximumFractionDigits: 1 });
}

/** Darf die Person (ohne Schreibrecht) ihre Antwort noch ändern? */
export function freetextIsLocked(status: FreetextStatus | null | undefined): boolean {
  return status === 'submitted' || status === 'graded';
}

/** Lesbare Fassung für Suche und Text-Export (ohne Musterlösung). */
export function freetextToPlainText(title: string, question: string, maxPoints: number): string {
  const lines = [title || 'Freitext-Antwort'];
  if (question) lines.push(question);
  if (maxPoints > 0) lines.push(`(${formatFreetextPoints(maxPoints)} Punkte)`);
  lines.push('Antwort: ______________________________');
  return lines.join('\n');
}
