import { describe, expect, it } from "vitest";
import dayjs from "dayjs";
import {
  cardColor,
  cellsForPlace,
  copyWeekCells,
  normalizeTime,
  placeRows,
  scheduleColumns,
  scheduleSetup,
  startOfIsoWeek,
  timeInSlot,
  titleColors,
  weekdayOfName,
} from "./schedule.utils";
import { isoWeekNumber } from "./components/schedule/schedule-week";
import { IBase, IBaseRow } from "./types/base.types";

const row = (id: string, cells: Record<string, any>): IBaseRow => ({
  id,
  cells,
  position: "a0",
  createdAt: "",
  updatedAt: "",
  creatorId: null,
  lastUpdatedById: null,
});

const base: IBase = {
  id: "b",
  slugId: "s",
  title: null,
  icon: null,
  spaceId: "x",
  views: [],
  permissions: { canEdit: true },
  properties: [
    { id: "name", name: "Fach", type: "text", position: "a0", typeOptions: null, isPrimary: true },
    {
      id: "day",
      name: "Tag",
      type: "select",
      position: "a1",
      isPrimary: false,
      typeOptions: { options: ["Mo", "Di", "Mi"].map((n) => ({ id: n, name: n, color: "gray" })) },
    },
    {
      id: "slot",
      name: "Stunde",
      type: "select",
      position: "a2",
      isPrimary: false,
      typeOptions: { options: ["1", "2"].map((n) => ({ id: "s" + n, name: n + ".", color: "gray" })) },
    },
    { id: "date", name: "Datum", type: "date", position: "a3", typeOptions: null, isPrimary: false },
  ],
};

describe("Wochenplan", () => {
  it("erkennt Wochentage in Optionsnamen", () => {
    expect(weekdayOfName("Mo")).toBe(1);
    expect(weekdayOfName("Donnerstag")).toBe(4);
    expect(weekdayOfName("sun")).toBe(7);
    expect(weekdayOfName("Mo.")).toBe(1);
    expect(weekdayOfName("Pause")).toBeNull();
  });

  it("erkennt die aktuelle Stunde, auch über Mitternacht", () => {
    expect(timeInSlot("08:10", { start: "08:00", end: "08:45" })).toBe(true);
    expect(timeInSlot("08:45", { start: "08:00", end: "08:45" })).toBe(false);
    expect(timeInSlot("23:00", { start: "22:00", end: "06:00" })).toBe(true);
    expect(timeInSlot("05:59", { start: "22:00", end: "06:00" })).toBe(true);
    expect(timeInSlot("12:00", { start: "22:00", end: "06:00" })).toBe(false);
  });

  it("verteilt Einträge im Stundenplan (jede Woche gleich)", () => {
    const setup = scheduleSetup(base, { scheduleMode: "weekly", dayPropertyId: "day", slotPropertyId: "slot" });
    expect(setup.ready).toBe(true);
    const cols = scheduleColumns(setup, {}, startOfIsoWeek(dayjs()), "de");
    expect(cols.map((c) => c.label)).toEqual(["Mo", "Di", "Mi"]);
    const { cells, unplaced } = placeRows(
      setup,
      [row("a", { name: "Mathe", day: "Mo", slot: "s1" }), row("b", { name: "Deutsch", day: "Di" }), row("c", { name: "Bio", day: "Mi", slot: "s2" })],
      cols,
    );
    expect(cells.get("Mo|s1")?.map((r) => r.id)).toEqual(["a"]);
    expect(cells.get("Mi|s2")?.map((r) => r.id)).toEqual(["c"]);
    expect(unplaced).toBe(1);
    expect(cellsForPlace(setup, cols[1], "s2")).toEqual({ slot: "s2", day: "Di" });
  });

  it("zeigt im Dienstplan nur die gewählte Woche und behält Uhrzeiten beim Verschieben", () => {
    const setup = scheduleSetup(base, { scheduleMode: "dated", datePropertyId: "date", slotPropertyId: "slot" });
    const week = dayjs("2026-12-07");
    const cols = scheduleColumns(setup, { showWeekend: true }, week, "de");
    expect(cols).toHaveLength(7);
    expect(cols[0].date).toBe("2026-12-07");
    const { cells, unplaced } = placeRows(
      setup,
      [row("a", { name: "Anna", date: { start: "2026-12-08" }, slot: "s1" }), row("b", { name: "Ben", date: { start: "2026-12-15" }, slot: "s1" })],
      cols,
    );
    expect(cells.get("2026-12-08|s1")?.length).toBe(1);
    expect(unplaced).toBe(0);
    expect(cellsForPlace(setup, cols[2], "s2", { start: "2026-12-08T14:00", end: "2026-12-08T22:00" })).toEqual({
      slot: "s2",
      date: { start: "2026-12-09T14:00", end: "2026-12-09T22:00" },
    });
  });

  it("übernimmt die Vorwoche ohne Doppelte", () => {
    const setup = scheduleSetup(base, { scheduleMode: "dated", datePropertyId: "date", slotPropertyId: "slot" });
    const rows = [
      row("a", { name: "Anna", date: { start: "2026-11-30" }, slot: "s1" }),
      row("b", { name: "Ben", date: { start: "2026-12-01T14:00" }, slot: "s2" }),
      row("c", { name: "Anna", date: { start: "2026-12-07" }, slot: "s1" }), // schon da
    ];
    const out = copyWeekCells(setup, base, rows, dayjs("2026-12-07"));
    expect(out).toEqual([{ name: "Ben", date: { start: "2026-12-08T14:00" }, slot: "s2" }]);
  });

  it("färbt gleiche Titel gleich und verschiedene verschieden", () => {
    const setup = scheduleSetup(base, { scheduleMode: "weekly", dayPropertyId: "day", slotPropertyId: "slot" });
    const rows = ["Mathe", "Deutsch", "Englisch", "Mathe"].map((n, i) => row(String(i), { name: n }));
    const colors = titleColors(rows, "name");
    expect(colors.size).toBe(3);
    const a = cardColor(setup, rows[0], "Mathe", colors);
    expect(cardColor(setup, rows[3], " mathe ", colors)).toBe(a);
    expect(cardColor(setup, rows[1], "Deutsch", colors)).not.toBe(a);
    expect(cardColor(setup, rows[1], "Neu", colors)).toBe("gray");
  });

  it("vervollständigt Uhrzeiten", () => {
    expect(normalizeTime("8")).toBe("08:00");
    expect(normalizeTime("8:5")).toBe("08:05");
    expect(normalizeTime("1435")).toBe("14:35");
    expect(normalizeTime("9.55")).toBe("09:55");
    expect(normalizeTime("25:00")).toBe("25:00");
    expect(normalizeTime("")).toBe("");
  });

  it("berechnet die Kalenderwoche", () => {
    expect(isoWeekNumber(dayjs("2026-12-07"))).toBe(50);
    expect(isoWeekNumber(dayjs("2027-01-01"))).toBe(53);
    expect(isoWeekNumber(dayjs("2026-01-01"))).toBe(1);
  });
});
