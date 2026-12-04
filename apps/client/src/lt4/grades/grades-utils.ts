// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenübersicht: Tabelle aus den Rohdaten des Servers berechnen.
import type {
  GradeScaleStep,
  IGradeBlock,
  IGradeOverview,
  IGradePage,
  IGradeResult,
} from "./grades-service";

export type GradeView = "person" | "group";

export interface GradeOptions {
  view: GradeView;
  /** Personen-Ansicht: Gruppenergebnisse den Mitgliedern anrechnen */
  creditGroups: boolean;
  /** Auch Personen/Gruppen ohne Antworten zeigen */
  showMissing: boolean;
  /** Nicht bearbeitete Aufgaben mit 0 Punkten werten (sonst nicht mitzählen) */
  missingAsZero: boolean;
  /** Nur Seiten unterhalb dieser Seite (inklusive) */
  rootPageId: string | null;
}

export type GradeCell =
  | { state: "points"; points: number; max: number; viaGroup?: string | null }
  | { state: "pending"; max: number; viaGroup?: string | null }
  | { state: "missing"; max: number }
  | { state: "na" };

export interface GradeRow {
  id: string;
  kind: GradeView;
  name: string;
  avatarUrl: string | null;
  /** Personen: Gruppennamen; Gruppen: Anzahl Mitglieder */
  detail: string;
  cells: GradeCell[];
  points: number;
  max: number;
  done: number;
  pending: number;
  applicable: number;
  percent: number | null;
  grade: string | null;
}

export interface GradeTable {
  blocks: IGradeBlock[];
  /** Blöcke, die gemeinsam oder gar nicht speichern (werden nie gewertet) */
  ungradedBlocks: IGradeBlock[];
  /** Blöcke der anderen Ansicht (z. B. Gruppenblöcke in der Personen-Ansicht) */
  otherViewBlocks: number;
  rows: GradeRow[];
  pageColumns: { page: IGradePage | null; count: number }[];
  average: number | null;
}

/** Seiten in Baumreihenfolge (Eltern vor Kindern, nach Position). */
export function sortPagesAsTree(pages: IGradePage[]): (IGradePage & { depth: number })[] {
  const byParent = new Map<string | null, IGradePage[]>();
  const ids = new Set(pages.map((p) => p.id));
  for (const p of pages) {
    const parent = p.parentPageId && ids.has(p.parentPageId) ? p.parentPageId : null;
    if (!byParent.has(parent)) byParent.set(parent, []);
    byParent.get(parent)!.push(p);
  }
  const cmp = (a: IGradePage, b: IGradePage) => {
    const pa = a.position ?? "";
    const pb = b.position ?? "";
    if (pa !== pb) return pa < pb ? -1 : 1;
    return String(a.title ?? "").localeCompare(String(b.title ?? ""), "de");
  };
  const out: (IGradePage & { depth: number })[] = [];
  const visit = (parent: string | null, depth: number) => {
    for (const p of (byParent.get(parent) ?? []).sort(cmp)) {
      if (out.some((o) => o.id === p.id)) continue;
      out.push({ ...p, depth });
      visit(p.id, depth + 1);
    }
  };
  visit(null, 0);
  return out;
}

export function gradeFor(percent: number | null, scale: GradeScaleStep[]): string | null {
  if (percent === null || !scale.length) return null;
  const sorted = [...scale].sort((a, b) => b.min - a.min);
  // auf eine Nachkommastelle runden, damit 84,99 % nicht an 85 % scheitert
  const p = Math.round(percent * 10) / 10;
  for (const step of sorted) if (p >= step.min) return step.label;
  return sorted[sorted.length - 1].label;
}

function inSubtree(pageId: string, rootId: string | null, pages: Map<string, IGradePage>) {
  if (!rootId) return true;
  if (pageId === rootId) return true;
  return pages.get(pageId)?.ancestorIds.includes(rootId) ?? false;
}

function cellFrom(r: IGradeResult | undefined, block: IGradeBlock, viaGroup?: string | null): GradeCell {
  const max = r?.maxPoints ?? block.maxPoints;
  if (!r) return { state: "missing", max: block.maxPoints };
  if (r.points === null || r.points === undefined) return { state: "pending", max, viaGroup };
  return {
    state: "points",
    points: Math.max(0, Math.min(Number(r.points), max)),
    max,
    viaGroup,
  };
}

export function buildGradeTable(data: IGradeOverview, opts: GradeOptions): GradeTable {
  const pages = new Map(data.pages.map((p) => [p.id, p]));
  const groupsById = new Map(data.groups.map((g) => [g.id, g]));
  const results = new Map<string, IGradeResult>();
  for (const r of data.results) results.set(`${r.blockKey}|${r.scopeKey}`, r);
  const hasResult = (block: IGradeBlock, prefix: string) =>
    data.results.some((r) => r.blockKey === block.key && r.scopeKey.startsWith(prefix));

  const pageOrder = new Map(sortPagesAsTree(data.pages).map((p, i) => [p.id, i]));
  const inScope = data.blocks
    .filter((b) => b.maxPoints > 0 && inSubtree(b.pageId, opts.rootPageId, pages))
    .sort((a, b) => (pageOrder.get(a.pageId) ?? 0) - (pageOrder.get(b.pageId) ?? 0));

  const ungradedBlocks = inScope.filter((b) => b.mode === "shared" || b.mode === "none");
  const gradable = inScope.filter((b) => b.mode === "person" || b.mode === "group");

  const blocks = gradable.filter((b) => {
    if (opts.view === "group") return b.mode === "group" || hasResult(b, "g:");
    if (b.mode === "person" || hasResult(b, "u:")) return true;
    return opts.creditGroups;
  });
  const otherViewBlocks = gradable.length - blocks.length;

  const groupAllowed = (b: IGradeBlock, groupId: string) =>
    !b.groupIds?.length || b.groupIds.includes(groupId);

  const rows: GradeRow[] = [];

  if (opts.view === "person") {
    for (const person of data.people) {
      const cells = blocks.map((b): GradeCell => {
        const own = results.get(`${b.key}|u:${person.id}`);
        if (own) return cellFrom(own, b);
        if (b.mode === "group" && opts.creditGroups) {
          // bestes Ergebnis aus den eigenen (für den Block erlaubten) Gruppen
          let best: GradeCell | null = null;
          for (const gid of person.groupIds) {
            if (!groupAllowed(b, gid)) continue;
            const r = results.get(`${b.key}|g:${gid}`);
            if (!r) continue;
            const c = cellFrom(r, b, groupsById.get(gid)?.name ?? null);
            if (
              !best ||
              (c.state === "points" && (best.state !== "points" || c.points / c.max > best.points / best.max))
            ) {
              best = c;
            }
          }
          if (best) return best;
          if (b.groupIds?.length && !person.groupIds.some((g) => b.groupIds.includes(g))) {
            return { state: "na" };
          }
        }
        return { state: "missing", max: b.maxPoints };
      });
      const answered = cells.some((c) => c.state === "points" || c.state === "pending");
      const ownAnswered = cells.some(
        (c) => (c.state === "points" || c.state === "pending") && !("viaGroup" in c && c.viaGroup),
      );
      // Wer den Bereich bearbeiten darf (Lehrkraft), erscheint nur mit eigenen Antworten;
      // Lesende auf Wunsch auch ohne Antworten.
      const isEditor = person.spaceRole === "writer" || person.spaceRole === "admin";
      const isLearner = person.spaceRole === "reader" && !person.deactivated;
      const show =
        ownAnswered || (answered && !isEditor) || (opts.showMissing && isLearner);
      if (!show) continue;
      const names = person.groupIds
        .map((g) => groupsById.get(g)?.name)
        .filter(Boolean)
        .sort() as string[];
      rows.push(finishRow(person.id, "person", person.name || "?", person.avatarUrl, names.join(", "), cells, opts, data.scale));
    }
  } else {
    for (const group of data.groups) {
      const cells = blocks.map((b): GradeCell => {
        if (!groupAllowed(b, group.id)) return { state: "na" };
        return cellFrom(results.get(`${b.key}|g:${group.id}`), b);
      });
      const answered = cells.some((c) => c.state === "points" || c.state === "pending");
      const relevant =
        group.isSpaceMember || blocks.some((b) => b.groupIds?.includes(group.id));
      if (!answered && !(opts.showMissing && relevant)) continue;
      if (cells.every((c) => c.state === "na")) continue;
      rows.push(
        finishRow(group.id, "group", group.name, null, String(group.memberIds.length), cells, opts, data.scale),
      );
    }
  }

  rows.sort((a, b) => a.name.localeCompare(b.name, "de"));

  const pageColumns: { page: IGradePage | null; count: number }[] = [];
  for (const b of blocks) {
    const last = pageColumns[pageColumns.length - 1];
    if (last && last.page?.id === b.pageId) last.count += 1;
    else pageColumns.push({ page: pages.get(b.pageId) ?? null, count: 1 });
  }

  const withPercent = rows.filter((r) => r.percent !== null);
  const average = withPercent.length
    ? withPercent.reduce((s, r) => s + (r.percent ?? 0), 0) / withPercent.length
    : null;

  return { blocks, ungradedBlocks, otherViewBlocks, rows, pageColumns, average };
}

function finishRow(
  id: string,
  kind: GradeView,
  name: string,
  avatarUrl: string | null,
  detail: string,
  cells: GradeCell[],
  opts: GradeOptions,
  scale: GradeScaleStep[],
): GradeRow {
  let points = 0;
  let max = 0;
  let done = 0;
  let pending = 0;
  let applicable = 0;
  for (const c of cells) {
    if (c.state === "na") continue;
    applicable += 1;
    if (c.state === "points") {
      points += c.points;
      max += c.max;
      done += 1;
    } else if (c.state === "pending") {
      pending += 1;
    } else if (opts.missingAsZero) {
      max += c.max;
    }
  }
  const percent = max > 0 ? (points / max) * 100 : null;
  return {
    id,
    kind,
    name,
    avatarUrl,
    detail,
    cells,
    points,
    max,
    done,
    pending,
    applicable,
    percent,
    grade: gradeFor(percent, scale),
  };
}

function csvField(value: string | number | null | undefined) {
  const s = value === null || value === undefined ? "" : String(value);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const num = (n: number, digits = 1) =>
  Number.isInteger(n) ? String(n) : n.toFixed(digits).replace(".", ",");

/** CSV für Excel/LibreOffice (Semikolon, Dezimalkomma, UTF-8 mit BOM). */
export function gradeTableToCsv(
  table: GradeTable,
  labels: {
    name: string;
    detail: string;
    points: string;
    max: string;
    percent: string;
    grade: string;
    pending: string;
    blockLabel: (b: IGradeBlock) => string;
    pageTitle: (pageId: string) => string;
  },
): string {
  const header = [
    labels.name,
    labels.detail,
    ...table.blocks.map(
      (b) => `${labels.pageTitle(b.pageId)} / ${labels.blockLabel(b)} (${b.maxPoints})`,
    ),
    labels.points,
    labels.max,
    labels.percent,
    labels.grade,
  ];
  const lines = [header.map(csvField).join(";")];
  for (const r of table.rows) {
    lines.push(
      [
        r.name,
        r.detail,
        ...r.cells.map((c) =>
          c.state === "points" ? num(c.points) : c.state === "pending" ? labels.pending : "",
        ),
        num(r.points),
        num(r.max),
        r.percent === null ? "" : num(r.percent),
        r.grade ?? "",
      ]
        .map(csvField)
        .join(";"),
    );
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}
