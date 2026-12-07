// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zeichenfläche des Geometrie-Blocks als SVG: Gitter, Achsen, Vielecke,
 * Kreise, Linien, Winkel, Punkte und Beschriftungen. Gleiche Einheit auf
 * beiden Achsen. Tippen/Klicken meldet die Weltkoordinate und die getroffenen
 * Objekte an den Block (Werkzeuge), Ziehen verschiebt Punkte oder die Ansicht,
 * zwei Finger bzw. Strg + Mausrad zoomen. Nur relative Importe (auch LT4-Docs-App).
 */
import { useEffect, useRef, useState } from "react";
import {
  type ComputedGeometry,
  type GeoObject,
  type GeoSettings,
  type GeoShape,
  type GeoView,
  formatPlotNumber,
  geoMeasureText,
  niceStep,
  pathSegments,
  plotTicks,
} from "@docmost/editor-ext";
import classes from "./geometry.module.css";

export type GeoPointerInfo = {
  x: number;
  y: number;
  /** Getroffene Objekte, wichtigstes zuerst (Punkte vor Linien vor Flächen) */
  hits: string[];
  /** Welteinheiten pro Bildschirmpixel (für Fangradien) */
  unitPerPx: number;
};

type Props = {
  objects: GeoObject[];
  computed: ComputedGeometry;
  /** Diese Objekte zeichnen (z. B. Schritt-für-Schritt) – sonst alle */
  visibleIds?: Set<string> | null;
  view: GeoView;
  height: number;
  settings: GeoSettings;
  selectedIds: string[];
  /** Vorschau der gerade entstehenden Konstruktion */
  preview: GeoShape[];
  /** Objekte, die das Werkzeug gerade sucht (hervorheben beim Überfahren) */
  hoverable?: (id: string) => boolean;
  cursor: string;
  /** Verschieben/Zoomen der Ansicht erlaubt */
  pannable: boolean;
  onViewChange: (v: GeoView) => void;
  onTap: (info: GeoPointerInfo) => void;
  /** true = Objekt wird gezogen (sonst wird die Ansicht verschoben) */
  onDragStart: (info: GeoPointerInfo) => boolean;
  onDrag: (info: GeoPointerInfo) => void;
  onDragEnd: () => void;
  onHover: (info: GeoPointerInfo | null) => void;
  onKey?: (e: React.KeyboardEvent) => void;
  onWidth?: (w: number) => void;
  ariaLabel: string;
};

const AXIS = "var(--mantine-color-text)";

export function zoomGeoView(v: GeoView, factor: number, cx?: number, cy?: number): GeoView {
  const x0 = cx ?? (v.xMin + v.xMax) / 2;
  const y0 = cy ?? (v.yMin + v.yMax) / 2;
  return {
    xMin: x0 - (x0 - v.xMin) * factor,
    xMax: x0 + (v.xMax - x0) * factor,
    yMin: y0 - (y0 - v.yMin) * factor,
    yMax: y0 + (v.yMax - y0) * factor,
  };
}

/** Gitterweite (Hauptlinien) und Einrastweite für eine Ansicht. */
export function geoGridSteps(view: GeoView, width: number) {
  const major = niceStep(view.xMax - view.xMin, width, 60);
  const mant = Math.round(major / Math.pow(10, Math.floor(Math.log10(major))));
  const minor = mant === 5 ? major / 5 : major / 2;
  return { major, minor };
}

export default function GeometryCanvas(props: Props) {
  const { objects, computed, view, height, settings, selectedIds, preview, pannable, onViewChange } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    start: GeoView;
    startPts: Array<{ x: number; y: number }>;
    moved: boolean;
    mode: "pan" | "object" | "none";
    downInfo: GeoPointerInfo | null;
  } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.max(200, Math.round(el.clientWidth));
      setWidth(w);
      props.onWidth?.(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = width;
  const H = height;
  const kx = (view.xMax - view.xMin) / W;
  const sx = (x: number) => (x - view.xMin) / kx;
  const sy = (y: number) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H;
  const ix = (px: number) => view.xMin + px * kx;
  const iy = (py: number) => view.yMin + ((H - py) / H) * (view.yMax - view.yMin);

  const shown = (id: string) => {
    const o = byId.get(id);
    if (!o || o.hidden) return false;
    return !props.visibleIds || props.visibleIds.has(id);
  };
  const byId = new Map(objects.map((o) => [o.id, o]));

  // Strg/⌘ + Mausrad (und Trackpad-Zoom) zoomt um den Mauszeiger
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !pannable) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const cx = v.xMin + ((e.clientX - r.left) / r.width) * (v.xMax - v.xMin);
      const cy = v.yMin + ((r.height - (e.clientY - r.top)) / r.height) * (v.yMax - v.yMin);
      onViewChange(zoomGeoView(v, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0025))), cx, cy));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [pannable, onViewChange]);

  // --- Treffer ---------------------------------------------------------------

  /** Linie auf die Zeichenfläche zuschneiden (Bildschirmkoordinaten). */
  const clipLine = (s: Extract<GeoShape, { kind: "line" }>): [number, number, number, number] | null => {
    const x1 = sx(s.x1);
    const y1 = sy(s.y1);
    const x2 = sx(s.x2);
    const y2 = sy(s.y2);
    if (s.mode === "segment") return [x1, y1, x2, y2];
    const dx = x2 - x1;
    const dy = y2 - y1;
    let t0 = s.mode === "ray" ? 0 : -Infinity;
    let t1 = Infinity;
    const pad = 40;
    const clip = (p: number, q: number) => {
      if (Math.abs(p) < 1e-12) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (!clip(-dx, x1 + pad) || !clip(dx, W + pad - x1) || !clip(-dy, y1 + pad) || !clip(dy, H + pad - y1)) return null;
    if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 < t0) return null;
    return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
  };

  const distSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) : 0;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  const ANGLE_R = 26;

  const hitTest = (px: number, py: number): string[] => {
    const scored: Array<{ id: string; score: number }> = [];
    for (const o of objects) {
      if (!shown(o.id)) continue;
      const s = computed.get(o.id);
      if (!s) continue;
      if (s.kind === "point") {
        const d = Math.hypot(sx(s.x) - px, sy(s.y) - py);
        if (d <= 11) scored.push({ id: o.id, score: d - 100 });
      } else if (s.kind === "line") {
        const c = clipLine(s);
        if (!c) continue;
        const d = distSeg(px, py, ...c);
        if (d <= 7) scored.push({ id: o.id, score: d });
      } else if (s.kind === "circle") {
        const d = Math.abs(Math.hypot(sx(s.cx) - px, sy(s.cy) - py) - s.r / kx);
        if (d <= 7) scored.push({ id: o.id, score: d });
      } else if (s.kind === "polygon") {
        let best = Infinity;
        for (const g of pathSegments(s)) best = Math.min(best, distSeg(px, py, sx(g.x1), sy(g.y1), sx(g.x2), sy(g.y2)));
        if (best <= 7) scored.push({ id: o.id, score: best + 0.5 });
        else if (inPolygon(ix(px), iy(py), s.pts)) scored.push({ id: o.id, score: 60 });
      } else if (s.kind === "angle") {
        const d = Math.hypot(sx(s.sx) - px, sy(s.sy) - py);
        if (d > ANGLE_R + 8 || d < 3) continue;
        let a = Math.atan2(iy(py) - s.sy, ix(px) - s.sx) - s.start;
        while (a < 0) a += Math.PI * 2;
        while (a >= Math.PI * 2) a -= Math.PI * 2;
        if (a <= s.sweep) scored.push({ id: o.id, score: 30 + d / 100 });
      }
    }
    return scored.sort((a, b) => a.score - b.score).map((s) => s.id);
  };

  const local = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const info = (p: { x: number; y: number }): GeoPointerInfo => ({ x: ix(p.x), y: iy(p.y), hits: hitTest(p.x, p.y), unitPerPx: kx });

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== undefined && e.button > 0) return;
    // Kein natives Ziehen des ganzen Blocks (Block ist im Editor verschiebbar)
    e.preventDefault();
    (e.currentTarget as SVGSVGElement).focus?.({ preventScroll: true });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = local(e);
    const d = drag.current ?? { pointers: new Map(), start: view, startPts: [], moved: false, mode: "none" as const, downInfo: null };
    d.pointers.set(e.pointerId, p);
    d.start = viewRef.current;
    d.startPts = [...d.pointers.values()].map((q) => ({ ...q }));
    if (d.pointers.size === 1) {
      d.moved = false;
      d.downInfo = info(p);
      d.mode = "none";
    } else {
      d.mode = pannable ? "pan" : "none";
    }
    drag.current = d;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    const d = drag.current;
    if (d && d.pointers.has(e.pointerId)) {
      d.pointers.set(e.pointerId, p);
      const pts = [...d.pointers.values()];
      const s = d.start;
      const k = (s.xMax - s.xMin) / W;
      const ky = (s.yMax - s.yMin) / H;
      if (!d.moved && Math.abs(p.x - d.startPts[0].x) + Math.abs(p.y - d.startPts[0].y) > 4) {
        d.moved = true;
        if (d.mode === "none" && pts.length === 1) {
          d.mode = d.downInfo && props.onDragStart(d.downInfo) ? "object" : pannable ? "pan" : "none";
        }
      }
      if (!d.moved) return;
      if (d.mode === "object") {
        props.onDrag(info(p));
        return;
      }
      if (d.mode !== "pan") return;
      if (pts.length >= 2 && d.startPts.length >= 2) {
        const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const f = dist(d.startPts[0], d.startPts[1]) / dist(pts[0], pts[1]);
        const mx = (d.startPts[0].x + d.startPts[1].x) / 2;
        const my = (d.startPts[0].y + d.startPts[1].y) / 2;
        onViewChange(zoomGeoView(s, f, s.xMin + mx * k, s.yMin + (H - my) * ky));
      } else {
        const dx = (p.x - d.startPts[0].x) * k;
        const dy = (p.y - d.startPts[0].y) * ky;
        onViewChange({ xMin: s.xMin - dx, xMax: s.xMax - dx, yMin: s.yMin + dy, yMax: s.yMax + dy });
      }
      return;
    }
    const inf = info(p);
    const h = inf.hits.find((id) => !props.hoverable || props.hoverable(id)) ?? null;
    setHoverId(h);
    props.onHover(inf);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const wasSingle = d.pointers.size === 1;
    d.pointers.delete(e.pointerId);
    if (d.pointers.size === 0) {
      if (wasSingle && !d.moved && d.downInfo) props.onTap(info(local(e)));
      if (d.mode === "object") props.onDragEnd();
      drag.current = null;
    } else {
      d.start = viewRef.current;
      d.startPts = [...d.pointers.values()].map((q) => ({ ...q }));
      d.mode = pannable ? "pan" : "none";
    }
  };

  // --- Gitter ----------------------------------------------------------------

  const { major, minor } = geoGridSteps(view, W);
  const ticksX = plotTicks(view.xMin, view.xMax, major);
  const ticksY = plotTicks(view.yMin, view.yMax, major);
  const minorX = plotTicks(view.xMin, view.xMax, minor);
  const minorY = plotTicks(view.yMin, view.yMax, minor);
  const digits = Math.max(0, -Math.floor(Math.log10(major)));
  const ax = Math.min(H - 1, Math.max(1, sy(0)));
  const ay = Math.min(W - 1, Math.max(1, sx(0)));

  // --- Zeichnen --------------------------------------------------------------

  const selected = new Set(selectedIds);
  const sorted = objects.filter((o) => shown(o.id) && computed.has(o.id));
  const order = (s: GeoShape) => (s.kind === "polygon" ? 0 : s.kind === "angle" ? 1 : s.kind === "circle" ? 2 : s.kind === "line" ? 3 : 4);
  sorted.sort((a, b) => order(computed.get(a.id)!) - order(computed.get(b.id)!));

  const labelText = (o: GeoObject, s: GeoShape) => {
    const name = o.showLabel === false ? "" : o.label || "";
    const m = o.measure ? geoMeasureText(o, s, settings) : "";
    if (s.kind === "point") return m ? `${name}${m}` : name;
    if (!m) return name;
    if (!name) return m;
    if (s.kind === "polygon" || s.kind === "circle") return m.replace(/^[rA] = /, `${s.kind === "circle" ? "r" : "A"}(${name}) = `);
    return `${name} = ${m}`;
  };

  const anglePath = (s: Extract<GeoShape, { kind: "angle" }>, rPx: number) => {
    const r = rPx * kx;
    const n = Math.max(6, Math.ceil(s.sweep / 0.12));
    let d = `M${sx(s.sx).toFixed(2)},${sy(s.sy).toFixed(2)}`;
    for (let i = 0; i <= n; i++) {
      const a = s.start + (s.sweep * i) / n;
      d += `L${sx(s.sx + r * Math.cos(a)).toFixed(2)},${sy(s.sy + r * Math.sin(a)).toFixed(2)}`;
    }
    return `${d}Z`;
  };

  const renderShape = (o: GeoObject | null, s: GeoShape, key: string, isPreview = false) => {
    const color = isPreview ? "var(--mantine-color-dimmed)" : o?.color || "#1c7ed6";
    const sel = !!o && selected.has(o.id);
    const hov = !!o && hoverId === o.id;
    const dash = isPreview || o?.dashed ? "7 5" : undefined;
    const width = sel ? 3.6 : hov ? 3 : 2.2;
    switch (s.kind) {
      case "polygon": {
        const d = s.pts.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(2)},${sy(y).toFixed(2)}`).join("") + "Z";
        return (
          <path
            key={key}
            d={d}
            fill={color}
            fillOpacity={sel ? 0.28 : hov ? 0.22 : 0.14}
            stroke={color}
            strokeWidth={width}
            strokeDasharray={dash}
            strokeLinejoin="round"
          />
        );
      }
      case "circle":
        return (
          <circle
            key={key}
            cx={sx(s.cx)}
            cy={sy(s.cy)}
            r={Math.max(0, s.r / kx)}
            fill="none"
            stroke={color}
            strokeWidth={width}
            strokeDasharray={dash}
          />
        );
      case "line": {
        const c = clipLine(s);
        if (!c) return null;
        return (
          <line
            key={key}
            x1={c[0]}
            y1={c[1]}
            x2={c[2]}
            y2={c[3]}
            stroke={color}
            strokeWidth={width}
            strokeDasharray={dash}
            strokeLinecap="round"
          />
        );
      }
      case "angle": {
        const right = !s.reflex && Math.abs(s.deg - 90) < 0.05;
        if (right) {
          const r = 16 * kx;
          const u1 = [Math.cos(s.start), Math.sin(s.start)];
          const u2 = [Math.cos(s.start + s.sweep), Math.sin(s.start + s.sweep)];
          const p = (a: number, b: number) => `${sx(s.sx + a * u1[0] * r + b * u2[0] * r).toFixed(2)},${sy(s.sy + a * u1[1] * r + b * u2[1] * r).toFixed(2)}`;
          return (
            <g key={key}>
              <path d={`M${p(0, 0)}L${p(1, 0)}L${p(1, 1)}L${p(0, 1)}Z`} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={sel ? 2.4 : 1.6} />
              <circle
                cx={sx(s.sx + (u1[0] + u2[0]) * r * 0.5)}
                cy={sy(s.sy + (u1[1] + u2[1]) * r * 0.5)}
                r={1.8}
                fill={color}
              />
            </g>
          );
        }
        return (
          <path key={key} d={anglePath(s, ANGLE_R)} fill={color} fillOpacity={sel || hov ? 0.32 : 0.2} stroke={color} strokeWidth={sel ? 2.4 : 1.4} strokeLinejoin="round" />
        );
      }
      case "point": {
        const free = o?.type === "point" && !o.fixed;
        const r = isPreview ? 3.5 : free ? 5 : 4;
        return (
          <g key={key}>
            {(sel || hov) && !isPreview && <circle cx={sx(s.x)} cy={sy(s.y)} r={r + 5} fill={color} fillOpacity={0.2} />}
            <circle
              cx={sx(s.x)}
              cy={sy(s.y)}
              r={r}
              fill={free ? color : "var(--mantine-color-body)"}
              stroke={color}
              strokeWidth={free ? 1.5 : 2.2}
            />
          </g>
        );
      }
    }
  };

  const renderLabel = (o: GeoObject, s: GeoShape) => {
    const text = labelText(o, s);
    if (!text) return null;
    let x = 0;
    let y = 0;
    let anchor: "start" | "middle" | "end" = "start";
    if (s.kind === "point") {
      x = sx(s.x) + 8;
      y = sy(s.y) - 8;
    } else if (s.kind === "line") {
      const c = clipLine(s);
      if (!c) return null;
      const mx = s.mode === "segment" ? (c[0] + c[2]) / 2 : c[0] + (c[2] - c[0]) * 0.82;
      const my = s.mode === "segment" ? (c[1] + c[3]) / 2 : c[1] + (c[3] - c[1]) * 0.82;
      const len = Math.hypot(c[2] - c[0], c[3] - c[1]) || 1;
      // Normale nach "oben" (Bildschirm) für die Beschriftung
      let nx = -(c[3] - c[1]) / len;
      let ny = (c[2] - c[0]) / len;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      x = mx + nx * 12;
      y = my + ny * 12 + 4;
      anchor = "middle";
    } else if (s.kind === "circle") {
      const a = Math.PI / 4;
      x = sx(s.cx + s.r * Math.cos(a)) + 6;
      y = sy(s.cy + s.r * Math.sin(a)) - 6;
    } else if (s.kind === "polygon") {
      const cx = s.pts.reduce((a, p) => a + p[0], 0) / s.pts.length;
      const cy = s.pts.reduce((a, p) => a + p[1], 0) / s.pts.length;
      x = sx(cx);
      y = sy(cy) + 4;
      anchor = "middle";
    } else if (s.kind === "angle") {
      const mid = s.start + s.sweep / 2;
      // Bei spitzen Winkeln weiter nach außen, damit der Text zwischen die Schenkel passt
      const rPx = Math.min(110, Math.max(ANGLE_R + 16, 26 / Math.max(0.05, Math.sin(Math.min(Math.PI / 2, s.sweep / 2)))));
      const r = rPx * kx;
      x = sx(s.sx + r * Math.cos(mid));
      y = sy(s.sy + r * Math.sin(mid)) + 4;
      anchor = "middle";
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -50 || x > W + 50 || y < -20 || y > H + 20) return null;
    return (
      <text key={`l-${o.id}`} x={x} y={y} textAnchor={anchor} className={classes.label} fill={o.color || undefined}>
        {text}
      </text>
    );
  };

  return (
    <div ref={boxRef} className={classes.canvasBox} style={{ height: H }}>
      <svg
        ref={svgRef}
        className={classes.canvas}
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        data-geo-interactive
        tabIndex={0}
        style={{ touchAction: "none", cursor: hoverId && props.cursor === "default" ? "pointer" : props.cursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && !drag.current) {
            setHoverId(null);
            props.onHover(null);
          }
        }}
        onKeyDown={props.onKey}
        onDragStart={(e) => e.preventDefault()}
        role="img"
        aria-label={props.ariaLabel}
      >
        {settings.grid && (
          <g className={classes.gridMinor}>
            {minorX.map((x) => (
              <line key={`mx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} />
            ))}
            {minorY.map((y) => (
              <line key={`my${y}`} x1={0} x2={W} y1={sy(y)} y2={sy(y)} />
            ))}
          </g>
        )}
        {settings.grid && (
          <g className={classes.gridMajor}>
            {ticksX.map((x) => (
              <line key={`gx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} />
            ))}
            {ticksY.map((y) => (
              <line key={`gy${y}`} x1={0} x2={W} y1={sy(y)} y2={sy(y)} />
            ))}
          </g>
        )}
        {settings.axes && (
          <>
            <g stroke={AXIS} strokeWidth={1.2} fill={AXIS}>
              <line x1={0} x2={W - 2} y1={ax} y2={ax} />
              <path d={`M${W - 1},${ax} l-9,-4 v8 z`} stroke="none" />
              <line x1={ay} x2={ay} y1={H} y2={2} />
              <path d={`M${ay},1 l-4,9 h8 z`} stroke="none" />
            </g>
            <g className={classes.tickLabels}>
              {ticksX.map((x) =>
                Math.abs(x) < major / 2 || sx(x) > W - 20 || sx(x) < 6 ? null : (
                  <text key={`tx${x}`} x={sx(x)} y={ax < H - 18 ? ax + 15 : ax - 7} textAnchor="middle">
                    {formatPlotNumber(x, digits)}
                  </text>
                ),
              )}
              {ticksY.map((y) =>
                Math.abs(y) < major / 2 || sy(y) < 12 || sy(y) > H - 6 ? null : (
                  <text key={`ty${y}`} x={ay > 30 ? ay - 6 : ay + 6} y={sy(y) + 4} textAnchor={ay > 30 ? "end" : "start"}>
                    {formatPlotNumber(y, digits)}
                  </text>
                ),
              )}
            </g>
          </>
        )}

        <g>{sorted.map((o) => renderShape(o, computed.get(o.id)!, o.id))}</g>
        <g pointerEvents="none">{preview.map((s, i) => renderShape(null, s, `p${i}`, true))}</g>
        <g pointerEvents="none">{sorted.map((o) => renderLabel(o, computed.get(o.id)!))}</g>
      </svg>
    </div>
  );
}

function inPolygon(x: number, y: number, pts: Array<[number, number]>) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
