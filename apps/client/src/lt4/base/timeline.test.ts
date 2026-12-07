import { describe, expect, it } from "vitest";
import {
  barOf,
  cascadeShifts,
  cleanLinks,
  createsCycle,
  dayNum,
  groupTimelineRows,
  headerRows,
  isConflict,
  isoOfDay,
  isoWeekOfDay,
  moveCells,
  rangeCells,
  resizeCells,
  timelineRange,
  timelineSetup,
  weekdayOfDay,
} from "./timeline.utils";
import { linkPath } from "./components/timeline/timeline-view";
import { IBase, IBaseRow } from "./types/base.types";

const row = (id: string, cells: Record<string, any>): IBaseRow => ({
  id,
  cells,
  position: id,
  createdAt: "",
  updatedAt: "",
  creatorId: null,
  lastUpdatedById: null,
});

const base: Pick<IBase, "properties"> = {
  properties: [
    { id: "name", name: "Name", type: "text", position: "a", typeOptions: null, isPrimary: true },
    { id: "d", name: "Zeitraum", type: "date", position: "b", typeOptions: null, isPrimary: false },
    { id: "e", name: "Ende", type: "date", position: "c", typeOptions: null, isPrimary: false },
    {
      id: "s",
      name: "Status",
      type: "select",
      position: "d",
      typeOptions: {
        options: [
          { id: "o1", name: "Geplant", color: "gray" },
          { id: "o2", name: "Fertig", color: "green" },
        ],
      },
      isPrimary: false,
    },
  ],
};

const setup = timelineSetup(base, { datePropertyId: "d" });
const setupEnd = timelineSetup(base, { datePropertyId: "d", endPropertyId: "e" });

describe("Zeitleiste: Tage", () => {
  it("rechnet Tage hin und zurück, Wochentage stimmen", () => {
    expect(isoOfDay(dayNum("2026-12-07"))).toBe("2026-12-07");
    expect(weekdayOfDay(dayNum("2026-12-07"))).toBe(1); // Montag
    expect(weekdayOfDay(dayNum("2026-12-13"))).toBe(7);
    expect(dayNum("2026-12-07T12:00") - dayNum("2026-12-07")).toBeCloseTo(0.5);
    expect(isoWeekOfDay(dayNum("2026-12-07"))).toBe(50);
    expect(isoWeekOfDay(dayNum("2027-01-01"))).toBe(53);
  });
});

describe("Zeitleiste: Balken", () => {
  it("Zeitraum ohne Uhrzeit zählt den letzten Tag mit", () => {
    const b = barOf(setup, row("a", { d: { start: "2026-12-01", end: "2026-12-03" } }))!;
    expect(b.milestone).toBe(false);
    expect(b.end - b.start).toBe(3);
  });
  it("einzelnes Datum ist ein Meilenstein", () => {
    const b = barOf(setup, row("a", { d: { start: "2026-12-01" } }))!;
    expect(b.milestone).toBe(true);
  });
  it("eigene Ende-Spalte", () => {
    const b = barOf(setupEnd, row("a", { d: { start: "2026-12-01" }, e: { start: "2026-12-10" } }))!;
    expect(b.end - b.start).toBe(10);
  });
  it("ohne Datum kein Balken, ohne Einrichtung nicht bereit", () => {
    expect(barOf(setup, row("a", {}))).toBeNull();
    expect(timelineSetup(base, {}).ready).toBe(false);
  });
});

describe("Zeitleiste: Ändern", () => {
  it("verschiebt Beginn und Ende, Uhrzeit bleibt", () => {
    const r = row("a", { d: { start: "2026-12-30T09:00", end: "2027-01-02T10:30" } });
    expect(moveCells(setup, r, 3)).toEqual({ d: { start: "2027-01-02T09:00", end: "2027-01-05T10:30" } });
  });
  it("verschiebt auch die eigene Ende-Spalte", () => {
    const r = row("a", { d: { start: "2026-12-01" }, e: { start: "2026-12-05" } });
    expect(moveCells(setupEnd, r, -1)).toEqual({ d: { start: "2026-11-30" }, e: { start: "2026-12-04" } });
  });
  it("Ende ziehen verlängert, Beginn bleibt vor dem Ende", () => {
    const r = row("a", { d: { start: "2026-12-01", end: "2026-12-03" } });
    expect(resizeCells(setup, r, "end", dayNum("2026-12-08"))).toEqual({ d: { start: "2026-12-01", end: "2026-12-08" } });
    expect(resizeCells(setup, r, "start", dayNum("2026-12-09"))).toEqual({ d: { start: "2026-12-03" } });
  });
  it("Ende auf den Beginn ziehen macht einen Meilenstein (eigene Ende-Spalte wird geleert)", () => {
    const r = row("a", { d: { start: "2026-12-01" }, e: { start: "2026-12-05" } });
    expect(resizeCells(setupEnd, r, "end", dayNum("2026-11-20"))).toEqual({ d: { start: "2026-12-01" }, e: null });
  });
  it("neuer Zeitraum aus gezogenen Tagen", () => {
    expect(rangeCells(setup, dayNum("2026-12-05"), dayNum("2026-12-02"))).toEqual({ d: { start: "2026-12-02", end: "2026-12-05" } });
    expect(rangeCells(setup, dayNum("2026-12-05"), dayNum("2026-12-05"))).toEqual({ d: { start: "2026-12-05" } });
    expect(rangeCells(setupEnd, dayNum("2026-12-01"), dayNum("2026-12-03"))).toEqual({ d: { start: "2026-12-01" }, e: { start: "2026-12-03" } });
  });
});

describe("Zeitleiste: Abhängigkeiten", () => {
  it("entfernt ungültige und doppelte", () => {
    const ids = new Set(["a", "b"]);
    expect(cleanLinks([{ from: "a", to: "b" }, { from: "a", to: "b" }, { from: "a", to: "a" }, { from: "a", to: "x" }], ids)).toEqual([{ from: "a", to: "b" }]);
  });
  it("erkennt Kreise", () => {
    const links = [{ from: "a", to: "b" }, { from: "b", to: "c" }];
    expect(createsCycle(links, "c", "a")).toBe(true);
    expect(createsCycle(links, "a", "c")).toBe(false);
  });
  it("schiebt Nachfolger (auch indirekte) hinter den Vorgänger", () => {
    const rows = [
      row("a", { d: { start: "2026-12-01", end: "2026-12-05" } }),
      row("b", { d: { start: "2026-12-04", end: "2026-12-06" } }),
      row("c", { d: { start: "2026-12-07" } }),
    ];
    const bars = new Map(rows.map((r) => [r.id, barOf(setup, r)]));
    const shifts = cascadeShifts([{ from: "a", to: "b" }, { from: "b", to: "c" }], bars, ["a"]);
    expect(shifts.get("b")).toBe(2); // beginnt am 6.12.
    expect(shifts.get("c")).toBe(1); // b endet jetzt am 8.12. -> Meilenstein c darf am 8.12. liegen
  });
  it("Meilenstein am letzten Tag des Vorgängers ist kein Konflikt", () => {
    const task = barOf(setup, row("a", { d: { start: "2026-12-01", end: "2026-12-03" } }));
    const ms = barOf(setup, row("m", { d: { start: "2026-12-03" } }));
    const early = barOf(setup, row("e", { d: { start: "2026-12-02" } }));
    const sameDay = barOf(setup, row("s", { d: { start: "2026-12-03", end: "2026-12-04" } }));
    expect(isConflict(task, ms)).toBe(false);
    expect(isConflict(task, early)).toBe(true);
    expect(isConflict(ms, sameDay)).toBe(false);
    expect(isConflict(task, sameDay)).toBe(true);
  });
});

describe("Zeitleiste: Kopf, Bereich, Gruppen", () => {
  it("Wochen beginnen montags, Bereich enthält heute", () => {
    const today = dayNum("2026-12-09");
    const { from, to } = timelineRange([], today, "week");
    expect(weekdayOfDay(from)).toBe(1);
    expect(from).toBeLessThan(today);
    expect(to).toBeGreaterThan(today);
    const h = headerRows("week", from, to, "de");
    expect(h.bottom.some((c) => c.label === "KW 50")).toBe(true);
    expect(h.bottom.reduce((s, c) => s + c.days, 0)).toBe(to - from);
  });
  it("Monats- und Jahresmaßstab decken den Bereich ab", () => {
    for (const scale of ["day", "month", "year"] as const) {
      const { from, to } = timelineRange([], dayNum("2026-12-09"), scale);
      const h = headerRows(scale, from, to, "de");
      expect(h.top.reduce((s, c) => s + c.days, 0)).toBe(to - from);
      expect(h.bottom.reduce((s, c) => s + c.days, 0)).toBe(to - from);
    }
  });
  it("gruppiert nach Auswahl, ohne Wert am Ende", () => {
    const groups = groupTimelineRows([row("a", { s: "o2" }), row("b", {})], base.properties[3]);
    expect(groups.map((g) => [g.key, g.rows.length])).toEqual([["o1", 0], ["o2", 1], ["none", 1]]);
  });
  it("Pfeil läuft rechtwinklig", () => {
    expect(linkPath(0, 10, 100, 50)).toBe("M 0 10 H 8 V 50 H 100");
    expect(linkPath(100, 10, 50, 50).startsWith("M 100 10 H 108")).toBe(true);
    // direkt anschließend: senkrecht auf die Oberkante des Nachfolgers
    expect(linkPath(100, 18, 100, 90)).toBe("M 100 18 H 108 V 77");
  });
});
