// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Koordinatensystem des Funktionen-Blocks als SVG: Gitter, Achsen, Graphen,
 * besondere und eigene Punkte. Verschieben per Ziehen (Maus/Finger), Zoomen
 * mit zwei Fingern oder Strg/⌘ + Mausrad. Beim Überfahren zeigt eine
 * Spur-Markierung den Funktionswert. Nur relative Importe (auch LT4-Docs-App).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  type CompiledPlot,
  type PlotView,
  type SpecialPoint,
  formatPlotNumber,
  formatPoint,
  niceStep,
  plotTicks,
  samplePlot,
  specialPointLabel,
} from "@docmost/editor-ext";
import classes from "./plot.module.css";

export type DrawnPoint = { id: string; x: number; y: number; label: string; color: string };

type Props = {
  plot: CompiledPlot;
  view: PlotView;
  height: number;
  grid: boolean;
  xLabel: string;
  yLabel: string;
  special: SpecialPoint[];
  points: DrawnPoint[];
  /** Verschieben/Zoomen erlaubt */
  interactive: boolean;
  onViewChange: (v: PlotView) => void;
  /** Zeichenfläche hat Breite -> für gleiche Achseneinheiten */
  onWidth?: (w: number) => void;
};

type Hover = { px: number; py: number; text: string; color: string } | null;

const AXIS = "var(--mantine-color-text)";

export function zoomView(v: PlotView, factor: number, cx?: number, cy?: number): PlotView {
  const x0 = cx ?? (v.xMin + v.xMax) / 2;
  const y0 = cy ?? (v.yMin + v.yMax) / 2;
  return {
    xMin: x0 - (x0 - v.xMin) * factor,
    xMax: x0 + (v.xMax - x0) * factor,
    yMin: y0 - (y0 - v.yMin) * factor,
    yMax: y0 + (v.yMax - y0) * factor,
  };
}

export default function PlotCanvas(props: Props) {
  const { plot, view, height, grid, special, points, interactive, onViewChange } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<Hover>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const drag = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    start: PlotView;
    startPts: Array<{ x: number; y: number }>;
    moved: boolean;
  } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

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
  const sx = (x: number) => ((x - view.xMin) / (view.xMax - view.xMin)) * W;
  const sy = (y: number) => H - ((y - view.yMin) / (view.yMax - view.yMin)) * H;
  const ix = (px: number) => view.xMin + (px / W) * (view.xMax - view.xMin);
  const iy = (py: number) => view.yMin + ((H - py) / H) * (view.yMax - view.yMin);

  // Strg/⌘ + Mausrad (und Trackpad-Zoom) zoomt um den Mauszeiger
  useEffect(() => {
    const el = svgRef.current;
    if (!el || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const cx = v.xMin + (px / r.width) * (v.xMax - v.xMin);
      const cy = v.yMin + ((r.height - py) / r.height) * (v.yMax - v.yMin);
      onViewChange(zoomView(v, Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0025))), cx, cy));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, onViewChange]);

  const local = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!interactive) return;
    if ((e.target as Element).closest("[data-plot-point]")) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const d = drag.current ?? { pointers: new Map(), start: view, startPts: [], moved: false };
    d.pointers.set(e.pointerId, local(e));
    d.start = viewRef.current;
    d.startPts = [...d.pointers.values()].map((p) => ({ ...p }));
    drag.current = d;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    const d = drag.current;
    if (d && d.pointers.has(e.pointerId)) {
      d.pointers.set(e.pointerId, p);
      const pts = [...d.pointers.values()];
      const s = d.start;
      const kx = (s.xMax - s.xMin) / W;
      const ky = (s.yMax - s.yMin) / H;
      if (pts.length >= 2 && d.startPts.length >= 2) {
        // Zwei Finger: zoomen um den Mittelpunkt
        const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const f = dist(d.startPts[0], d.startPts[1]) / dist(pts[0], pts[1]);
        const mx = (d.startPts[0].x + d.startPts[1].x) / 2;
        const my = (d.startPts[0].y + d.startPts[1].y) / 2;
        const cx = s.xMin + mx * kx;
        const cy = s.yMin + (H - my) * ky;
        onViewChange(zoomView(s, f, cx, cy));
        d.moved = true;
      } else {
        const dx = (p.x - d.startPts[0].x) * kx;
        const dy = (p.y - d.startPts[0].y) * ky;
        if (Math.abs(p.x - d.startPts[0].x) + Math.abs(p.y - d.startPts[0].y) > 3) d.moved = true;
        if (d.moved) onViewChange({ xMin: s.xMin - dx, xMax: s.xMax - dx, yMin: s.yMin + dy, yMax: s.yMax + dy });
      }
      setHover(null);
      return;
    }
    if (e.pointerType === "mouse") setHover(trace(p.x, p.y));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    d.pointers.delete(e.pointerId);
    if (d.pointers.size === 0) {
      if (!d.moved && e.pointerType !== "mouse") setHover(trace(local(e).x, local(e).y));
      drag.current = null;
    } else {
      d.start = viewRef.current;
      d.startPts = [...d.pointers.values()].map((q) => ({ ...q }));
    }
  };

  /** Nächster Graph zur Mausposition (senkrechter Abstand in Pixeln). */
  const trace = (px: number, py: number): Hover => {
    const x = ix(px);
    let best: Hover = null;
    let bestD = 24;
    for (const en of plot.entries) {
      if (en.error || !en.node || en.fn.hidden) continue;
      const y = en.compiled(x);
      if (!Number.isFinite(y)) continue;
      const d = Math.abs(sy(y) - py);
      if (d < bestD) {
        bestD = d;
        best = {
          px,
          py: sy(y),
          color: en.fn.color,
          text: `${en.name}(${formatPlotNumber(x, 2)}) = ${formatPlotNumber(y, 3)}`,
        };
      }
    }
    return best;
  };

  const samples = Math.min(3000, W * 2);
  const paths = useMemo(
    () =>
      plot.entries
        .filter((e) => !e.error && e.node && !e.fn.hidden)
        .map((e) => ({
          id: e.fn.id,
          color: e.fn.color,
          dashed: !!e.fn.dashed,
          d: samplePlot(e.compiled, view, samples)
            .map((seg) => seg.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(2)},${sy(y).toFixed(2)}`).join(""))
            .join(""),
        })),
    [plot, view, W, H],
  );

  const stepX = niceStep(view.xMax - view.xMin, W);
  const stepY = niceStep(view.yMax - view.yMin, H);
  const ticksX = plotTicks(view.xMin, view.xMax, stepX);
  const ticksY = plotTicks(view.yMin, view.yMax, stepY);
  const minorX = plotTicks(view.xMin, view.xMax, stepX / 5);
  const minorY = plotTicks(view.yMin, view.yMax, stepY / 5);
  const digitsX = Math.max(0, -Math.floor(Math.log10(stepX)) + (stepX / Math.pow(10, Math.floor(Math.log10(stepX))) === 5 ? 0 : 0));
  const digitsY = Math.max(0, -Math.floor(Math.log10(stepY)));

  // Achsen am Rand festhalten, wenn der Ursprung außerhalb liegt
  const ax = Math.min(H - 1, Math.max(1, sy(0)));
  const ay = Math.min(W - 1, Math.max(1, sx(0)));
  const xLabelsBelow = ax < H - 18;
  const yLabelsLeft = ay > 30;

  const inside = (x: number, y: number) => x >= -8 && x <= W + 8 && y >= -8 && y <= H + 8;

  return (
    <div ref={boxRef} className={classes.canvasBox} style={{ height: H }}>
      <svg
        ref={svgRef}
        className={classes.canvas}
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        data-plot-interactive
        style={{ touchAction: interactive ? "none" : "auto", cursor: interactive ? "grab" : "default" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={(e) => e.pointerType === "mouse" && !drag.current && setHover(null)}
        onDragStart={(e) => e.preventDefault()}
        role="img"
        aria-label={plot.entries.map((e) => e.pretty).join(", ")}
      >
        {grid && (
          <g className={classes.gridMinor}>
            {minorX.map((x) => (
              <line key={`mx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} />
            ))}
            {minorY.map((y) => (
              <line key={`my${y}`} x1={0} x2={W} y1={sy(y)} y2={sy(y)} />
            ))}
          </g>
        )}
        {grid && (
          <g className={classes.gridMajor}>
            {ticksX.map((x) => (
              <line key={`gx${x}`} x1={sx(x)} x2={sx(x)} y1={0} y2={H} />
            ))}
            {ticksY.map((y) => (
              <line key={`gy${y}`} x1={0} x2={W} y1={sy(y)} y2={sy(y)} />
            ))}
          </g>
        )}

        {/* Achsen mit Pfeilen */}
        <g stroke={AXIS} strokeWidth={1.3} fill={AXIS}>
          <line x1={0} x2={W - 2} y1={ax} y2={ax} />
          <path d={`M${W - 1},${ax} l-9,-4 v8 z`} stroke="none" />
          <line x1={ay} x2={ay} y1={H} y2={2} />
          <path d={`M${ay},1 l-4,9 h8 z`} stroke="none" />
        </g>
        <g className={classes.tickLabels}>
          {ticksX.map((x) =>
            Math.abs(x) < stepX / 2 || sx(x) > W - 24 || sx(x) < 6 ? null : (
              <g key={`tx${x}`}>
                <line x1={sx(x)} x2={sx(x)} y1={ax - 4} y2={ax + 4} stroke={AXIS} />
                <text x={sx(x)} y={xLabelsBelow ? ax + 16 : ax - 8} textAnchor="middle">
                  {formatPlotNumber(x, digitsX)}
                </text>
              </g>
            ),
          )}
          {ticksY.map((y) =>
            Math.abs(y) < stepY / 2 || sy(y) < 14 || sy(y) > H - 6 ? null : (
              <g key={`ty${y}`}>
                <line x1={ay - 4} x2={ay + 4} y1={sy(y)} y2={sy(y)} stroke={AXIS} />
                <text x={yLabelsLeft ? ay - 7 : ay + 7} y={sy(y) + 4} textAnchor={yLabelsLeft ? "end" : "start"}>
                  {formatPlotNumber(y, digitsY)}
                </text>
              </g>
            ),
          )}
          {sx(0) > 0 && sx(0) < W && sy(0) > 0 && sy(0) < H && (
            <text x={ay - 6} y={ax + 15} textAnchor="end">
              0
            </text>
          )}
          <text x={W - 6} y={ax - 10} textAnchor="end" className={classes.axisName}>
            {props.xLabel}
          </text>
          <text x={ay + 10} y={14} className={classes.axisName}>
            {props.yLabel}
          </text>
        </g>

        {/* Graphen */}
        <g fill="none" strokeLinejoin="round" strokeLinecap="round">
          {paths.map((p) => (
            <path key={p.id} d={p.d} stroke={p.color} strokeWidth={2.6} strokeDasharray={p.dashed ? "8 6" : undefined} />
          ))}
        </g>

        {/* Besondere Punkte */}
        {special.map((p, i) => {
          const x = sx(p.x);
          const y = sy(p.y);
          if (!inside(x, y)) return null;
          const key = `${p.kind}${i}`;
          const label = `${specialPointLabel(p.kind)} ${p.fns.join(", ")} ${formatPoint(p.x, p.y)}`;
          return (
            <g
              key={key}
              data-plot-point
              className={classes.special}
              onPointerEnter={() => setHover({ px: x, py: y, text: label, color: p.color })}
              onPointerLeave={() => setHover(null)}
              onClick={() => setPinned(pinned === key ? null : key)}
            >
              <circle cx={x} cy={y} r={10} fill="transparent" />
              <circle cx={x} cy={y} r={4.5} fill="var(--mantine-color-body)" stroke={p.color} strokeWidth={2.2} />
              {pinned === key && (
                <text x={x + 8} y={y - 8} className={classes.pointLabel}>
                  {formatPoint(p.x, p.y)}
                </text>
              )}
            </g>
          );
        })}

        {/* Eigene Punkte */}
        {points.map((p) => {
          const x = sx(p.x);
          const y = sy(p.y);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !inside(x, y)) return null;
          return (
            <g key={p.id} data-plot-point onPointerEnter={() => setHover({ px: x, py: y, text: `${p.label} ${formatPoint(p.x, p.y)}`.trim(), color: p.color })} onPointerLeave={() => setHover(null)}>
              <circle cx={x} cy={y} r={5} fill={p.color} />
              {p.label && (
                <text x={x + 8} y={y - 8} className={classes.pointLabel} fill={p.color}>
                  {p.label}
                </text>
              )}
            </g>
          );
        })}

        {hover && (
          <g pointerEvents="none">
            <circle cx={hover.px} cy={hover.py} r={4} fill={hover.color} />
            <HoverLabel x={hover.px} y={hover.py} text={hover.text} W={W} />
          </g>
        )}
      </svg>
    </div>
  );
}

function HoverLabel({ x, y, text, W }: { x: number; y: number; text: string; W: number }) {
  const w = text.length * 7 + 14;
  const left = x + 12 + w > W ? x - 12 - w : x + 12;
  const top = y < 34 ? y + 10 : y - 30;
  return (
    <g>
      <rect x={left} y={top} width={w} height={22} rx={5} className={classes.hoverBox} />
      <text x={left + 7} y={top + 15} className={classes.hoverText}>
        {text}
      </text>
    </g>
  );
}
