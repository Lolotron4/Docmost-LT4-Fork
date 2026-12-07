// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Hilfsfunktionen der Wochenplan-Ansicht (Stundenplan / Dienstplan).
import dayjs from "dayjs";
import {
  CellValue,
  IBase,
  IBaseProperty,
  IBaseRow,
  ISelectOption,
  IViewConfig,
  ISlotTime,
} from "./types/base.types";
import { dateValueOf, optionsOf } from "./base.utils";

export type ScheduleMode = "weekly" | "dated";

/** Wochentage 1 (Mo) bis 7 (So), wie dayjs .day() mit So = 7. */
const WEEKDAY_NAMES: Record<number, string[]> = {
  1: ["mo", "montag", "mon", "monday"],
  2: ["di", "dienstag", "tue", "tues", "tuesday"],
  3: ["mi", "mittwoch", "wed", "wednesday"],
  4: ["do", "donnerstag", "thu", "thur", "thurs", "thursday"],
  5: ["fr", "freitag", "fri", "friday"],
  6: ["sa", "samstag", "sonnabend", "sat", "saturday"],
  7: ["so", "sonntag", "sun", "sunday"],
};

/** Wochentag aus einem Optionsnamen wie "Mo", "Montag" oder "Monday" (sonst null). */
export function weekdayOfName(name: string): number | null {
  const n = name.trim().toLowerCase().replace(/[.:]/g, "");
  for (const [day, names] of Object.entries(WEEKDAY_NAMES)) {
    if (names.includes(n)) return Number(day);
  }
  return null;
}

/** 1 = Montag … 7 = Sonntag */
export function isoWeekday(d: dayjs.Dayjs): number {
  return ((d.day() + 6) % 7) + 1;
}

export function startOfIsoWeek(d: dayjs.Dayjs): dayjs.Dayjs {
  return d.startOf("day").subtract(isoWeekday(d) - 1, "day");
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export function isTime(v: unknown): v is string {
  return typeof v === "string" && TIME.test(v);
}

/** "8", "8:5", "0805", "8.05" -> "08:00" / "08:05" / …; Ungültiges bleibt unverändert. */
export function normalizeTime(v: string): string {
  const raw = v.trim();
  if (!raw) return "";
  let h: number, m: number;
  const sep = raw.match(/^(\d{1,2})[:.,h ](\d{1,2})$/);
  if (sep) [h, m] = [Number(sep[1]), Number(sep[2])];
  else if (/^\d{1,2}$/.test(raw)) [h, m] = [Number(raw), 0];
  else if (/^\d{3,4}$/.test(raw)) [h, m] = [Number(raw.slice(0, -2)), Number(raw.slice(-2))];
  else return raw;
  if (h > 23 || m > 59) return raw;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "08:00–08:45" oder "" */
export function formatSlotTime(t: ISlotTime | undefined): string {
  if (!t || !isTime(t.start)) return "";
  return isTime(t.end) ? `${t.start}–${t.end}` : t.start;
}

/** Liegt die Uhrzeit (HH:mm) im Zeitraum? Berücksichtigt Schichten über Mitternacht. */
export function timeInSlot(now: string, t: ISlotTime | undefined): boolean {
  if (!t || !isTime(t.start) || !isTime(t.end)) return false;
  if (t.start <= t.end) return now >= t.start && now < t.end;
  return now >= t.start || now < t.end; // z. B. Nachtschicht 22:00–06:00
}

export interface ScheduleSetup {
  mode: ScheduleMode;
  dayProp?: IBaseProperty;
  dateProp?: IBaseProperty;
  slotProp?: IBaseProperty;
  colorProp?: IBaseProperty;
  ready: boolean;
}

export function scheduleSetup(base: IBase, config: IViewConfig): ScheduleSetup {
  const mode: ScheduleMode = config.scheduleMode === "dated" ? "dated" : "weekly";
  const find = (id: string | undefined, type: string) =>
    base.properties.find((p) => p.id === id && p.type === type);
  const dayProp = find(config.dayPropertyId, "select");
  const dateProp = find(config.datePropertyId, "date");
  const slotProp = find(config.slotPropertyId, "select");
  const colorProp = find(config.colorPropertyId, "select");
  const ready = !!slotProp && (mode === "weekly" ? !!dayProp : !!dateProp) && dayProp?.id !== slotProp?.id;
  return { mode, dayProp, dateProp, slotProp, colorProp, ready };
}

/** Spalten des Rasters: Optionen der Tag-Spalte oder Tage der gezeigten Woche. */
export interface ScheduleColumn {
  key: string;
  label: string;
  sub?: string;
  /** Wert für neue Einträge in dieser Spalte */
  dayOptionId?: string;
  date?: string;
  weekday: number | null;
}

export function scheduleColumns(
  setup: ScheduleSetup,
  config: IViewConfig,
  weekStart: dayjs.Dayjs,
  locale: string,
): ScheduleColumn[] {
  if (setup.mode === "weekly") {
    return optionsOf(setup.dayProp!).map((o) => ({
      key: o.id,
      label: o.name,
      dayOptionId: o.id,
      weekday: weekdayOfName(o.name),
    }));
  }
  const count = config.showWeekend ? 7 : 5;
  return Array.from({ length: count }, (_, i) => {
    const d = weekStart.add(i, "day");
    return {
      key: d.format("YYYY-MM-DD"),
      label: d.toDate().toLocaleDateString(locale, { weekday: "short" }),
      sub: d.toDate().toLocaleDateString(locale, { day: "2-digit", month: "2-digit" }),
      date: d.format("YYYY-MM-DD"),
      weekday: i + 1,
    };
  });
}

/** Spaltenschlüssel eines Eintrags (Option-ID bzw. Datum) oder null. */
export function columnKeyOf(setup: ScheduleSetup, row: IBaseRow): string | null {
  if (setup.mode === "weekly") {
    const v = row.cells[setup.dayProp!.id];
    return typeof v === "string" && v ? v : null;
  }
  return dateValueOf(row.cells[setup.dateProp!.id])?.start.slice(0, 10) ?? null;
}

export function slotKeyOf(setup: ScheduleSetup, row: IBaseRow): string | null {
  const v = row.cells[setup.slotProp!.id];
  return typeof v === "string" && v ? v : null;
}

/** Einträge nach "Spalte|Zeile" gruppiert; zählt Einträge, die nicht ins Raster passen. */
export function placeRows(
  setup: ScheduleSetup,
  rows: IBaseRow[],
  columns: ScheduleColumn[],
): { cells: Map<string, IBaseRow[]>; unplaced: number } {
  const colKeys = new Set(columns.map((c) => c.key));
  const slotKeys = new Set(optionsOf(setup.slotProp!).map((o) => o.id));
  const cells = new Map<string, IBaseRow[]>();
  let unplaced = 0;
  for (const row of rows) {
    const col = columnKeyOf(setup, row);
    const slot = slotKeyOf(setup, row);
    if (!col || !slot || !slotKeys.has(slot)) {
      unplaced++;
      continue;
    }
    // Einträge anderer Wochen (Dienstplan) zählen nicht als "ohne Platz".
    if (!colKeys.has(col)) {
      if (setup.mode === "weekly") unplaced++;
      continue;
    }
    const key = `${col}|${slot}`;
    cells.set(key, [...(cells.get(key) ?? []), row]);
  }
  return { cells, unplaced };
}

/** Zellwerte für einen neuen oder verschobenen Eintrag an dieser Stelle. */
export function cellsForPlace(
  setup: ScheduleSetup,
  column: ScheduleColumn,
  slotId: string,
  old?: CellValue,
): Record<string, CellValue> {
  const out: Record<string, CellValue> = { [setup.slotProp!.id]: slotId };
  if (setup.mode === "weekly") {
    out[setup.dayProp!.id] = column.dayOptionId!;
  } else {
    // Uhrzeiten eines vorhandenen Datums bleiben erhalten, nur der Tag ändert sich.
    const prev = dateValueOf(old);
    const keep = (v?: string) => (v && v.length > 10 ? `${column.date}${v.slice(10)}` : column.date!);
    if (prev?.end && prev.end.slice(0, 10) === prev.start.slice(0, 10)) {
      out[setup.dateProp!.id] = { start: keep(prev.start), end: keep(prev.end) };
    } else {
      out[setup.dateProp!.id] = { start: keep(prev?.start) };
    }
  }
  return out;
}

/** Mehr Farben als bei Optionen, damit sich Fächer seltener eine Farbe teilen. */
const CARD_COLORS = ["red", "orange", "yellow", "lime", "green", "teal", "cyan", "blue", "indigo", "violet", "grape", "pink"];

/**
 * Farben für Titel: jeder verschiedene Titel (z. B. Fach) bekommt reihum eine eigene Farbe,
 * alphabetisch sortiert – bis 12 Fächer ohne doppelte Farben.
 */
export function titleColors(rows: IBaseRow[], primaryId: string | undefined): Map<string, string> {
  const titles = new Set<string>();
  if (primaryId) for (const r of rows) {
    const t = String(r.cells[primaryId] ?? "").trim().toLowerCase();
    if (t) titles.add(t);
  }
  const sorted = [...titles].sort((a, b) => a.localeCompare(b, "de"));
  return new Map(sorted.map((t, i) => [t, CARD_COLORS[i % CARD_COLORS.length]]));
}

/** Farbe einer Karte: Option der Farbspalte, sonst die Farbe des Titels. */
export function cardColor(setup: ScheduleSetup, row: IBaseRow, title: string, colors: Map<string, string>): string {
  if (setup.colorProp) {
    const v = row.cells[setup.colorProp.id];
    const o = optionsOf(setup.colorProp).find((x) => x.id === v);
    return o?.color ?? "gray";
  }
  return colors.get(title.trim().toLowerCase()) ?? "gray";
}

/**
 * Einträge der Vorwoche als neue Einträge für die gezeigte Woche (Dienstplan).
 * Gibt die Zellen der neuen Einträge zurück; vorhandene gleiche Einträge werden übersprungen.
 */
export function copyWeekCells(
  setup: ScheduleSetup,
  base: IBase,
  rows: IBaseRow[],
  weekStart: dayjs.Dayjs,
): Record<string, CellValue>[] {
  if (setup.mode !== "dated" || !setup.dateProp) return [];
  const dateId = setup.dateProp.id;
  const from = weekStart.subtract(7, "day").format("YYYY-MM-DD");
  const to = weekStart.format("YYYY-MM-DD");
  const copyable = base.properties.filter((p) => p.type !== "formula");
  const sig = (cells: Record<string, CellValue>) =>
    JSON.stringify(copyable.map((p) => cells[p.id] ?? null));
  const existing = new Set(
    rows
      .filter((r) => {
        const d = dateValueOf(r.cells[dateId])?.start.slice(0, 10);
        return d && d >= to && d < weekStart.add(7, "day").format("YYYY-MM-DD");
      })
      .map((r) => sig(r.cells)),
  );
  const shift = (v?: string) => (v ? dayjs(v.slice(0, 10)).add(7, "day").format("YYYY-MM-DD") + v.slice(10) : v);
  const out: Record<string, CellValue>[] = [];
  for (const r of rows) {
    const d = dateValueOf(r.cells[dateId]);
    const day = d?.start.slice(0, 10);
    if (!d || !day || day < from || day >= to) continue;
    const cells: Record<string, CellValue> = {};
    for (const p of copyable) if (r.cells[p.id] !== undefined) cells[p.id] = r.cells[p.id];
    cells[dateId] = d.end ? { start: shift(d.start)!, end: shift(d.end) } : { start: shift(d.start)! };
    if (existing.has(sig(cells))) continue;
    existing.add(sig(cells));
    out.push(cells);
  }
  return out;
}

export const SLOT_PRESETS: Record<"school" | "shifts" | "hours", { names: string[]; times: ISlotTime[] }> = {
  school: {
    names: ["1.", "2.", "3.", "4.", "5.", "6.", "7.", "8."],
    times: [
      { start: "08:00", end: "08:45" },
      { start: "08:50", end: "09:35" },
      { start: "09:55", end: "10:40" },
      { start: "10:45", end: "11:30" },
      { start: "11:50", end: "12:35" },
      { start: "12:40", end: "13:25" },
      { start: "14:00", end: "14:45" },
      { start: "14:50", end: "15:35" },
    ],
  },
  shifts: {
    names: ["Früh", "Spät", "Nacht"],
    times: [
      { start: "06:00", end: "14:00" },
      { start: "14:00", end: "22:00" },
      { start: "22:00", end: "06:00" },
    ],
  },
  hours: {
    names: Array.from({ length: 12 }, (_, i) => `${String(8 + i).padStart(2, "0")}:00`),
    times: Array.from({ length: 12 }, (_, i) => ({
      start: `${String(8 + i).padStart(2, "0")}:00`,
      end: `${String(9 + i).padStart(2, "0")}:00`,
    })),
  },
};

export const WEEKDAY_OPTION_NAMES = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Optionen + Zeiten für eine Zeilen-Vorlage (IDs erzeugt der Aufrufer). */
export function presetSlots(
  preset: keyof typeof SLOT_PRESETS,
  newId: () => string,
  colors: (i: number) => string = () => "gray",
): { options: ISelectOption[]; slotTimes: Record<string, ISlotTime> } {
  const p = SLOT_PRESETS[preset];
  const options = p.names.map((name, i) => ({ id: newId(), name, color: colors(i) }));
  const slotTimes: Record<string, ISlotTime> = {};
  options.forEach((o, i) => (slotTimes[o.id] = p.times[i]));
  return { options, slotTimes };
}
