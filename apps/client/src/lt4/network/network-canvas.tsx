// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Zeichenfläche (SVG). Geräte ziehen, Kabel ziehen
 * (Gerät → Gerät), Auswahl, Paket-Animation für Ping/Traceroute.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type NetDevice,
  type NetLink,
  type ResolvedNetwork,
  fmtAddr,
  ipToString,
  isNetL2,
  netPortName,
} from "@docmost/editor-ext";
import { clsx } from "../science/sci-task";
import { NET_TYPE_ICON } from "./network-texts";
import classes from "./network.module.css";

export interface NetAnimation {
  key: number;
  forward: string[];
  /** Rückweg (null = keine Antwort) */
  back: string[] | null;
  ok: boolean;
  failDev?: string;
  /** ARP/NDP-Paket (andere Farbe) */
  arp?: boolean;
}

const BOX_W = 64;
const BOX_H = 50;

export default function NetworkCanvas(props: {
  devices: NetDevice[];
  links: NetLink[];
  resolved: ResolvedNetwork;
  width: number;
  height: number;
  showAddresses: boolean;
  advanced: boolean;
  editable: boolean;
  cableMode: boolean;
  cableStart: string | null;
  selectedId: string | null;
  /** Gerät des aktuellen Schritts (Schrittmodus) */
  stepAt?: string | null;
  selectedLink: string | null;
  /** Geräte, die Lesende einstellen (Stift-Markierung) */
  readerIds: Set<string>;
  warnIds: Set<string>;
  anim: NetAnimation | null;
  onSelect: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onMove: (id: string, x: number, y: number, done: boolean) => void;
  onCableClick: (id: string) => void;
}) {
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean; pointer: number } | null>(null);
  const byId = new Map(props.devices.map((d) => [d.id, d]));

  const toSvg = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    const p = m ? pt.matrixTransform(m.inverse()) : pt;
    return { x: p.x, y: p.y };
  };

  const onDown = (e: React.PointerEvent, d: NetDevice) => {
    e.stopPropagation();
    if (props.cableMode) {
      props.onCableClick(d.id);
      return;
    }
    props.onSelect(d.id);
    if (!props.editable || e.button !== 0) return;
    const p = toSvg(e);
    drag.current = { id: d.id, dx: p.x - d.x, dy: p.y - d.y, moved: false, pointer: e.pointerId };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onMoveEv = (e: React.PointerEvent) => {
    const dr = drag.current;
    if (!dr || dr.pointer !== e.pointerId) return;
    const p = toSvg(e);
    const x = clamp(Math.round((p.x - dr.dx) / 10) * 10, BOX_W / 2, props.width - BOX_W / 2);
    const y = clamp(Math.round((p.y - dr.dy) / 10) * 10, BOX_H / 2, props.height - 50);
    const d = byId.get(dr.id);
    if (d && (d.x !== x || d.y !== y)) {
      dr.moved = true;
      props.onMove(dr.id, x, y, false);
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const dr = drag.current;
    if (!dr || dr.pointer !== e.pointerId) return;
    drag.current = null;
    const d = byId.get(dr.id);
    if (dr.moved && d) props.onMove(dr.id, d.x, d.y, true);
  };

  // Paket-Animation
  const [packet, setPacket] = useState<{ x: number; y: number; reply: boolean; arp?: boolean } | null>(null);
  const [failAt, setFailAt] = useState<string | null>(null);
  useEffect(() => {
    const a = props.anim;
    setFailAt(null);
    setPacket(null);
    if (!a) {
      setPacket(null);
      return;
    }
    const pts = (trail: string[]) => trail.map((id) => byId.get(id)).filter(Boolean).map((d) => ({ x: d!.x, y: d!.y }));
    const legs: { pts: { x: number; y: number }[]; reply: boolean }[] = [{ pts: pts(a.forward), reply: false }];
    if (a.back) legs.push({ pts: pts(a.back), reply: true });
    const SEG_MS = 320;
    let raf = 0;
    const start = performance.now();
    const total = legs.reduce((s, l) => s + Math.max(0, l.pts.length - 1), 0) * SEG_MS;
    const tick = (now: number) => {
      let el = Math.max(0, now - start);
      for (const leg of legs) {
        const dur = Math.max(0, leg.pts.length - 1) * SEG_MS;
        if (el <= dur && leg.pts.length > 1) {
          const seg = Math.min(leg.pts.length - 2, Math.floor(el / SEG_MS));
          const f = (el - seg * SEG_MS) / SEG_MS;
          const p0 = leg.pts[seg];
          const p1 = leg.pts[seg + 1];
          setPacket({ x: p0.x + (p1.x - p0.x) * f, y: p0.y + (p1.y - p0.y) * f, reply: leg.reply, arp: a.arp });
          raf = requestAnimationFrame(tick);
          return;
        }
        el -= dur;
      }
      setPacket(null);
      if (!a.ok && a.failDev) setFailAt(a.failDev);
    };
    if (total > 0) raf = requestAnimationFrame(tick);
    else if (!a.ok && a.failDev) setFailAt(a.failDev);
    const clear = window.setTimeout(() => setFailAt(null), total + 4000);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(clear);
    };
  }, [props.anim?.key]);

  const addrLines = (d: NetDevice): string[] => {
    if (!props.showAddresses || isNetL2(d.type)) {
      if (d.type === "ap" && props.showAddresses) return [d.ssid ? `SSID ${d.ssid}` : ""];
      return [];
    }
    const e = props.resolved.devices.get(d.id);
    if (!e) return [];
    const out: string[] = [];
    for (const f of e.ifaces.slice(0, 4)) {
      if (f.ip !== null) out.push(`${f.source === "dhcp" ? "DHCP " : f.source === "apipa" ? "APIPA " : ""}${ipToString(f.ip)}/${f.prefix}`);
      else if (f.dhcp) out.push(t("DHCP: no address"));
      if (props.advanced && f.ip6 !== null) out.push(`${fmtAddr(f.ip6, 6)}/${f.prefix6}`);
    }
    return out.slice(0, 4);
  };

  return (
    <svg
      ref={svgRef}
      className={clsx(classes.canvas, props.cableMode && classes.cableMode)}
      viewBox={`0 0 ${props.width} ${props.height}`}
      role="img"
      aria-label={t("Network diagram")}
      onPointerDown={() => {
        props.onSelect(null);
        props.onSelectLink(null);
      }}
      onPointerMove={onMoveEv}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onDragStart={(e) => e.preventDefault()}
    >
      {props.links.map((l) => {
        const a = byId.get(l.a);
        const b = byId.get(l.b);
        if (!a || !b) return null;
        const trunk =
          props.advanced &&
          ((a.type === "switch" && a.vlanPorts?.[l.ap] === 0) || (b.type === "switch" && b.vlanPorts?.[l.bp] === 0));
        const vlanA = props.advanced && a.type === "switch" && a.vlanPorts ? a.vlanPorts[l.ap] : undefined;
        const vlanB = props.advanced && b.type === "switch" && b.vlanPorts ? b.vlanPorts[l.bp] : undefined;
        const lbl = (d: NetDevice, port: number, v: number | undefined) =>
          netPortName(d, port) + (v === undefined ? "" : v === 0 ? " T" : ` V${v}`);
        // Beschriftung seitlich neben die Leitung, nahe am jeweiligen Gerät
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len;
        const ny = (b.x - a.x) / len;
        const off = (f: number) => Math.min(0.4, Math.max(0.18, (f / len)));
        const fa = off(52);
        const pa = { x: a.x + (b.x - a.x) * fa + nx * 9, y: a.y + (b.y - a.y) * fa + ny * 9 + 3 };
        const pb = { x: a.x + (b.x - a.x) * (1 - fa) + nx * 9, y: a.y + (b.y - a.y) * (1 - fa) + ny * 9 + 3 };
        return (
          <g key={l.id}>
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={clsx(classes.link, l.wifi && classes.linkWifi, trunk && classes.linkTrunk, props.selectedLink === l.id && classes.linkSelected)}
            />
            <line
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={classes.linkHit}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (props.cableMode) return;
                props.onSelect(null);
                props.onSelectLink(l.id);
              }}
            >
              <title>{`${a.label} ${netPortName(a, l.ap)} ↔ ${b.label} ${netPortName(b, l.bp)}`}</title>
            </line>
            {!l.wifi && (
              <>
                <text x={pa.x} y={pa.y} textAnchor="middle" className={classes.port}>
                  {lbl(a, l.ap, vlanA)}
                </text>
                <text x={pb.x} y={pb.y} textAnchor="middle" className={classes.port}>
                  {lbl(b, l.bp, vlanB)}
                </text>
              </>
            )}
          </g>
        );
      })}
      {props.devices.map((d) => {
        const Icon = NET_TYPE_ICON[d.type];
        const lines = addrLines(d);
        return (
          <g
            key={d.id}
            transform={`translate(${d.x},${d.y})`}
            className={clsx(
              classes.device,
              props.selectedId === d.id && classes.deviceSelected,
              props.stepAt === d.id && classes.deviceStep,
              props.cableStart === d.id && classes.deviceCableStart,
              props.warnIds.has(d.id) && classes.deviceWarn,
              failAt === d.id && classes.deviceFail,
            )}
            onPointerDown={(e) => onDown(e, d)}
            role="button"
            aria-label={d.label}
          >
            <rect x={-BOX_W / 2} y={-BOX_H / 2} width={BOX_W} height={BOX_H} rx={10} className={classes.deviceBox} />
            <g transform="translate(-16,-16)" className={classes.deviceIcon}>
              <Icon size={32} stroke={1.5} />
            </g>
            {props.readerIds.has(d.id) && (
              <g transform={`translate(${BOX_W / 2 - 4},${-BOX_H / 2 + 4})`}>
                <circle r={8} className={classes.badge} />
                <text textAnchor="middle" y={4} fontSize={11} fontWeight={700} fill="#222">
                  ✎
                </text>
              </g>
            )}
            <text y={BOX_H / 2 + 15} textAnchor="middle" className={classes.label}>
              {d.label}
            </text>
            {lines.map((s, i) => (
              <text key={i} y={BOX_H / 2 + 29 + i * 13} textAnchor="middle" className={classes.addr}>
                {s}
              </text>
            ))}
            {failAt === d.id && (
              <g transform={`translate(${BOX_W / 2 + 6},${-BOX_H / 2})`}>
                <line x1={-7} y1={-7} x2={7} y2={7} className={classes.failMark} />
                <line x1={7} y1={-7} x2={-7} y2={7} className={classes.failMark} />
              </g>
            )}
          </g>
        );
      })}
      {packet && <circle cx={packet.x} cy={packet.y} r={7} className={clsx(classes.packet, packet.reply && classes.packetReply, packet.arp && classes.packetArp)} />}
    </svg>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
