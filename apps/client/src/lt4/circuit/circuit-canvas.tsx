// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zeichenfläche des Schaltungssimulators: Raster, Bauteile, Stromanzeige,
 * Ziehen/Verbinden. Nur relative Importe (auch von der LT4-Docs-App genutzt).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type CircuitChipDef,
  type CircuitControls,
  type CircuitElement,
  type CircuitElType,
  type CircuitResult,
  type Pt,
  CHIP_WIDTH,
  DISPLAY_WIDTH,
  CIRCUIT_TYPES,
  chipDefFor,
  chipPinCount,
  createElementId,
  elTerminals,
  elValueText,
  formatSI,
  isMeterType,
  ptKey,
  samePt,
  thirdPoint,
} from "@docmost/editor-ext";
import {
  ElementShape,
  GRID,
  currentPath,
  px,
  voltColor,
} from "./circuit-symbols";
import classes from "./circuit.module.css";

export type CircuitTool =
  | { kind: "select" }
  | { kind: "place"; type: CircuitElType }
  | { kind: "chip"; chipId: string; pins: number };

export const TOGGLE_TYPES = new Set(["switch", "button", "switch2", "logicin"]);

export function meterText(
  el: CircuitElement,
  result: CircuitResult | null,
  hidden: boolean,
): string | undefined {
  if (!isMeterType(el.type) && el.type !== "logicout" && el.type !== "display")
    return undefined;
  if (hidden) return "?";
  const r = result?.readings[el.id];
  if (!r) return undefined;
  const ac = result?.hasAC;
  if (el.type === "ammeter")
    return ac ? `${formatSI(r.iRms ?? 0, "A")} eff` : formatSI(r.i, "A");
  if (el.type === "voltmeter")
    return ac ? `${formatSI(r.uRms ?? 0, "V")} eff` : formatSI(r.u, "V");
  if (el.type === "wattmeter") return formatSI(ac ? (r.pAvg ?? 0) : r.p, "W");
  return undefined;
}

export function rotateElement(el: CircuitElement): CircuitElement {
  if (el.type === "chip" || el.type === "display") return el;
  const dx = el.b[0] - el.a[0];
  const dy = el.b[1] - el.a[1];
  return { ...el, b: [el.a[0] - dy, el.a[1] + dx] };
}

export const ZOOM_LEVELS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4];
export const ZOOM_MIN = ZOOM_LEVELS[0];
export const ZOOM_MAX = ZOOM_LEVELS[ZOOM_LEVELS.length - 1];
export function zoomStep(z: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_LEVELS.find((l) => l > z + 1e-6) ?? ZOOM_MAX;
  return [...ZOOM_LEVELS].reverse().find((l) => l < z - 1e-6) ?? ZOOM_MIN;
}

/** Zwischenablage für Bauteile (über alle Schaltungen der Sitzung, auch andere Tabs) */
type CircuitClip = {
  elements: CircuitElement[];
  chips: Record<string, CircuitChipDef>;
};
const CLIP_KEY = "lt4-circuit-clipboard";
let memClip: CircuitClip | null = null;
function writeClip(c: CircuitClip) {
  memClip = c;
  try {
    localStorage.setItem(CLIP_KEY, JSON.stringify(c));
  } catch {
    /* Speicher voll oder gesperrt: nur im Speicher */
  }
}
function readClip(): CircuitClip | null {
  try {
    const raw = localStorage.getItem(CLIP_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (Array.isArray(c?.elements))
        return { elements: c.elements, chips: c.chips ?? {} };
    }
  } catch {
    /* ignorieren */
  }
  return memClip;
}

/** Leitungen, deren Enden an verschobenen Bauteilen hängen, werden mitgezogen */
type Stretch = { orig: CircuitElement; a: boolean; b: boolean };

type Drag =
  | {
      mode: "move";
      ids: string[];
      clickId: string;
      start: Pt;
      origs: CircuitElement[];
      stretch: Stretch[];
      moved: boolean;
    }
  | {
      mode: "box";
      x0: number;
      y0: number;
      x1: number;
      y1: number;
      add: boolean;
    }
  | { mode: "pan"; cx: number; cy: number; sl: number; st: number }
  | { mode: "end"; id: string; end: "a" | "b"; orig: CircuitElement }
  | { mode: "place"; el: CircuitElement }
  | { mode: "press"; id: string };

export default function CircuitCanvas(props: {
  elements: CircuitElement[];
  chips: Record<string, CircuitChipDef>;
  width: number;
  height: number;
  result: CircuitResult | null;
  controls: CircuitControls;
  labels: Record<string, string>;
  /** Phase der Strompunkte je Bauteil (px) */
  phases: Map<string, number>;
  editable: boolean;
  tool: CircuitTool;
  onToolDone: () => void;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  zoom: number;
  /** Vollbild: verfügbare Fläche, die Schaltung wird eingepasst */
  fit?: { w: number; h: number } | null;
  onZoom: (z: number) => void;
  onChange: (
    elements: CircuitElement[],
    extraChips?: Record<string, CircuitChipDef>,
  ) => void;
  onToggle: (el: CircuitElement) => void;
  onPress: (el: CircuitElement, down: boolean) => void;
  onHover: (id: string | null) => void;
  /** Doppelklick auf einen Baustein */
  onOpenChip?: (el: CircuitElement) => void;
  showCurrent: boolean;
  showVoltage: boolean;
  showValues: boolean;
  hideReadings: boolean;
  ariaLabel: string;
}) {
  const { editable, tool, result, controls } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draft, setDraft] = useState<CircuitElement[] | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const lastPt = useRef<Pt | null>(null);
  const pasteCount = useRef(0);
  const elements = draft ?? props.elements;
  const selectedIds = props.selectedIds;
  const selSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;

  // Strg + Mausrad zoomt um die Mausposition
  const zoomRef = useRef(props.zoom);
  zoomRef.current = props.zoom;
  const onZoomRef = useRef(props.onZoom);
  onZoomRef.current = props.onZoom;
  const anchor = useRef<{
    fx: number;
    fy: number;
    cx: number;
    cy: number;
  } | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const next = zoomStep(zoomRef.current, e.deltaY < 0 ? 1 : -1);
      if (next === zoomRef.current) return;
      const r = svg.getBoundingClientRect();
      anchor.current = {
        fx: (e.clientX - r.left) / r.width,
        fy: (e.clientY - r.top) / r.height,
        cx: e.clientX,
        cy: e.clientY,
      };
      onZoomRef.current(next);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    const box = svg?.parentElement;
    if (!svg || !box) return;
    const r = svg.getBoundingClientRect();
    const a = anchor.current;
    anchor.current = null;
    if (a) {
      box.scrollLeft += r.left + a.fx * r.width - a.cx;
      box.scrollTop += r.top + a.fy * r.height - a.cy;
    }
  }, [props.zoom]);
  const W = px(props.width);
  const H = px(props.height);

  const toGrid = (e: React.PointerEvent): { x: number; y: number; p: Pt } => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    const q = m ? pt.matrixTransform(m.inverse()) : pt;
    const gx = Math.max(0, Math.min(props.width, Math.round(q.x / GRID)));
    const gy = Math.max(0, Math.min(props.height, Math.round(q.y / GRID)));
    return { x: q.x, y: q.y, p: [gx, gy] };
  };

  const elOf = (target: EventTarget | null): CircuitElement | null => {
    const g = (target as Element | null)?.closest?.("[data-el]");
    const id = g?.getAttribute("data-el");
    return id ? (elements.find((e) => e.id === id) ?? null) : null;
  };

  const vmax = Math.max(
    Math.abs(result?.vMin ?? 0),
    Math.abs(result?.vMax ?? 0),
  );
  const colorAt = (p: Pt) =>
    voltColor(
      result?.pointV[ptKey(p)] ?? 0,
      vmax,
      props.showVoltage && !!result?.ok,
    );

  /** Anschlüsse je Punkt (Knotenpunkte, offene Enden) */
  const pointUse = useMemo(() => {
    const m = new Map<string, { p: Pt; n: number; wires: number }>();
    for (const el of elements) {
      for (const p of elTerminals(el)) {
        const k = ptKey(p);
        const cur = m.get(k) ?? { p, n: 0, wires: 0 };
        cur.n += 1;
        if (el.type === "wire") cur.wires += 1;
        m.set(k, cur);
      }
    }
    return m;
  }, [elements]);

  const startPan = (e: React.PointerEvent) => {
    const box = svgRef.current?.parentElement;
    if (!box) return;
    e.preventDefault();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    setDrag({
      mode: "pan",
      cx: e.clientX,
      cy: e.clientY,
      sl: box.scrollLeft,
      st: box.scrollTop,
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 1) return startPan(e);
    if (e.button !== 0) return;
    const { x, y, p } = toGrid(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    svgRef.current?.focus({ preventScroll: true });
    const target = elOf(e.target);
    const handle = (e.target as Element).getAttribute?.("data-handle") as
      | "a"
      | "b"
      | null;

    if (editable && tool.kind === "place" && tool.type === "display") {
      e.preventDefault();
      const el: CircuitElement = {
        id: createElementId(),
        type: "display",
        a: p,
        b: [p[0] + DISPLAY_WIDTH, p[1]],
        v: { bits: 4 },
      };
      props.onChange([...props.elements, el]);
      props.onSelect([el.id]);
      props.onToolDone();
      return;
    }
    if (editable && tool.kind === "place") {
      e.preventDefault();
      const def = CIRCUIT_TYPES[tool.type];
      const el: CircuitElement = {
        id: createElementId(),
        type: tool.type,
        a: p,
        b: p,
      };
      if (def.single) el.b = [p[0] + 2, p[1]];
      setDrag({ mode: "place", el });
      setDraft([...props.elements, el]);
      return;
    }
    if (editable && tool.kind === "chip") {
      e.preventDefault();
      const el: CircuitElement = {
        id: createElementId(),
        type: "chip",
        chip: tool.chipId,
        a: p,
        b: [p[0] + CHIP_WIDTH, p[1]],
        v: { pins: tool.pins },
      };
      props.onChange([...props.elements, el]);
      props.onSelect([el.id]);
      props.onToolDone();
      return;
    }
    // Auswahl-Werkzeug
    if (editable && handle && selectedId) {
      const orig = elements.find((x) => x.id === selectedId);
      if (orig) {
        e.preventDefault();
        setDrag({ mode: "end", id: orig.id, end: handle, orig });
        return;
      }
    }
    if (target) {
      e.preventDefault();
      if (target.type === "button") {
        props.onPress(target, true);
        setDrag({ mode: "press", id: target.id });
        if (editable) props.onSelect([target.id]);
        return;
      }
      if (editable) {
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          // Auswahl erweitern/verkleinern
          props.onSelect(
            selSet.has(target.id)
              ? selectedIds.filter((i) => i !== target.id)
              : [...selectedIds, target.id],
          );
          return;
        }
        const ids = selSet.has(target.id) ? selectedIds : [target.id];
        if (!selSet.has(target.id)) props.onSelect(ids);
        const idSet = new Set(ids);
        const origs = props.elements.filter((x) => idSet.has(x.id));
        const keys = new Set(origs.flatMap((x) => elTerminals(x).map(ptKey)));
        const stretch: Stretch[] = [];
        for (const w of props.elements) {
          if (w.type !== "wire" || idSet.has(w.id)) continue;
          const a = keys.has(ptKey(w.a));
          const b = keys.has(ptKey(w.b));
          if (a || b) stretch.push({ orig: w, a, b });
        }
        setDrag({
          mode: "move",
          ids,
          clickId: target.id,
          start: p,
          origs,
          stretch,
          moved: false,
        });
      } else {
        props.onSelect([target.id]);
        if (TOGGLE_TYPES.has(target.type)) props.onToggle(target);
      }
      return;
    }
    if (editable && tool.kind === "select") {
      // Rahmen aufziehen
      e.preventDefault();
      setDrag({
        mode: "box",
        x0: x,
        y0: y,
        x1: x,
        y1: y,
        add: e.shiftKey || e.ctrlKey || e.metaKey,
      });
      if (!(e.shiftKey || e.ctrlKey || e.metaKey)) props.onSelect([]);
      return;
    }
    props.onSelect([]);
    const box = svgRef.current?.parentElement;
    if (
      box &&
      (box.scrollWidth > box.clientWidth || box.scrollHeight > box.clientHeight)
    )
      startPan(e);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (drag?.mode === "pan") {
      const box = svgRef.current?.parentElement;
      if (box) {
        box.scrollLeft = drag.sl - (e.clientX - drag.cx);
        box.scrollTop = drag.st - (e.clientY - drag.cy);
      }
      return;
    }
    const { x, y, p } = toGrid(e);
    lastPt.current = p;
    if (drag?.mode === "box") {
      setDrag({ ...drag, x1: x, y1: y });
      return;
    }
    if (!drag) {
      if (editable && tool.kind !== "select") setCursor(p);
      else if (cursor) setCursor(null);
      const target = elOf(e.target);
      props.onHover(target?.id ?? null);
      return;
    }
    if (drag.mode === "place") {
      const def = CIRCUIT_TYPES[drag.el.type];
      let b: Pt = p;
      if (def.single) {
        if (samePt(p, drag.el.a)) return;
        const dx = p[0] - drag.el.a[0];
        const dy = p[1] - drag.el.a[1];
        b =
          Math.abs(dx) >= Math.abs(dy)
            ? [drag.el.a[0] + 2 * Math.sign(dx), drag.el.a[1]]
            : [drag.el.a[0], drag.el.a[1] + 2 * Math.sign(dy)];
      } else if (def.axisOnly) {
        const dx = p[0] - drag.el.a[0];
        const dy = p[1] - drag.el.a[1];
        b =
          Math.abs(dx) >= Math.abs(dy)
            ? [p[0], drag.el.a[1]]
            : [drag.el.a[0], p[1]];
      }
      const el = { ...drag.el, b };
      setDrag({ mode: "place", el });
      setDraft([...props.elements, el]);
      return;
    }
    if (drag.mode === "move") {
      const dx = p[0] - drag.start[0];
      const dy = p[1] - drag.start[1];
      if (!dx && !dy && !drag.moved) return;
      const shift = (q: Pt): Pt => [q[0] + dx, q[1] + dy];
      const next = new Map<string, CircuitElement>();
      for (const o of drag.origs)
        next.set(o.id, { ...o, a: shift(o.a), b: shift(o.b) });
      for (const st of drag.stretch) {
        const w = {
          ...st.orig,
          a: st.a ? shift(st.orig.a) : st.orig.a,
          b: st.b ? shift(st.orig.b) : st.orig.b,
        };
        if (!samePt(w.a, w.b)) next.set(w.id, w);
      }
      if (!drag.moved) setDrag({ ...drag, moved: true });
      setDraft(props.elements.map((x) => next.get(x.id) ?? x));
      return;
    }
    if (drag.mode === "end") {
      const def = CIRCUIT_TYPES[drag.orig.type];
      const fixed = drag.end === "a" ? drag.orig.b : drag.orig.a;
      let q = p;
      if (def.axisOnly || def.single) {
        const dx = p[0] - fixed[0];
        const dy = p[1] - fixed[1];
        q = Math.abs(dx) >= Math.abs(dy) ? [p[0], fixed[1]] : [fixed[0], p[1]];
      }
      if (samePt(q, fixed)) return;
      const next =
        drag.end === "a" ? { ...drag.orig, a: q } : { ...drag.orig, b: q };
      setDraft(props.elements.map((x) => (x.id === drag.id ? next : x)));
    }
  };

  const finish = () => {
    if (!drag) return;
    if (drag.mode === "press") {
      const el = elements.find((x) => x.id === drag.id);
      if (el) props.onPress(el, false);
    } else if (drag.mode === "place") {
      let el = drag.el;
      const def = CIRCUIT_TYPES[el.type];
      if (samePt(el.a, el.b)) {
        // nur geklickt: Standardlänge nach rechts
        el = { ...el, b: [el.a[0] + def.len, el.a[1]] };
      }
      props.onChange([...props.elements, el]);
      if (el.type !== "wire") {
        props.onSelect([el.id]);
        props.onToolDone();
      }
    } else if (drag.mode === "move") {
      if (drag.moved && draft) props.onChange(draft);
      else {
        const clicked = drag.origs.find((o) => o.id === drag.clickId);
        if (drag.ids.length > 1) props.onSelect([drag.clickId]);
        else if (clicked && TOGGLE_TYPES.has(clicked.type))
          props.onToggle(clicked);
      }
    } else if (drag.mode === "box") {
      const x0 = Math.min(drag.x0, drag.x1) / GRID;
      const x1 = Math.max(drag.x0, drag.x1) / GRID;
      const y0 = Math.min(drag.y0, drag.y1) / GRID;
      const y1 = Math.max(drag.y0, drag.y1) / GRID;
      if (x1 - x0 > 0.3 || y1 - y0 > 0.3) {
        const inside = props.elements
          .filter((el) =>
            [el.a, el.b, ...elTerminals(el)].every(
              (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1,
            ),
          )
          .map((el) => el.id);
        props.onSelect(
          drag.add ? [...new Set([...selectedIds, ...inside])] : inside,
        );
      }
    } else if (drag.mode === "end" && draft) {
      props.onChange(draft);
    }
    setDrag(null);
    setDraft(null);
  };

  const copySelection = () => {
    const els = props.elements.filter((x) => selSet.has(x.id));
    if (!els.length) return false;
    const chips: Record<string, CircuitChipDef> = {};
    for (const el of els) {
      if (el.type === "chip" && el.chip && props.chips[el.chip])
        chips[el.chip] = props.chips[el.chip];
    }
    writeClip({ elements: JSON.parse(JSON.stringify(els)), chips });
    pasteCount.current = 0;
    return true;
  };

  const paste = () => {
    const clip = readClip();
    if (!clip?.elements.length) return;
    const pts = clip.elements.flatMap((el) => [el.a, el.b, ...elTerminals(el)]);
    const minX = Math.min(...pts.map((q) => q[0]));
    const minY = Math.min(...pts.map((q) => q[1]));
    const maxX = Math.max(...pts.map((q) => q[0]));
    const maxY = Math.max(...pts.map((q) => q[1]));
    // an die Mausposition, sonst leicht versetzt zum Original
    pasteCount.current += 1;
    const target: Pt = lastPt.current ?? [
      minX + 2 * pasteCount.current,
      minY + 2 * pasteCount.current,
    ];
    const dx = Math.max(-minX, Math.min(props.width - maxX, target[0] - minX));
    const dy = Math.max(-minY, Math.min(props.height - maxY, target[1] - minY));
    const mv = (q: Pt): Pt => [q[0] + dx, q[1] + dy];
    const fresh = clip.elements.map((el) => ({
      ...el,
      id: createElementId(),
      a: mv(el.a),
      b: mv(el.b),
      ...(el.pts ? { pts: el.pts.map(mv) } : {}),
    }));
    const extra: Record<string, CircuitChipDef> = {};
    for (const [id, def] of Object.entries(clip.chips ?? {}))
      if (!props.chips[id]) extra[id] = def;
    props.onChange(
      [...props.elements, ...fresh],
      Object.keys(extra).length ? extra : undefined,
    );
    props.onSelect(fresh.map((x) => x.id));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!editable) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && (k === "c" || k === "x")) {
      if (!copySelection()) return;
      e.preventDefault();
      if (k === "x") {
        props.onChange(props.elements.filter((x) => !selSet.has(x.id)));
        props.onSelect([]);
      }
      return;
    }
    if (mod && k === "v") {
      e.preventDefault();
      paste();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && selectedIds.length) {
      e.preventDefault();
      props.onChange(props.elements.filter((x) => !selSet.has(x.id)));
      props.onSelect([]);
    } else if (e.key === "Escape") {
      props.onToolDone();
      props.onSelect([]);
    } else if ((e.key === "a" || e.key === "A") && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      props.onSelect(props.elements.map((x) => x.id));
    } else if (
      (e.key === "r" || e.key === "R") &&
      !e.ctrlKey &&
      !e.metaKey &&
      selectedId
    ) {
      e.preventDefault();
      props.onChange(
        props.elements.map((x) => (x.id === selectedId ? rotateElement(x) : x)),
      );
    } else if (e.key.startsWith("Arrow") && selectedIds.length) {
      // Auswahl mit den Pfeiltasten verschieben
      e.preventDefault();
      const d: Pt =
        e.key === "ArrowLeft"
          ? [-1, 0]
          : e.key === "ArrowRight"
            ? [1, 0]
            : e.key === "ArrowUp"
              ? [0, -1]
              : [0, 1];
      const mv = (q: Pt): Pt => [
        Math.max(0, Math.min(props.width, q[0] + d[0])),
        Math.max(0, Math.min(props.height, q[1] + d[1])),
      ];
      props.onChange(
        props.elements.map((x) =>
          selSet.has(x.id) ? { ...x, a: mv(x.a), b: mv(x.b) } : x,
        ),
      );
    }
  };

  // Strompunkte
  const dots: React.ReactNode[] = [];
  if (props.showCurrent && result?.ok) {
    for (const el of elements) {
      const r = result.readings[el.id];
      if (!r || Math.abs(r.i) < 1e-7) continue;
      const path = currentPath(el, controls);
      if (!path) continue;
      const [[x1, y1], [x2, y2]] = path;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len < 1) continue;
      const phase = props.phases.get(el.id) ?? 0;
      const step = GRID * 1.25;
      let s = ((phase % step) + step) % step;
      for (; s < len; s += step) {
        const t = s / len;
        dots.push(
          <circle
            key={`${el.id}-${s.toFixed(1)}`}
            cx={x1 + (x2 - x1) * t}
            cy={y1 + (y2 - y1) * t}
            r={2.6}
            fill="#fcc419"
            stroke="#e67700"
            strokeWidth={0.6}
          />,
        );
      }
    }
  }

  const selected = elements.find((x) => x.id === selectedId) ?? null;
  const warnIds = new Set((result?.warnings ?? []).map((w) => w.id));

  return (
    <svg
      ref={svgRef}
      className={[
        classes.canvas,
        editable && tool.kind !== "select" ? classes.canvasEdit : "",
        drag?.mode === "pan" ? classes.canvasPan : "",
      ].join(" ")}
      width={W}
      height={H}
      style={
        props.fit
          ? {
              width:
                Math.max(
                  200,
                  Math.min(props.fit.w - 2, ((props.fit.h - 2) * W) / H),
                ) * props.zoom,
              height: "auto",
              margin: props.zoom <= 1 ? "0 auto" : undefined,
            }
          : {
              width: `${props.zoom * 100}%`,
              height: "auto",
              maxWidth: W * 1.5 * props.zoom,
              minWidth: Math.min(W, 480) * props.zoom,
            }
      }
      viewBox={`0 0 ${W} ${H}`}
      tabIndex={0}
      role="application"
      aria-label={props.ariaLabel}
      data-circuit-interactive
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={() => {
        setCursor(null);
        lastPt.current = null;
        props.onHover(null);
      }}
      onKeyDown={onKeyDown}
      onDoubleClick={(e) => {
        // Ziel per Position suchen (Zeigerfang beim Verschieben ändert e.target)
        const hit = document
          .elementsFromPoint(e.clientX, e.clientY)
          .find((n) => svgRef.current?.contains(n) && n.closest("[data-el]"));
        const el = elOf(hit ?? e.target);
        if (el?.type === "chip" && props.onOpenChip) {
          e.preventDefault();
          props.onOpenChip(el);
        }
      }}
      onDragStart={(e) => e.preventDefault()}
    >
      <defs>
        <pattern
          id="lt4-circuit-grid"
          width={GRID}
          height={GRID}
          patternUnits="userSpaceOnUse"
        >
          <circle cx={0} cy={0} r={0.9} fill="currentColor" opacity={0.25} />
          <circle cx={GRID} cy={0} r={0.9} fill="currentColor" opacity={0.25} />
          <circle cx={0} cy={GRID} r={0.9} fill="currentColor" opacity={0.25} />
          <circle
            cx={GRID}
            cy={GRID}
            r={0.9}
            fill="currentColor"
            opacity={0.25}
          />
        </pattern>
      </defs>
      {editable && (
        <rect x={0} y={0} width={W} height={H} fill="url(#lt4-circuit-grid)" />
      )}
      {elements.map((el) => {
        const def = chipDefFor(el, props.chips);
        const terms = elTerminals(el);
        const colors = {
          a: colorAt(terms[0]),
          b: colorAt(terms[1] ?? terms[0]),
          c: terms[2] ? colorAt(terms[2]) : undefined,
        };
        if (el.type === "wattmeter") colors.c = colorAt(thirdPoint(el));
        const chipColors: Record<number, string> = {};
        if (el.type === "chip" || el.type === "display")
          terms.forEach((p, k) => (chipColors[k] = colorAt(p)));
        const label = props.labels[el.id] ?? "";
        const valueText =
          el.hideValue && !editable
            ? `${CIRCUIT_TYPES[el.type].props.find((p) => p.main)?.key ?? ""} = ?`.trim()
            : el.type === "logicin"
              ? ""
              : elValueText(el);
        const hiddenReading =
          props.hideReadings &&
          (isMeterType(el.type) ||
            el.type === "logicout" ||
            el.type === "display");
        return (
          <g
            key={el.id}
            data-el={el.id}
            className={[
              classes.el,
              selSet.has(el.id) ? classes.elSelected : "",
            ].join(" ")}
            style={
              warnIds.has(el.id)
                ? { color: "var(--mantine-color-red-filled)" }
                : undefined
            }
          >
            <ElementShape
              el={el}
              reading={result?.readings[el.id]}
              controls={controls}
              colors={colors}
              chipColors={chipColors}
              label={el.type === "wire" ? "" : label}
              valueText={props.showValues ? valueText : ""}
              meterText={meterText(el, result, hiddenReading)}
              broken={
                result?.warnings.find(
                  (w) =>
                    w.id === el.id &&
                    (w.kind === "blown" || w.kind === "broken"),
                )?.kind
              }
              chipDef={def}
              showLabels={props.showValues}
            />
          </g>
        );
      })}
      {[...pointUse.values()].map(({ p, n, wires }) =>
        n >= 3 ? (
          <circle
            key={`j${ptKey(p)}`}
            cx={px(p[0])}
            cy={px(p[1])}
            r={3.5}
            fill={colorAt(p)}
            pointerEvents="none"
          />
        ) : n === 1 && (wires === 1 || editable) ? (
          <circle
            key={`o${ptKey(p)}`}
            cx={px(p[0])}
            cy={px(p[1])}
            r={2.8}
            fill="var(--mantine-color-body)"
            stroke="#e8590c"
            strokeWidth={1.4}
            pointerEvents="none"
          />
        ) : null,
      )}
      {dots}
      {editable &&
        selected &&
        selected.type !== "chip" &&
        selected.type !== "display" && (
          <>
            <circle
              className={classes.handle}
              data-handle="a"
              cx={px(selected.a[0])}
              cy={px(selected.a[1])}
              r={5}
            />
            {!CIRCUIT_TYPES[selected.type].single && (
              <circle
                className={classes.handle}
                data-handle="b"
                cx={px(selected.b[0])}
                cy={px(selected.b[1])}
                r={5}
              />
            )}
          </>
        )}
      {drag?.mode === "box" && (
        <rect
          className={classes.selBox}
          x={Math.min(drag.x0, drag.x1)}
          y={Math.min(drag.y0, drag.y1)}
          width={Math.abs(drag.x1 - drag.x0)}
          height={Math.abs(drag.y1 - drag.y0)}
        />
      )}
      {editable && cursor && tool.kind !== "select" && !drag && (
        <circle
          cx={px(cursor[0])}
          cy={px(cursor[1])}
          r={4}
          fill="none"
          stroke="var(--mantine-primary-color-filled)"
          strokeWidth={1.5}
          pointerEvents="none"
        />
      )}
      {editable && tool.kind === "chip" && cursor && (
        <rect
          x={px(cursor[0]) + 12}
          y={px(cursor[1]) - 12}
          width={px(CHIP_WIDTH) - 24}
          height={
            px(
              2 *
                (chipPinCount({
                  id: "",
                  type: "chip",
                  a: [0, 0],
                  b: [0, 0],
                  v: { pins: tool.pins },
                }) /
                  2 -
                  1),
            ) + 24
          }
          fill="var(--mantine-primary-color-filled)"
          opacity={0.12}
          stroke="var(--mantine-primary-color-filled)"
          strokeDasharray="4 3"
          pointerEvents="none"
        />
      )}
    </svg>
  );
}
