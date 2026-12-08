// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sitzplan & Anwesenheit ("seating"): Hilfsfunktionen, die Editor, Web-App,
 * Client-App und Server gemeinsam nutzen.
 *
 * Im Dokument stehen nur Personen, Sitzplätze und Zufallsgruppen. Die
 * Anwesenheit liegt auf dem Server (Tabelle lt4_attendance) bzw. in der
 * Client-App lokal auf dem Gerät – nie im Seiteninhalt, damit Lesende keine
 * Fehlzeiten anderer sehen.
 */

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['present', 'absent', 'late', 'excused'];

export interface SeatingPerson {
  id: string;
  name: string;
  /** Verknüpftes Konto (für "Meine Anwesenheit"), sonst leer */
  userId?: string;
}

export interface SeatingSeat {
  /** Spalte (0 = links) */
  x: number;
  /** Reihe (0 = vorne, an der Tafel) */
  y: number;
  personId: string | null;
}

export interface SeatingGroup {
  name: string;
  personIds: string[];
}

export interface SeatingAttributes {
  seatingId: string | null;
  title: string;
  cols: number;
  rows: number;
  people: SeatingPerson[];
  seats: SeatingSeat[];
  groups: SeatingGroup[];
  /** Gruppenfarben im Sitzplan anzeigen */
  showGroups: boolean;
  /** Anwesenheit führen (Reiter Anwesenheit/Auswertung) */
  attendance: boolean;
  /** Lernende mit verknüpftem Konto sehen ihre eigene Anwesenheit */
  showOwn: boolean;
  /** Verspätet zählt in der Quote als anwesend */
  lateCountsPresent: boolean;
}

export interface AttendanceEntry {
  status: AttendanceStatus;
  note?: string;
}

/** Ein Eintrag aus der Auswertung (ein Tag, eine Person). */
export interface AttendanceRecord {
  date: string;
  personId: string;
  status: AttendanceStatus;
  note?: string;
}

export interface AttendanceSummaryRow {
  personId: string;
  present: number;
  absent: number;
  late: number;
  excused: number;
  /** Tage mit Eintrag */
  marked: number;
  /** Anwesenheitsquote 0..1 oder null ohne Einträge */
  rate: number | null;
}

export const SEATING_MAX_COLS = 12;
export const SEATING_MAX_ROWS = 10;
export const SEATING_MAX_PEOPLE = 120;
export const SEATING_MAX_NAME = 80;
export const ATTENDANCE_MAX_NOTE = 200;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isAttendanceDate(v: unknown): v is string {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function isAttendanceStatus(v: unknown): v is AttendanceStatus {
  return typeof v === 'string' && (ATTENDANCE_STATUSES as string[]).includes(v);
}

export function createSeatingShortId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 8; i += 1) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export function createSeatingId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export const cleanSeatingId = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) : '';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
};

const parseJson = (v: unknown) => {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

export function normalizeSeatingPeople(value: unknown): SeatingPerson[] {
  const arr = parseJson(value);
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: SeatingPerson[] = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const id = cleanSeatingId((raw as any).id);
    if (!id || seen.has(id)) continue;
    const name = String((raw as any).name ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, SEATING_MAX_NAME);
    if (!name) continue;
    seen.add(id);
    const p: SeatingPerson = { id, name };
    const userId = (raw as any).userId;
    if (typeof userId === 'string' && UUID_RE.test(userId)) p.userId = userId;
    out.push(p);
    if (out.length >= SEATING_MAX_PEOPLE) break;
  }
  return out;
}

export function normalizeSeatingSeats(
  value: unknown,
  cols: number,
  rows: number,
  people?: SeatingPerson[],
): SeatingSeat[] {
  const arr = parseJson(value);
  if (!Array.isArray(arr)) return [];
  const ids = people ? new Set(people.map((p) => p.id)) : null;
  const cells = new Set<string>();
  const used = new Set<string>();
  const out: SeatingSeat[] = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const x = Math.round(Number((raw as any).x));
    const y = Math.round(Number((raw as any).y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
    const key = `${x}:${y}`;
    if (cells.has(key)) continue;
    cells.add(key);
    let personId = cleanSeatingId((raw as any).personId) || null;
    if (personId && ((ids && !ids.has(personId)) || used.has(personId))) personId = null;
    if (personId) used.add(personId);
    out.push({ x, y, personId });
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function normalizeSeatingGroups(value: unknown, people?: SeatingPerson[]): SeatingGroup[] {
  const arr = parseJson(value);
  if (!Array.isArray(arr)) return [];
  const ids = people ? new Set(people.map((p) => p.id)) : null;
  const used = new Set<string>();
  const out: SeatingGroup[] = [];
  for (const raw of arr.slice(0, SEATING_MAX_PEOPLE)) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String((raw as any).name ?? '').trim().slice(0, 60) || `Gruppe ${out.length + 1}`;
    const list = Array.isArray((raw as any).personIds) ? (raw as any).personIds : [];
    const personIds: string[] = [];
    for (const pid of list) {
      const id = cleanSeatingId(pid);
      if (!id || used.has(id) || (ids && !ids.has(id))) continue;
      used.add(id);
      personIds.push(id);
    }
    out.push({ name, personIds });
  }
  return out;
}

const bool = (v: unknown, def: boolean) =>
  v === undefined || v === null || v === '' ? def : v === true || v === 'true';

export function normalizeSeatingAttrs(attrs: any): SeatingAttributes {
  const a = attrs || {};
  const cols = clampInt(a.cols, 1, SEATING_MAX_COLS, 8);
  const rows = clampInt(a.rows, 1, SEATING_MAX_ROWS, 5);
  const people = normalizeSeatingPeople(a.people);
  return {
    seatingId: cleanSeatingId(a.seatingId) || null,
    title: typeof a.title === 'string' ? a.title.slice(0, 200) : '',
    cols,
    rows,
    people,
    seats: normalizeSeatingSeats(a.seats, cols, rows, people),
    groups: normalizeSeatingGroups(a.groups, people),
    showGroups: bool(a.showGroups, false),
    attendance: bool(a.attendance, true),
    showOwn: bool(a.showOwn, false),
    lateCountsPresent: bool(a.lateCountsPresent, true),
  };
}

/** Klassisches Klassenzimmer: Zweiertische mit Gang dazwischen. */
export function defaultSeatingSeats(cols: number, rows: number): SeatingSeat[] {
  const seats: SeatingSeat[] = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      // bei 6+ Spalten jede dritte Spalte als Gang frei lassen
      if (cols >= 6 && x % 3 === 2) continue;
      seats.push({ x, y, personId: null });
    }
  }
  return seats;
}

/** Namen (eine Zeile pro Person) in Personen umwandeln; vorhandene behalten ihre ID. */
export function peopleFromLines(text: string, existing: SeatingPerson[] = []): SeatingPerson[] {
  const byName = new Map<string, SeatingPerson[]>();
  for (const p of existing) {
    const k = p.name.toLowerCase();
    byName.set(k, [...(byName.get(k) ?? []), p]);
  }
  const out: SeatingPerson[] = [];
  const used = new Set<string>();
  for (const line of String(text || '').split(/\r?\n/)) {
    const name = line.replace(/\s+/g, ' ').trim().slice(0, SEATING_MAX_NAME);
    if (!name) continue;
    const match = (byName.get(name.toLowerCase()) ?? []).find((p) => !used.has(p.id));
    const person = match ? { ...match, name } : { id: createSeatingShortId(), name };
    used.add(person.id);
    out.push(person);
    if (out.length >= SEATING_MAX_PEOPLE) break;
  }
  return out;
}

export function sortPeopleByName(people: SeatingPerson[], locale = 'de-DE') {
  return [...people].sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: 'base' }));
}

/** Zufallszahlen 0..1; im Test austauschbar. */
export type RandomFn = () => number;

export function shuffle<T>(list: T[], random: RandomFn = Math.random): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Personen auf die Sitzplätze verteilen (vorne zuerst). Wer keinen Platz
 * bekommt, bleibt ohne Platz.
 */
export function assignSeats(
  seats: SeatingSeat[],
  personIds: string[],
): SeatingSeat[] {
  const ordered = [...seats].sort((a, b) => a.y - b.y || a.x - b.x);
  return ordered.map((s, i) => ({ ...s, personId: personIds[i] ?? null }));
}

/** Zwei Plätze tauschen (oder Person auf freien Platz setzen). */
export function moveSeatPerson(
  seats: SeatingSeat[],
  from: { x: number; y: number },
  to: { x: number; y: number },
): SeatingSeat[] {
  const a = seats.find((s) => s.x === from.x && s.y === from.y);
  const b = seats.find((s) => s.x === to.x && s.y === to.y);
  if (!a || !b || a === b) return seats;
  return seats.map((s) => {
    if (s === a) return { ...s, personId: b.personId };
    if (s === b) return { ...s, personId: a.personId };
    return s;
  });
}

/** Person (z. B. aus "ohne Platz") auf einen Platz setzen; bisherige Person dort verliert den Platz. */
export function placePerson(
  seats: SeatingSeat[],
  personId: string,
  to: { x: number; y: number },
): SeatingSeat[] {
  return seats.map((s) => {
    if (s.x === to.x && s.y === to.y) return { ...s, personId };
    if (s.personId === personId) return { ...s, personId: null };
    return s;
  });
}

export type GroupingMode = 'size' | 'count';

/**
 * Zufallsgruppen bilden. mode "size": Gruppen mit (mindestens) value
 * Personen – Reste werden auf Gruppen verteilt statt eine Mini-Gruppe zu
 * bilden. mode "count": genau value Gruppen, möglichst gleich groß.
 */
export function makeRandomGroups(
  personIds: string[],
  mode: GroupingMode,
  value: number,
  random: RandomFn = Math.random,
  namePrefix = 'Gruppe',
): SeatingGroup[] {
  const ids = shuffle([...new Set(personIds)], random);
  if (!ids.length) return [];
  const v = Math.max(1, Math.floor(Number(value) || 1));
  let count: number;
  if (mode === 'count') {
    count = Math.min(v, ids.length);
  } else {
    count = Math.max(1, Math.floor(ids.length / v));
  }
  const groups: SeatingGroup[] = Array.from({ length: count }, (_, i) => ({
    name: `${namePrefix} ${i + 1}`,
    personIds: [],
  }));
  ids.forEach((id, i) => groups[i % count].personIds.push(id));
  return groups;
}

/** Zufällige Person ziehen, auf Wunsch ohne die schon Gezogenen. */
export function pickRandomPerson(
  personIds: string[],
  exclude: string[] = [],
  random: RandomFn = Math.random,
): string | null {
  const ex = new Set(exclude);
  const pool = personIds.filter((id) => !ex.has(id));
  if (!pool.length) return null;
  return pool[Math.floor(random() * pool.length)] ?? null;
}

/** Auswertung pro Person. */
export function summarizeAttendance(
  people: SeatingPerson[],
  records: AttendanceRecord[],
  opts: { lateCountsPresent?: boolean; from?: string; to?: string } = {},
): AttendanceSummaryRow[] {
  const late = opts.lateCountsPresent !== false;
  const rows = new Map<string, AttendanceSummaryRow>();
  for (const p of people) {
    rows.set(p.id, {
      personId: p.id,
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      marked: 0,
      rate: null,
    });
  }
  for (const r of records) {
    if (opts.from && r.date < opts.from) continue;
    if (opts.to && r.date > opts.to) continue;
    const row = rows.get(r.personId);
    if (!row || !isAttendanceStatus(r.status)) continue;
    row[r.status] += 1;
    row.marked += 1;
  }
  for (const row of rows.values()) {
    if (!row.marked) continue;
    const ok = row.present + (late ? row.late : 0);
    row.rate = ok / row.marked;
  }
  return [...rows.values()];
}

/** Alle Tage mit mindestens einem Eintrag, aufsteigend. */
export function attendanceDates(records: AttendanceRecord[]): string[] {
  return [...new Set(records.map((r) => r.date))].sort();
}

/** Lokales Datum (YYYY-MM-DD), nicht UTC. */
export function localDateString(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const ATTENDANCE_LABELS_DE: Record<AttendanceStatus, string> = {
  present: 'anwesend',
  absent: 'fehlt',
  late: 'verspätet',
  excused: 'entschuldigt',
};

export const ATTENDANCE_SHORT_DE: Record<AttendanceStatus, string> = {
  present: 'A',
  absent: 'F',
  late: 'V',
  excused: 'E',
};

/** CSV (Semikolon, für Excel/LibreOffice in Deutschland) der Auswertung. */
export function attendanceCsv(
  people: SeatingPerson[],
  records: AttendanceRecord[],
  opts: { lateCountsPresent?: boolean; from?: string; to?: string } = {},
): string {
  const inRange = records.filter(
    (r) => (!opts.from || r.date >= opts.from) && (!opts.to || r.date <= opts.to),
  );
  const dates = attendanceDates(inRange);
  const byKey = new Map(inRange.map((r) => [`${r.personId}|${r.date}`, r]));
  const summary = new Map(summarizeAttendance(people, inRange, opts).map((r) => [r.personId, r]));
  const esc = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const head = ['Name', ...dates, 'anwesend', 'fehlt', 'verspätet', 'entschuldigt', 'Quote'];
  const lines = [head.map(esc).join(';')];
  for (const p of people) {
    const s = summary.get(p.id)!;
    const cells = dates.map((d) => {
      const r = byKey.get(`${p.id}|${d}`);
      return r ? ATTENDANCE_SHORT_DE[r.status] : '';
    });
    lines.push(
      [
        p.name,
        ...cells,
        String(s.present),
        String(s.absent),
        String(s.late),
        String(s.excused),
        s.rate === null ? '' : `${Math.round(s.rate * 100)} %`,
      ]
        .map(esc)
        .join(';'),
    );
  }
  return lines.join('\n');
}

/** Sitzplan als Raster (Reihe 0 = vorne an der Tafel). */
export function seatingGrid(attrs: SeatingAttributes): (SeatingSeat | null)[][] {
  const grid: (SeatingSeat | null)[][] = Array.from({ length: attrs.rows }, () =>
    Array.from({ length: attrs.cols }, () => null),
  );
  for (const s of attrs.seats) grid[s.y][s.x] = s;
  return grid;
}

export function seatingPersonName(attrs: SeatingAttributes, personId: string | null) {
  if (!personId) return '';
  return attrs.people.find((p) => p.id === personId)?.name ?? '';
}

export function seatingToPlainText(attrs: SeatingAttributes): string {
  const lines = [attrs.title || 'Sitzplan', '(Tafel)'];
  for (const row of seatingGrid(attrs)) {
    const cells = row
      .map((s) => (s ? seatingPersonName(attrs, s.personId) || '–' : ''))
      .filter((c, i, arr) => c || arr.slice(i).some(Boolean));
    if (cells.some(Boolean)) lines.push(cells.join(' | '));
  }
  if (attrs.groups.length) {
    for (const g of attrs.groups) {
      lines.push(
        `${g.name}: ${g.personIds.map((id) => seatingPersonName(attrs, id)).filter(Boolean).join(', ')}`,
      );
    }
  }
  return lines.join('\n');
}
