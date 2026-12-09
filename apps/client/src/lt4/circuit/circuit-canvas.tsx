// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Zeichenfläche des Schaltungssimulators: Raster, Bauteile, Stromanzeige,
 * Ziehen/Verbinden. Nur relative Importe (auch von der LT4-Docs-App genutzt).
 */
import { useMemo, useRef, useState } from "react";
import {
  type CircuitChipDef,
  type CircuitControls,
  type CircuitElement,
  type CircuitElType,
  type CircuitResult,
  type Pt,
  CHIP_WIDTH,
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
import { ElementShape, GRID, currentPath, px, voltColor } from "./circuit-symbols";
import classes from "./circuit.module.css";

export type CircuitTool = { kind: "select" } | { kind: "place"; type: CircuitElType } | { kind: "chip"; chipId: string; pins: number };

export const TOGGLE_TYPES = new Set(["switch", "button", "switch2", "logicin"]);

export function meterText(el: CircuitElement, result: CircuitResult | null, hidden: boolean): string | undefined {
  if (!isMeterType(el.type) && el.type !== "logicout") return undefined;
  if (hidden) return "?";
  const r = result?.readings[el.id];
  if (!r) return undefined;
  const ac = result?.hasAC;
  if (el.type === "ammeter") return ac ? `${formatSI(r.iRms ?? 0, "A")} eff` : formatSI(r.i, "A");
  if (el.type === "voltmeter") return ac ? `${formatSI(r.uRms ?? 0, "V")} eff` : formatSI(r.u, "V");
  if (el.type === "wattmeter") return formatSI(ac ? r.pAvg ?? 0 : r.p, "W");
  return undefined;
}

export function rotateElement(el: CircuitElement): CircuitElement {
  if (el.type === "chip") return el;
  const dx = el.b[0] - el.a[0];
  const dy = el.b[1] - el.a[1];
  return { ...el, b: [el.a[0] - dy, el.a[1] + dx] };
}

type Drag =
  | { mode: "move"; id: string; start: Pt; orig: CircuitElement; moved: boolean }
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
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onChange: (elements: CircuitElement[]) => void;
  onToggle: (el: CircuitElement) => void;
  onPress: (el: CircuitElement, down: boolean) => void;
  onHover: (id: string | null) => void;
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
  const elements = draft ?? props.elements;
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
    return id ? elements.find((e) => e.id === id) ?? null : null;
  };

  const vmax = Math.max(Math.abs(result?.vMin ?? 0), Math.abs(result?.vMax ?? 0));
  const colorAt = (p: Pt) => voltColor(result?.pointV[ptKey(p)] ?? 0, vmax, props.showVoltage && !!result?.ok);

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

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const { p } = toGrid(e);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    svgRef.current?.focus({ preventScroll: true });
    const target = elOf(e.target);
    const handle = (e.target as Element).getAttribute?.("data-handle") as "a" | "b" | null;

    if (editable && tool.kind === "place") {
      e.preventDefault();
      const def = CIRCUIT_TYPES[tool.type];
      const el: CircuitElement = { id: createElementId(), type: tool.type, a: p, b: p };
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
      props.onSelect(el.id);
      props.onToolDone();
      return;
    }
    // Auswahl-Werkzeug
    if (editable && handle && props.selectedId) {
      const orig = elements.find((x) => x.id === props.selectedId);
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
        if (editable) props.onSelect(target.id);
        return;
      }
      if (editable) {
        props.onSelect(target.id);
        setDrag({ mode: "move", id: target.id, start: p, orig: target, moved: false });
      } else {
        props.onSelect(target.id);
        if (TOGGLE_TYPES.has(target.type)) props.onToggle(target);
      }
      return;
    }
    props.onSelect(null);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const { p } = toGrid(e);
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
        b = Math.abs(dx) >= Math.abs(dy) ? [drag.el.a[0] + 2 * Math.sign(dx), drag.el.a[1]] : [drag.el.a[0], drag.el.a[1] + 2 * Math.sign(dy)];
      } else if (def.axisOnly) {
        const dx = p[0] - drag.el.a[0];
        const dy = p[1] - drag.el.a[1];
        b = Math.abs(dx) >= Math.abs(dy) ? [p[0], drag.el.a[1]] : [drag.el.a[0], p[1]];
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
      const moved: CircuitElement = {
        ...drag.orig,
        a: [drag.orig.a[0] + dx, drag.orig.a[1] + dy],
        b: [drag.orig.b[0] + dx, drag.orig.b[1] + dy],
      };
      if (!drag.moved) setDrag({ ...drag, moved: true });
      setDraft(props.elements.map((x) => (x.id === drag.id ? moved : x)));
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
      const next = drag.end === "a" ? { ...drag.orig, a: q } : { ...drag.orig, b: q };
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
        props.onSelect(el.id);
        props.onToolDone();
      }
    } else if (drag.mode === "move") {
      if (drag.moved && draft) props.onChange(draft);
      else if (TOGGLE_TYPES.has(drag.orig.type)) props.onToggle(drag.orig);
    } else if (drag.mode === "end" && draft) {
      props.onChange(draft);
    }
    setDrag(null);
    setDraft(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!editable) return;
    if ((e.key === "Delete" || e.key === "Backspace") && props.selectedId) {
      e.preventDefault();
      props.onChange(props.elements.filter((x) => x.id !== props.selectedId));
      props.onSelect(null);
    } else if (e.key === "Escape") {
      props.onToolDone();
      props.onSelect(null);
    } else if ((e.key === "r" || e.key === "R") && props.selectedId) {
      e.preventDefault();
      props.onChange(props.elements.map((x) => (x.id === props.selectedId ? rotateElement(x) : x)));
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
        dots.push(<circle key={`${el.id}-${s.toFixed(1)}`} cx={x1 + (x2 - x1) * t} cy={y1 + (y2 - y1) * t} r={2.6} fill="#fcc419" stroke="#e67700" strokeWidth={0.6} />);
      }
    }
  }

  const selected = elements.find((x) => x.id === props.selectedId) ?? null;
  const warnIds = new Set((result?.warnings ?? []).map((w) => w.id));

  return (
    <svg
      ref={svgRef}
      className={[classes.canvas, editable && tool.kind !== "select" ? classes.canvasEdit : ""].join(" ")}
      width={W}
      height={H}
      style={{ width: "100%", height: "auto", maxWidth: W * 1.5, minWidth: Math.min(W, 480) }}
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
        props.onHover(null);
      }}
      onKeyDown={onKeyDown}
      onDragStart={(e) => e.preventDefault()}
    >
      <defs>
        <pattern id="lt4-circuit-grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
          <circle cx={0} cy={0} r={0.9} fill="currentColor" opacity={0.25} />
          <circle cx={GRID} cy={0} r={0.9} fill="currentColor" opacity={0.25} />
          <circle cx={0} cy={GRID} r={0.9} fill="currentColor" opacity={0.25} />
          <circle cx={GRID} cy={GRID} r={0.9} fill="currentColor" opacity={0.25} />
        </pattern>
      </defs>
      {editable && <rect x={0} y={0} width={W} height={H} fill="url(#lt4-circuit-grid)" />}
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
        if (el.type === "chip") terms.forEach((p, k) => (chipColors[k] = colorAt(p)));
        const label = props.labels[el.id] ?? "";
        const valueText = el.hideValue && !editable ? `${CIRCUIT_TYPES[el.type].props.find((p) => p.main)?.key ?? ""} = ?`.trim() : el.type === "logicin" ? "" : elValueText(el);
        const hiddenReading = props.hideReadings && (isMeterType(el.type) || el.type === "logicout");
        return (
          <g
            key={el.id}
            data-el={el.id}
            className={[classes.el, el.id === props.selectedId ? classes.elSelected : ""].join(" ")}
            style={warnIds.has(el.id) ? { color: "var(--mantine-color-red-filled)" } : undefined}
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
              broken={result?.warnings.find((w) => w.id === el.id && (w.kind === "blown" || w.kind === "broken"))?.kind}
              chipDef={def}
              showLabels={props.showValues}
            />
          </g>
        );
      })}
      {[...pointUse.values()].map(({ p, n, wires }) =>
        n >= 3 ? (
          <circle key={`j${ptKey(p)}`} cx={px(p[0])} cy={px(p[1])} r={3.5} fill={colorAt(p)} pointerEvents="none" />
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
      {editable && selected && selected.type !== "chip" && (
        <>
          <circle className={classes.handle} data-handle="a" cx={px(selected.a[0])} cy={px(selected.a[1])} r={5} />
          {!CIRCUIT_TYPES[selected.type].single && (
            <circle className={classes.handle} data-handle="b" cx={px(selected.b[0])} cy={px(selected.b[1])} r={5} />
          )}
        </>
      )}
      {editable && cursor && tool.kind !== "select" && !drag && (
        <circle cx={px(cursor[0])} cy={px(cursor[1])} r={4} fill="none" stroke="var(--mantine-primary-color-filled)" strokeWidth={1.5} pointerEvents="none" />
      )}
      {editable && tool.kind === "chip" && cursor && (
        <rect
          x={px(cursor[0]) + 12}
          y={px(cursor[1]) - 12}
          width={px(CHIP_WIDTH) - 24}
          height={px(2 * (chipPinCount({ id: "", type: "chip", a: [0, 0], b: [0, 0], v: { pins: tool.pins } }) / 2 - 1)) + 24}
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
