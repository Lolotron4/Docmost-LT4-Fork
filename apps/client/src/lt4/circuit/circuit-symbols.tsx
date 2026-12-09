// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schaltzeichen (an DIN EN 60617 angelehnt) als SVG. Jedes Bauteil wird
 * entlang seiner Achse a → b gezeichnet; Texte bleiben waagerecht.
 * Nur relative Importe (auch von der LT4-Docs-App genutzt).
 */
import type { ReactNode } from "react";
import {
  type CircuitChipDef,
  type CircuitElement,
  type ElementReading,
  CHIP_WIDTH,
  chipPinCount,
  chipPinPoints,
  DISPLAY_WIDTH,
  displayBits,
  displayPinPoints,
  displayText,
  elValue,
  isGateType,
  LED_COLORS,
  switch2Pos,
  switchClosed,
  thirdPoint,
  type CircuitControls,
} from "@docmost/editor-ext";

export const GRID = 16;

export const px = (n: number) => n * GRID;

/** Farbe für ein Potential (grün = positiv, rot = negativ, grau = 0) */
export function voltColor(v: number, vmax: number, enabled: boolean): string {
  if (!enabled || !Number.isFinite(v) || vmax < 1e-9) return "currentColor";
  const k = Math.max(-1, Math.min(1, v / vmax));
  if (Math.abs(k) < 0.02) return "#8a8f98";
  const hue = k > 0 ? 130 : 0;
  const light = 50 - Math.abs(k) * 8;
  return `hsl(${hue} ${30 + Math.abs(k) * 55}% ${light}%)`;
}

type LeadColors = { a: string; b: string; c?: string };

export interface ShapeProps {
  el: CircuitElement;
  reading?: ElementReading;
  controls?: CircuitControls;
  colors: LeadColors;
  label: string;
  valueText: string;
  /** Messwert in/an Messgeräten (oder "?") */
  meterText?: string;
  broken?: string;
  chipDef?: CircuitChipDef | null;
  showLabels: boolean;
}

const STROKE = 2;

function Lead({
  x1,
  x2,
  color,
  y = 0,
}: {
  x1: number;
  x2: number;
  color: string;
  y?: number;
}) {
  if (x2 - x1 < 0.5) return null;
  return (
    <line x1={x1} y1={y} x2={x2} y2={y} stroke={color} strokeWidth={STROKE} />
  );
}

/** Text, der trotz Drehung waagerecht bleibt */
function Upright({
  x,
  y,
  angle,
  children,
  size = 11,
  weight,
  anchor = "middle",
  fill = "currentColor",
}: {
  x: number;
  y: number;
  angle: number;
  children: ReactNode;
  size?: number;
  weight?: number;
  anchor?: "start" | "middle" | "end";
  fill?: string;
}) {
  return (
    <text
      x={x}
      y={y}
      transform={`rotate(${-angle} ${x} ${y})`}
      fontSize={size}
      fontWeight={weight}
      textAnchor={anchor}
      dominantBaseline="central"
      fill={fill}
    >
      {children}
    </text>
  );
}

function gateText(type: string) {
  if (type === "and" || type === "nand") return "&";
  if (type === "or" || type === "nor") return "≥1";
  if (type === "xor" || type === "xnor") return "=1";
  return "1";
}

/** Körper eines Bauteils in lokalen Koordinaten (x entlang a → b, Länge len) */
function Body(props: ShapeProps & { len: number; angle: number }): ReactNode {
  const { el, len, angle, reading, colors, controls } = props;
  const m = len / 2;
  const glow = reading?.glow ?? 0;
  switch (el.type) {
    case "wire":
      return <Lead x1={0} x2={len} color={colors.a} />;
    case "resistor":
    case "rheostat":
    case "fuse":
    case "inductor": {
      const w = Math.min(28, len - 4);
      return (
        <>
          <Lead x1={0} x2={m - w / 2} color={colors.a} />
          <Lead x1={m + w / 2} x2={len} color={colors.b} />
          <rect
            x={m - w / 2}
            y={-6}
            width={w}
            height={12}
            fill={
              el.type === "inductor"
                ? "currentColor"
                : "var(--mantine-color-body)"
            }
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          {el.type === "fuse" &&
            (props.broken ? (
              <>
                <line
                  x1={m - w / 2}
                  y1={0}
                  x2={m - 4}
                  y2={0}
                  stroke="currentColor"
                  strokeWidth={1.5}
                />
                <line
                  x1={m + 4}
                  y1={0}
                  x2={m + w / 2}
                  y2={0}
                  stroke="currentColor"
                  strokeWidth={1.5}
                />
                <path
                  d={`M${m - 4} 0 l3 -4 M${m + 4} 0 l-3 4`}
                  stroke="#e8590c"
                  strokeWidth={1.5}
                />
              </>
            ) : (
              <line
                x1={m - w / 2}
                y1={0}
                x2={m + w / 2}
                y2={0}
                stroke="currentColor"
                strokeWidth={1.5}
              />
            ))}
          {el.type === "rheostat" && (
            <path
              d={`M${m - 14} 11 L${m + 12} -11 M${m + 12} -11 l-7 1 M${m + 12} -11 l-1 7`}
              stroke="currentColor"
              strokeWidth={1.5}
              fill="none"
            />
          )}
        </>
      );
    }
    case "lamp": {
      const r = 10;
      return (
        <>
          <Lead x1={0} x2={m - r} color={colors.a} />
          <Lead x1={m + r} x2={len} color={colors.b} />
          {glow > 0.02 && !props.broken && (
            <circle
              cx={m}
              cy={0}
              r={r + 8 * Math.min(1.2, glow)}
              fill="#ffd43b"
              opacity={0.25 + 0.5 * Math.min(1, glow)}
            />
          )}
          <circle
            cx={m}
            cy={0}
            r={r}
            fill={
              props.broken
                ? "#868e96"
                : glow > 0.02
                  ? `rgba(255, 212, 59, ${0.3 + 0.7 * Math.min(1, glow)})`
                  : "var(--mantine-color-body)"
            }
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          <path
            d={`M${m - 7} -7 L${m + 7} 7 M${m - 7} 7 L${m + 7} -7`}
            stroke="currentColor"
            strokeWidth={1.5}
          />
        </>
      );
    }
    case "battery":
      return (
        <>
          <Lead x1={0} x2={m - 4} color={colors.a} />
          <Lead x1={m + 4} x2={len} color={colors.b} />
          <line
            x1={m - 4}
            y1={-6}
            x2={m - 4}
            y2={6}
            stroke="currentColor"
            strokeWidth={4}
          />
          <line
            x1={m + 4}
            y1={-13}
            x2={m + 4}
            y2={13}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          <Upright x={m + 12} y={-13} angle={angle} size={10}>
            +
          </Upright>
        </>
      );
    case "acsource":
    case "ammeter":
    case "voltmeter":
    case "wattmeter": {
      const r = 11;
      const sym =
        el.type === "acsource"
          ? null
          : el.type === "ammeter"
            ? "A"
            : el.type === "voltmeter"
              ? "V"
              : "W";
      return (
        <>
          <Lead x1={0} x2={m - r} color={colors.a} />
          <Lead x1={m + r} x2={len} color={colors.b} />
          {el.type === "wattmeter" && (
            <path
              d={`M${m} ${-r} L${m} ${-px(2)} L0 ${-px(2)}`}
              stroke={colors.c ?? "currentColor"}
              strokeWidth={STROKE}
              fill="none"
            />
          )}
          <circle
            cx={m}
            cy={0}
            r={r}
            fill="var(--mantine-color-body)"
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          {sym ? (
            <Upright x={m} y={0} angle={angle} size={12} weight={700}>
              {sym}
            </Upright>
          ) : (
            <path
              d={`M${m - 7} 0 q3.5 -8 7 0 t7 0`}
              stroke="currentColor"
              strokeWidth={1.6}
              fill="none"
            />
          )}
        </>
      );
    }
    case "capacitor":
      return (
        <>
          <Lead x1={0} x2={m - 4} color={colors.a} />
          <Lead x1={m + 4} x2={len} color={colors.b} />
          <line
            x1={m - 4}
            y1={-11}
            x2={m - 4}
            y2={11}
            stroke="currentColor"
            strokeWidth={3}
          />
          <line
            x1={m + 4}
            y1={-11}
            x2={m + 4}
            y2={11}
            stroke="currentColor"
            strokeWidth={3}
          />
        </>
      );
    case "diode":
    case "led": {
      const color =
        el.type === "led"
          ? (LED_COLORS[Math.round(elValue(el, "color"))]?.color ?? "#ff3b30")
          : "currentColor";
      const lit = el.type === "led" && glow > 0.03 && !props.broken;
      return (
        <>
          <Lead x1={0} x2={m - 8} color={colors.a} />
          <Lead x1={m + 8} x2={len} color={colors.b} />
          {lit && (
            <circle
              cx={m}
              cy={0}
              r={12 + 6 * Math.min(1.2, glow)}
              fill={color}
              opacity={0.2 + 0.45 * Math.min(1, glow)}
            />
          )}
          <path
            d={`M${m - 8} -9 L${m + 8} 0 L${m - 8} 9 Z`}
            fill={
              props.broken
                ? "#868e96"
                : lit
                  ? color
                  : el.type === "led"
                    ? "var(--mantine-color-body)"
                    : "currentColor"
            }
            stroke="currentColor"
            strokeWidth={1.5}
          />
          <line
            x1={m + 8}
            y1={-9}
            x2={m + 8}
            y2={9}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          {el.type === "led" && (
            <path
              d={`M${m - 1} -11 l6 -7 m0 0 l-4 1 m4 -1 l-1 4 M${m + 5} -8 l6 -7 m0 0 l-4 1 m4 -1 l-1 4`}
              stroke={lit ? color : "currentColor"}
              strokeWidth={1.3}
              fill="none"
            />
          )}
        </>
      );
    }
    case "switch":
    case "button": {
      const closed = switchClosed(el, controls);
      const x0 = m - 12;
      const x1 = m + 12;
      return (
        <>
          <Lead x1={0} x2={x0} color={colors.a} />
          <Lead x1={x1} x2={len} color={colors.b} />
          <circle cx={x0} cy={0} r={2.5} fill="currentColor" />
          <circle cx={x1} cy={0} r={2.5} fill="currentColor" />
          <line
            x1={x0}
            y1={0}
            x2={closed ? x1 : x1 - 2}
            y2={closed ? 0 : -11}
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
          />
          {el.type === "button" && (
            <path
              d={`M${m} ${closed ? -2 : -7} L${m} -16 M${m - 6} -16 L${m + 6} -16`}
              stroke="currentColor"
              strokeWidth={1.5}
              strokeDasharray={closed ? undefined : "0"}
            />
          )}
          <rect
            className="lt4-toggle"
            x={x0 - 6}
            y={-18}
            width={x1 - x0 + 12}
            height={26}
            fill="transparent"
          />
        </>
      );
    }
    case "switch2": {
      const pos = switch2Pos(el, controls);
      const piv = len - 26;
      const c1: [number, number] = [len - 4, 0];
      const c2: [number, number] = [len - 4, -12];
      const to = pos ? c2 : c1;
      return (
        <>
          <Lead x1={0} x2={piv} color={colors.a} />
          <Lead x1={c1[0]} x2={len} color={colors.b} />
          <path
            d={`M${c2[0]} ${c2[1]} L${len} ${c2[1]} L${len} ${-px(2)}`}
            stroke={colors.c ?? "currentColor"}
            strokeWidth={STROKE}
            fill="none"
          />
          <circle cx={piv} cy={0} r={2.5} fill="currentColor" />
          <circle cx={c1[0]} cy={c1[1]} r={2.5} fill="currentColor" />
          <circle cx={c2[0]} cy={c2[1]} r={2.5} fill="currentColor" />
          <line
            x1={piv}
            y1={0}
            x2={to[0] - 2}
            y2={to[1] + (pos ? 2 : -3)}
            stroke="currentColor"
            strokeWidth={STROKE}
            strokeLinecap="round"
          />
          <rect
            className="lt4-toggle"
            x={piv - 6}
            y={-20}
            width={len - piv + 8}
            height={28}
            fill="transparent"
          />
        </>
      );
    }
    case "ground":
      return (
        <>
          <Lead x1={0} x2={12} color={colors.a} />
          <line
            x1={12}
            y1={-10}
            x2={12}
            y2={10}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          <line
            x1={16}
            y1={-6}
            x2={16}
            y2={6}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          <line
            x1={20}
            y1={-2.5}
            x2={20}
            y2={2.5}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
        </>
      );
    case "logicin":
    case "clock": {
      const on = (reading?.u ?? 0) > 2.5;
      return (
        <>
          <Lead x1={0} x2={8} color={colors.a} />
          <rect
            className={el.type === "logicin" ? "lt4-toggle" : undefined}
            x={8}
            y={-10}
            width={20}
            height={20}
            rx={3}
            fill={on ? "#40c057" : "var(--mantine-color-body)"}
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          {el.type === "logicin" ? (
            <Upright
              x={18}
              y={0}
              angle={angle}
              size={12}
              weight={700}
              fill={on ? "#fff" : "currentColor"}
            >
              {on ? "1" : "0"}
            </Upright>
          ) : (
            <path
              d="M11 4 h4 v-8 h5 v8 h5"
              stroke={on ? "#fff" : "currentColor"}
              strokeWidth={1.4}
              fill="none"
            />
          )}
        </>
      );
    }
    case "logicout": {
      const unknown = props.meterText === "?";
      const on = !unknown && (reading?.glow ?? 0) > 0;
      return (
        <>
          <Lead x1={0} x2={8} color={colors.a} />
          <circle
            cx={18}
            cy={0}
            r={10}
            fill={
              unknown ? "var(--mantine-color-body)" : on ? "#fa5252" : "#868e96"
            }
            stroke="currentColor"
            strokeWidth={STROKE}
          />
          <Upright
            x={18}
            y={0}
            angle={angle}
            size={11}
            weight={700}
            fill={unknown ? "currentColor" : "#fff"}
          >
            {unknown ? "?" : on ? "1" : "0"}
          </Upright>
        </>
      );
    }
    case "pin":
      return (
        <>
          <Lead x1={0} x2={8} color={colors.a} />
          <path
            d="M8 -7 L22 -7 L28 0 L22 7 L8 7 Z"
            fill="var(--mantine-color-body)"
            stroke="currentColor"
            strokeWidth={1.5}
          />
        </>
      );
    default:
      if (isGateType(el.type)) {
        const neg =
          el.type === "nand" ||
          el.type === "nor" ||
          el.type === "xnor" ||
          el.type === "not";
        const x0 = 14;
        const x1 = len - (neg ? 22 : 16);
        const on = (reading?.u ?? 0) > 2.5;
        return (
          <>
            {el.type === "not" ? (
              <Lead x1={0} x2={x0} color={colors.a} />
            ) : (
              <>
                <Lead x1={0} x2={x0} y={-GRID} color={colors.a} />
                <Lead x1={0} x2={x0} y={GRID} color={colors.b} />
              </>
            )}
            <Lead
              x1={x1 + (neg ? 8 : 0)}
              x2={len}
              color={colors.c ?? "currentColor"}
            />
            <rect
              x={x0}
              y={-22}
              width={x1 - x0}
              height={44}
              rx={2}
              fill="var(--mantine-color-body)"
              stroke="currentColor"
              strokeWidth={STROKE}
            />
            {neg && (
              <circle
                cx={x1 + 4}
                cy={0}
                r={4}
                fill="var(--mantine-color-body)"
                stroke="currentColor"
                strokeWidth={1.6}
              />
            )}
            <Upright
              x={(x0 + x1) / 2}
              y={0}
              angle={angle}
              size={13}
              weight={700}
            >
              {gateText(el.type)}
            </Upright>
            {on && <circle cx={len - 3} cy={-6} r={2.5} fill="#40c057" />}
          </>
        );
      }
      return null;
  }
}

/** Baustein (ohne Drehung, Pins wie beim DIP-Gehäuse) */
function ChipShape({
  el,
  def,
  colors,
}: {
  el: CircuitElement;
  def: CircuitChipDef | null | undefined;
  colors: Record<number, string>;
}) {
  const n = chipPinCount(el);
  const pts = chipPinPoints(el);
  const x0 = px(el.a[0]) + 12;
  const x1 = px(el.a[0] + CHIP_WIDTH) - 12;
  const y0 = px(el.a[1]) - 12;
  const y1 = px(el.a[1] + 2 * (n / 2 - 1)) + 12;
  const pins = def?.pins ?? [];
  return (
    <>
      {pts.map((p, k) => {
        const left = k < n / 2;
        const x = px(p[0]);
        const y = px(p[1]);
        return (
          <g key={k}>
            <line
              x1={x}
              y1={y}
              x2={left ? x0 : x1}
              y2={y}
              stroke={colors[k] ?? "currentColor"}
              strokeWidth={STROKE}
            />
            <text
              x={left ? x - 1 : x + 1}
              y={y - 6}
              fontSize={8}
              textAnchor={left ? "end" : "start"}
              fill="currentColor"
              opacity={0.6}
            >
              {k + 1}
            </text>
          </g>
        );
      })}
      <rect
        x={x0}
        y={y0}
        width={x1 - x0}
        height={y1 - y0}
        rx={4}
        fill="light-dark(#f6efe3, #3a3226)"
        stroke="currentColor"
        strokeWidth={STROKE}
      />
      <path
        d={`M${(x0 + x1) / 2 - 7} ${y0} a7 7 0 0 0 14 0`}
        fill="var(--mantine-color-body)"
        stroke="currentColor"
        strokeWidth={1.5}
      />
      {pts.map((p, k) => {
        const left = k < n / 2;
        return (
          <text
            key={`n${k}`}
            x={left ? x0 + 4 : x1 - 4}
            y={px(p[1])}
            fontSize={9}
            textAnchor={left ? "start" : "end"}
            dominantBaseline="central"
            fill="currentColor"
          >
            {pins[k] ?? ""}
          </text>
        );
      })}
      <text
        x={(x0 + x1) / 2}
        y={(y0 + y1) / 2}
        fontSize={13}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="central"
        fill="currentColor"
        transform={
          n > 4 ? `rotate(-90 ${(x0 + x1) / 2} ${(y0 + y1) / 2})` : undefined
        }
      >
        {def?.name ?? el.chip ?? "?"}
      </text>
    </>
  );
}

export function elementGeometry(el: CircuitElement) {
  const ax = px(el.a[0]);
  const ay = px(el.a[1]);
  const bx = px(el.b[0]);
  const by = px(el.b[1]);
  const len = Math.max(1, Math.hypot(bx - ax, by - ay));
  const angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  return { ax, ay, bx, by, len, angle };
}

/** Bauteil mit Beschriftung zeichnen */
export function ElementShape(
  props: ShapeProps & { chipColors?: Record<number, string> },
) {
  const { el, showLabels, label, valueText, meterText } = props;
  if (el.type === "display") {
    return (
      <DisplayShape
        el={el}
        reading={props.reading}
        colors={props.chipColors ?? {}}
        label={showLabels ? label : ""}
        hidden={meterText === "?"}
      />
    );
  }
  if (el.type === "chip") {
    const n = chipPinCount(el);
    return (
      <>
        <ChipShape
          el={el}
          def={props.chipDef}
          colors={props.chipColors ?? {}}
        />
        <rect
          className="lt4-hit"
          x={px(el.a[0]) + 12}
          y={px(el.a[1]) - 12}
          width={px(CHIP_WIDTH) - 24}
          height={px(2 * (n / 2 - 1)) + 24}
          fill="transparent"
        />
        {showLabels && label && (
          <text
            x={px(el.a[0] + CHIP_WIDTH / 2)}
            y={px(el.a[1]) - 20}
            fontSize={11}
            textAnchor="middle"
            fill="currentColor"
            opacity={0.8}
          >
            {label}
          </text>
        )}
      </>
    );
  }
  const g = elementGeometry(el);
  // Beschriftung neben dem Bauteil (Seite links der Laufrichtung)
  const nx = -(g.by - g.ay) / g.len;
  const ny = (g.bx - g.ax) / g.len;
  const single =
    el.type === "ground" ||
    el.type === "logicin" ||
    el.type === "clock" ||
    el.type === "logicout" ||
    el.type === "pin";
  const isGate = isGateType(el.type);
  const midX = single ? g.ax + ((g.bx - g.ax) / g.len) * 18 : (g.ax + g.bx) / 2;
  const midY = single ? g.ay + ((g.by - g.ay) / g.len) * 18 : (g.ay + g.by) / 2;
  const off = isGate ? 30 : single ? 20 : 22;
  // Text auf die Seite, die eher oben/rechts liegt
  const side = ny < -0.1 || (Math.abs(ny) <= 0.1 && nx > 0) ? 1 : -1;
  const tx = midX + nx * off * side;
  const ty = midY + ny * off * side;
  const anchor =
    Math.abs(nx) > 0.5 ? (nx * side > 0 ? "start" : "end") : "middle";
  const lines = [
    label && showLabels ? label : "",
    showLabels ? valueText : "",
    meterText && el.type !== "logicout" ? meterText : "",
  ].filter(Boolean);
  const isMeter =
    el.type === "ammeter" || el.type === "voltmeter" || el.type === "wattmeter";
  const single1 =
    el.type === "logicin" ||
    el.type === "logicout" ||
    el.type === "clock" ||
    el.type === "pin";
  if (single1 && label && el.type !== "clock") {
    // Name direkt hinter dem Symbol
    return (
      <>
        <g transform={`translate(${g.ax} ${g.ay}) rotate(${g.angle})`}>
          <Body {...props} len={g.len} angle={g.angle} />
          <line className="lt4-hit" x1={0} y1={0} x2={30} y2={0} />
        </g>
        <text
          x={g.ax + ((g.bx - g.ax) / g.len) * 38}
          y={g.ay + ((g.by - g.ay) / g.len) * 38}
          fontSize={12}
          fontWeight={600}
          textAnchor={
            Math.abs(g.bx - g.ax) > 1
              ? g.bx > g.ax
                ? "start"
                : "end"
              : "middle"
          }
          dominantBaseline="central"
          fill="currentColor"
        >
          {label}
        </text>
      </>
    );
  }
  return (
    <>
      <g transform={`translate(${g.ax} ${g.ay}) rotate(${g.angle})`}>
        <Body {...props} len={g.len} angle={g.angle} />
        <line
          className="lt4-hit"
          x1={single ? 0 : 4}
          y1={0}
          x2={single ? 30 : g.len - 4}
          y2={0}
        />
        {isGate && el.type !== "not" && (
          <>
            <line
              className="lt4-hit"
              x1={12}
              y1={-GRID}
              x2={g.len - 12}
              y2={-GRID}
            />
            <line
              className="lt4-hit"
              x1={12}
              y1={GRID}
              x2={g.len - 12}
              y2={GRID}
            />
          </>
        )}
      </g>
      {lines.length > 0 && el.type !== "wire" && (
        <text
          x={tx}
          y={ty - ((lines.length - 1) * 13) / 2}
          fontSize={11}
          textAnchor={anchor}
          dominantBaseline="central"
          fill="currentColor"
        >
          {lines.map((l, i) => (
            <tspan
              key={i}
              x={tx}
              dy={i === 0 ? 0 : 13}
              fontWeight={
                (i === 0 && label && showLabels) || (isMeter && l === meterText)
                  ? 600
                  : 400
              }
              fill={
                isMeter && l === meterText
                  ? "var(--mantine-primary-color-filled)"
                  : undefined
              }
            >
              {l}
            </tspan>
          ))}
        </text>
      )}
    </>
  );
}

/** Weg für die Stromanzeige (Punkte) eines Bauteils in Pixeln */
export function currentPath(
  el: CircuitElement,
  controls?: CircuitControls,
): [number, number][] | null {
  if (
    el.type === "chip" ||
    el.type === "ground" ||
    el.type === "pin" ||
    el.type === "voltmeter" ||
    el.type === "logicout" ||
    el.type === "display"
  )
    return null;
  if (isGateType(el.type) || el.type === "logicin" || el.type === "clock")
    return null;
  if (el.type === "switch2") {
    const to = switch2Pos(el, controls) ? thirdPoint(el) : el.b;
    return [
      [px(el.a[0]), px(el.a[1])],
      [px(to[0]), px(to[1])],
    ];
  }
  return [
    [px(el.a[0]), px(el.a[1])],
    [px(el.b[0]), px(el.b[1])],
  ];
}

/* ---------- Dezimalanzeige (LCD mit 7-Segment-Ziffern) ---------- */

// Segmente a b c d e f g je Zeichen
const SEG: Record<string, string> = {
  "0": "abcdef",
  "1": "bc",
  "2": "abdeg",
  "3": "abcdg",
  "4": "bcfg",
  "5": "acdfg",
  "6": "acdefg",
  "7": "abc",
  "8": "abcdefg",
  "9": "abcdfg",
  A: "abcefg",
  B: "cdefg",
  C: "adef",
  D: "bcdeg",
  E: "adefg",
  F: "aefg",
  "?": "abeg",
  "-": "g",
};

function SevenSeg(props: {
  ch: string;
  x: number;
  y: number;
  w: number;
  h: number;
  on: string;
  off: string;
}) {
  const { x, y, w, h } = props;
  const t = Math.max(1.6, w * 0.17);
  const lit = SEG[props.ch] ?? "";
  const hh = h / 2;
  // waagerechtes/senkrechtes Segment als Sechseck
  const hor = (cx: number, cy: number) =>
    `${cx + t / 2},${cy} ${cx + t},${cy - t / 2} ${cx + w - t},${cy - t / 2} ${cx + w - t / 2},${cy} ${cx + w - t},${cy + t / 2} ${cx + t},${cy + t / 2}`;
  const ver = (cx: number, cy: number) =>
    `${cx},${cy + t / 2} ${cx + t / 2},${cy + t} ${cx + t / 2},${cy + hh - t} ${cx},${cy + hh - t / 2} ${cx - t / 2},${cy + hh - t} ${cx - t / 2},${cy + t}`;
  const segs: [string, string][] = [
    ["a", hor(x, y)],
    ["b", ver(x + w, y)],
    ["c", ver(x + w, y + hh)],
    ["d", hor(x, y + h)],
    ["e", ver(x, y + hh)],
    ["f", ver(x, y)],
    ["g", hor(x, y + hh)],
  ];
  return (
    <>
      {segs.map(([k, pts]) => (
        <polygon
          key={k}
          points={pts}
          fill={lit.includes(k) ? props.on : props.off}
        />
      ))}
    </>
  );
}

function DisplayShape(props: {
  el: CircuitElement;
  reading?: ElementReading;
  colors: Record<number, string>;
  label: string;
  hidden: boolean;
}) {
  const { el } = props;
  const n = displayBits(el);
  const pts = displayPinPoints(el);
  const mode = Math.round(el.v?.mode ?? 0);
  const x0 = px(el.a[0]) + 16;
  const x1 = px(el.a[0] + DISPLAY_WIDTH);
  const top = px(el.a[1]);
  const bottom = px(el.a[1] + 2 * (n - 1));
  const mid = (top + bottom) / 2;
  const bodyH = Math.max(bottom - top + 28, 56);
  const y0 = mid - bodyH / 2;
  const y1 = mid + bodyH / 2;
  const bits = props.reading?.bits ?? pts.map(() => 0);
  const text = props.hidden
    ? "?".repeat(
        displayText(
          el,
          pts.map(() => 0),
        ).length,
      )
    : displayText(el, bits);
  const sx0 = x0 + 18;
  const sx1 = x1 - 6;
  const sy0 = mid - Math.min(bodyH / 2 - 6, 26);
  const sy1 = mid + Math.min(bodyH / 2 - 6, 26);
  const chars = text.split("");
  const slot = (sx1 - sx0 - 6) / Math.max(1, chars.length);
  const dw = Math.min(slot * 0.62, (sy1 - sy0 - 12) / 1.8);
  const dh = dw * 1.8;
  const on = "light-dark(#1b2a12, #a6f06a)";
  const off = "light-dark(rgba(27,42,18,0.08), rgba(166,240,106,0.08))";
  return (
    <>
      {pts.map((p, k) => (
        <line
          key={k}
          x1={px(p[0])}
          y1={px(p[1])}
          x2={x0}
          y2={px(p[1])}
          stroke={props.colors[k] ?? "currentColor"}
          strokeWidth={STROKE}
        />
      ))}
      <rect
        x={x0}
        y={y0}
        width={x1 - x0}
        height={y1 - y0}
        rx={4}
        fill="light-dark(#eceff3, #2b2f36)"
        stroke="currentColor"
        strokeWidth={STROKE}
      />
      {pts.map((p, k) => {
        const j = n - 1 - k;
        const w = mode === 2 ? 2 ** (j % 4) : 2 ** j;
        return (
          <text
            key={`w${k}`}
            x={x0 + 3}
            y={px(p[1])}
            fontSize={8}
            dominantBaseline="central"
            fill="currentColor"
            opacity={0.75}
          >
            {w}
          </text>
        );
      })}
      <rect
        x={sx0}
        y={sy0}
        width={sx1 - sx0}
        height={sy1 - sy0}
        rx={3}
        fill="light-dark(#c5d6a4, #17200f)"
        stroke="currentColor"
        strokeWidth={1}
      />
      {chars.map((c, k) =>
        c === " " ? null : (
          <SevenSeg
            key={k}
            ch={c}
            x={sx0 + 3 + slot * k + (slot - dw) / 2}
            y={(sy0 + sy1) / 2 - dh / 2}
            w={dw}
            h={dh}
            on={on}
            off={off}
          />
        ),
      )}
      <rect
        className="lt4-hit"
        x={x0}
        y={y0}
        width={x1 - x0}
        height={y1 - y0}
        fill="transparent"
      />
      {props.label && (
        <text
          x={(x0 + x1) / 2}
          y={y0 - 8}
          fontSize={11}
          textAnchor="middle"
          fill="currentColor"
          opacity={0.8}
        >
          {props.label}
        </text>
      )}
    </>
  );
}
