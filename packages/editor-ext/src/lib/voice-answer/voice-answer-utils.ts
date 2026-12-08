// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sprachaufnahme-Block ("voiceAnswer"): Hilfsfunktionen für Editor (Web +
 * Client-App) und Server.
 *
 * Ablauf einer Aufnahme (Tabelle lt4_voice_answers), wie bei Freitext:
 *   draft      aufgenommen, noch nicht abgegeben (Lernende können neu aufnehmen)
 *   submitted  abgegeben, für Lernende gesperrt
 *   returned   von der Lehrkraft mit Feedback zur Überarbeitung zurückgegeben
 *   graded     bewertet (Punkte und/oder Feedback), gesperrt
 */

export type VoiceStatus = 'draft' | 'submitted' | 'returned' | 'graded';
export const VOICE_STATUSES: VoiceStatus[] = ['draft', 'submitted', 'returned', 'graded'];

export type VoiceSaveMode = 'person' | 'group';
export const VOICE_SAVE_MODES: VoiceSaveMode[] = ['person', 'group'];

export type VoiceSolutionMode = 'never' | 'afterGrading' | 'always';
export const VOICE_SOLUTION_MODES: VoiceSolutionMode[] = ['never', 'afterGrading', 'always'];

/** Längste erlaubte Aufnahme (Sekunden), Standard und Obergrenze */
export const VOICE_DEFAULT_SECONDS = 120;
export const VOICE_MAX_SECONDS = 600;
export const VOICE_MIN_SECONDS = 5;
/** Größte Audiodatei (Bytes). 10 Minuten Opus/AAC bleiben deutlich darunter. */
export const VOICE_MAX_BYTES = 15 * 1024 * 1024;
export const VOICE_MAX_ATTEMPTS = 20;
export const VOICE_MAX_POINTS = 1000;
export const VOICE_MAX_FEEDBACK_LENGTH = 5000;
export const VOICE_MAX_TEXT_LENGTH = 5000;

/** Audioformate, die Browser beim Aufnehmen liefern */
export const VOICE_MIME_EXT: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
};

/** "audio/webm;codecs=opus" -> "audio/webm" (oder null, wenn unbekannt) */
export function normalizeVoiceMime(mime: unknown): string | null {
  if (typeof mime !== 'string') return null;
  const base = mime.split(';')[0].trim().toLowerCase();
  return VOICE_MIME_EXT[base] ? base : null;
}

/**
 * Sprachen für Vorlesen und Aufgaben (BCP-47). '' = Sprache der Oberfläche.
 * Die Liste ist nur ein Vorschlag; jede vom Browser angebotene Stimme geht.
 */
export const VOICE_LANGUAGES: { value: string; label: string }[] = [
  { value: '', label: 'Automatisch (Sprache der Oberfläche)' },
  { value: 'de-DE', label: 'Deutsch' },
  { value: 'en-GB', label: 'Englisch (GB)' },
  { value: 'en-US', label: 'Englisch (US)' },
  { value: 'fr-FR', label: 'Französisch' },
  { value: 'es-ES', label: 'Spanisch' },
  { value: 'it-IT', label: 'Italienisch' },
  { value: 'nl-NL', label: 'Niederländisch' },
  { value: 'pl-PL', label: 'Polnisch' },
  { value: 'pt-PT', label: 'Portugiesisch' },
  { value: 'ru-RU', label: 'Russisch' },
  { value: 'tr-TR', label: 'Türkisch' },
  { value: 'la', label: 'Latein' },
  { value: 'zh-CN', label: 'Chinesisch' },
  { value: 'ja-JP', label: 'Japanisch' },
];

export function normalizeVoiceLang(v: unknown): string {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(s) ? s : '';
}

export function createVoiceId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(n, min), max);
};

/** Erlaubte Aufnahmelänge in Sekunden */
export function voiceMaxSeconds(attrs: { maxSeconds?: unknown } | null | undefined): number {
  return clampInt(attrs?.maxSeconds, VOICE_MIN_SECONDS, VOICE_MAX_SECONDS, VOICE_DEFAULT_SECONDS);
}

/** Erlaubte Versuche (0 = beliebig oft neu aufnehmen) */
export function voiceMaxAttempts(attrs: { maxAttempts?: unknown } | null | undefined): number {
  return clampInt(attrs?.maxAttempts, 0, VOICE_MAX_ATTEMPTS, 0);
}

/** Punkte auf halbe Punkte runden und begrenzen; ungültig = null. */
export function normalizeVoicePoints(value: unknown, max?: number | null): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  let v = Math.round(n * 2) / 2;
  if (v < 0) v = 0;
  const limit = typeof max === 'number' && max > 0 ? max : VOICE_MAX_POINTS;
  if (v > limit) v = limit;
  return v;
}

export function voiceMaxPoints(attrs: { maxPoints?: unknown } | null | undefined): number {
  return normalizeVoicePoints(attrs?.maxPoints, VOICE_MAX_POINTS) ?? 0;
}

export function voiceIsLocked(status: VoiceStatus | null | undefined): boolean {
  return status === 'submitted' || status === 'graded';
}

/** Dauer für die Anzeige, z. B. "1:05" */
export function formatVoiceDuration(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms < 0) return '0:00';
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Darf (noch) neu aufgenommen werden? attempts = bisher hochgeladene Aufnahmen */
export function voiceAttemptsLeft(maxAttempts: number, attempts: number): number | null {
  if (!maxAttempts) return null; // unbegrenzt
  return Math.max(maxAttempts - (Number(attempts) || 0), 0);
}

/** Lesbare Fassung für Suche, Text- und Word-Export (ohne Erwartungshorizont). */
export function voiceToPlainText(attrs: {
  title?: string;
  question?: string;
  promptText?: string;
  maxPoints?: unknown;
}): string {
  const lines = [attrs.title || 'Sprachaufnahme'];
  if (attrs.question) lines.push(attrs.question);
  if (attrs.promptText) lines.push(attrs.promptText);
  const max = voiceMaxPoints(attrs);
  if (max > 0) lines.push(`(${max.toLocaleString('de-DE', { maximumFractionDigits: 1 })} Punkte)`);
  lines.push('[Mündliche Antwort als Audioaufnahme]');
  return lines.join('\n');
}
