// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Ping Schritt für Schritt.
 *
 * Zerlegt einen Ping in einzelne Schritte (Routing-Entscheidung, ARP/NDP,
 * Ethernet-Frames über Switches, Weiterleitung am Router, Antwort) und
 * führt dabei ARP-Caches und MAC-Adresstabellen der Switches mit.
 */
import { type NetDevice, isNetL2, netMac, netPortName } from './network-model';
import {
  type NatState,
  type NetFamily,
  type ResolvedNetwork,
  addrOf,
  fmtAddr,
  forwardPath,
  parseAnyAddr,
  physPort,
  physicalTrail,
  resolveName,
  routeLookup,
  sourceIpFor,
} from './network-sim';

export const NET_BROADCAST_MAC = 'FF-FF-FF-FF-FF-FF';

export interface NetFrame {
  /** Schicht 2 */
  dstMac: string;
  srcMac: string;
  vlan?: number;
  etherType: 'ARP' | 'IPv4' | 'IPv6';
  /** Schicht 3 */
  srcIp?: string;
  dstIp?: string;
  ttl?: number;
  proto?: string;
  /** ARP/NDP-Inhalt */
  arp?: { op: 'request' | 'reply'; senderIp: string; senderMac: string; targetIp: string; targetMac: string };
}

export type NetStepKind = 'dns' | 'route' | 'arp-req' | 'arp-rep' | 'frame' | 'forward' | 'deliver' | 'fail';

export interface NetStep {
  kind: NetStepKind;
  /** Gerät, an dem der Schritt passiert */
  at: string;
  /** Weg für die Animation (Geräte-IDs, leer = nur am Gerät) */
  trail: string[];
  /** Antwortrichtung (für die Farbe) */
  reply: boolean;
  title: string;
  lines: string[];
  frame?: NetFrame;
  /** Was die Switches auf dem Weg tun */
  switchNotes: string[];
  /** Stand nach dem Schritt */
  macTables: { dev: string; rows: { mac: string; port: string }[] }[];
  arpTables: { dev: string; rows: { ip: string; mac: string }[] }[];
}

export interface NetStepRun {
  ok: boolean;
  steps: NetStep[];
  error?: string;
}

interface State {
  mac: Map<string, Map<string, string>>; // Switch -> MAC -> Port
  arp: Map<string, Map<string, string>>; // Gerät -> IP -> MAC
}

const label = (net: ResolvedNetwork, id: string) => net.all.get(id)?.label ?? id;

/** Port eines Geräts an der Leitung zu einem Nachbarn */
function portTo(net: ResolvedNetwork, dev: string, other: string): number | null {
  for (const l of net.links) {
    if (l.a === dev && l.b === other) return l.ap;
    if (l.b === dev && l.a === other) return l.bp;
  }
  return null;
}

function snapshot(net: ResolvedNetwork, st: State, devs: Set<string>): Pick<NetStep, 'macTables' | 'arpTables'> {
  const macTables: NetStep['macTables'] = [];
  const arpTables: NetStep['arpTables'] = [];
  for (const id of devs) {
    const d = net.all.get(id);
    if (!d) continue;
    if (isNetL2(d.type)) {
      const t = st.mac.get(id);
      macTables.push({ dev: id, rows: [...(t ?? new Map())].map(([mac, port]) => ({ mac, port })) });
    } else {
      const t = st.arp.get(id);
      arpTables.push({ dev: id, rows: [...(t ?? new Map())].map(([ip, mac]) => ({ ip, mac })) });
    }
  }
  return { macTables, arpTables };
}

/** Frame läuft über Switches/APs: lernen und weiterleiten */
function walkSwitches(net: ResolvedNetwork, st: State, trail: string[], frame: NetFrame): string[] {
  const notes: string[] = [];
  for (let k = 1; k < trail.length - 1; k++) {
    const s = trail[k];
    const dev = net.all.get(s);
    if (!dev || !isNetL2(dev.type)) continue;
    const inP = portTo(net, s, trail[k - 1]);
    const outP = portTo(net, s, trail[k + 1]);
    const pn = (p: number | null) => (p === null ? '?' : netPortName(dev, p));
    const table = st.mac.get(s) ?? new Map<string, string>();
    st.mac.set(s, table);
    const learned = !table.has(frame.srcMac);
    table.set(frame.srcMac, pn(inP));
    const learnText = learned ? `lernt ${frame.srcMac} an ${pn(inP)}` : `kennt ${frame.srcMac} schon (${pn(inP)})`;
    let fwd: string;
    if (frame.dstMac === NET_BROADCAST_MAC) fwd = 'Broadcast → sendet an alle anderen Ports';
    else if (frame.dstMac.startsWith('33-33')) fwd = 'Multicast → sendet an alle anderen Ports';
    else if (table.has(frame.dstMac)) fwd = `Ziel-MAC bekannt → nur an ${table.get(frame.dstMac)}`;
    else fwd = `Ziel-MAC unbekannt → sendet an alle anderen Ports (Flooding), ${frame.dstMac} antwortet an ${pn(outP)}`;
    notes.push(`${dev.label}: ${learnText}; ${fwd}.`);
  }
  return notes;
}

/** Eine Richtung (Anfrage oder Antwort) */
function direction(
  net: ResolvedNetwork,
  st: State,
  steps: NetStep[],
  fromId: string,
  dst0: bigint,
  fam: NetFamily,
  reply: boolean,
  nat: NatState,
  src0?: bigint | null,
): { ok: boolean; destDev?: string; error?: string; finalSrc?: bigint | null; finalDst?: bigint } {
  const fmt = (a: bigint) => fmtAddr(a, fam);
  const path = forwardPath(net, fromId, dst0, fam, { reply, state: nat, ...(src0 !== undefined ? { src: src0 } : {}) });
  const proto = fam === 4 ? (reply ? 'ICMP Echo-Reply' : 'ICMP Echo-Request') : reply ? 'ICMPv6 Echo-Reply' : 'ICMPv6 Echo-Request';
  const ndp = fam === 6;
  const touched = new Set<string>();
  const push = (s: Omit<NetStep, 'macTables' | 'arpTables' | 'reply'>) => {
    touched.add(s.at);
    s.trail.forEach((d) => touched.add(d));
    steps.push({ ...s, reply, ...snapshot(net, st, touched) });
  };
  let ttl = fam === 4 ? 128 : 64;
  const hops = path.hops;
  for (let i = 0; ; i++) {
    const curId = hops[i].dev;
    const cur = net.devices.get(curId)!;
    const isLast = i === hops.length - 1;
    const dst = hops[i].dst ?? path.finalDst ?? dst0;
    const src = hops[i].src !== undefined ? hops[i].src! : (path.finalSrc ?? null);
    const natLines = hops[i].notes ?? [];
    if (isLast && !path.ok && path.blocked) {
      push({ kind: 'fail', at: curId, trail: [], title: `${cur.dev.label}: Firewall`, lines: [...natLines.filter((l) => !l.startsWith('Firewall')), path.error ?? 'Blockiert.'], switchNotes: [] });
      return { ok: false, error: path.error };
    }
    if (isLast && path.ok) {
      push({
        kind: 'deliver',
        at: curId,
        trail: [],
        title: reply ? `${cur.dev.label} empfängt die Antwort` : `${cur.dev.label} empfängt die Anfrage`,
        lines: [
          ...natLines,
          `Die Ziel-IP ${fmt(dst)} gehört ${cur.dev.label} – das Paket wird angenommen.`,
          reply ? 'Ping erfolgreich: Antwort angekommen.' : `${cur.dev.label} schickt eine ${fam === 4 ? 'ICMP' : 'ICMPv6'}-Antwort zurück.`,
        ],
        switchNotes: [],
      });
      return { ok: true, destDev: curId, finalSrc: path.finalSrc, finalDst: path.finalDst };
    }
    if (i > 0 && cur.dev.type !== 'router') {
      push({ kind: 'fail', at: curId, trail: [], title: `${cur.dev.label} leitet nicht weiter`, lines: [path.error ?? `${cur.dev.label} ist kein Router.`], switchNotes: [] });
      return { ok: false, error: path.error };
    }
    const r = routeLookup(cur, dst, fam);
    if ('error' in r) {
      push({ kind: 'fail', at: curId, trail: [], title: `${cur.dev.label} kann nicht weiterleiten`, lines: [path.error ?? r.error], switchNotes: [] });
      return { ok: false, error: path.error ?? r.error };
    }
    const out = cur.ifaces[r.outIface];
    const outMac = netMac(curId, physPort(net, curId, r.outIface));
    const myIp = addrOf(out, fam);
    const routeText =
      r.kind === 'connected'
        ? `${fmt(dst)} liegt im eigenen Netz (${out.name}) → direkt zustellen.`
        : r.kind === 'gateway'
          ? `${fmt(dst)} liegt nicht im eigenen Netz → an das Standardgateway ${fmt(r.nextHop)}.`
          : `Route gefunden → nächster Router ${fmt(r.nextHop)} über ${out.name}.`;
    if (i > 0) {
      ttl -= 1;
      push({
        kind: 'forward',
        at: curId,
        trail: [],
        title: `${cur.dev.label} leitet weiter`,
        lines: [
          `Router packt das IP-Paket aus dem Frame aus: Quell- und Ziel-IP bleiben gleich, ${fam === 4 ? 'TTL' : 'Hop-Limit'} sinkt auf ${ttl}.`,
          `Routing-Tabelle: ${routeText}`,
          ...natLines,
          'Für den nächsten Abschnitt wird ein neuer Frame mit neuen MAC-Adressen gebaut.',
        ],
        switchNotes: [],
      });
    } else {
      push({
        kind: 'route',
        at: curId,
        trail: [],
        title: `${cur.dev.label}: Wohin mit dem Paket?`,
        lines: [`${cur.dev.label} will ${fmt(dst)} erreichen (Absender ${src !== null ? fmt(src) : '?'}).`, routeText],
        switchNotes: [],
      });
    }
    if (!out.linked || !out.segment) {
      push({ kind: 'fail', at: curId, trail: [], title: 'Kein Kabel', lines: [path.error ?? `An ${out.name} ist kein Kabel angeschlossen.`], switchNotes: [] });
      return { ok: false, error: path.error };
    }
    const next = hops[i + 1];
    const nhStr = fmt(r.nextHop);
    const cache = st.arp.get(curId) ?? new Map<string, string>();
    st.arp.set(curId, cache);
    let targetMac = cache.get(nhStr);
    const members = (net.segments.get(out.segment) ?? []).filter((m) => m.dev !== curId).map((m) => label(net, m.dev));
    if (!targetMac) {
      // ARP/NDP-Anfrage
      const low = Number(r.nextHop & 0xffffffn);
      const solMac = `33-33-FF-${[16, 8, 0].map((b) => ((low >> b) & 255).toString(16).padStart(2, '0')).join('-').toUpperCase()}`;
      const solIp = `ff02::1:ff${((low >> 16) & 255).toString(16).padStart(2, '0')}:${(low & 0xffff).toString(16)}`;
      const reqFrame: NetFrame = {
        dstMac: ndp ? solMac : NET_BROADCAST_MAC,
        srcMac: outMac,
        vlan: out.vlan,
        etherType: ndp ? 'IPv6' : 'ARP',
        arp: { op: 'request', senderIp: myIp !== null ? fmt(myIp) : '?', senderMac: outMac, targetIp: nhStr, targetMac: '00-00-00-00-00-00' },
        ...(ndp ? { proto: 'ICMPv6 Neighbor Solicitation', srcIp: myIp !== null ? fmt(myIp) : '?', dstIp: solIp } : {}),
      };
      if (!next) {
        // niemand antwortet
        const any = (net.segments.get(out.segment) ?? []).find((m) => m.dev !== curId);
        const trail = any ? physicalTrail(net, { dev: curId, port: physPort(net, curId, r.outIface) }, { dev: any.dev, port: physPort(net, any.dev, any.iface) }) : [curId];
        push({
          kind: 'arp-req',
          at: curId,
          trail,
          title: `${ndp ? 'NDP' : 'ARP'}: Wer hat ${nhStr}?`,
          lines: [
            `${cur.dev.label} kennt die MAC-Adresse von ${nhStr} nicht und fragt per ${ndp ? 'Multicast' : 'Broadcast'} alle im ${out.vlan ? `VLAN ${out.vlan}` : 'Netz'}.`,
            members.length ? `Die Anfrage erreicht: ${members.join(', ')}.` : 'Im Netz ist sonst niemand.',
          ],
          frame: reqFrame,
          switchNotes: walkSwitches(net, st, trail, reqFrame),
        });
        push({ kind: 'fail', at: curId, trail: [], title: 'Keine Antwort', lines: [path.error ?? `Niemand antwortet auf ${nhStr}.`], switchNotes: [] });
        return { ok: false, error: path.error };
      }
      const nextE = net.devices.get(next.dev)!;
      const nextMac = netMac(next.dev, physPort(net, next.dev, next.inIface ?? 0));
      const trail = physicalTrail(net, { dev: curId, port: physPort(net, curId, r.outIface) }, { dev: next.dev, port: physPort(net, next.dev, next.inIface ?? 0) });
      push({
        kind: 'arp-req',
        at: curId,
        trail,
        title: `${ndp ? 'NDP' : 'ARP'}: Wer hat ${nhStr}?`,
        lines: [
          `${cur.dev.label} kennt die MAC-Adresse von ${nhStr} nicht und fragt per ${ndp ? 'Multicast' : 'Broadcast'} alle im ${out.vlan ? `VLAN ${out.vlan}` : 'Netz'}.`,
          `Die Anfrage erreicht: ${members.join(', ')}. Nur ${nextE.dev.label} fühlt sich angesprochen.`,
        ],
        frame: reqFrame,
        switchNotes: walkSwitches(net, st, trail, reqFrame),
      });
      const nCache = st.arp.get(next.dev) ?? new Map<string, string>();
      st.arp.set(next.dev, nCache);
      if (myIp !== null) nCache.set(fmt(myIp), outMac);
      const repFrame: NetFrame = {
        dstMac: outMac,
        srcMac: nextMac,
        vlan: out.vlan,
        etherType: ndp ? 'IPv6' : 'ARP',
        arp: { op: 'reply', senderIp: nhStr, senderMac: nextMac, targetIp: myIp !== null ? fmt(myIp) : '?', targetMac: outMac },
        ...(ndp ? { proto: 'ICMPv6 Neighbor Advertisement', srcIp: nhStr, dstIp: myIp !== null ? fmt(myIp) : '?' } : {}),
      };
      const back = [...trail].reverse();
      cache.set(nhStr, nextMac);
      targetMac = nextMac;
      push({
        kind: 'arp-rep',
        at: next.dev,
        trail: back,
        title: `${ndp ? 'NDP' : 'ARP'}: ${nhStr} ist ${nextMac}`,
        lines: [
          `${nextE.dev.label} antwortet direkt (Unicast) mit seiner MAC-Adresse und merkt sich dabei ${cur.dev.label}.`,
          `${cur.dev.label} trägt ${nhStr} → ${nextMac} in seinen ${ndp ? 'Neighbor-Cache' : 'ARP-Cache'} ein.`,
        ],
        frame: repFrame,
        switchNotes: walkSwitches(net, st, back, repFrame),
      });
    }
    // eigentliches Paket
    const nextE = net.devices.get(next.dev)!;
    const trail = physicalTrail(net, { dev: curId, port: physPort(net, curId, r.outIface) }, { dev: next.dev, port: physPort(net, next.dev, next.inIface ?? 0) });
    const frame: NetFrame = {
      dstMac: targetMac,
      srcMac: outMac,
      vlan: out.vlan,
      etherType: fam === 4 ? 'IPv4' : 'IPv6',
      srcIp: src !== null ? fmt(src) : '?',
      dstIp: fmt(dst),
      ttl,
      proto,
    };
    push({
      kind: 'frame',
      at: curId,
      trail,
      title: `${cur.dev.label} → ${nextE.dev.label}: ${proto}`,
      lines: [
        `Ziel-MAC ist ${r.nextHop === dst ? 'das Ziel selbst' : `der nächste Router (${nextE.dev.label})`}, Ziel-IP bleibt ${fmt(dst)}.`,
        ...(out.vlan ? [`Der Frame trägt das VLAN-Tag ${out.vlan} (802.1Q).`] : []),
      ],
      frame,
      switchNotes: walkSwitches(net, st, trail, frame),
    });
  }
}

/** Ping in Einzelschritten (Ziel: Adresse oder Name) */
export function pingSteps(net: ResolvedNetwork, fromId: string, target: string): NetStepRun {
  const steps: NetStep[] = [];
  const st: State = { mac: new Map(), arp: new Map() };
  if (!net.devices.has(fromId)) return { ok: false, steps, error: 'Gerät nicht gefunden.' };
  let addr = parseAnyAddr(target.trim());
  if (!addr) {
    const r = resolveName(net, fromId, target);
    steps.push({
      kind: r.addr ? 'dns' : 'fail',
      at: fromId,
      trail: [],
      reply: false,
      title: `DNS: ${target}`,
      lines: r.addr ? r.log : [...r.log, r.error ?? 'Name nicht gefunden.'],
      switchNotes: [],
      macTables: [],
      arpTables: [],
    });
    if (!r.addr) return { ok: false, steps, error: r.error };
    addr = r.addr;
  } else if (addr.fam === 6 && !net.advanced) {
    return { ok: false, steps, error: 'IPv6 ist in diesem Netzwerk nicht eingeschaltet.' };
  }
  const nat: NatState = { entries: [] };
  const fwd = direction(net, st, steps, fromId, addr.a, addr.fam, false, nat);
  if (!fwd.ok || !fwd.destDev) return { ok: false, steps, error: fwd.error };
  if (fwd.destDev === fromId) return { ok: true, steps };
  const src = fwd.finalSrc ?? null;
  if (src === null) return { ok: false, steps, error: 'Keine Absenderadresse.' };
  const back = direction(net, st, steps, fwd.destDev, src, addr.fam, true, nat, fwd.finalDst);
  if (!back.ok) {
    const last = steps[steps.length - 1];
    if (last?.kind === 'fail') last.lines.unshift('Die Anfrage kam an, aber die Antwort kommt nicht zurück.');
  }
  return { ok: back.ok, steps, error: back.error };
}

export type { NetDevice };
