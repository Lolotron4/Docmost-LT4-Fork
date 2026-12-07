// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Hilfsfunktionen der Zeitleisten-Ansicht (Projektplan / Gantt) der Datenbanken.
import {
  CellValue,
  IBase,
  IBaseProperty,
  IBaseRow,
  ISelectOption,
  ITimelineLink,
  IViewConfig,
  TimelineScale,
} from "./types/base.types";
import { dateValueOf, optionsOf } from "./base.utils";

const DAY_MS = 86_400_000;

/** Tag als Zahl (Tage seit 1970-01-01), mit Uhrzeit als Bruchteil. */
export function dayNum(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  let n = Date.UTC(y, m - 1, d) / DAY_MS;
  if (iso.length > 10) {
    const h = Number(iso.slice(11, 13));
    const min = Number(iso.slice(14, 16));
    n += (h * 60 + min) / 1440;
  }
  return n;
}

/** Tageszahl -> "YYYY-MM-DD" (Uhrzeit wird abgeschnitten). */
export function isoOfDay(n: number): string {
  return new Date(Math.floor(n) * DAY_MS).toISOString().slice(0, 10);
}

/** Wochentag 1 (Mo) … 7 (So) einer Tageszahl. 1970-01-01 war ein Donnerstag. */
export function weekdayOfDay(n: number): number {
  return ((((Math.floor(n) + 3) % 7) + 7) % 7) + 1;
}

/** Datum um ganze Tage verschieben, Uhrzeit bleibt. */
export function shiftIso(iso: string, days: number): string {
  return isoOfDay(dayNum(iso.slice(0, 10)) + days) + iso.slice(10);
}

/** Tag ersetzen, Uhrzeit bleibt. */
export function withDay(iso: string | undefined, day: number): string {
  return isoOfDay(day) + (iso && iso.length > 10 ? iso.slice(10) : "");
}

export interface TimelineSetup {
  ready: boolean;
  dateProp?: IBaseProperty;
  /** Optionale eigene Ende-Spalte (sonst Ende des Zeitraums der Datums-Spalte) */
  endProp?: IBaseProperty;
  groupProp?: IBaseProperty;
  colorProp?: IBaseProperty;
}

export function timelineSetup(base: Pick<IBase, "properties">, config: IViewConfig): TimelineSetup {
  const find = (id: string | undefined, types: string[]) =>
    id ? base.properties.find((p) => p.id === id && types.includes(p.type)) : undefined;
  const dateProp = find(config.datePropertyId, ["date"]);
  const endProp = find(config.endPropertyId, ["date"]);
  return {
    ready: !!dateProp,
    dateProp,
    endProp: endProp && endProp.id !== dateProp?.id ? endProp : undefined,
    groupProp: find(config.groupByPropertyId, ["select"]),
    colorProp: find(config.colorPropertyId, ["select"]),
  };
}

export interface TimelineBar {
  /** Beginn (Tageszahl, inklusive) */
  start: number;
  /** Ende (Tageszahl, exklusive). Bei Meilensteinen ohne Uhrzeit = start + 1. */
  end: number;
  milestone: boolean;
  /** Beginn/Ende als gespeicherter Text */
  startIso: string;
  endIso?: string;
}

/**
 * Balken eines Eintrags. Ohne Uhrzeit zählt das Ende als ganzer Tag
 * (1.–3. März = drei Tage). Ein Eintrag ohne Ende ist ein Meilenstein.
 */
export function barOf(setup: TimelineSetup, row: IBaseRow): TimelineBar | null {
  if (!setup.dateProp) return null;
  const v = dateValueOf(row.cells[setup.dateProp.id]);
  if (!v?.start) return null;
  const startIso = v.start;
  const endIso = setup.endProp ? dateValueOf(row.cells[setup.endProp.id])?.start : v.end;
  const start = dayNum(startIso);
  const timed = startIso.length > 10;
  if (!endIso) {
    return { start, end: timed ? start : Math.floor(start) + 1, milestone: true, startIso };
  }
  let end = dayNum(endIso);
  if (endIso.length <= 10) end += 1; // ganzer letzter Tag
  if (end <= start) {
    return { start, end: timed ? start : Math.floor(start) + 1, milestone: true, startIso };
  }
  return { start, end, milestone: false, startIso, endIso };
}

/** Zellen für "Eintrag um `days` Tage verschieben" (Beginn und Ende). */
export function moveCells(setup: TimelineSetup, row: IBaseRow, days: number): Record<string, CellValue> | null {
  if (!setup.dateProp || !days) return null;
  const v = dateValueOf(row.cells[setup.dateProp.id]);
  if (!v?.start) return null;
  const out: Record<string, CellValue> = {};
  if (setup.endProp) {
    out[setup.dateProp.id] = v.end ? { start: shiftIso(v.start, days), end: shiftIso(v.end, days) } : { start: shiftIso(v.start, days) };
    const e = dateValueOf(row.cells[setup.endProp.id]);
    if (e?.start) out[setup.endProp.id] = { start: shiftIso(e.start, days) };
  } else {
    out[setup.dateProp.id] = v.end ? { start: shiftIso(v.start, days), end: shiftIso(v.end, days) } : { start: shiftIso(v.start, days) };
  }
  return out;
}

/**
 * Zellen für "Beginn bzw. Ende auf Tag `day` ziehen". `day` ist bei "end" der letzte Tag
 * (inklusive). Beginn bleibt vor dem Ende; Uhrzeiten bleiben erhalten.
 */
export function resizeCells(
  setup: TimelineSetup,
  row: IBaseRow,
  edge: "start" | "end",
  day: number,
): Record<string, CellValue | null> | null {
  const bar = barOf(setup, row);
  if (!bar || !setup.dateProp) return null;
  const v = dateValueOf(row.cells[setup.dateProp.id])!;
  const endIso = bar.endIso ?? bar.startIso;
  const startDay = Math.floor(dayNum(bar.startIso));
  const endDay = Math.floor(dayNum(endIso));
  let nextStart = bar.startIso;
  let nextEnd = endIso;
  if (edge === "start") nextStart = withDay(bar.startIso, Math.min(day, endDay));
  else nextEnd = withDay(endIso, Math.max(day, startDay));
  // Mit Uhrzeit am selben Tag darf das Ende nicht vor dem Beginn liegen.
  if (nextEnd < nextStart) nextEnd = nextStart;
  const hasEnd = nextEnd !== nextStart;
  if (setup.endProp) {
    const out: Record<string, CellValue | null> = { [setup.dateProp.id]: { start: nextStart } };
    out[setup.endProp.id] = hasEnd ? { start: nextEnd } : null;
    return out;
  }
  return { [setup.dateProp.id]: hasEnd ? { start: nextStart, end: nextEnd } : { start: nextStart } };
}

/** Zellen für einen neu gezogenen Zeitraum (Tage inklusive). */
export function rangeCells(setup: TimelineSetup, from: number, to: number): Record<string, CellValue> {
  if (!setup.dateProp) return {};
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  if (setup.endProp) {
    return {
      [setup.dateProp.id]: { start: isoOfDay(a) },
      ...(b > a ? { [setup.endProp.id]: { start: isoOfDay(b) } } : {}),
    };
  }
  return { [setup.dateProp.id]: b > a ? { start: isoOfDay(a), end: isoOfDay(b) } : { start: isoOfDay(a) } };
}

// ---------------------------------------------------------------- Maßstab

export const TIMELINE_SCALES: TimelineScale[] = ["day", "week", "month", "year"];

/** Breite eines Tages in Pixeln je Maßstab. */
export const PX_PER_DAY: Record<TimelineScale, number> = {
  day: 36,
  week: 14,
  month: 4,
  year: 1.2,
};

export interface HeaderCell {
  key: string;
  label: string;
  /** Tageszahl des Beginns */
  start: number;
  days: number;
  /** z. B. Wochenende oder heute */
  weekend?: boolean;
}

function monthStart(n: number): { y: number; m: number } {
  const d = new Date(Math.floor(n) * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
}
const dayOfYm = (y: number, m: number) => Date.UTC(y, m, 1) / DAY_MS;

/** ISO-Kalenderwoche einer Tageszahl. */
export function isoWeekOfDay(n: number): number {
  const day = Math.floor(n);
  const thursday = day - weekdayOfDay(day) + 4;
  const y = new Date(thursday * DAY_MS).getUTCFullYear();
  const jan1 = Date.UTC(y, 0, 1) / DAY_MS;
  return Math.floor((thursday - jan1) / 7) + 1;
}

function months(from: number, to: number) {
  const out: { y: number; m: number; start: number; days: number }[] = [];
  let { y, m } = monthStart(from);
  while (dayOfYm(y, m) < to) {
    const s = dayOfYm(y, m);
    const ny = m === 11 ? y + 1 : y;
    const nm = (m + 1) % 12;
    const e = dayOfYm(ny, nm);
    const a = Math.max(s, from);
    const b = Math.min(e, to);
    if (b > a) out.push({ y, m, start: a, days: b - a });
    y = ny;
    m = nm;
  }
  return out;
}

/** Zwei Kopfzeilen (grob/fein) für den Bereich [from, to). */
export function headerRows(scale: TimelineScale, from: number, to: number, lang: string): { top: HeaderCell[]; bottom: HeaderCell[] } {
  const monthName = (y: number, m: number, style: "long" | "short") =>
    new Date(Date.UTC(y, m, 1)).toLocaleDateString(lang, { month: style, timeZone: "UTC" });
  const ms = months(from, to);
  const monthCells = (style: "long" | "short", withYear: boolean): HeaderCell[] =>
    ms.map((x) => ({
      key: `m${x.y}-${x.m}`,
      label: withYear ? `${monthName(x.y, x.m, style)} ${x.y}` : monthName(x.y, x.m, style),
      start: x.start,
      days: x.days,
    }));

  if (scale === "day") {
    const bottom: HeaderCell[] = [];
    for (let d = from; d < to; d++) {
      const wd = weekdayOfDay(d);
      bottom.push({ key: `d${d}`, label: String(new Date(d * DAY_MS).getUTCDate()), start: d, days: 1, weekend: wd >= 6 });
    }
    return { top: monthCells("long", true), bottom };
  }
  if (scale === "week") {
    const bottom: HeaderCell[] = [];
    let d = from;
    while (d < to) {
      const next = Math.min(to, d + (8 - weekdayOfDay(d)));
      bottom.push({ key: `w${d}`, label: next - d >= 4 ? `KW ${isoWeekOfDay(d)}` : "", start: d, days: next - d });
      d = next;
    }
    return { top: monthCells("long", true), bottom };
  }
  if (scale === "month") {
    const years = new Map<number, HeaderCell>();
    for (const x of ms) {
      const c = years.get(x.y);
      if (c) c.days += x.days;
      else years.set(x.y, { key: `y${x.y}`, label: String(x.y), start: x.start, days: x.days });
    }
    return { top: [...years.values()], bottom: monthCells("short", false) };
  }
  // Jahr: oben Jahre, unten Quartale
  const years = new Map<number, HeaderCell>();
  const quarters = new Map<string, HeaderCell>();
  for (const x of ms) {
    const yc = years.get(x.y);
    if (yc) yc.days += x.days;
    else years.set(x.y, { key: `y${x.y}`, label: String(x.y), start: x.start, days: x.days });
    const qk = `${x.y}-${Math.floor(x.m / 3)}`;
    const qc = quarters.get(qk);
    if (qc) qc.days += x.days;
    else quarters.set(qk, { key: `q${qk}`, label: `Q${Math.floor(x.m / 3) + 1}`, start: x.start, days: x.days });
  }
  return { top: [...years.values()], bottom: [...quarters.values()] };
}

/**
 * Sichtbarer Bereich: alle Balken und heute, mit Rand davor und danach.
 * Beginnt bei Wochen am Montag, sonst am Monatsersten.
 */
export function timelineRange(bars: (TimelineBar | null)[], today: number, scale: TimelineScale): { from: number; to: number } {
  let min = today;
  let max = today + 1;
  for (const b of bars) {
    if (!b) continue;
    min = Math.min(min, Math.floor(b.start));
    max = Math.max(max, Math.ceil(b.end));
  }
  const pad = { day: 14, week: 42, month: 120, year: 400 }[scale];
  let from = min - pad;
  let to = max + pad * 2;
  if (scale === "day" || scale === "week") {
    from -= weekdayOfDay(from) - 1;
  } else {
    const s = monthStart(from);
    from = scale === "year" ? dayOfYm(s.y, 0) : dayOfYm(s.y, s.m);
    const e = monthStart(to);
    to = scale === "year" ? dayOfYm(e.y + 1, 0) : dayOfYm(e.m === 11 ? e.y + 1 : e.y, (e.m + 1) % 12);
  }
  return { from, to };
}

// ---------------------------------------------------------------- Gruppen

export interface TimelineGroup {
  key: string;
  option: ISelectOption | null;
  rows: IBaseRow[];
}

/** Einträge nach einer Auswahl-Spalte gruppieren (Reihenfolge der Optionen, "ohne" am Ende). */
export function groupTimelineRows(rows: IBaseRow[], groupProp?: IBaseProperty): TimelineGroup[] {
  if (!groupProp) return [{ key: "all", option: null, rows }];
  const options = optionsOf(groupProp);
  const groups: TimelineGroup[] = options.map((o) => ({ key: o.id, option: o, rows: [] }));
  const none: TimelineGroup = { key: "none", option: null, rows: [] };
  const byId = new Map(groups.map((g) => [g.key, g]));
  for (const r of rows) {
    const v = r.cells[groupProp.id];
    (typeof v === "string" && byId.get(v) ? byId.get(v)! : none).rows.push(r);
  }
  return [...groups, none].filter((g) => g.rows.length > 0 || g.option);
}

// ---------------------------------------------------------------- Abhängigkeiten

/** Nur gültige Abhängigkeiten: vorhandene Einträge, keine Selbstbezüge, keine Doppelten. */
export function cleanLinks(links: ITimelineLink[] | undefined, rowIds: Set<string>): ITimelineLink[] {
  const seen = new Set<string>();
  const out: ITimelineLink[] = [];
  for (const l of links ?? []) {
    if (!l || l.from === l.to || !rowIds.has(l.from) || !rowIds.has(l.to)) continue;
    const k = `${l.from}>${l.to}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ from: l.from, to: l.to });
  }
  return out;
}

/** Würde die neue Abhängigkeit from -> to einen Kreis bilden? */
export function createsCycle(links: ITimelineLink[], from: string, to: string): boolean {
  if (from === to) return true;
  const next = new Map<string, string[]>();
  for (const l of links) next.set(l.from, [...(next.get(l.from) ?? []), l.to]);
  const stack = [to];
  const seen = new Set<string>();
  while (stack.length) {
    const id = stack.pop()!;
    if (id === from) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  return false;
}

/**
 * Wie weit der Nachfolger zu früh beginnt (in Tagen, > 0 = Konflikt).
 * Meilensteine sind Zeitpunkte: ein Meilenstein am letzten Tag des Vorgängers ist in Ordnung,
 * ebenso ein Nachfolger, der am Tag eines Meilensteins beginnt.
 */
export function overlapDays(pred: TimelineBar, succ: TimelineBar): number {
  const predEnd = pred.milestone ? pred.start : pred.end;
  const succStart = succ.milestone ? succ.end : succ.start;
  return predEnd - succStart;
}

/** Nachfolger beginnt, bevor der Vorgänger fertig ist. */
export function isConflict(pred: TimelineBar | null, succ: TimelineBar | null): boolean {
  return !!pred && !!succ && overlapDays(pred, succ) > 1e-9;
}

/**
 * Nachfolger, die nach dem Verschieben zu früh beginnen, um ganze Tage nach hinten schieben
 * (auch deren Nachfolger). Gibt pro Eintrag die Verschiebung in Tagen zurück.
 * `bars` enthält schon die neue Lage der verschobenen Einträge.
 */
export function cascadeShifts(
  links: ITimelineLink[],
  bars: Map<string, TimelineBar | null>,
  changedIds: string[],
): Map<string, number> {
  const shifts = new Map<string, number>();
  const current = new Map(bars);
  const queue = [...changedIds];
  let guard = 0;
  while (queue.length && guard++ < 2000) {
    const id = queue.shift()!;
    const pred = current.get(id);
    if (!pred) continue;
    for (const l of links) {
      if (l.from !== id) continue;
      const succ = current.get(l.to);
      if (!succ || !isConflict(pred, succ)) continue;
      const delta = Math.ceil(overlapDays(pred, succ) - 1e-9);
      if (delta <= 0) continue;
      shifts.set(l.to, (shifts.get(l.to) ?? 0) + delta);
      current.set(l.to, { ...succ, start: succ.start + delta, end: succ.end + delta });
      queue.push(l.to);
    }
  }
  return shifts;
}
