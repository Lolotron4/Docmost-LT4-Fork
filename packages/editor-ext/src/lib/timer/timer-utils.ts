// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Hilfsfunktionen für den Timer-Block ("timer"). Der Zustand (läuft, pausiert,
 * Endzeitpunkt) steht in den Knoten-Attributen und wird über die gemeinsame
 * Bearbeitung an alle verteilt, die die Seite offen haben. Zeiten sind
 * Millisekunden seit 1970 in Server-Zeit (jedes Gerät gleicht seine Uhr ab).
 */

export type TimerMode = 'duration' | 'until';
export type TimerStatus = 'idle' | 'running' | 'paused';

export interface TimerState {
  mode: TimerMode;
  durationSec: number;
  targetAt: string;
  status: TimerStatus;
  endsAt: number;
  remainingMs: number;
}

export const TIMER_PRESETS_MIN = [1, 3, 5, 10, 15, 20, 30, 45];
export const TIMER_MAX_SEC = 24 * 60 * 60 - 1;

export function createTimerId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function clampTimerSec(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, TIMER_MAX_SEC);
}

export function parseTimerTarget(targetAt: string | null | undefined): number | null {
  if (!targetAt) return null;
  const t = Date.parse(targetAt);
  return Number.isFinite(t) ? t : null;
}

/** Verbleibende Zeit in ms (nie negativ). `now` ist Server-Zeit. */
export function timerRemainingMs(s: TimerState, now: number): number {
  if (s.mode === 'until') {
    const t = parseTimerTarget(s.targetAt);
    return t === null ? 0 : Math.max(0, t - now);
  }
  if (s.status === 'running') return Math.max(0, (Number(s.endsAt) || 0) - now);
  if (s.status === 'paused') return Math.max(0, Number(s.remainingMs) || 0);
  return clampTimerSec(s.durationSec) * 1000;
}

/** Gesamtdauer für den Fortschrittsbalken (nur Modus "duration"). */
export function timerTotalMs(s: TimerState): number {
  return clampTimerSec(s.durationSec) * 1000;
}

/** Ist die Zeit abgelaufen (läuft und steht auf 0 bzw. Zieltermin erreicht)? */
export function timerFinished(s: TimerState, now: number): boolean {
  if (s.mode === 'until') return parseTimerTarget(s.targetAt) !== null && timerRemainingMs(s, now) <= 0;
  return s.status === 'running' && timerRemainingMs(s, now) <= 0;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Anzeige: "mm:ss", ab einer Stunde "h:mm:ss", ab einem Tag "2 T 03:04:05".
 * Sekunden werden aufgerundet, damit 00:00 erst am Ende erscheint.
 */
export function formatTimerMs(ms: number): string {
  let s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  if (d > 0) return `${d} T ${pad(h)}:${pad(m)}:${pad(s)}`;
  if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

/** Datum/Uhrzeit des Zieltermins lesbar (deutsch). */
export function formatTimerTarget(targetAt: string): string {
  const t = parseTimerTarget(targetAt);
  if (t === null) return '';
  try {
    return new Date(t).toLocaleString('de-DE', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(t).toISOString();
  }
}

/** Neue Zustände für die Steuerung. `now` ist Server-Zeit. */
export function timerStart(s: TimerState, now: number): Partial<TimerState> {
  const rest =
    s.status === 'paused' && s.remainingMs > 0 ? s.remainingMs : timerTotalMs(s);
  return { status: 'running', endsAt: now + rest, remainingMs: 0 };
}

export function timerPause(s: TimerState, now: number): Partial<TimerState> {
  return { status: 'paused', remainingMs: timerRemainingMs(s, now), endsAt: 0 };
}

export function timerReset(): Partial<TimerState> {
  return { status: 'idle', endsAt: 0, remainingMs: 0 };
}

export function timerAdd(s: TimerState, now: number, deltaMs: number): Partial<TimerState> {
  if (s.status === 'running') {
    const base = Math.max(now, Number(s.endsAt) || now);
    return { endsAt: Math.max(now, base + deltaMs) };
  }
  if (s.status === 'paused') return { remainingMs: Math.max(1000, s.remainingMs + deltaMs) };
  return { durationSec: clampTimerSec(s.durationSec + deltaMs / 1000) };
}

/** Text für Suche, Export und Druck. */
export function timerToPlainText(title: string, s: TimerState): string {
  const label = title || 'Timer';
  if (s.mode === 'until') {
    const when = formatTimerTarget(s.targetAt);
    return `⏱ ${label}: bis ${when || '(kein Termin)'}`;
  }
  return `⏱ ${label}: ${formatTimerMs(timerTotalMs(s))}`;
}

/** Standard-Zieltermin: morgen 08:00 (lokale Zeit), gespeichert als ISO (UTC). */
export function defaultTimerTarget(now = Date.now()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.toISOString();
}

/** Zeitpunkt als Wert für <input type="datetime-local"> (lokale Zeit). */
export function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
