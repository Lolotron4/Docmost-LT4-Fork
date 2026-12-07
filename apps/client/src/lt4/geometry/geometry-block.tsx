// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Geometrie-Block: Zeichenfläche mit Werkzeugleiste (Punkt, Strecke, Kreis,
 * Vieleck, Winkel, Senkrechte, Spiegelung …), Objektliste und Schritt-für-
 * Schritt-Wiedergabe. Wer die Seite bearbeitet, konstruiert für alle; Lesende
 * dürfen (je nach Einstellung) Punkte ziehen und selbst weiterkonstruieren –
 * das bleibt nur bei ihnen (Browser bzw. Gerät).
 * Wird von der Web-Version und der LT4-Docs-App genutzt, darum nur relative Importe.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import {
  ActionIcon,
  Badge,
  Button,
  ColorSwatch,
  Group,
  Menu,
  NumberInput,
  Slider,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconAngle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCheck,
  IconChevronDown,
  IconCircle,
  IconCircleDashed,
  IconDeviceFloppy,
  IconDots,
  IconEraser,
  IconEye,
  IconEyeOff,
  IconFlipVertical,
  IconFocusCentered,
  IconHexagon,
  IconLineDashed,
  IconList,
  IconMaximize,
  IconMinimize,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerTrackNext,
  IconPlayerTrackPrev,
  IconPoint,
  IconPointer,
  IconPolygon,
  IconRotate,
  IconRuler,
  IconSettings,
  IconTag,
  IconTrash,
  IconTriangle,
  IconX,
  type Icon,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type GeoObject,
  type GeoView,
  type GeometryAttributes,
  GEO_COLORS,
  GEO_TYPE_NAMES,
  computeGeometry,
  freeBasePoints,
  geoDependents,
  geoMeasureText,
  normalizeGeoObjects,
  normalizeGeoSettings,
  normalizeGeoView,
  projectOnShape,
} from "@docmost/editor-ext";
import GeometryCanvas, { type GeoPointerInfo, geoGridSteps, zoomGeoView } from "./geometry-canvas";
import GeometryEditModal from "./geometry-edit-modal";
import { TOOL_DEFS, TOOL_GROUPS, type ToolContext, type ToolId, toolAccepts, toolPreview, toolTap } from "./geometry-tools";
import classes from "./geometry.module.css";
import {
  IconGeoAngleBisector,
  IconGeoBisector,
  IconGeoIntersect,
  IconGeoLine,
  IconGeoMidpoint,
  IconGeoParallel,
  IconGeoPerpendicular,
  IconGeoRay,
  IconGeoReflectPoint,
  IconGeoSegment,
  IconGeoSegmentFixed,
  IconGeoTranslate,
} from "./geometry-icons";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

const TOOL_ICONS: Record<ToolId, Icon | ((p: { size?: number }) => React.ReactElement)> = {
  move: IconPointer,
  point: IconPoint,
  intersect: IconGeoIntersect,
  midpoint: IconGeoMidpoint,
  segment: IconGeoSegment,
  segmentFixed: IconGeoSegmentFixed,
  line: IconGeoLine,
  ray: IconGeoRay,
  polygon: IconPolygon,
  regularPolygon: IconHexagon,
  circle: IconCircle,
  circleR: IconCircleDashed,
  angle: IconAngle,
  measure: IconRuler,
  perpendicular: IconGeoPerpendicular,
  parallel: IconGeoParallel,
  bisector: IconGeoBisector,
  angleBisector: IconGeoAngleBisector,
  reflectLine: IconFlipVertical,
  reflectPoint: IconGeoReflectPoint,
  rotate: IconRotate,
  translate: IconGeoTranslate,
  delete: IconEraser,
};

/** Englische Schlüssel der Typnamen (übersetzt über i18n) */
const TYPE_LABELS: Record<GeoObject["type"], string> = {
  point: "Point",
  pointOn: "Point on object",
  midpoint: "Midpoint",
  intersection: "Intersection",
  segment: "Segment",
  line: "Line",
  ray: "Ray",
  circle: "Circle",
  circleR: "Circle with radius",
  polygon: "Polygon",
  regularPolygon: "Regular polygon",
  angle: "Angle",
  perpendicular: "Perpendicular line",
  parallel: "Parallel line",
  bisector: "Perpendicular bisector",
  angleBisector: "Angle bisector",
  reflectLine: "Reflect in line",
  reflectPoint: "Reflect in point",
  rotate: "Rotate around point",
  translate: "Translate",
};
void GEO_TYPE_NAMES;

/**
 * Zustand außerhalb der Ansicht: Die gemeinsame Bearbeitung baut Block-
 * Ansichten beim Abgleich neu auf; Werkzeug, Farbe und Dialog bleiben so.
 */
const memory = new Map<string, { tool?: ToolId; color?: string; dialog?: Partial<GeometryAttributes> | null; values?: Partial<Record<ToolId, number>> }>();
const mem = (id: string) => {
  if (!memory.has(id)) memory.set(id, {});
  return memory.get(id)!;
};

type Overrides = Record<string, { x?: number; y?: number; t?: number }>;
type HistoryEntry = { target: "base" | "own"; before: GeoObject[]; after: GeoObject[] };

type Props = NodeViewProps & {
  /** Schreibrecht (auch im Lesemodus): Ansicht für alle speichern */
  canControl: boolean;
};

const ownKey = (id: string) => `lt4-geometry-own:${id}`;
function readOwn(id: string): GeoObject[] {
  if (!id) return [];
  try {
    return JSON.parse(localStorage.getItem(ownKey(id)) || "[]");
  } catch {
    return [];
  }
}
function writeOwn(id: string, list: GeoObject[]) {
  try {
    if (list.length) localStorage.setItem(ownKey(id), JSON.stringify(list));
    else localStorage.removeItem(ownKey(id));
  } catch {
    /* egal */
  }
}

export default function GeometryBlock(props: Props) {
  const { node, editor, updateAttributes, selected, canControl } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as GeometryAttributes;
  const geoId = attrs.geoId || "";
  const editing = useEditable(editor);
  const base = useMemo(() => normalizeGeoObjects(attrs.objects), [attrs.objects]);
  const settings = useMemo(() => normalizeGeoSettings(attrs.settings), [attrs.settings]);
  const savedView = useMemo(() => normalizeGeoView(attrs.view), [attrs.view]);

  const [own, setOwnState] = useState<GeoObject[]>(() => readOwn(geoId));
  const constructing = editing || settings.readersConstruct;
  const [tool, setToolState] = useState<ToolId>(() => mem(geoId).tool ?? "move");
  const [color, setColorState] = useState<string>(() => mem(geoId).color ?? GEO_COLORS[0]);
  const [values, setValues] = useState<Partial<Record<ToolId, number>>>(() => mem(geoId).values ?? {});
  const [picked, setPicked] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mouse, setMouse] = useState<{ x: number; y: number } | null>(null);
  const [overrides, setOverrides] = useState<Overrides>({});
  const [localView, setLocalView] = useState<GeoView | null>(null);
  const [showList, setShowList] = useState<boolean | null>(null);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(640);
  const [editOpen, setEditOpenState] = useState(() => !!geoId && !!mem(geoId).dialog);
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [, force] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const undoStack = useRef<HistoryEntry[]>([]);
  const redoStack = useRef<HistoryEntry[]>([]);
  const dragRef = useRef<{ ids: string[]; start: Record<string, { x: number; y: number }>; from: { x: number; y: number }; pointOn?: string } | null>(null);

  const setTool = (tl: ToolId) => {
    mem(geoId).tool = tl;
    setToolState(tl);
    setPicked([]);
  };
  const setColor = (c: string) => {
    mem(geoId).color = c;
    setColorState(c);
  };
  const setEditOpen = (open: boolean) => {
    mem(geoId).dialog = open ? mem(geoId).dialog ?? {} : null;
    setEditOpenState(open);
  };
  const toolValue = (tl: ToolId) => values[tl] ?? TOOL_DEFS[tl].value?.def ?? 0;

  // Lesende: ohne Konstruktionsrecht nur Bewegen
  const activeTool: ToolId = constructing ? tool : "move";

  const objects = useMemo(() => (own.length ? [...base, ...own] : base), [base, own]);
  const computed = useMemo(() => computeGeometry(objects, overrides), [objects, overrides]);
  const baseIds = useMemo(() => new Set(base.map((o) => o.id)), [base]);

  // Gespeicherte Änderungen (z. B. von anderen) verwerfen lokale Zwischenstände
  useEffect(() => setLocalView(null), [attrs.view]);
  useEffect(() => {
    setOverrides((cur) => (editing ? {} : cur));
    setPicked((p) => p.filter((id) => objects.some((o) => o.id === id)));
  }, [attrs.objects]);
  useEffect(() => {
    if (!constructing) setPicked([]);
  }, [constructing]);

  // Nach dem Einfügen: gleich mit dem Punkt-Werkzeug loslegen
  useEffect(() => {
    const storage = (editor.storage as any)?.geometry;
    if (storage?.autoOpenId && storage.autoOpenId === geoId && editing) {
      storage.autoOpenId = null;
      setTool("point");
    }
  }, [geoId]);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // --- Ansicht ---------------------------------------------------------------

  const height = full ? Math.max(320, (typeof window !== "undefined" ? window.innerHeight : 800) - 220) : settings.height;
  let view = localView ?? savedView;
  if (width > 0) {
    // gleiche Einheit auf beiden Achsen; der gespeicherte Ausschnitt passt ganz hinein
    const k = Math.max((view.xMax - view.xMin) / width, (view.yMax - view.yMin) / height);
    const cx = (view.xMin + view.xMax) / 2;
    const cy = (view.yMin + view.yMax) / 2;
    view = { xMin: cx - (k * width) / 2, xMax: cx + (k * width) / 2, yMin: cy - (k * height) / 2, yMax: cy + (k * height) / 2 };
  }
  const canPan = canControl || editing || settings.explore || constructing;
  const changeView = (v: GeoView) => {
    if (!canPan) return;
    setLocalView(normalizeGeoView(v));
  };
  const snapStep = settings.snap ? geoGridSteps(view, width).minor : 0;

  // --- Schritt für Schritt ---------------------------------------------------

  const stepList = useMemo(() => base.filter((o) => !o.hidden), [base]);
  const stepsOn = settings.steps && !editing && stepList.length > 1;
  const curStep = stepsOn ? Math.max(1, Math.min(stepList.length, step ?? stepList.length)) : stepList.length;
  const visibleIds = useMemo(() => {
    if (!stepsOn) return null;
    const lastId = stepList[curStep - 1]?.id;
    const idx = base.findIndex((o) => o.id === lastId);
    const set = new Set(base.slice(0, idx + 1).map((o) => o.id));
    own.forEach((o) => set.add(o.id));
    return set;
  }, [stepsOn, curStep, base, own, stepList]);

  useEffect(() => {
    if (!playing || !stepsOn) return;
    const tm = setInterval(() => {
      setStep((s) => {
        const cur = s ?? stepList.length;
        if (cur >= stepList.length) {
          setPlaying(false);
          return cur;
        }
        return cur + 1;
      });
    }, 1100);
    return () => clearInterval(tm);
  }, [playing, stepsOn, stepList.length]);

  // --- Speichern -------------------------------------------------------------

  const baseRef = useRef(base);
  baseRef.current = base;
  const ownRef = useRef(own);
  ownRef.current = own;

  const writeTarget = (target: "base" | "own", next: GeoObject[]) => {
    if (target === "base") {
      baseRef.current = next;
      updateAttributes({ objects: next });
    } else {
      ownRef.current = next;
      setOwnState(next);
      writeOwn(geoId, next);
    }
  };
  const apply = (target: "base" | "own", next: GeoObject[]) => {
    const before = target === "base" ? baseRef.current : ownRef.current;
    if (JSON.stringify(before) === JSON.stringify(next)) return;
    undoStack.current.push({ target, before, after: next });
    if (undoStack.current.length > 100) undoStack.current.shift();
    redoStack.current = [];
    writeTarget(target, next);
  };
  const target: "base" | "own" = editing ? "base" : "own";
  const canModify = (id: string) => (editing ? baseIds.has(id) || own.some((o) => o.id === id) : own.some((o) => o.id === id));

  const undo = () => {
    const e = undoStack.current.pop();
    if (!e) return;
    redoStack.current.push(e);
    writeTarget(e.target, e.before);
    setPicked([]);
    force((n) => n + 1);
  };
  const redo = () => {
    const e = redoStack.current.pop();
    if (!e) return;
    undoStack.current.push(e);
    writeTarget(e.target, e.after);
    force((n) => n + 1);
  };

  /** Objekte entfernen (samt allem, was darauf aufbaut). */
  const removeObjects = (ids: string[]) => {
    const all = [...baseRef.current, ...ownRef.current];
    const dead = geoDependents(all, ids);
    // Lesende dürfen nur Eigenes löschen; hängen fremde Objekte dran, bleibt alles
    if (!editing && baseRef.current.some((o) => dead.has(o.id))) return;
    if (baseRef.current.some((o) => dead.has(o.id))) apply("base", baseRef.current.filter((o) => !dead.has(o.id)));
    if (ownRef.current.some((o) => dead.has(o.id))) {
      const next = ownRef.current.filter((o) => !dead.has(o.id));
      if (editing) writeTarget("own", next);
      else apply("own", next);
    }
    if (selectedId && dead.has(selectedId)) setSelectedId(null);
  };

  const patchObject = (id: string, patch: Partial<GeoObject>) => {
    const inBase = baseRef.current.some((o) => o.id === id);
    if (inBase && !editing) return;
    const tg = inBase ? "base" : "own";
    const list = inBase ? baseRef.current : ownRef.current;
    apply(tg, list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  };

  // --- Werkzeuge -------------------------------------------------------------

  const ctx: ToolContext = {
    objects,
    computed,
    snap: snapStep,
    color,
    value: toolValue(activeTool),
    canModify,
  };

  const onTap = (info: GeoPointerInfo) => {
    wrapRef.current?.querySelector<SVGSVGElement>("svg")?.focus({ preventScroll: true });
    const hits = visibleIds ? info.hits.filter((h) => visibleIds.has(h)) : info.hits;
    const res = toolTap(activeTool, picked, { ...info, hits }, ctx);
    if (res.add?.length) apply(target, [...(target === "base" ? baseRef.current : ownRef.current), ...res.add]);
    if (res.patch) for (const [id, p] of Object.entries(res.patch)) patchObject(id, p);
    if (res.remove?.length) removeObjects(res.remove);
    if (res.select !== undefined) setSelectedId(res.select);
    setPicked(res.picked);
  };

  const draggablePoint = (id: string) => {
    const o = objects.find((x) => x.id === id);
    if (!o || (o.type !== "point" && o.type !== "pointOn") || o.fixed) return false;
    if (own.some((x) => x.id === id)) return true;
    return editing || settings.readersDrag;
  };

  const onDragStart = (info: GeoPointerInfo) => {
    const hits = visibleIds ? info.hits.filter((h) => visibleIds.has(h)) : info.hits;
    const pointHit = hits.find((h) => computed.get(h)?.kind === "point");
    if (pointHit && draggablePoint(pointHit)) {
      const o = objects.find((x) => x.id === pointHit)!;
      const s = computed.get(pointHit)!;
      if (s.kind !== "point") return false;
      dragRef.current = { ids: [pointHit], start: { [pointHit]: { x: s.x, y: s.y } }, from: { x: info.x, y: info.y }, pointOn: o.type === "pointOn" ? pointHit : undefined };
      setSelectedId(pointHit);
      return true;
    }
    // Ganze Figur verschieben (nur Bewegen-Werkzeug, freie Eckpunkte)
    if (activeTool !== "move" || pointHit) return false;
    const fig = hits[0] ? objects.find((x) => x.id === hits[0]) : undefined;
    if (!fig) return false;
    const pts = freeBasePoints(fig, objects);
    if (!pts || !pts.every((p) => draggablePoint(p.id))) return false;
    const start: Record<string, { x: number; y: number }> = {};
    for (const p of pts) {
      const s = computed.get(p.id);
      if (s?.kind === "point") start[p.id] = { x: s.x, y: s.y };
    }
    dragRef.current = { ids: Object.keys(start), start, from: { x: info.x, y: info.y } };
    setSelectedId(fig.id);
    return true;
  };

  const snap = (v: number) => (snapStep > 0 ? Number((Math.round(v / snapStep) * snapStep).toPrecision(12)) : v);

  const onDrag = (info: GeoPointerInfo) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.pointOn) {
      const o = objects.find((x) => x.id === d.pointOn)!;
      const host = computed.get(o.refs?.[0] || "");
      const tt = host ? projectOnShape(host, info.x, info.y) : null;
      if (tt !== null) setOverrides((cur) => ({ ...cur, [d.pointOn!]: { t: tt } }));
      return;
    }
    const next: Overrides = {};
    if (d.ids.length === 1) {
      const id = d.ids[0];
      const s = d.start[id];
      next[id] = { x: snap(s.x + info.x - d.from.x), y: snap(s.y + info.y - d.from.y) };
    } else {
      const dx = snap(info.x - d.from.x);
      const dy = snap(info.y - d.from.y);
      for (const id of d.ids) next[id] = { x: d.start[id].x + dx, y: d.start[id].y + dy };
    }
    setOverrides((cur) => ({ ...cur, ...next }));
  };

  const onDragEnd = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    const ids = d.pointOn ? [d.pointOn] : d.ids;
    // Speichern, wenn erlaubt (eigene Objekte bzw. im Bearbeitungsmodus)
    const persistIds = ids.filter((id) => editing || own.some((o) => o.id === id));
    if (!persistIds.length) return;
    const patchList = (list: GeoObject[]) =>
      list.map((o) => {
        const ov = overridesRef.current[o.id];
        if (!ov || !persistIds.includes(o.id)) return o;
        if (o.type === "pointOn" && ov.t !== undefined) return { ...o, value: Number(ov.t.toPrecision(10)) };
        if (o.type === "point" && ov.x !== undefined && ov.y !== undefined) return { ...o, x: Number(ov.x.toPrecision(10)), y: Number(ov.y.toPrecision(10)) };
        return o;
      });
    if (baseRef.current.some((o) => persistIds.includes(o.id))) apply("base", patchList(baseRef.current));
    if (ownRef.current.some((o) => persistIds.includes(o.id))) apply(editing ? "own" : "own", patchList(ownRef.current));
    setOverrides((cur) => {
      const n = { ...cur };
      persistIds.forEach((id) => delete n[id]);
      return n;
    });
  };
  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setPicked([]);
      setSelectedId(null);
    } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId && canModify(selectedId)) {
      e.preventDefault();
      removeObjects([selectedId]);
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
  };

  const preview = useMemo(
    () => (constructing ? toolPreview(activeTool, picked, mouse, ctx) : []),
    [activeTool, picked, mouse, computed, values, constructing],
  );
  const pickedShapes = picked.map((id) => id).filter((id) => computed.has(id));

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    else wrapRef.current?.requestFullscreen?.().catch(() => undefined);
  };

  const listOn = showList ?? (editing || settings.showList);
  const def = TOOL_DEFS[activeTool];
  const hint = def.hints[Math.min(picked.length, def.hints.length - 1)];
  const viewChanged = !!localView;
  const dragged = Object.keys(overrides).length > 0;
  const listObjects = objects.filter((o) => (editing ? true : !o.hidden) && (!visibleIds || visibleIds.has(o.id)));

  return (
    <NodeViewWrapper
      ref={wrapRef}
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-geo-id={geoId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconTriangle size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Geometry")}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-geo-interactive>
          {(viewChanged || dragged) && (
            <Tooltip label={dragged ? t("Reset points and view") : t("Back to the saved view")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => {
                  setLocalView(null);
                  setOverrides({});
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
                  updateAttributes({ view: { xMin: round(view.xMin), xMax: round(view.xMax), yMin: round(view.yMin), yMax: round(view.yMax) } });
                  setLocalView(null);
                }}
                aria-label={t("Save this view for everyone")}
              >
                <IconDeviceFloppy size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canPan && (
            <>
              <Tooltip label={t("Zoom in")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => changeView(zoomGeoView(view, 0.8))} aria-label={t("Zoom in")}>
                  <span className={classes.zoomText}>+</span>
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Zoom out")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => changeView(zoomGeoView(view, 1.25))} aria-label={t("Zoom out")}>
                  <span className={classes.zoomText}>−</span>
                </ActionIcon>
              </Tooltip>
            </>
          )}
          <Tooltip label={listOn ? t("Hide object list") : t("Show object list")} withArrow>
            <ActionIcon variant={listOn ? "light" : "subtle"} color="gray" onClick={() => setShowList(!listOn)} aria-label={t("Object list")}>
              <IconList size={18} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={full ? t("Exit full screen") : t("Full screen")} withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={toggleFull} aria-label={full ? t("Exit full screen") : t("Full screen")}>
              {full ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </ActionIcon>
          </Tooltip>
          {editing && (
            <Tooltip label={t("Geometry settings")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Geometry settings")}>
                <IconSettings size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {constructing && (
        <div className={classes.toolbar} data-geo-interactive>
          <Group gap={4} wrap="wrap">
            {TOOL_GROUPS.map((group) => {
              const activeInGroup = group.includes(activeTool) ? activeTool : group[0];
              const Ico = TOOL_ICONS[activeInGroup];
              const isActive = group.includes(activeTool);
              if (group.length === 1) {
                return (
                  <Tooltip key={group[0]} label={t(TOOL_DEFS[group[0]].label)} withArrow>
                    <ActionIcon
                      size="lg"
                      variant={isActive ? "filled" : "default"}
                      onClick={() => setTool(group[0])}
                      aria-label={t(TOOL_DEFS[group[0]].label)}
                      aria-pressed={isActive}
                    >
                      <Ico size={20} />
                    </ActionIcon>
                  </Tooltip>
                );
              }
              return (
                <Menu key={group[0]} position="bottom-start" withinPortal={!full} shadow="md">
                  <Menu.Target>
                    <Tooltip label={t(TOOL_DEFS[activeInGroup].label)} withArrow>
                      <ActionIcon
                        size="lg"
                        variant={isActive ? "filled" : "default"}
                        className={classes.groupButton}
                        aria-label={t(TOOL_DEFS[activeInGroup].label)}
                        aria-pressed={isActive}
                      >
                        <Ico size={20} />
                        <IconChevronDown size={10} className={classes.groupChevron} />
                      </ActionIcon>
                    </Tooltip>
                  </Menu.Target>
                  <Menu.Dropdown>
                    {group.map((tl) => {
                      const I = TOOL_ICONS[tl];
                      return (
                        <Menu.Item
                          key={tl}
                          leftSection={<I size={16} />}
                          onClick={() => setTool(tl)}
                          rightSection={tl === activeTool ? <IconCheck size={14} /> : undefined}
                        >
                          {t(TOOL_DEFS[tl].label)}
                        </Menu.Item>
                      );
                    })}
                  </Menu.Dropdown>
                </Menu>
              );
            })}
            <span className={classes.toolSep} />
            <Menu position="bottom-start" withinPortal={!full} shadow="md">
              <Menu.Target>
                <Tooltip label={t("Colour for new objects")} withArrow>
                  <ActionIcon size="lg" variant="default" aria-label={t("Colour for new objects")}>
                    <ColorSwatch color={color} size={18} />
                  </ActionIcon>
                </Tooltip>
              </Menu.Target>
              <Menu.Dropdown>
                <Group gap={6} p={6}>
                  {GEO_COLORS.map((c) => (
                    <ColorSwatch key={c} color={c} component="button" onClick={() => setColor(c)} style={{ cursor: "pointer" }}>
                      {c === color && <IconCheck size={12} color="white" />}
                    </ColorSwatch>
                  ))}
                </Group>
              </Menu.Dropdown>
            </Menu>
            <Tooltip label={t("Undo")} withArrow>
              <ActionIcon size="lg" variant="default" onClick={undo} disabled={!undoStack.current.length} aria-label={t("Undo")}>
                <IconArrowBackUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Redo")} withArrow>
              <ActionIcon size="lg" variant="default" onClick={redo} disabled={!redoStack.current.length} aria-label={t("Redo")}>
                <IconArrowForwardUp size={18} />
              </ActionIcon>
            </Tooltip>
            {!editing && own.length > 0 && (
              <Tooltip label={t("Delete my additions")} withArrow>
                <ActionIcon
                  size="lg"
                  variant="default"
                  color="red"
                  onClick={() => apply("own", [])}
                  aria-label={t("Delete my additions")}
                >
                  <IconTrash size={18} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
          <Group gap={8} mt={6} wrap="nowrap" className={classes.hintRow}>
            <Text size="sm" fw={600} style={{ whiteSpace: "nowrap" }}>
              {t(def.label)}:
            </Text>
            <Text size="sm" c="dimmed" style={{ flex: 1, minWidth: 0 }}>
              {t(hint)}
            </Text>
            {def.value && (
              <NumberInput
                size="xs"
                w={110}
                label={undefined}
                aria-label={t(def.value.label)}
                leftSection={<Text size="xs" c="dimmed" pl={4}>{t(def.value.label)}</Text>}
                leftSectionWidth={def.value.label.length * 7 + 14}
                min={def.value.min}
                max={def.value.max}
                step={def.value.step}
                decimalSeparator=","
                suffix={def.value.suffix}
                value={toolValue(activeTool)}
                onChange={(v) => {
                  const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
                  if (!Number.isFinite(n)) return;
                  setValues((cur) => {
                    const next = { ...cur, [activeTool]: n };
                    mem(geoId).values = next;
                    return next;
                  });
                }}
                styles={{ input: { paddingLeft: def.value.label.length * 7 + 18 } }}
              />
            )}
            {activeTool === "polygon" && picked.length >= 3 && (
              <Button size="compact-xs" onClick={() => onTap({ x: 0, y: 0, hits: [picked[0]], unitPerPx: 1 })}>
                {t("Finish polygon")}
              </Button>
            )}
            {picked.length > 0 && (
              <Tooltip label={t("Cancel (Esc)")} withArrow>
                <ActionIcon size="sm" variant="subtle" color="gray" onClick={() => setPicked([])} aria-label={t("Cancel")}>
                  <IconX size={14} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </div>
      )}

      <GeometryCanvas
        objects={objects}
        computed={computed}
        visibleIds={visibleIds}
        view={view}
        height={height}
        settings={settings}
        selectedIds={[...(selectedId ? [selectedId] : []), ...pickedShapes]}
        preview={preview}
        hoverable={(id) => (activeTool === "move" ? draggablePoint(id) || canModify(id) : toolAccepts(activeTool, picked, id, ctx))}
        cursor={activeTool === "move" ? "default" : activeTool === "delete" ? "not-allowed" : "crosshair"}
        pannable={canPan}
        onViewChange={changeView}
        onTap={onTap}
        onDragStart={onDragStart}
        onDrag={onDrag}
        onDragEnd={onDragEnd}
        onHover={(info) => setMouse(info && constructing ? { x: snapHover(info), y: snapHoverY(info) } : null)}
        onKey={onKey}
        onWidth={setWidth}
        ariaLabel={attrs.title || t("Geometry")}
      />

      {!objects.length && (
        <Text size="xs" c="dimmed" className={classes.hint}>
          {editing ? t("Choose a tool above and click into the drawing area.") : t("This construction is still empty.")}
        </Text>
      )}
      {objects.length > 0 && !constructing && settings.readersDrag && base.some((o) => o.type === "point" || o.type === "pointOn") && (
        <Text size="xs" c="dimmed" className={classes.hint}>
          {t("Drag the points – the construction follows. Your changes are only visible to you.")}
        </Text>
      )}
      {!editing && settings.readersConstruct && (
        <Text size="xs" c="dimmed" className={classes.hint}>
          {t("You can add your own construction. It is only saved on this device.")}
        </Text>
      )}

      {stepsOn && (
        <Group gap={6} wrap="nowrap" className={classes.steps} data-geo-interactive>
          <ActionIcon variant="subtle" color="gray" onClick={() => { setPlaying(false); setStep(Math.max(1, curStep - 1)); }} aria-label={t("Previous step")}>
            <IconPlayerTrackPrev size={16} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            color="gray"
            onClick={() => {
              if (playing) setPlaying(false);
              else {
                if (curStep >= stepList.length) setStep(1);
                setPlaying(true);
              }
            }}
            aria-label={playing ? t("Pause") : t("Play construction")}
          >
            {playing ? <IconPlayerPause size={16} /> : <IconPlayerPlay size={16} />}
          </ActionIcon>
          <ActionIcon variant="subtle" color="gray" onClick={() => { setPlaying(false); setStep(Math.min(stepList.length, curStep + 1)); }} aria-label={t("Next step")}>
            <IconPlayerTrackNext size={16} />
          </ActionIcon>
          <Slider
            style={{ flex: 1 }}
            size="sm"
            min={1}
            max={stepList.length}
            step={1}
            value={curStep}
            onChange={(v) => {
              setPlaying(false);
              setStep(v);
            }}
            label={null}
            aria-label={t("Construction step")}
          />
          <Text size="sm" c="dimmed" style={{ whiteSpace: "nowrap" }}>
            {t("Step {{n}} of {{total}}", { n: curStep, total: stepList.length })}
          </Text>
        </Group>
      )}

      {listOn && listObjects.length > 0 && (
        <div className={classes.list} data-geo-interactive>
          {listObjects.map((o) => (
            <ObjectRow
              key={o.id}
              o={o}
              objects={objects}
              computed={computed}
              settings={settings}
              selected={selectedId === o.id}
              mine={own.some((x) => x.id === o.id)}
              canEdit={canModify(o.id)}
              onSelect={() => setSelectedId(selectedId === o.id ? null : o.id)}
              onPatch={(p) => patchObject(o.id, p)}
              onDelete={() => removeObjects([o.id])}
            />
          ))}
        </div>
      )}

      {editOpen && (
        <GeometryEditModal
          opened={editOpen}
          attrs={attrs}
          draft={mem(geoId).dialog ?? undefined}
          onDraft={(d) => {
            if (mem(geoId).dialog) mem(geoId).dialog = d;
          }}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setLocalView(null);
            setEditOpen(false);
          }}
          currentView={localView ? view : null}
        />
      )}
    </NodeViewWrapper>
  );

  // Vorschau rastet wie ein neuer Punkt ein (auf vorhandene Punkte bzw. das Gitter)
  function snapHover(info: GeoPointerInfo) {
    const p = info.hits.map((h) => computed.get(h)).find((s) => s?.kind === "point");
    if (p && p.kind === "point") return p.x;
    return snap(info.x);
  }
  function snapHoverY(info: GeoPointerInfo) {
    const p = info.hits.map((h) => computed.get(h)).find((s) => s?.kind === "point");
    if (p && p.kind === "point") return p.y;
    return snap(info.y);
  }
}

/** Eine Zeile der Objektliste (Algebra-Ansicht). */
function ObjectRow(props: {
  o: GeoObject;
  objects: GeoObject[];
  computed: ReturnType<typeof computeGeometry>;
  settings: ReturnType<typeof normalizeGeoSettings>;
  selected: boolean;
  mine: boolean;
  canEdit: boolean;
  onSelect: () => void;
  onPatch: (p: Partial<GeoObject>) => void;
  onDelete: () => void;
}) {
  const { o, computed, settings, canEdit } = props;
  const { t } = useTranslation();
  const s = computed.get(o.id);
  const def = definitionText(o, props.objects, t);
  const measure = s ? geoMeasureText(o, s, settings) : "";
  const color = o.color || "#1c7ed6";
  return (
    <div className={clsx(classes.row, props.selected && classes.rowSelected, o.hidden && classes.rowHidden)}>
      <Tooltip label={o.hidden ? t("Show") : t("Hide")} withArrow>
        <button
          type="button"
          className={clsx(classes.swatch, o.hidden && classes.swatchOff)}
          style={{ background: color, borderColor: color }}
          onClick={() => canEdit && props.onPatch({ hidden: !o.hidden })}
          disabled={!canEdit}
          aria-label={o.hidden ? t("Show") : t("Hide")}
        />
      </Tooltip>
      {canEdit ? (
        <LabelInput value={o.label || ""} onCommit={(v) => props.onPatch({ label: v.trim().slice(0, 12) })} />
      ) : (
        <Text className={classes.rowName} fw={600}>
          {o.label}
        </Text>
      )}
      <Text size="sm" className={classes.rowDef} onClick={props.onSelect}>
        <Text span c="dimmed">
          {t(TYPE_LABELS[o.type])}
        </Text>
        {def && <> {def}</>}
        {!s && (
          <Text span c="orange" size="xs">
            {" "}
            ({t("undefined")})
          </Text>
        )}
      </Text>
      {o.type === "point" && canEdit ? (
        <Group gap={4} wrap="nowrap">
          <CoordInput value={o.x ?? 0} onCommit={(x) => props.onPatch({ x })} label="x" />
          <CoordInput value={o.y ?? 0} onCommit={(y) => props.onPatch({ y })} label="y" />
        </Group>
      ) : (o.type === "circleR" || o.type === "rotate" || o.type === "regularPolygon") && canEdit ? (
        <CoordInput
          value={Number(o.value) || 0}
          label={o.type === "circleR" ? "r" : o.type === "rotate" ? "°" : "n"}
          onCommit={(v) => props.onPatch({ value: o.type === "regularPolygon" ? Math.max(3, Math.min(40, Math.round(v))) : v })}
        />
      ) : null}
      {measure && (o.measure || o.type !== "point") && s?.kind !== "point" && (
        <Badge variant={o.measure ? "light" : "outline"} color="gray" tt="none" radius="sm" className={classes.measure}>
          {measure}
        </Badge>
      )}
      {s?.kind === "point" && o.type !== "point" && (
        <Text size="xs" c="dimmed" className={classes.measure}>
          {measure}
        </Text>
      )}
      {props.mine && (
        <Badge size="xs" variant="light" color="teal" tt="none">
          {t("Mine")}
        </Badge>
      )}
      {canEdit && (
        <Menu position="bottom-end" shadow="md" withinPortal>
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t("Options")}>
              <IconDots size={15} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Group gap={6} p={6}>
              {GEO_COLORS.map((c) => (
                <ColorSwatch key={c} color={c} size={18} component="button" onClick={() => props.onPatch({ color: c })} style={{ cursor: "pointer" }}>
                  {c === o.color && <IconCheck size={11} color="white" />}
                </ColorSwatch>
              ))}
            </Group>
            <Menu.Divider />
            <Menu.Item leftSection={o.hidden ? <IconEye size={15} /> : <IconEyeOff size={15} />} onClick={() => props.onPatch({ hidden: !o.hidden })}>
              {o.hidden ? t("Show") : t("Hide")}
            </Menu.Item>
            <Menu.Item leftSection={<IconTag size={15} />} onClick={() => props.onPatch({ showLabel: o.showLabel === false })}>
              {o.showLabel === false ? t("Show name") : t("Hide name")}
            </Menu.Item>
            <Menu.Item leftSection={<IconRuler size={15} />} onClick={() => props.onPatch({ measure: !o.measure })}>
              {o.measure ? t("Hide measurement") : t("Show measurement")}
            </Menu.Item>
            {s?.kind !== "point" && (
              <Menu.Item leftSection={<IconLineDashed size={15} />} onClick={() => props.onPatch({ dashed: !o.dashed })}>
                {o.dashed ? t("Solid line") : t("Dashed line")}
              </Menu.Item>
            )}
            {o.type === "angle" && (
              <Menu.Item leftSection={<IconAngle size={15} />} onClick={() => props.onPatch({ value: o.value === 1 ? 0 : 1 })}>
                {o.value === 1 ? t("Only angles up to 180°") : t("Allow reflex angles")}
              </Menu.Item>
            )}
            {o.type === "point" && (
              <Menu.Item leftSection={<IconPoint size={15} />} onClick={() => props.onPatch({ fixed: !o.fixed })}>
                {o.fixed ? t("Allow dragging") : t("Fix in place")}
              </Menu.Item>
            )}
            <Menu.Divider />
            <Menu.Item color="red" leftSection={<IconTrash size={15} />} onClick={props.onDelete}>
              {t("Delete")}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
}

/** Beschreibung wie geoDefinition, aber übersetzt. */
function definitionText(o: GeoObject, objects: GeoObject[], t: (k: string, o?: any) => string): string {
  const byId = new Map(objects.map((x) => [x.id, x]));
  const r = (o.refs || []).map((id) => byId.get(id)?.label || "?");
  const num = (v: unknown, d = 2) => String(Number((Number(v) || 0).toFixed(d))).replace(".", ",");
  switch (o.type) {
    case "point":
      return "";
    case "circleR":
      return `${r[0]}, r = ${num(o.value, 3)}`;
    case "regularPolygon":
      return t("{{refs}}, {{n}} corners", { refs: r.join(", "), n: Math.round(Number(o.value) || 0) });
    case "rotate":
      return t("{{a}} around {{b}} by {{deg}}°", { a: r[0], b: r[1], deg: num(o.value) });
    case "translate":
      return t("{{a}} by vector {{b}}{{c}}", { a: r[0], b: r[1], c: r[2] });
    case "reflectLine":
    case "reflectPoint":
      return t("{{a}} in {{b}}", { a: r[0], b: r[1] });
    case "pointOn":
      return t("on {{a}}", { a: r[0] });
    case "intersection":
      return r.join(" ∩ ") + ((o.value ?? 0) > 0 ? ` (${(o.value ?? 0) + 1}.)` : "");
    default:
      return r.join(", ");
  }
}

function LabelInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  return (
    <TextInput
      size="xs"
      w={58}
      value={text}
      className={classes.labelInput}
      spellCheck={false}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        if (text !== value) onCommit(text);
      }}
      onChange={(e) => setText(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
      }}
    />
  );
}

function CoordInput({ value, onCommit, label }: { value: number; onCommit: (v: number) => void; label: string }) {
  const [text, setText] = useState(fmt(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(fmt(value));
  }, [value]);
  const commit = () => {
    const n = parseFloat(text.replace(",", ".").replace("−", "-"));
    if (Number.isFinite(n) && n !== value) onCommit(n);
    else setText(fmt(value));
  };
  return (
    <TextInput
      size="xs"
      w={76}
      value={text}
      leftSection={<Text size="xs" c="dimmed">{label}</Text>}
      leftSectionWidth={22}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onChange={(e) => setText(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.currentTarget as HTMLInputElement).blur();
      }}
    />
  );
}

function fmt(v: number) {
  return String(Number(v.toPrecision(8))).replace(".", ",");
}

function round(v: number) {
  return Number(v.toPrecision(6));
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
