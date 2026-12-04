// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Umfragen und Abstimmungen: Hilfsfunktionen, die Editor (Web + Client-App)
 * und Server gemeinsam nutzen, damit Prüfung und Auszählung überall gleich
 * rechnen.
 *
 * Arten:
 *  - single:   genau eine Option wählen
 *  - multiple: mehrere Optionen (optional höchstens maxChoices)
 *  - schedule: Terminumfrage – pro Option Ja / Vielleicht / Nein
 *
 * Eine Stimme ist ein Objekt { optionId: "yes" | "maybe" | "no" }. Bei
 * single/multiple stehen nur die gewählten Optionen mit "yes" darin.
 */

export type PollKind = 'single' | 'multiple' | 'schedule';
export type PollAnswer = 'yes' | 'maybe' | 'no';
export type PollChoices = Record<string, PollAnswer>;
/** Wer sieht die Ergebnisse? Wer die Seite bearbeiten darf, sieht sie immer. */
export type PollResultsVisibility = 'always' | 'afterVote' | 'afterClose' | 'editors';

export interface PollOption {
  id: string;
  text: string;
  /** Terminumfrage: Datum YYYY-MM-DD (optional) */
  date?: string;
  /** Terminumfrage: Uhrzeit HH:MM (optional) */
  time?: string;
}

export interface PollAttributes {
  pollId: string | null;
  question: string;
  description: string;
  kind: PollKind;
  options: PollOption[];
  /** multiple: höchstens so viele Optionen (0 = beliebig viele) */
  maxChoices: number;
  /** schedule: "Vielleicht" erlauben */
  allowMaybe: boolean;
  /** Namen werden nie angezeigt, nur Zahlen */
  anonymous: boolean;
  resultsVisibility: PollResultsVisibility;
  /** Stimme nachträglich ändern oder zurückziehen */
  allowChange: boolean;
  /** ISO-Zeitpunkt, ab dem nicht mehr abgestimmt werden kann ("" = offen) */
  closesAt: string;
  /** Von Hand beendet */
  closed: boolean;
  /** Nur Mitglieder dieser Gruppen dürfen abstimmen (leer = alle mit Zugriff) */
  groupIds: string[];
}

export const POLL_KINDS: PollKind[] = ['single', 'multiple', 'schedule'];
export const POLL_RESULTS_VISIBILITY: PollResultsVisibility[] = [
  'always',
  'afterVote',
  'afterClose',
  'editors',
];
export const POLL_MAX_OPTIONS = 50;
export const POLL_MAX_TEXT = 300;

export function createPollShortId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function createPollId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const cleanId = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : '';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export function newPollOption(text = ''): PollOption {
  return { id: createPollShortId(), text };
}

/** Optionen aus dem Knoten-Attribut sicher lesen (fremde/kaputte Daten abfangen). */
export function normalizePollOptions(value: unknown): PollOption[] {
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
  const out: PollOption[] = [];
  for (const o of raw.slice(0, POLL_MAX_OPTIONS)) {
    if (!o || typeof o !== 'object') continue;
    let id = cleanId((o as any).id);
    if (!id || seen.has(id)) id = createPollShortId();
    seen.add(id);
    const opt: PollOption = { id, text: String((o as any).text ?? '').slice(0, POLL_MAX_TEXT) };
    const date = String((o as any).date ?? '');
    const time = String((o as any).time ?? '');
    if (DATE_RE.test(date)) opt.date = date;
    if (TIME_RE.test(time)) opt.time = time;
    out.push(opt);
  }
  return out;
}

export function normalizePollKind(v: unknown): PollKind {
  return POLL_KINDS.includes(v as PollKind) ? (v as PollKind) : 'single';
}

export function normalizePollVisibility(v: unknown): PollResultsVisibility {
  return POLL_RESULTS_VISIBILITY.includes(v as PollResultsVisibility)
    ? (v as PollResultsVisibility)
    : 'always';
}

/** Optionen, die man wählen kann (Text oder Datum). */
export function pollVisibleOptions(kind: PollKind, options: PollOption[]) {
  return options.filter((o) => o.text.trim() || (kind === 'schedule' && o.date));
}

/** Alle Attribute auf sichere Werte bringen (Server und Ansicht). */
export function normalizePollAttrs(attrs: any): PollAttributes {
  const kind = normalizePollKind(attrs?.kind);
  const maxChoices = Math.max(0, Math.min(POLL_MAX_OPTIONS, Number(attrs?.maxChoices) || 0));
  return {
    pollId: typeof attrs?.pollId === 'string' ? attrs.pollId : null,
    question: String(attrs?.question ?? ''),
    description: String(attrs?.description ?? ''),
    kind,
    options: normalizePollOptions(attrs?.options),
    maxChoices,
    allowMaybe: attrs?.allowMaybe !== false,
    anonymous: !!attrs?.anonymous,
    resultsVisibility: normalizePollVisibility(attrs?.resultsVisibility),
    allowChange: attrs?.allowChange !== false,
    closesAt: typeof attrs?.closesAt === 'string' ? attrs.closesAt : '',
    closed: !!attrs?.closed,
    groupIds: Array.isArray(attrs?.groupIds)
      ? attrs.groupIds.filter((g: unknown) => typeof g === 'string')
      : [],
  };
}

export function isPollClosed(attrs: Pick<PollAttributes, 'closed' | 'closesAt'>, now = new Date()) {
  if (attrs.closed) return true;
  if (!attrs.closesAt) return false;
  const t = new Date(attrs.closesAt).getTime();
  return !isNaN(t) && t <= now.getTime();
}

/** Darf diese Person die Ergebnisse sehen? */
export function canSeePollResults(
  visibility: PollResultsVisibility,
  opts: { canEdit: boolean; hasVoted: boolean; closed: boolean },
) {
  if (opts.canEdit) return true;
  if (visibility === 'always') return true;
  if (visibility === 'afterVote') return opts.hasVoted || opts.closed;
  if (visibility === 'afterClose') return opts.closed;
  return false;
}

export type PollVoteCheck = { ok: true; choices: PollChoices } | { ok: false; error: string };

/**
 * Stimme gegen die Umfrage prüfen und bereinigen. Fehlertexte sind englische
 * Schlüssel (werden im Client übersetzt).
 */
export function validatePollVote(attrs: PollAttributes, input: unknown): PollVoteCheck {
  const valid = new Set(pollVisibleOptions(attrs.kind, attrs.options).map((o) => o.id));
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? (input as any) : {};
  const choices: PollChoices = {};
  for (const [id, value] of Object.entries(raw)) {
    if (!valid.has(id)) continue;
    if (value !== 'yes' && value !== 'maybe' && value !== 'no') continue;
    if (attrs.kind !== 'schedule') {
      if (value === 'yes') choices[id] = 'yes';
    } else if (value === 'maybe' && !attrs.allowMaybe) {
      continue;
    } else {
      choices[id] = value;
    }
  }
  const yes = Object.values(choices).filter((v) => v === 'yes').length;
  if (attrs.kind === 'single') {
    if (yes !== 1) return { ok: false, error: 'Choose exactly one option.' };
  } else if (attrs.kind === 'multiple') {
    if (yes < 1) return { ok: false, error: 'Choose at least one option.' };
    if (attrs.maxChoices > 0 && yes > attrs.maxChoices) {
      return { ok: false, error: 'Too many options chosen.' };
    }
  } else if (!Object.keys(choices).length) {
    return { ok: false, error: 'Answer at least one date.' };
  }
  return { ok: true, choices };
}

export function normalizePollChoices(value: unknown): PollChoices {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const out: PollChoices = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === 'yes' || v === 'maybe' || v === 'no') out[cleanId(id)] = v;
  }
  return out;
}

export interface PollOptionCount {
  id: string;
  yes: number;
  maybe: number;
  no: number;
}

export interface PollCount {
  /** Anzahl abgegebener Stimmen (Personen) */
  voters: number;
  options: PollOptionCount[];
  /** Option(en) mit den meisten Ja-Stimmen (bei Gleichstand mehrere; Vielleicht entscheidet mit) */
  leaders: string[];
}

/** Stimmen auszählen; Stimmen für gelöschte Optionen werden ignoriert. */
export function countPollVotes(
  kind: PollKind,
  options: PollOption[],
  votes: PollChoices[],
): PollCount {
  const visible = pollVisibleOptions(kind, options);
  const map = new Map<string, PollOptionCount>(
    visible.map((o) => [o.id, { id: o.id, yes: 0, maybe: 0, no: 0 }]),
  );
  let voters = 0;
  for (const v of votes) {
    let counted = false;
    for (const [id, answer] of Object.entries(v)) {
      const c = map.get(id);
      if (!c) continue;
      c[answer] += 1;
      counted = true;
    }
    if (counted) voters += 1;
  }
  const list = [...map.values()];
  const score = (c: PollOptionCount) => c.yes * 1000 + c.maybe;
  const best = Math.max(0, ...list.map(score));
  const leaders = best > 0 ? list.filter((c) => score(c) === best).map((c) => c.id) : [];
  return { voters, options: list, leaders };
}

/** Termin lesbar machen (für Export und Server-Meldungen). */
export function pollOptionLabel(o: PollOption, locale = 'de-DE') {
  const parts: string[] = [];
  if (o.date) {
    const d = new Date(`${o.date}T${o.time || '00:00'}:00`);
    if (!isNaN(d.getTime())) {
      parts.push(
        d.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }),
      );
      if (o.time) parts.push(o.time);
    }
  }
  const text = o.text.trim();
  if (text) parts.push(parts.length ? `– ${text}` : text);
  return parts.join(' ');
}

/** Lesbare Fassung (Suche, Export, Druck) – ohne Stimmen. */
export function pollToPlainText(attrs: PollAttributes) {
  const lines: string[] = [];
  lines.push(attrs.question || 'Umfrage');
  if (attrs.description) lines.push(attrs.description);
  for (const o of pollVisibleOptions(attrs.kind, attrs.options)) {
    lines.push(`${attrs.kind === 'multiple' ? '☐' : '○'} ${pollOptionLabel(o)}`);
  }
  return lines.join('\n');
}
