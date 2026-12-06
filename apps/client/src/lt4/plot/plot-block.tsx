// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Funktionen-Block: Funktionsliste, Schieberegler, Koordinatensystem, besondere
 * Punkte, Wertetabelle und (optional) Aufgabenmodus "Funktionsterm finden".
 * Wird von der Web-Version und der LT4-Docs-App genutzt, darum nur relative
 * Importe. Speichern der Aufgaben-Antworten übernimmt der Aufrufer (`task`).
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, Slider, Text, TextInput, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconDeviceFloppy,
  IconEye,
  IconEyeOff,
  IconFocusCentered,
  IconMathFunction,
  IconMaximize,
  IconMinimize,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlus,
  IconTarget,
  IconTable,
  IconTrash,
  IconX,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type PlotAttributes,
  type PlotEntry,
  type PlotFunction,
  type PlotParam,
  type PlotView,
  PLOT_COLORS,
  compilePlot,
  compilePlotAnswer,
  createPlotId,
  evaluatePlotValue,
  findSpecialPoints,
  formatPlotNumber,
  formatPoint,
  normalizePlotTask,
  normalizeSettings,
  normalizeView,
  paramValues,
  plotTableXs,
  samePlotFunction,
  specialPointLabel,
  syncParams,
} from "@docmost/editor-ext";
import PlotCanvas, { type DrawnPoint, zoomView } from "./plot-canvas";
import PlotEditModal from "./plot-edit-modal";
import classes from "./plot.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

/**
 * Offene Einstellungsdialoge samt Entwurf, außerhalb der Ansicht gemerkt: Die
 * gemeinsame Bearbeitung baut Block-Ansichten beim Abgleich mit dem Server
 * (z. B. kurz nach dem Einfügen) neu auf; der Dialog bleibt so offen.
 */
const openDialogs = new Map<string, Partial<PlotAttributes>>();

/** Schnittstelle zum Speichern der Aufgaben-Antworten (Web: Server, App: Gerät). */
export type PlotTaskApi = {
  answers: Record<string, string>;
  setAnswer: (fnId: string, expr: string) => void;
  checked: boolean;
  check: () => void;
  clear: () => void;
  /** Darf hier nichts eintragen (z. B. keine Gruppe) */
  readOnly: boolean;
  /** Speicherart "Nicht speichern – nur Lösungen" */
  solutionOnly: boolean;
  /** Zusätzliches in der Kopfzeile (Speicherart, Gruppe, Ergebnisse) */
  headerExtras?: ReactNode;
  /** Speicherstatus rechts unten */
  status?: ReactNode;
  /** Hinweis über dem Graphen (z. B. "keine Gruppe") */
  notice?: ReactNode;
};

type Props = NodeViewProps & {
  /** Schreibrecht (auch im Lesemodus): Regler/Ansicht für alle speichern */
  canControl: boolean;
  task?: PlotTaskApi;
  /** Gruppen für die Speicherart "pro Gruppe" (nur Web) */
  loadGroups?: () => Promise<{ id: string; name: string }[]>;
};

export default function PlotBlock(props: Props) {
  const { node, editor, updateAttributes, selected, canControl, task: taskApi } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as PlotAttributes;
  const plotId = attrs.plotId || "";
  const editing = useEditable(editor);
  const functions: PlotFunction[] = Array.isArray(attrs.functions) ? attrs.functions : [];
  const settings = useMemo(() => normalizeSettings(attrs.settings), [attrs.settings]);
  const savedView = useMemo(() => normalizeView(attrs.view), [attrs.view]);
  const task = useMemo(() => normalizePlotTask(attrs.task), [attrs.task]);
  const taskFns = functions.filter((f) => f.task);
  const taskMode = taskFns.length > 0;

  const [localView, setLocalView] = useState<PlotView | null>(null);
  const [localParams, setLocalParams] = useState<Record<string, number>>({});
  const [hiddenToggle, setHiddenToggle] = useState<Record<string, boolean>>({});
  const [showTable, setShowTable] = useState<boolean | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [editOpen, setEditOpenState] = useState(() => !!plotId && openDialogs.has(plotId));
  const setEditOpen = (open: boolean) => {
    if (open) {
      if (!openDialogs.has(plotId)) openDialogs.set(plotId, {});
    } else openDialogs.delete(plotId);
    setEditOpenState(open);
  };
  const [playing, setPlaying] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(640);
  const wrapRef = useRef<HTMLDivElement>(null);

  const canExplore = canControl || editing || settings.explore;
  const seeSolutions = editing || showSolution || !!taskApi?.solutionOnly;

  // Parameter: gespeicherte Werte, lokal überschrieben (Ziehen, Animation)
  const baseParams = useMemo(() => (Array.isArray(attrs.params) ? (attrs.params as PlotParam[]) : []), [attrs.params]);
  const values = useMemo(() => ({ ...paramValues(baseParams), ...localParams }), [baseParams, localParams]);
  const plot = useMemo(() => compilePlot(functions, values, attrs.points || []), [functions, values, attrs.points]);
  const params = useMemo(() => syncParams(baseParams, plot.paramNames), [baseParams, plot.paramNames]);

  // Sichtbarkeit: in den Einstellungen ausgeblendet, lokal umschaltbar
  const isHidden = (f: PlotFunction) => !!f.hidden !== !!hiddenToggle[f.id];
  const visiblePlot = useMemo(
    () => ({ ...plot, entries: plot.entries.map((e) => ({ ...e, fn: { ...e.fn, hidden: isHidden(e.fn) } })) }),
    [plot, hiddenToggle],
  );

  // Ansicht, bei gleicher Achseneinheit an die Breite angepasst
  let view = localView ?? savedView;
  const height = full ? Math.max(300, (typeof window !== "undefined" ? window.innerHeight : 800) - 260) : settings.height;
  if (settings.equalAxes && width > 0) {
    const cy = (view.yMin + view.yMax) / 2;
    const span = ((view.xMax - view.xMin) * height) / width;
    view = { ...view, yMin: cy - span / 2, yMax: cy + span / 2 };
  }

  // Antworten der Lernenden als gestrichelte Graphen
  const answerChecks = useMemo(() => {
    const out: Record<string, { entry: PlotEntry; fn: ((x: number) => number) | null; error: string | null; ok: boolean }> = {};
    if (!taskMode) return out;
    for (const e of plot.entries) {
      if (!e.fn.task) continue;
      const src = taskApi?.answers[e.fn.id] ?? "";
      const { fn, error } = compilePlotAnswer(src, e.variable);
      const lo = Math.max(savedView.xMin, e.domain[0]);
      const hi = Math.min(savedView.xMax, e.domain[1]);
      const ok = !!fn && !e.error && samePlotFunction(fn, e.compiled, [lo, hi], task.tolerance);
      out[e.fn.id] = { entry: e, fn, error, ok };
    }
    return out;
  }, [plot, taskApi?.answers, taskMode, savedView, task.tolerance]);

  const drawPlot = useMemo(() => {
    if (!taskMode || !task.showGraph || taskApi?.solutionOnly) return visiblePlot;
    const extra: PlotEntry[] = [];
    for (const [id, c] of Object.entries(answerChecks)) {
      if (!c.fn || c.entry.fn.hidden) continue;
      extra.push({
        ...c.entry,
        name: `${c.entry.name}*`,
        fn: { ...c.entry.fn, id: `answer-${id}`, dashed: true, hidden: isHidden(c.entry.fn) },
        compiled: c.fn,
        error: null,
      });
    }
    return { ...visiblePlot, entries: [...visiblePlot.entries, ...extra] };
  }, [visiblePlot, answerChecks, taskMode, task.showGraph, taskApi?.solutionOnly]);

  const special = useMemo(() => findSpecialPoints(visiblePlot, view, settings), [visiblePlot, view.xMin, view.xMax, view.yMin, view.yMax, settings]);

  const points: DrawnPoint[] = useMemo(
    () =>
      (attrs.points || []).map((p, i) => ({
        id: p.id,
        x: evaluatePlotValue(p.x, plot.scope),
        y: evaluatePlotValue(p.y, plot.scope),
        label: p.label || "",
        color: p.color || "#343a40",
        index: i,
      })),
    [attrs.points, plot],
  );

  // Nach dem Einfügen gleich die Einstellungen öffnen
  useEffect(() => {
    const storage = (editor.storage as any)?.plot;
    if (storage?.autoOpenId && storage.autoOpenId === plotId && editing) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [plotId]);

  // Gespeicherte Ansicht geändert (z. B. von der Lehrkraft): lokale verwerfen
  useEffect(() => setLocalView(null), [attrs.view]);
  useEffect(() => setLocalParams({}), [attrs.params]);

  // Parameter-Animation (hin und her zwischen min und max)
  useEffect(() => {
    if (!playing) return;
    const p = params.find((x) => x.name === playing);
    if (!p) return;
    let dir = 1;
    let v = values[p.name] ?? p.value;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      v += dir * ((p.max - p.min) / 4000) * dt;
      if (v >= p.max) {
        v = p.max;
        dir = -1;
      } else if (v <= p.min) {
        v = p.min;
        dir = 1;
      }
      setLocalParams((cur) => ({ ...cur, [p.name]: v }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    else wrapRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  // --- Änderungen speichern ------------------------------------------------

  const saveFunctions = (next: PlotFunction[]) => {
    const compiled = compilePlot(next, values, attrs.points || []);
    updateAttributes({ functions: next, params: syncParams(baseParams, compiled.paramNames) });
  };

  const commitParam = (name: string, value: number) => {
    if (!canControl) return;
    const next = params.map((p) => (p.name === name ? { ...p, value: Number(value.toPrecision(10)) } : p));
    updateAttributes({ params: next });
  };

  const changeView = (v: PlotView) => {
    if (!canExplore) return;
    setLocalView(normalizeView(v));
  };

  const viewChanged = !!localView;
  const paramsChanged = Object.keys(localParams).length > 0;

  const addFunction = () => {
    const used = new Set(functions.map((f) => f.color));
    const color = PLOT_COLORS.find((c) => !used.has(c)) ?? PLOT_COLORS[functions.length % PLOT_COLORS.length];
    saveFunctions([...functions, { id: createPlotId(), expr: "", color }]);
  };

  const tableOn = showTable ?? settings.table;
  const tableEntries = plot.entries.filter((e) => !e.error && e.node && !isHidden(e.fn) && (!e.fn.task || seeSolutions));
  const tableXs = tableOn ? plotTableXs(settings) : [];
  const listPoints = special.filter((p) => {
    // Aufgabenmodus: besondere Punkte gesuchter Funktionen bleiben erlaubt,
    // sie helfen beim Ablesen. Nichts zu verbergen.
    return Number.isFinite(p.x) && Number.isFinite(p.y);
  });

  const score = taskMode ? Object.values(answerChecks).filter((c) => c.ok).length : 0;

  return (
    <NodeViewWrapper
      ref={wrapRef}
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-plot-id={plotId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconMathFunction size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || (taskMode ? t("Find the function") : t("Functions"))}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-plot-interactive>
          {taskApi?.headerExtras}
          {canExplore && (
            <>
              <Tooltip label={t("Zoom in")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => changeView(zoomView(view, 0.8))} aria-label={t("Zoom in")}>
                  <IconZoomIn size={18} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Zoom out")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => changeView(zoomView(view, 1.25))} aria-label={t("Zoom out")}>
                  <IconZoomOut size={18} />
                </ActionIcon>
              </Tooltip>
            </>
          )}
          {(viewChanged || paramsChanged) && (
            <Tooltip label={t("Back to the saved view")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => {
                  setLocalView(null);
                  setLocalParams({});
                  setPlaying(null);
                }}
                aria-label={t("Back to the saved view")}
              >
                <IconFocusCentered size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canControl && viewChanged && (
            <Tooltip label={t("Save this view for everyone")} withArrow>
              <ActionIcon
                variant="subtle"
                color="blue"
                onClick={() => {
                  const v = localView!;
                  updateAttributes({ view: { xMin: round(v.xMin), xMax: round(v.xMax), yMin: round(v.yMin), yMax: round(v.yMax) } });
                  setLocalView(null);
                }}
                aria-label={t("Save this view for everyone")}
              >
                <IconDeviceFloppy size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={tableOn ? t("Hide value table") : t("Show value table")} withArrow>
            <ActionIcon
              variant={tableOn ? "light" : "subtle"}
              color="gray"
              onClick={() => setShowTable(!tableOn)}
              aria-label={t("Value table")}
            >
              <IconTable size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={full ? t("Exit full screen") : t("Full screen")} withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={toggleFull} aria-label={full ? t("Exit full screen") : t("Full screen")}>
              {full ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </ActionIcon>
          </Tooltip>
          {editing && (
            <Tooltip label={t("Edit functions")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit functions")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {taskMode && (
        <div className={classes.taskBox} data-plot-interactive>
          <Group gap={6} wrap="nowrap" className={classes.taskHead}>
            <IconTarget size={16} className={classes.taskIcon} />
            <Text fw={600} size="sm">
              {t("Task")}
            </Text>
            {editing && (
              <Text size="xs" c="dimmed">
                {t("Readers see the graphs and enter the sought terms here.")}
              </Text>
            )}
          </Group>
          {task.prompt.trim() && (
            <Text size="sm" className={classes.prompt}>
              {task.prompt}
            </Text>
          )}
          {taskApi?.notice}
          {!editing && !seeSolutions && (
            <div className={classes.answers}>
              {plot.entries
                .filter((e) => e.fn.task)
                .map((e) => {
                  const check = answerChecks[e.fn.id];
                  const given = (taskApi?.answers[e.fn.id] ?? "").trim() !== "";
                  return (
                    <div key={e.fn.id} className={classes.fnRow}>
                      <span className={classes.swatch} style={{ background: e.fn.color, borderColor: e.fn.color }} />
                      <Text className={classes.term} style={{ whiteSpace: "nowrap" }}>
                        {e.name}({e.variable}) =
                      </Text>
                      <FunctionInput
                        value={taskApi?.answers[e.fn.id] ?? ""}
                        error={check?.error ?? null}
                        placeholder={t("Enter the term")}
                        disabled={!taskApi || taskApi.readOnly}
                        live
                        onCommit={(expr) => taskApi?.setAnswer(e.fn.id, expr)}
                      />
                      <span className={classes.checkSlot}>
                        {taskApi?.checked && given &&
                          (check?.ok ? (
                            <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />
                          ) : (
                            <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />
                          ))}
                      </span>
                    </div>
                  );
                })}
            </div>
          )}
          {taskApi && !editing && (
            <Group justify="space-between" mt="sm">
          <Group gap="xs">
            {task.allowCheck && !taskApi.solutionOnly && !taskApi.readOnly && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={taskApi.check}>
                {t("Check")}
              </Button>
            )}
            {(task.allowSolution || canControl) && !taskApi.solutionOnly && !editing && (
              <Button
                size="xs"
                variant="default"
                leftSection={showSolution ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                onClick={() => setShowSolution((v) => !v)}
              >
                {showSolution ? t("Hide solution") : t("Show solution")}
              </Button>
            )}
            {!taskApi.readOnly && !taskApi.solutionOnly && Object.values(taskApi.answers).some((a) => a.trim()) && (
              <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={taskApi.clear}>
                {t("Start over")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {taskApi.checked && (
              <Badge
                variant="light"
                color={score === taskFns.length ? "green" : score === 0 ? "red" : "yellow"}
                tt="none"
              >
                {t("{{correct}} of {{total}} correct", { correct: score, total: taskFns.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {taskApi.status}
            </Text>
          </Group>
        </Group>
          )}
        </div>
      )}

      {/* Funktionsliste */}
      <div className={classes.fnList} data-plot-interactive>
        {plot.entries.map((e) => {
          const hidden = isHidden(e.fn);
          const isTask = !!e.fn.task;
          // Gesuchte Funktionen stehen im Aufgabenkasten
          if (isTask && !seeSolutions && !editing) return null;
          return (
            <div key={e.fn.id} className={classes.fnRow}>
              <Tooltip label={hidden ? t("Show graph") : t("Hide graph")} withArrow>
                <button
                  type="button"
                  className={clsx(classes.swatch, hidden && classes.swatchOff)}
                  style={{ background: e.fn.color, borderColor: e.fn.color }}
                  onClick={() => setHiddenToggle((h) => ({ ...h, [e.fn.id]: !h[e.fn.id] }))}
                  aria-label={hidden ? t("Show graph") : t("Hide graph")}
                />
              </Tooltip>
              {editing ? (
                <FunctionInput
                  value={e.fn.expr}
                  error={e.error && (e.fn.expr || "").trim() ? e.error : null}
                  placeholder={t("e.g. f(x) = 2x + 1")}
                  onCommit={(expr) => saveFunctions(functions.map((f) => (f.id === e.fn.id ? { ...f, expr } : f)))}
                  rightLabel={isTask ? t("Sought") : undefined}
                />
              ) : (
                <Text className={clsx(classes.term, hidden && classes.fnHidden)}>
                  {e.error ? (
                    <>
                      {e.fn.expr}{" "}
                      <Text span size="xs" c="red">
                        ({e.error})
                      </Text>
                    </>
                  ) : (
                    e.pretty
                  )}
                  {isTask && seeSolutions && !editing && (
                    <Badge ml={8} size="xs" variant="light" color="grape" tt="none">
                      {t("Solution")}
                    </Badge>
                  )}
                </Text>
              )}
              {editing && (
                <Tooltip label={t("Delete function")} withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    onClick={() => saveFunctions(functions.filter((f) => f.id !== e.fn.id))}
                    aria-label={t("Delete function")}
                  >
                    <IconTrash size={15} />
                  </ActionIcon>
                </Tooltip>
              )}
            </div>
          );
        })}
        {editing && (
          <Group gap="xs">
            <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={addFunction}>
              {t("Add function")}
            </Button>
          </Group>
        )}
        {!plot.entries.length && !editing && (
          <Text size="sm" c="dimmed">
            {t("No functions yet.")}
          </Text>
        )}
      </div>

      {/* Schieberegler */}
      {params.length > 0 && (
        <div className={classes.params} data-plot-interactive>
          {params.map((p) => {
            const v = values[p.name] ?? p.value;
            return (
              <div key={p.name} className={classes.paramRow}>
                <Text size="sm" className={classes.paramName}>
                  <i>{p.name}</i> = {formatPlotNumber(v, decimals(p.step))}
                </Text>
                <Slider
                  style={{ flex: 1 }}
                  size="sm"
                  min={p.min}
                  max={p.max}
                  step={p.step || 0.1}
                  value={Math.min(p.max, Math.max(p.min, v))}
                  disabled={!canExplore}
                  label={(x) => formatPlotNumber(x, decimals(p.step))}
                  onChange={(x) => {
                    setPlaying(null);
                    setLocalParams((cur) => ({ ...cur, [p.name]: x }));
                  }}
                  onChangeEnd={(x) => commitParam(p.name, x)}
                  aria-label={p.name}
                />
                {canExplore && (
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    onClick={() => {
                      if (playing === p.name) {
                        setPlaying(null);
                        if (canControl) commitParam(p.name, values[p.name] ?? p.value);
                      } else setPlaying(p.name);
                    }}
                    aria-label={playing === p.name ? t("Stop animation") : t("Animate")}
                  >
                    {playing === p.name ? <IconPlayerPause size={15} /> : <IconPlayerPlay size={15} />}
                  </ActionIcon>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PlotCanvas
        plot={drawPlot}
        view={view}
        height={height}
        grid={settings.grid}
        xLabel={settings.xLabel}
        yLabel={settings.yLabel}
        special={special}
        points={points}
        interactive={canExplore}
        onViewChange={changeView}
        onWidth={setWidth}
      />
      {canExplore && (
        <Text size="xs" c="dimmed" className={classes.hint}>
          {t("Drag to move. Zoom with two fingers, Ctrl + mouse wheel or the magnifier buttons.")}
        </Text>
      )}

      {/* Besondere Punkte */}
      {listPoints.length > 0 && (
        <div className={classes.pointsList}>
          {groupSpecial(listPoints).map((g) => (
            <Text key={g.key} size="sm">
              <Text span fw={600} style={{ color: g.color }}>
                {specialPointLabel(g.kind, g.points.length > 1)}{" "}
                {g.fns}:
              </Text>{" "}
              {g.points.map((p) => formatPoint(p.x, p.y)).join(", ")}
            </Text>
          ))}
        </div>
      )}

      {/* Wertetabelle */}
      {tableOn && tableEntries.length > 0 && (
        <div className={classes.tableWrap}>
          <table className={classes.table}>
            <tbody>
              <tr>
                <th>
                  <i>{tableEntries[0]?.variable || "x"}</i>
                </th>
                {tableXs.map((x) => (
                  <th key={x}>{formatPlotNumber(x, 3)}</th>
                ))}
              </tr>
              {tableEntries.map((e) => (
                <tr key={e.fn.id}>
                  <th style={{ color: e.fn.color }}>
                    {e.name}({e.variable})
                  </th>
                  {tableXs.map((x) => (
                    <td key={x}>{formatPlotNumber(e.compiled(x), 3)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editOpen && (
        <PlotEditModal
          opened={editOpen}
          attrs={attrs}
          draft={openDialogs.get(plotId)}
          onDraft={(d) => {
            if (openDialogs.has(plotId)) openDialogs.set(plotId, d);
          }}
          loadGroups={props.loadGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setLocalView(null);
            setLocalParams({});
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

/**
 * Bearbeiten/Lesen: setEditable(…, false) löst keine Transaktion aus, darum
 * das contenteditable-Attribut des Editors beobachten.
 */
function useEditable(editor: NodeViewProps["editor"]) {
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    let dom: HTMLElement | null = null;
    try {
      dom = editor.view.dom as HTMLElement;
    } catch {
      return;
    }
    const sync = () => setEditable(editor.isEditable);
    const mo = new MutationObserver(sync);
    mo.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    editor.on("transaction", sync);
    sync();
    return () => {
      mo.disconnect();
      editor.off("transaction", sync);
    };
  }, [editor]);
  return editable;
}

function round(v: number) {
  return Number(v.toPrecision(6));
}

function decimals(step: number) {
  if (!step || step >= 1) return 0;
  return Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
}

function groupSpecial(points: ReturnType<typeof findSpecialPoints>) {
  const groups = new Map<string, { key: string; kind: (typeof points)[number]["kind"]; fns: string; color: string; points: typeof points }>();
  for (const p of points) {
    const fns = p.kind === "intersection" ? p.fns.join(" ∩ ") : p.fns.join(", ");
    const key = `${p.kind}:${fns}`;
    if (!groups.has(key)) groups.set(key, { key, kind: p.kind, fns, color: p.color, points: [] });
    groups.get(key)!.points.push(p);
  }
  return [...groups.values()];
}

/** Eingabefeld für Terme: übernimmt bei Enter/Verlassen (live: sofort). */
function FunctionInput(props: {
  value: string;
  error: string | null;
  placeholder?: string;
  disabled?: boolean;
  live?: boolean;
  rightLabel?: string;
  onCommit: (v: string) => void;
}) {
  const [text, setText] = useState(props.value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(props.value);
  }, [props.value]);
  const commit = () => {
    if (text !== props.value) props.onCommit(text);
  };
  return (
    <TextInput
      className={classes.fnInput}
      size="xs"
      value={text}
      placeholder={props.placeholder}
      disabled={props.disabled}
      error={props.error || undefined}
      spellCheck={false}
      autoComplete="off"
      rightSection={
        props.rightLabel ? (
          <Text size="10px" c="grape" fw={600} pr={6}>
            {props.rightLabel}
          </Text>
        ) : undefined
      }
      rightSectionWidth={props.rightLabel ? 70 : undefined}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onChange={(e) => {
        const v = e.currentTarget.value;
        setText(v);
        if (props.live) props.onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
    />
  );
}
