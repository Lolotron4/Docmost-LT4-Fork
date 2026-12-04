// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { describe, expect, it } from "vitest";
import { buildGradeTable, gradeFor, gradeTableToCsv, GradeOptions } from "./grades-utils";
import type { IGradeOverview } from "./grades-service";

const scale = [
  { label: "1", min: 85 },
  { label: "2", min: 70 },
  { label: "3", min: 55 },
  { label: "4", min: 40 },
  { label: "5", min: 20 },
  { label: "6", min: 0 },
];

const data: IGradeOverview = {
  space: { id: "s", name: "Klasse 7b", slug: "7b", logo: null },
  canSeeAll: false,
  hiddenPages: 0,
  scale,
  scaleIsDefault: true,
  pages: [
    { id: "p1", title: "Mathe", icon: null, slugId: "a", parentPageId: null, position: "a", ancestorIds: [], hasBlocks: true },
    { id: "p2", title: "Bruch", icon: null, slugId: "b", parentPageId: "p1", position: "a", ancestorIds: ["p1"], hasBlocks: true },
  ],
  blocks: [
    { key: "p1:c1", source: "cloze", type: "cloze", blockId: "c1", pageId: "p1", title: "", mode: "person", groupIds: [], maxPoints: 4 },
    { key: "p2:q1", source: "cloze", type: "quiz", blockId: "q1", pageId: "p2", title: "Test", mode: "person", groupIds: [], maxPoints: 6 },
    { key: "p2:g1", source: "cloze", type: "cloze", blockId: "g1", pageId: "p2", title: "", mode: "group", groupIds: ["gA"], maxPoints: 2 },
    { key: "p2:all", source: "cloze", type: "cloze", blockId: "all", pageId: "p2", title: "", mode: "shared", groupIds: [], maxPoints: 3 },
  ],
  people: [
    { id: "u1", name: "Anna", avatarUrl: null, deactivated: false, spaceRole: "reader", groupIds: ["gA"] },
    { id: "u2", name: "Ben", avatarUrl: null, deactivated: false, spaceRole: "reader", groupIds: ["gB"] },
    { id: "u3", name: "Lehrkraft", avatarUrl: null, deactivated: false, spaceRole: "writer", groupIds: ["gA"] },
    { id: "u4", name: "Cem", avatarUrl: null, deactivated: false, spaceRole: "reader", groupIds: [] },
  ],
  groups: [
    { id: "gA", name: "Gruppe A", memberIds: ["u1", "u3"], isSpaceMember: true },
    { id: "gB", name: "Gruppe B", memberIds: ["u2"], isSpaceMember: true },
  ],
  results: [
    { blockKey: "p1:c1", scopeKey: "u:u1", points: 4, maxPoints: null, updatedAt: null },
    { blockKey: "p2:q1", scopeKey: "u:u1", points: 3, maxPoints: null, updatedAt: null },
    { blockKey: "p1:c1", scopeKey: "u:u2", points: 1, maxPoints: null, updatedAt: null },
    { blockKey: "p2:g1", scopeKey: "g:gA", points: 2, maxPoints: null, updatedAt: null },
  ],
};

const base: GradeOptions = {
  view: "person",
  creditGroups: true,
  showMissing: true,
  missingAsZero: true,
  rootPageId: null,
};

describe("gradeFor", () => {
  it("maps percent to grade labels", () => {
    expect(gradeFor(100, scale)).toBe("1");
    expect(gradeFor(84.96, scale)).toBe("1");
    expect(gradeFor(84.9, scale)).toBe("2");
    expect(gradeFor(0, scale)).toBe("6");
    expect(gradeFor(null, scale)).toBeNull();
  });
});

describe("buildGradeTable", () => {
  it("sums person results and credits group results", () => {
    const t = buildGradeTable(data, base);
    expect(t.blocks.map((b) => b.key)).toEqual(["p1:c1", "p2:q1", "p2:g1"]);
    expect(t.ungradedBlocks).toHaveLength(1);
    const anna = t.rows.find((r) => r.id === "u1")!;
    expect(anna.points).toBe(9);
    expect(anna.max).toBe(12);
    expect(anna.grade).toBe("2"); // 75 %
    const ben = t.rows.find((r) => r.id === "u2")!;
    // Gruppenblock nur für Gruppe A -> bei Ben nicht anwendbar
    expect(ben.cells[2].state).toBe("na");
    expect(ben.max).toBe(10);
    // Lehrkraft nur über Gruppe -> nicht gezeigt; Cem ohne Antworten gezeigt
    expect(t.rows.map((r) => r.name)).toEqual(["Anna", "Ben", "Cem"]);
  });

  it("can ignore unanswered tasks and hide missing people", () => {
    const t = buildGradeTable(data, { ...base, missingAsZero: false, showMissing: false });
    expect(t.rows.map((r) => r.name)).toEqual(["Anna", "Ben"]);
    expect(t.rows[1].max).toBe(4);
    expect(t.rows[1].percent).toBe(25);
  });

  it("group view only uses group blocks", () => {
    const t = buildGradeTable(data, { ...base, view: "group" });
    expect(t.blocks.map((b) => b.key)).toEqual(["p2:g1"]);
    expect(t.rows.map((r) => r.name)).toEqual(["Gruppe A"]);
    expect(t.rows[0].percent).toBe(100);
  });

  it("filters by page subtree", () => {
    const t = buildGradeTable(data, { ...base, rootPageId: "p2", creditGroups: false });
    expect(t.blocks.map((b) => b.key)).toEqual(["p2:q1"]);
  });

  it("exports CSV with semicolons and decimal comma", () => {
    const t = buildGradeTable(data, base);
    const csv = gradeTableToCsv(t, {
      name: "Name",
      detail: "Gruppen",
      points: "Punkte",
      max: "Max",
      percent: "Prozent",
      grade: "Note",
      pending: "offen",
      blockLabel: (b) => b.title || b.type,
      pageTitle: (id) => (id === "p1" ? "Mathe" : "Bruch"),
    });
    const lines = csv.replace("﻿", "").trim().split("\r\n");
    expect(lines[0]).toBe("Name;Gruppen;Mathe / cloze (4);Bruch / Test (6);Bruch / cloze (2);Punkte;Max;Prozent;Note");
    expect(lines[1]).toBe("Anna;Gruppe A;4;3;2;9;12;75;2");
  });
});
