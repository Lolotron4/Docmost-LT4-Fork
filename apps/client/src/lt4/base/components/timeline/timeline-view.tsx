// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Zeitleisten-Ansicht der Datenbanken (Projektplan): Balken über Zeit, ziehen zum Verschieben
// und Verlängern, Abhängigkeiten als Pfeile, Gruppen nach einer Auswahl-Spalte.
import { KeyboardEvent, PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActionIcon, Button, Checkbox, Group, SegmentedControl, Select, Stack, Text, Tooltip, UnstyledButton } from "@mantine/core";
import { IconArrowBackUp, IconChevronDown, IconChevronRight, IconGripVertical, IconMaximize, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  CellValue,
  IBase,
  IBaseProperty,
  IBaseRow,
  IBaseView,
  ITimelineLink,
  IViewConfig,
  TimelineScale,
} from "../../types/base.types";
import { BaseActions } from "../../queries/base-query";
import { formatDateValue, optionsOf, todayIso } from "../../base.utils";
import {
  barOf,
  cascadeShifts,
  cleanLinks,
  createsCycle,
  dayNum,
  headerRows,
  isConflict,
  moveCells,
  PX_PER_DAY,
  rangeCells,
  resizeCells,
  TIMELINE_SCALES,
  TimelineBar,
  timelineRange,
  timelineSetup,
  TimelineSetup,
  groupTimelineRows,
} from "../../timeline.utils";
import classes from "../base.module.css";

interface Props {
  base: IBase;
  view: IBaseView;
  properties: IBaseProperty[];
  rows: IBaseRow[];
  editable: boolean;
  actions: BaseActions;
  onOpenRow: (rowId: string) => void;
  embedded?: boolean;
}

const LEFT = 240;
const ROW_H = 36;
const GROUP_H = 30;
const BAR_H = 24;
const SCALE_LABELS: Record<TimelineScale, string> = { day: "Days", week: "Weeks", month: "Months", year: "Year" };

type Drag =
  | { kind: "move" | "start" | "end"; rowId: string; x0: number; dx: number; moved: boolean }
  | { kind: "create"; rowId: string; day0: number; day1: number }
  | { kind: "link"; rowId: string; x: number; y: number };

type Line = { type: "group"; key: string; label: string; color: string; count: number; collapsed: boolean; groupValue: string | null } | { type: "row"; row: IBaseRow; groupValue: string | null };

type UndoStep = { rowId: string; cells: Record<string, CellValue | null> }[];

const scaleKey = (viewId: string) => `lt4-timeline-scale:${viewId}`;

function readScale(viewId: string, fallback?: TimelineScale): TimelineScale {
  try {
    const v = localStorage.getItem(scaleKey(viewId)) as TimelineScale | null;
    if (v && TIMELINE_SCALES.includes(v)) return v;
  } catch {
    /* egal */
  }
  return fallback && TIMELINE_SCALES.includes(fallback) ? fallback : "week";
}

/** Vorherige Werte der Zellen, die `patch` ändert (für Rückgängig). */
function previousCells(row: IBaseRow, patch: Record<string, unknown>): Record<string, CellValue | null> {
  const out: Record<string, CellValue | null> = {};
  for (const k of Object.keys(patch)) out[k] = row.cells[k] === undefined ? null : row.cells[k];
  return out;
}

function withCells(row: IBaseRow, patch: Record<string, CellValue | null> | null): IBaseRow {
  if (!patch) return row;
  const cells = { ...row.cells };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined) delete cells[k];
    else cells[k] = v;
  }
  return { ...row, cells };
}

export function TimelineView({ base, view, properties, rows, editable, actions, onOpenRow, embedded }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "de";
  const setup = timelineSetup(base, view.config);
  const [scale, setScaleState] = useState<TimelineScale>(() => readScale(view.id, view.config.timelineScale));
  const [drag, setDragState] = useState<Drag | null>(null);
  // Ref, damit schnelle Zeiger-Ereignisse nie einen veralteten Zustand sehen
  const dragRef = useRef<Drag | null>(null);
  const setDrag = (d: Drag | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const [selectedLink, setSelectedLink] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [reorder, setReorder] = useState<{ id: string; over: string | null } | null>(null);
  const undoRef = useRef<UndoStep[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef<string | null>(null);

  const px = PX_PER_DAY[scale];
  const today = dayNum(todayIso());
  const primary = base.properties.find((p) => p.isPrimary);
  const title = (row: IBaseRow) => (primary && String(row.cells[primary.id] ?? "").trim()) || t("Untitled");

  const setConfig = (patch: Partial<IViewConfig>) => actions.updateView(view.id, { config: { ...view.config, ...patch } });

  const setScale = (s: TimelineScale) => {
    // Mitte des sichtbaren Bereichs beim Zoomen festhalten
    const el = scrollRef.current;
    const centerDay = el ? from + (el.scrollLeft + (el.clientWidth - LEFT) / 2) / px : null;
    setScaleState(s);
    try {
      localStorage.setItem(scaleKey(view.id), s);
    } catch {
      /* egal */
    }
    pendingCenter.current = centerDay;
  };
  const pendingCenter = useRef<number | null>(null);

  // Balken (mit Vorschau beim Ziehen)
  const preview = useMemo(() => {
    if (!drag || !setup.ready) return null;
    const row = rows.find((r) => r.id === drag.rowId);
    if (!row) return null;
    if (drag.kind === "create") return { rowId: row.id, row: withCells(row, rangeCells(setup, drag.day0, drag.day1)) };
    if (drag.kind === "link") return null;
    const days = Math.round(drag.dx / px);
    const patch = drag.kind === "move" ? moveCells(setup, row, days) : resizeEdge(setup, row, drag.kind, days);
    return { rowId: row.id, row: withCells(row, patch) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, rows, px, view.config]);

  const bars = useMemo(() => {
    const m = new Map<string, TimelineBar | null>();
    for (const r of rows) m.set(r.id, barOf(setup, preview?.rowId === r.id ? preview.row : r));
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, preview, view.config]);

  // Bereich nur aus gespeicherten Werten, damit er beim Ziehen nicht springt
  const { from, to } = useMemo(
    () => timelineRange(rows.map((r) => barOf(setup, r)), today, scale),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, today, scale, view.config],
  );
  const width = Math.ceil((to - from) * px);
  const header = useMemo(() => headerRows(scale, from, to, lang), [scale, from, to, lang]);

  const links = useMemo(() => cleanLinks(view.config.dependencies, new Set(rows.map((r) => r.id))), [view.config.dependencies, rows]);

  const lines: Line[] = useMemo(() => {
    const groups = groupTimelineRows(rows, setup.groupProp);
    if (!setup.groupProp) return rows.map((row) => ({ type: "row" as const, row, groupValue: null }));
    const out: Line[] = [];
    for (const g of groups) {
      const isCollapsed = collapsed.has(g.key);
      out.push({
        type: "group",
        key: g.key,
        label: g.option?.name ?? t("No {{name}}", { name: setup.groupProp.name }),
        color: g.option?.color ?? "gray",
        count: g.rows.length,
        collapsed: isCollapsed,
        groupValue: g.option?.id ?? null,
      });
      if (!isCollapsed) for (const row of g.rows) out.push({ type: "row", row, groupValue: g.option?.id ?? null });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, setup.groupProp?.id, collapsed, t]);

  // y-Mitte jeder sichtbaren Zeile (für Pfeile)
  const rowY = useMemo(() => {
    const m = new Map<string, number>();
    let y = 0;
    for (const l of lines) {
      if (l.type === "group") y += GROUP_H;
      else {
        m.set(l.row.id, y + ROW_H / 2);
        y += ROW_H;
      }
    }
    return { map: m, height: y };
  }, [lines]);

  const xOf = (day: number) => (day - from) * px;

  // Beim ersten Anzeigen zu heute (bzw. zum ersten Eintrag) scrollen; beim Zoomen Mitte halten
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || !setup.ready) return;
    const visible = el.clientWidth - LEFT;
    if (pendingCenter.current !== null) {
      el.scrollLeft = Math.max(0, xOf(pendingCenter.current) - visible / 2);
      pendingCenter.current = null;
      return;
    }
    const key = `${view.id}:${scale}`;
    if (scrolledFor.current === key) return;
    scrolledFor.current = key;
    el.scrollLeft = Math.max(0, xOf(today) - visible / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.id, scale, from, setup.ready]);

  const scrollToToday = () => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ left: Math.max(0, xOf(today) - (el.clientWidth - LEFT) / 3), behavior: "smooth" });
  };

  const scrollToRow = (rowId: string) => {
    const el = scrollRef.current;
    const bar = bars.get(rowId);
    if (el && bar) el.scrollTo({ left: Math.max(0, xOf(bar.start) - 40), behavior: "smooth" });
  };

  // ---------------------------------------------------------------- Änderungen

  const pushUndo = (step: UndoStep) => {
    if (!step.length) return;
    undoRef.current = [...undoRef.current.slice(-29), step];
    setUndoCount(undoRef.current.length);
  };

  const undo = async () => {
    const step = undoRef.current.pop();
    setUndoCount(undoRef.current.length);
    if (!step) return;
    for (const s of step) await actions.updateCells(s.rowId, s.cells);
  };

  /** Änderung speichern, ggf. Nachfolger mitschieben; alles als ein Rückgängig-Schritt. */
  const commit = async (row: IBaseRow, patch: Record<string, CellValue | null> | null) => {
    if (!patch) return;
    const step: UndoStep = [{ rowId: row.id, cells: previousCells(row, patch) }];
    const changes: { row: IBaseRow; patch: Record<string, CellValue | null> }[] = [{ row, patch }];
    if (view.config.shiftDependents && links.length) {
      const current = new Map<string, TimelineBar | null>();
      for (const r of rows) current.set(r.id, barOf(setup, r.id === row.id ? withCells(row, patch) : r));
      const shifts = cascadeShifts(links, current, [row.id]);
      for (const [id, days] of shifts) {
        const r = rows.find((x) => x.id === id);
        const p = r && moveCells(setup, r, days);
        if (r && p) {
          step.push({ rowId: r.id, cells: previousCells(r, p) });
          changes.push({ row: r, patch: p });
        }
      }
    }
    pushUndo(step);
    for (const c of changes) await actions.updateCells(c.row.id, c.patch);
  };

  const addLink = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    if (links.some((l) => l.from === fromId && l.to === toId)) return;
    if (createsCycle(links, fromId, toId)) return;
    setConfig({ dependencies: [...links, { from: fromId, to: toId }] });
  };

  const removeLink = (l: ITimelineLink) => {
    setSelectedLink(null);
    setConfig({ dependencies: links.filter((x) => !(x.from === l.from && x.to === l.to)) });
  };

  // ---------------------------------------------------------------- Ziehen

  const bodyPoint = (e: { clientX: number; clientY: number }) => {
    const r = bodyRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left - LEFT, y: e.clientY - r.top };
  };

  const startBarDrag = (e: ReactPointerEvent, row: IBaseRow, kind: "move" | "start" | "end" | "link") => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelectedLink(null);
    if (!editable) {
      if (kind === "move") onOpenRow(row.id);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (kind === "link") {
      const p = bodyPoint(e);
      setDrag({ kind: "link", rowId: row.id, x: p.x, y: p.y });
    } else {
      setDrag({ kind, rowId: row.id, x0: e.clientX, dx: 0, moved: false });
    }
  };

  const startCreate = (e: ReactPointerEvent, row: IBaseRow) => {
    if (!editable || e.button !== 0 || bars.get(row.id)) return;
    e.preventDefault();
    setSelectedLink(null);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const day = from + Math.floor(bodyPoint(e).x / px);
    setDrag({ kind: "create", rowId: row.id, day0: day, day1: day });
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === "create") {
      const day = from + Math.floor(bodyPoint(e).x / px);
      if (day !== d.day1) setDrag({ ...d, day1: day });
    } else if (d.kind === "link") {
      const p = bodyPoint(e);
      setDrag({ ...d, x: p.x, y: p.y });
    } else {
      const dx = e.clientX - d.x0;
      if (dx !== d.dx) setDrag({ ...d, dx, moved: d.moved || Math.abs(dx) > 3 });
    }
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    setDrag(null);
    const row = rows.find((r) => r.id === d.rowId);
    if (!row) return;
    if (d.kind === "create") {
      commit(row, rangeCells(setup, d.day0, d.day1));
    } else if (d.kind === "link") {
      const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-tl-row]");
      const toId = target?.dataset.tlRow;
      if (toId) addLink(row.id, toId);
    } else if (!d.moved) {
      if (d.kind === "move") onOpenRow(row.id);
    } else {
      const days = Math.round(d.dx / px);
      if (!days) return;
      commit(row, d.kind === "move" ? moveCells(setup, row, days) : resizeEdge(setup, row, d.kind, days));
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && undoRef.current.length) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      undo();
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selectedLink && editable) {
      const [a, b] = selectedLink.split(">");
      removeLink({ from: a, to: b });
    }
    if (e.key === "Escape") {
      setSelectedLink(null);
      setDrag(null);
    }
  };

  // Zeilen in der linken Spalte umsortieren (nur ohne Sortierung)
  const canReorder = editable && !(view.config.sorts?.length);
  const dropReorder = (targetId: string, groupValue: string | null) => {
    const r = reorder;
    setReorder(null);
    if (!r || r.id === targetId) return;
    const cells = setup.groupProp ? { [setup.groupProp.id]: groupValue } : undefined;
    const row = rows.find((x) => x.id === r.id);
    const sameGroup = !setup.groupProp || (row?.cells[setup.groupProp.id] ?? null) === groupValue;
    actions.moveRow(r.id, { beforeRowId: targetId }, sameGroup ? undefined : cells);
  };

  useEffect(() => {
    if (!drag) return;
    const cancel = () => setDrag(null);
    window.addEventListener("blur", cancel);
    return () => window.removeEventListener("blur", cancel);
  }, [drag]);

  if (!setup.ready) {
    return <TimelineSetupPanel base={base} view={view} editable={editable} actions={actions} />;
  }

  const undated = rows.filter((r) => !bars.get(r.id)).length;
  const conflicts = links.filter((l) => isConflict(bars.get(l.from) ?? null, bars.get(l.to) ?? null)).length;
  const colorOf = (row: IBaseRow, groupValue: string | null): string => {
    if (setup.colorProp) {
      const v = row.cells[setup.colorProp.id];
      return optionsOf(setup.colorProp).find((o) => o.id === v)?.color ?? "gray";
    }
    if (setup.groupProp && groupValue) return optionsOf(setup.groupProp).find((o) => o.id === groupValue)?.color ?? "blue";
    return "blue";
  };
  const shownProps = properties.filter((p) => !p.isPrimary && p.id !== setup.dateProp?.id && p.id !== setup.endProp?.id);
  const dateLabel = (row: IBaseRow) => {
    const s = formatDateValue(row.cells[setup.dateProp!.id], lang);
    if (!setup.endProp) return s;
    const e = formatDateValue(row.cells[setup.endProp.id], lang);
    return e ? `${s} – ${e}` : s;
  };

  const bodyHeight = Math.max(rowY.height, ROW_H);
  const todayX = xOf(today + 0.5);

  return (
    <Stack gap={6} className={classes.tlWrap} onKeyDown={onKeyDown} tabIndex={-1}>
      <Group justify="space-between" gap="xs" wrap="wrap">
        <Group gap={6}>
          <SegmentedControl
            size="xs"
            value={scale}
            onChange={(v) => setScale(v as TimelineScale)}
            data={TIMELINE_SCALES.map((s) => ({ value: s, label: t(SCALE_LABELS[s]) }))}
          />
          <Button size="compact-sm" variant="default" onClick={scrollToToday}>
            {t("Today")}
          </Button>
          {editable && (
            <Tooltip label={t("Undo (Ctrl+Z)")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={undo} disabled={!undoCount} aria-label={t("Undo")}>
                <IconArrowBackUp size={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        <Group gap="md">
          {conflicts > 0 && (
            <Text size="xs" c="red">
              {t("{{count}} dependencies in conflict", { count: conflicts })}
            </Text>
          )}
          {undated > 0 && (
            <Text size="xs" c="dimmed">
              {editable ? t("{{count}} entries without date – drag in their row to plan them", { count: undated }) : t("{{count}} entries without date", { count: undated })}
            </Text>
          )}
        </Group>
      </Group>

      <div
        ref={scrollRef}
        className={classes.tlScroll}
        data-embedded={embedded || undefined}
        data-dragging={drag ? drag.kind : undefined}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div className={classes.tlInner} style={{ width: LEFT + width }}>
          {/* Kopf */}
          <div className={classes.tlHeader}>
            <div className={classes.tlCorner} style={{ width: LEFT }}>
              {primary?.name ?? t("Name")}
            </div>
            <div className={classes.tlScale} style={{ width }}>
              <div className={classes.tlScaleRow}>
                {header.top.map((c) => (
                  <div key={c.key} className={classes.tlScaleCell} style={{ left: xOf(c.start), width: c.days * px }}>
                    <span className={classes.tlStickyLabel}>{c.days * px > 30 ? c.label : ""}</span>
                  </div>
                ))}
              </div>
              <div className={classes.tlScaleRow}>
                {header.bottom.map((c) => (
                  <div
                    key={c.key}
                    className={classes.tlScaleCell}
                    data-weekend={c.weekend || undefined}
                    data-today={(c.start <= today && today < c.start + c.days) || undefined}
                    style={{ left: xOf(c.start), width: c.days * px, justifyContent: "center" }}
                  >
                    {c.days * px >= 18 ? c.label : ""}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Inhalt */}
          <div ref={bodyRef} className={classes.tlBody} style={{ height: bodyHeight }}>
            <div className={classes.tlGrid} style={{ left: LEFT, width, height: bodyHeight }}>
              {header.bottom.map((c) =>
                c.weekend ? (
                  <div key={`we${c.key}`} className={classes.tlWeekend} style={{ left: xOf(c.start), width: c.days * px }} />
                ) : null,
              )}
              {header.bottom.map((c) => (
                <div key={`gl${c.key}`} className={classes.tlGridLine} style={{ left: xOf(c.start) }} />
              ))}
              <div className={classes.tlToday} style={{ left: todayX }} />
            </div>

            {lines.map((l) => {
              if (l.type === "group") {
                return (
                  <div key={`g${l.key}`} className={classes.tlGroupRow} style={{ height: GROUP_H }}>
                    <UnstyledButton
                      className={classes.tlGroupLabel}
                      style={{ width: LEFT }}
                      onClick={() =>
                        setCollapsed((c) => {
                          const n = new Set(c);
                          if (n.has(l.key)) n.delete(l.key);
                          else n.add(l.key);
                          return n;
                        })
                      }
                    >
                      {l.collapsed ? <IconChevronRight size={14} /> : <IconChevronDown size={14} />}
                      <span className={classes.tlDot} style={{ background: `var(--mantine-color-${l.color}-5)` }} />
                      <Text span size="sm" fw={600} truncate>
                        {l.label}
                      </Text>
                      <Text span size="xs" c="dimmed">
                        {l.count}
                      </Text>
                    </UnstyledButton>
                  </div>
                );
              }
              const row = l.row;
              const bar = bars.get(row.id) ?? null;
              const color = colorOf(row, l.groupValue);
              const isDragged = drag?.rowId === row.id;
              return (
                <div key={row.id} className={classes.tlRow} style={{ height: ROW_H }} data-tl-row={row.id} data-link-target={drag?.kind === "link" && drag.rowId !== row.id ? "" : undefined}>
                  <div
                    className={classes.tlLabel}
                    style={{ width: LEFT }}
                    data-drop={reorder?.over === row.id || undefined}
                    draggable={canReorder}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-lt4-base-row", row.id);
                      e.dataTransfer.effectAllowed = "move";
                      setReorder({ id: row.id, over: null });
                    }}
                    onDragOver={(e) => {
                      if (!reorder) return;
                      e.preventDefault();
                      if (reorder.over !== row.id) setReorder({ ...reorder, over: row.id });
                    }}
                    onDragEnd={() => setReorder(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      dropReorder(row.id, l.groupValue);
                    }}
                  >
                    {canReorder && <IconGripVertical size={13} className={classes.tlGrip} />}
                    <UnstyledButton className={classes.tlTitle} onClick={() => onOpenRow(row.id)} title={title(row)}>
                      {title(row)}
                    </UnstyledButton>
                    {bar && (
                      <Tooltip label={t("Show in timeline")} withArrow openDelay={400}>
                        <ActionIcon size="xs" variant="subtle" color="gray" className={classes.tlJump} onClick={() => scrollToRow(row.id)} aria-label={t("Show in timeline")}>
                          <IconMaximize size={12} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </div>
                  <div className={classes.tlLane} style={{ width }} data-empty={(!bar && editable) || undefined} onPointerDown={(e) => startCreate(e, row)}>
                    {bar && (bar.milestone ? (
                      <Tooltip label={`${title(row)} · ${dateLabel(row)}`} withArrow openDelay={300} opened={drag ? false : undefined}>
                        <div
                          className={classes.tlMilestone}
                          data-dragging={isDragged || undefined}
                          style={{
                            left: xOf(bar.end > bar.start ? bar.start + 0.5 : bar.start) - BAR_H / 2,
                            top: (ROW_H - BAR_H) / 2,
                            width: BAR_H,
                            height: BAR_H,
                            ["--tl-color" as any]: `var(--mantine-color-${color}-6)`,
                          }}
                          onPointerDown={(e) => startBarDrag(e, row, "move")}
                        >
                          <span className={classes.tlDiamond} />
                          <span className={classes.tlMilestoneLabel}>{title(row)}</span>
                          {editable && <span className={classes.tlLinkDot} data-side="right" onPointerDown={(e) => startBarDrag(e, row, "link")} />}
                        </div>
                      </Tooltip>
                    ) : (
                      <Tooltip label={`${title(row)} · ${dateLabel(row)}`} withArrow openDelay={300} opened={drag ? false : undefined}>
                        <div
                          className={classes.tlBar}
                          data-dragging={isDragged || undefined}
                          data-editable={editable || undefined}
                          style={{
                            left: xOf(bar.start),
                            width: Math.max((bar.end - bar.start) * px, 6),
                            top: (ROW_H - BAR_H) / 2,
                            height: BAR_H,
                            ["--tl-color" as any]: `var(--mantine-color-${color}-6)`,
                            ["--tl-bg" as any]: `light-dark(var(--mantine-color-${color}-1), color-mix(in srgb, var(--mantine-color-${color}-9) 55%, var(--mantine-color-dark-6)))`,
                          }}
                          onPointerDown={(e) => startBarDrag(e, row, "move")}
                        >
                          {editable && <span className={classes.tlHandle} data-side="left" onPointerDown={(e) => startBarDrag(e, row, "start")} />}
                          {(() => {
                            const barW = Math.max((bar.end - bar.start) * px, 6);
                            const name = title(row);
                            const extras = shownProps
                              .slice(0, 2)
                              .map((p) => {
                                const v = row.cells[p.id];
                                return p.type === "select" ? optionsOf(p).find((o) => o.id === v)?.name : typeof v === "string" || typeof v === "number" ? String(v) : "";
                              })
                              .filter(Boolean) as string[];
                            const nameW = textWidth(name) + 16;
                            const extrasW = extras.reduce((w, x) => w + textWidth(x, 12) + 8, 0);
                            const inside = barW >= nameW;
                            const extrasInside = inside && barW >= nameW + extrasW;
                            const extraNodes = extras.map((x, i) => (
                              <Text key={i} span size="xs" c="dimmed" ml={8}>
                                {x}
                              </Text>
                            ));
                            return (
                              <>
                                {inside && (
                                  <span className={classes.tlBarText}>
                                    {name}
                                    {extrasInside && extraNodes}
                                  </span>
                                )}
                                {!extrasInside && (
                                  <span className={classes.tlOutsideLabel}>
                                    {!inside && name}
                                    {extraNodes}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                          {editable && <span className={classes.tlHandle} data-side="right" onPointerDown={(e) => startBarDrag(e, row, "end")} />}
                          {editable && <span className={classes.tlLinkDot} data-side="right" onPointerDown={(e) => startBarDrag(e, row, "link")} />}
                        </div>
                      </Tooltip>
                    ))}
                    {drag?.kind === "create" && isDragged && (
                      <div className={classes.tlCreate} style={{ left: xOf(Math.min(drag.day0, drag.day1)), width: (Math.abs(drag.day1 - drag.day0) + 1) * px, top: (ROW_H - BAR_H) / 2, height: BAR_H }} />
                    )}
                  </div>
                </div>
              );
            })}

            {/* Abhängigkeiten */}
            <svg className={classes.tlLinks} style={{ left: LEFT, width, height: bodyHeight }} width={width} height={bodyHeight}>
              <defs>
                <marker id={`tl-arrow-${view.id}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
                </marker>
              </defs>
              {links.map((l) => {
                const a = bars.get(l.from);
                const b = bars.get(l.to);
                const y1 = rowY.map.get(l.from);
                const y2 = rowY.map.get(l.to);
                if (!a || !b || y1 === undefined || y2 === undefined) return null;
                const x1 = xOf(a.milestone && a.end > a.start ? a.start + 0.5 : a.end) + (a.milestone ? BAR_H / 2 : 0);
                const x2 = xOf(b.milestone && b.end > b.start ? b.start + 0.5 : b.start) - (b.milestone ? BAR_H / 2 : 0);
                const d = linkPath(x1, y1, x2, y2);
                const key = `${l.from}>${l.to}`;
                const conflict = isConflict(a, b);
                const selected = selectedLink === key;
                return (
                  <g key={key} className={classes.tlLink} data-conflict={conflict || undefined} data-selected={selected || undefined}>
                    <path d={d} className={classes.tlLinkHit} onClick={() => setSelectedLink(selected ? null : key)} />
                    <path d={d} className={classes.tlLinkPath} markerEnd={`url(#tl-arrow-${view.id})`} />
                  </g>
                );
              })}
              {drag?.kind === "link" && (() => {
                const a = bars.get(drag.rowId);
                const y1 = rowY.map.get(drag.rowId);
                if (!a || y1 === undefined) return null;
                const x1 = xOf(a.milestone && a.end > a.start ? a.start + 0.5 : a.end);
                return <path d={`M ${x1} ${y1} L ${drag.x} ${drag.y}`} className={classes.tlLinkDraft} markerEnd={`url(#tl-arrow-${view.id})`} />;
              })()}
            </svg>

            {selectedLink && editable && (() => {
              const [a, b] = selectedLink.split(">");
              const ya = rowY.map.get(a);
              const yb = rowY.map.get(b);
              const bb = bars.get(b);
              if (ya === undefined || yb === undefined || !bb) return null;
              return (
                <Button
                  size="compact-xs"
                  color="red"
                  variant="filled"
                  leftSection={<IconTrash size={12} />}
                  className={classes.tlLinkRemove}
                  style={{ left: LEFT + xOf(bb.start) - 8, top: (ya + yb) / 2 - 11 }}
                  onClick={() => removeLink({ from: a, to: b })}
                >
                  {t("Remove dependency")}
                </Button>
              );
            })()}
          </div>
          {!rows.length && (
            <Text size="sm" c="dimmed" p="sm" style={{ position: "sticky", left: 0 }}>
              {t("No entries yet.")}
            </Text>
          )}
        </div>
      </div>
      {editable && rows.length > 0 && (
        <Text size="xs" c="dimmed">
          {t("Drag bars to move them, drag their edges to change start or end. Drag the dot at the end of a bar onto another entry to add a dependency.")}
        </Text>
      )}
    </Stack>
  );
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Ungefähre Textbreite in Pixeln (für Beschriftung im oder neben dem Balken). */
function textWidth(text: string, size = 13): number {
  if (measureCtx === undefined) {
    try {
      measureCtx = document.createElement("canvas").getContext("2d");
    } catch {
      measureCtx = null;
    }
  }
  if (!measureCtx) return text.length * size * 0.56;
  measureCtx.font = `500 ${size}px ${getComputedStyle(document.body).fontFamily || "sans-serif"}`;
  return measureCtx.measureText(text).width;
}

/** Rand ziehen: Tage relativ zum bisherigen Beginn/Ende. */
function resizeEdge(setup: TimelineSetup, row: IBaseRow, edge: "start" | "end", days: number) {
  const bar = barOf(setup, row);
  if (!bar) return null;
  if (edge === "start") return resizeCells(setup, row, "start", Math.floor(bar.start) + days);
  const lastDay = Math.floor(dayNum(bar.endIso ?? bar.startIso));
  return resizeCells(setup, row, "end", lastDay + days);
}

/** Pfeil vom Ende des Vorgängers zum Beginn des Nachfolgers (rechtwinklig). */
export function linkPath(x1: number, y1: number, x2: number, y2: number): string {
  if (x2 - x1 >= 16) {
    const mx = x1 + 8;
    return `M ${x1} ${y1} H ${mx} V ${y2} H ${x2}`;
  }
  if (x2 >= x1 - 2 && y1 !== y2) {
    // Nachfolger beginnt direkt danach: senkrecht auf die Ober-/Unterkante des Balkens
    const edge = y2 > y1 ? y2 - BAR_H / 2 - 1 : y2 + BAR_H / 2 + 1;
    return `M ${x1} ${y1} H ${x2 + 8} V ${edge}`;
  }
  const dy = y2 >= y1 ? ROW_H / 2 : -ROW_H / 2;
  return `M ${x1} ${y1} H ${x1 + 8} V ${y1 + dy} H ${x2 - 10} V ${y2} H ${x2}`;
}

/** Einrichtung der Zeitleiste (fehlende Datums-Spalte, Einstellungen im Ansichtsmenü). */
function TimelineSetupPanel({ base, view, editable, actions }: { base: IBase; view: IBaseView; editable: boolean; actions: BaseActions }) {
  const { t } = useTranslation();
  const dateProps = base.properties.filter((p) => p.type === "date");
  return (
    <Stack align="flex-start" gap="sm" py="md">
      <Text size="sm" c="dimmed">
        {t("Choose a date property for the timeline. A date range (start and end) becomes a bar, a single date a milestone.")}
      </Text>
      {dateProps.length > 0 ? (
        <Select
          size="xs"
          data={dateProps.map((p) => ({ value: p.id, label: p.name }))}
          onChange={(v) => v && actions.updateView(view.id, { config: { ...view.config, datePropertyId: v } })}
          disabled={!editable}
        />
      ) : (
        editable && (
          <Button
            size="xs"
            variant="default"
            onClick={async () => {
              const prop = await actions.addProperty(t("Period"), "date");
              if (prop) actions.updateView(view.id, { config: { ...view.config, datePropertyId: prop.id } });
            }}
          >
            {t("Add a date property")}
          </Button>
        )
      )}
    </Stack>
  );
}

/** Einstellungen der Zeitleiste im Ansichtsmenü. */
export function TimelineViewSettings({ base, view, actions }: { base: IBase; view: IBaseView; actions: BaseActions }) {
  const { t } = useTranslation();
  const set = (patch: Partial<IViewConfig>) => actions.updateView(view.id, { config: { ...view.config, ...patch } });
  const dates = base.properties.filter((p) => p.type === "date").map((p) => ({ value: p.id, label: p.name }));
  const selects = base.properties.filter((p) => p.type === "select").map((p) => ({ value: p.id, label: p.name }));
  return (
    <Stack gap={6} style={{ padding: "0 6px 6px" }}>
      <Select
        size="xs"
        label={t("Date property")}
        comboboxProps={{ withinPortal: false }}
        data={dates}
        value={view.config.datePropertyId ?? null}
        onChange={(v) => v && set({ datePropertyId: v })}
      />
      <Select
        size="xs"
        label={t("End date")}
        placeholder={t("End of the date range")}
        comboboxProps={{ withinPortal: false }}
        data={dates.filter((d) => d.value !== view.config.datePropertyId)}
        value={view.config.endPropertyId ?? null}
        onChange={(v) => set({ endPropertyId: v ?? undefined })}
        clearable
      />
      <Select
        size="xs"
        label={t("Group by")}
        placeholder={t("No grouping")}
        comboboxProps={{ withinPortal: false }}
        data={selects}
        value={view.config.groupByPropertyId ?? null}
        onChange={(v) => set({ groupByPropertyId: v ?? undefined })}
        clearable
      />
      <Select
        size="xs"
        label={t("Color by")}
        placeholder={t("Group color")}
        comboboxProps={{ withinPortal: false }}
        data={selects}
        value={view.config.colorPropertyId ?? null}
        onChange={(v) => set({ colorPropertyId: v ?? undefined })}
        clearable
      />
      <Checkbox
        size="xs"
        mt={4}
        label={t("Move dependent entries along")}
        checked={!!view.config.shiftDependents}
        onChange={(e) => set({ shiftDependents: e.currentTarget.checked })}
      />
    </Stack>
  );
}
