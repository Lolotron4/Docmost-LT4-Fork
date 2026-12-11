// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Broadcast-Domänen (mit VLANs), DHCP, Routing,
 * ARP/NDP, Ping, Traceroute und DNS – vereinfacht, aber mit den typischen
 * Fehlerbildern aus Lernfeld 5 (falsches Subnetz, fehlendes Gateway,
 * fehlende Rückroute, kein Kabel, doppelte IP, APIPA ohne DHCP-Server,
 * falsches VLAN). IPv6 und VLANs nur im erweiterten Modus.
 */
import {
  type NetDevice,
  type NetLink,
  type NetProto,
  NET_SERVICE_NAMES,
  broadcastAddress,
  netServices,
  parseCidr,
  eui64,
  ip6ToString,
  ipToString,
  isNetHost,
  isNetL2,
  isPhysIface,
  netAddress,
  netAddress6,
  netMac,
  parseIp,
  parseIp6,
  prefixMask6,
  sameSubnet,
} from './network-model';

export type NetFamily = 4 | 6;

export interface EffIface {
  name: string;
  /** null = keine Adresse */
  ip: number | null;
  prefix: number;
  dhcp: boolean;
  source: 'static' | 'dhcp' | 'apipa' | 'none';
  ip6: bigint | null;
  prefix6: number;
  source6: 'static' | 'slaac' | 'none';
  /** Broadcast-Domäne (null = kein Kabel) */
  segment: string | null;
  linked: boolean;
  vlan?: number;
  phys?: number;
  nat?: 'inside' | 'outside';
}

interface EffRoute {
  net: bigint;
  prefix: number;
  via: bigint;
  text: string;
}

export interface EffDevice {
  dev: NetDevice;
  ifaces: EffIface[];
  gateway: number | null;
  dns: number | null;
  gateway6: bigint | null;
  /** DHCP-Server, von dem die Adresse kam */
  dhcpFrom?: string;
  routes4: EffRoute[];
  routes6: EffRoute[];
}

export interface NetWarning {
  dev: string;
  text: string;
}

export interface ResolvedNetwork {
  devices: Map<string, EffDevice>;
  /** Alle Geräte inkl. Switches/APs */
  all: Map<string, NetDevice>;
  links: NetLink[];
  segments: Map<string, { dev: string; iface: number }[]>;
  warnings: NetWarning[];
  advanced: boolean;
}

class UnionFind {
  parent = new Map<string, string>();
  find(x: string): string {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let p = this.parent.get(x)!;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const apipa = (id: string) => ((((169 << 24) | (254 << 16)) >>> 0) + 256 + (hashStr(id) % 0xfd00)) >>> 0;
const byLabel = (a: NetDevice, b: NetDevice) => a.label.localeCompare(b.label, 'de', { numeric: true });

/** Rahmen auf einer Leitung: unmarkiert (null) oder mit VLAN-Tag */
type WireEnd = { untagged: string | null; tagged: (vlan: number) => string | null };

export function resolveNetwork(devices: NetDevice[], links: NetLink[], opts: { advanced?: boolean } = {}): ResolvedNetwork {
  const advanced = !!opts.advanced;
  const byId = new Map(devices.map((d) => [d.id, d]));
  const uf = new UnionFind();
  const linked = new Set<string>();
  const vlanIds = new Set<number>([1]);
  if (advanced) {
    for (const d of devices) {
      d.vlanPorts?.forEach((v) => v > 0 && vlanIds.add(v));
      d.ifaces.forEach((f) => f.vlan && vlanIds.add(f.vlan));
    }
  }
  const endOf = (d: NetDevice, port: number): WireEnd => {
    if (d.type === 'ap') return { untagged: `${d.id}#1`, tagged: () => null };
    if (d.type === 'switch') {
      const mode = advanced ? (d.vlanPorts?.[port] ?? 1) : 1;
      if (mode === 0) return { untagged: `${d.id}#1`, tagged: (v) => `${d.id}#${v}` };
      return { untagged: `${d.id}#${mode}`, tagged: () => null };
    }
    const subs = advanced ? d.ifaces.map((f, i) => ({ f, i })).filter((x) => x.f.phys === port && x.f.vlan) : [];
    return {
      untagged: `${d.id}:${port}`,
      tagged: (v) => {
        const s = subs.find((x) => x.f.vlan === v);
        return s ? `${d.id}:${s.i}` : null;
      },
    };
  };
  for (const l of links) {
    const a = byId.get(l.a);
    const b = byId.get(l.b);
    if (!a || !b) continue;
    const ea = endOf(a, l.ap);
    const eb = endOf(b, l.bp);
    if (ea.untagged && eb.untagged) uf.union(ea.untagged, eb.untagged);
    for (const v of vlanIds) {
      const ta = ea.tagged(v);
      const tb = eb.tagged(v);
      if (ta && tb) uf.union(ta, tb);
    }
    for (const [d, p] of [[a, l.ap], [b, l.bp]] as const) {
      if (isNetL2(d.type)) continue;
      linked.add(`${d.id}:${p}`);
      if (advanced) d.ifaces.forEach((f, i) => f.phys === p && linked.add(`${d.id}:${i}`));
    }
  }
  const warnings: NetWarning[] = [];
  const eff = new Map<string, EffDevice>();
  const segments = new Map<string, { dev: string; iface: number }[]>();
  for (const d of devices) {
    if (isNetL2(d.type)) continue;
    const ifaces: EffIface[] = [];
    d.ifaces.forEach((f, i) => {
      if (!advanced && !isPhysIface(f)) return; // Subschnittstellen nur erweitert
      const key = `${d.id}:${i}`;
      const isLinked = linked.has(key);
      const seg = isLinked ? uf.find(key) : null;
      const ip = f.dhcp ? null : parseIp(f.ip);
      const ip6 = advanced && !f.slaac ? parseIp6(f.ip6 ?? '') : null;
      if (seg) {
        if (!segments.has(seg)) segments.set(seg, []);
        segments.get(seg)!.push({ dev: d.id, iface: ifaces.length });
      }
      ifaces.push({
        name: f.name,
        ip,
        prefix: f.prefix,
        dhcp: f.dhcp,
        source: ip !== null ? 'static' : 'none',
        ip6,
        prefix6: f.prefix6 ?? 64,
        source6: ip6 !== null ? 'static' : 'none',
        segment: seg,
        linked: isLinked,
        ...(f.vlan && advanced ? { vlan: f.vlan, phys: f.phys } : {}),
        ...(f.nat ? { nat: f.nat } : {}),
      });
    });
    const toRoutes = (list: NetDevice['routes'] | undefined, fam: NetFamily): EffRoute[] =>
      (list ?? []).flatMap((r) => {
        const net = fam === 4 ? (parseIp(r.net) === null ? null : BigInt(parseIp(r.net)!)) : parseIp6(r.net);
        const via = fam === 4 ? (parseIp(r.via) === null ? null : BigInt(parseIp(r.via)!)) : parseIp6(r.via);
        return net === null || via === null ? [] : [{ net, prefix: r.prefix, via, text: `${r.net}/${r.prefix}` }];
      });
    eff.set(d.id, {
      dev: d,
      ifaces,
      gateway: parseIp(d.gateway),
      dns: parseIp(d.dns),
      gateway6: advanced ? parseIp6(d.gateway6 ?? '') : null,
      routes4: toRoutes(d.routes, 4),
      routes6: advanced ? toRoutes(d.routes6, 6) : [],
    });
  }

  // DHCP je Segment
  const sorted = [...eff.values()].sort((a, b) => byLabel(a.dev, b.dev));
  for (const [seg, members] of segments) {
    const servers: { e: EffDevice; pool: NonNullable<NetDevice['dhcp']>; start: number; end: number }[] = [];
    for (const m of members) {
      const e = eff.get(m.dev)!;
      const pool = e.dev.dhcp;
      const f = e.ifaces[m.iface];
      if (!pool?.enabled || f.ip === null) continue;
      const start = parseIp(pool.start);
      const end = parseIp(pool.end);
      if (start === null || end === null || end < start) continue;
      if (!sameSubnet(start, f.ip, f.prefix)) continue;
      if (!servers.some((s) => s.e === e)) servers.push({ e, pool, start, end });
    }
    const clients = sorted.flatMap((e) => e.ifaces.filter((f) => f.dhcp && f.segment === seg).map((f) => ({ e, f })));
    if (!clients.length) continue;
    servers.sort((a, b) => byLabel(a.e.dev, b.e.dev));
    if (servers.length > 1)
      warnings.push({ dev: servers[1].e.dev.id, text: `Mehrere DHCP-Server im selben Netz (${servers.map((s) => s.e.dev.label).join(', ')}) – es antwortet ${servers[0].e.dev.label}.` });
    const used = new Set(members.map((m) => eff.get(m.dev)!.ifaces[m.iface].ip).filter((x): x is number => x !== null));
    const srv = servers[0];
    let next = srv?.start ?? 0;
    for (const c of clients) {
      if (srv) {
        const net = netAddress(srv.start, srv.pool.prefix);
        const bc = broadcastAddress(srv.start, srv.pool.prefix);
        while (next <= srv.end && (used.has(next) || next === net || next === bc)) next++;
      }
      if (!srv || next > srv.end) {
        if (srv) warnings.push({ dev: srv.e.dev.id, text: `Der DHCP-Bereich von ${srv.e.dev.label} ist voll – ${c.e.dev.label} bekommt keine Adresse.` });
        c.f.ip = apipa(c.e.dev.id);
        c.f.prefix = 16;
        c.f.source = 'apipa';
        continue;
      }
      used.add(next);
      c.f.ip = next >>> 0;
      c.f.prefix = srv.pool.prefix;
      c.f.source = 'dhcp';
      c.e.gateway = parseIp(srv.pool.gateway);
      c.e.dns = parseIp(srv.pool.dns);
      c.e.dhcpFrom = srv.e.dev.id;
      next++;
    }
  }

  // SLAAC: Präfix vom ersten Router im Segment, Gateway = Router
  if (advanced) {
    for (const e of sorted) {
      e.dev.ifaces.forEach((raw, i) => {
        const f = e.ifaces.find((x) => x.name === raw.name);
        if (!raw.slaac || !f) return;
        const routers = (f.segment ? segments.get(f.segment) ?? [] : [])
          .map((m) => ({ r: eff.get(m.dev)!, f: eff.get(m.dev)!.ifaces[m.iface] }))
          .filter((x) => x.r.dev.type === 'router' && x.f.ip6 !== null && x.f.prefix6 === 64)
          .sort((a, b) => byLabel(a.r.dev, b.r.dev));
        const rt = routers[0];
        if (!rt) return;
        f.ip6 = netAddress6(rt.f.ip6!, 64) | eui64(e.dev.id, i);
        f.prefix6 = 64;
        f.source6 = 'slaac';
        if (e.gateway6 === null) e.gateway6 = rt.f.ip6;
      });
    }
  }

  // Doppelte Adressen im selben Segment
  for (const [, members] of segments) {
    const seen = new Map<string, string>();
    for (const m of members) {
      const e = eff.get(m.dev)!;
      const f = e.ifaces[m.iface];
      for (const a of [f.ip !== null ? ipToString(f.ip) : null, f.ip6 !== null ? ip6ToString(f.ip6) : null]) {
        if (!a) continue;
        const other = seen.get(a);
        if (other && other !== e.dev.id) warnings.push({ dev: e.dev.id, text: `IP-Adresse ${a} ist doppelt vergeben (${eff.get(other)!.dev.label} und ${e.dev.label}).` });
        else seen.set(a, e.dev.id);
      }
    }
  }
  for (const e of eff.values()) {
    e.ifaces.forEach((f) => {
      if (f.ip === null || f.source !== 'static' || f.prefix >= 31) return;
      if (f.ip === netAddress(f.ip, f.prefix)) warnings.push({ dev: e.dev.id, text: `${e.dev.label}: ${ipToString(f.ip)}/${f.prefix} ist die Netzadresse und keine gültige Host-Adresse.` });
      else if (f.ip === broadcastAddress(f.ip, f.prefix)) warnings.push({ dev: e.dev.id, text: `${e.dev.label}: ${ipToString(f.ip)}/${f.prefix} ist die Broadcast-Adresse und keine gültige Host-Adresse.` });
    });
    if (isNetHost(e.dev.type) && e.gateway !== null) {
      const f = e.ifaces[0];
      if (f && f.ip !== null && f.source !== 'apipa' && !sameSubnet(f.ip, e.gateway, f.prefix))
        warnings.push({ dev: e.dev.id, text: `${e.dev.label}: Das Gateway ${ipToString(e.gateway)} liegt nicht im eigenen Netz ${ipToString(netAddress(f.ip, f.prefix))}/${f.prefix}.` });
    }
  }
  return { devices: eff, all: byId, links, segments, warnings, advanced };
}

// ---------- Adressfamilien ----------

const BITS: Record<NetFamily, number> = { 4: 32, 6: 128 };
const maskOf = (p: number, fam: NetFamily) => (fam === 6 ? prefixMask6(p) : BigInt.asUintN(32, p <= 0 ? 0n : ((1n << 32n) - 1n) << BigInt(32 - Math.min(32, p))));
const sameNet = (a: bigint, b: bigint, p: number, fam: NetFamily) => (a & maskOf(p, fam)) === (b & maskOf(p, fam));
export const addrOf = (f: EffIface, fam: NetFamily): bigint | null => (fam === 4 ? (f.ip === null ? null : BigInt(f.ip)) : f.ip6);
const prefOf = (f: EffIface, fam: NetFamily) => (fam === 4 ? f.prefix : f.prefix6);
const gwOf = (e: EffDevice, fam: NetFamily): bigint | null => (fam === 4 ? (e.gateway === null ? null : BigInt(e.gateway)) : e.gateway6);
export const fmtAddr = (a: bigint, fam: NetFamily) => (fam === 4 ? ipToString(Number(a)) : ip6ToString(a));
void BITS;

/** Adresse aus Text: IPv4 oder (erweitert) IPv6 */
export function parseAnyAddr(s: string): { fam: NetFamily; a: bigint } | null {
  const v4 = parseIp(s);
  if (v4 !== null) return { fam: 4, a: BigInt(v4) };
  const v6 = parseIp6(s);
  return v6 === null ? null : { fam: 6, a: v6 };
}

// ---------- Weiterleitung ----------

export interface NetHop {
  dev: string;
  inIface?: number;
  /** Adresse, mit der das Gerät antwortet (Traceroute) */
  ip?: bigint;
  /** Paketadressen beim Verlassen dieses Geräts (nach NAT) */
  src?: bigint | null;
  dst?: bigint;
  port?: number;
  /** NAT/Portweiterleitung an diesem Gerät */
  notes?: string[];
}

/** Übersetzungen der Router während eines Pings/einer Verbindung */
export interface NatState {
  entries: { router: string; kind: 'snat' | 'dnat'; publicIp: bigint; insideIp: bigint; publicPort?: number; insidePort?: number }[];
}

export interface NetPacketOpts {
  proto?: NetProto;
  port?: number;
  /** Antwort auf eine erlaubte Anfrage (Firewall lässt sie zurück) */
  reply?: boolean;
  src?: bigint | null;
  state?: NatState;
}

export interface NetPathResult {
  ok: boolean;
  hops: NetHop[];
  /** Geräte in Reihenfolge inkl. Switches/APs (für die Animation) */
  trail: string[];
  log: string[];
  error?: string;
  failDev?: string;
  /** Zeitüberschreitung statt "Ziel nicht erreichbar" */
  timeout?: boolean;
  /** Von Firewall blockiert bzw. Port geschlossen */
  blocked?: boolean;
  /** Adressen, wie sie am Ziel ankommen */
  finalSrc?: bigint | null;
  finalDst?: bigint;
  finalPort?: number;
}

interface RouteChoice {
  outIface: number;
  nextHop: bigint;
  kind: 'connected' | 'static' | 'gateway';
}

export function routeLookup(e: EffDevice, dst: bigint, fam: NetFamily): RouteChoice | { error: string } {
  const fmt = (a: bigint) => fmtAddr(a, fam);
  let best: (RouteChoice & { prefix: number }) | null = null;
  e.ifaces.forEach((f, i) => {
    const a = addrOf(f, fam);
    if (a === null) return;
    const p = prefOf(f, fam);
    if (sameNet(a, dst, p, fam) && (!best || p > best.prefix)) best = { outIface: i, nextHop: dst, kind: 'connected', prefix: p };
  });
  for (const r of fam === 4 ? e.routes4 : e.routes6) {
    if (!sameNet(r.net, dst, r.prefix, fam)) continue;
    if (best && best.prefix >= r.prefix) continue;
    const out = e.ifaces.findIndex((f) => addrOf(f, fam) !== null && sameNet(addrOf(f, fam)!, r.via, prefOf(f, fam), fam));
    if (out < 0) return { error: `${e.dev.label}: Der Next Hop ${fmt(r.via)} der Route ${r.text} liegt in keinem angeschlossenen Netz.` };
    best = { outIface: out, nextHop: r.via, kind: 'static', prefix: r.prefix };
  }
  if (best) return best;
  if (isNetHost(e.dev.type)) {
    const gw = gwOf(e, fam);
    if (gw === null) return { error: `${e.dev.label} hat kein ${fam === 6 ? 'IPv6-' : ''}Standardgateway – ${fmt(dst)} liegt nicht im eigenen Netz.` };
    const out = e.ifaces.findIndex((f) => addrOf(f, fam) !== null && sameNet(addrOf(f, fam)!, gw, prefOf(f, fam), fam));
    if (out < 0) return { error: `${e.dev.label}: Das Gateway ${fmt(gw)} liegt nicht im eigenen Netz.` };
    return { outIface: out, nextHop: gw, kind: 'gateway' };
  }
  return { error: `${e.dev.label} hat keine Route zum Netz von ${fmt(dst)}.` };
}

function neighbour(net: ResolvedNetwork, segment: string, ip: bigint, fam: NetFamily, self: string): { dev: string; iface: number } | null {
  for (const m of net.segments.get(segment) ?? []) {
    if (m.dev === self) continue;
    if (addrOf(net.devices.get(m.dev)!.ifaces[m.iface], fam) === ip) return m;
  }
  return null;
}

/** Physischer Weg zwischen zwei Schnittstellen über Switches/APs */
export function physicalTrail(net: ResolvedNetwork, from: { dev: string; port: number }, to: { dev: string; port: number }): string[] {
  const start = `${from.dev}:${from.port}`;
  const goal = `${to.dev}:${to.port}`;
  const adj = new Map<string, string[]>();
  const nodeOf = (dev: string, port: number) => (net.devices.has(dev) ? `${dev}:${port}` : dev);
  for (const l of net.links) {
    const a = nodeOf(l.a, l.ap);
    const b = nodeOf(l.b, l.bp);
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(b);
    adj.get(b)!.push(a);
  }
  const prev = new Map<string, string>();
  const queue = [start];
  const seen = new Set([start]);
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === goal) break;
    if (cur !== start && cur.includes(':')) continue;
    for (const n of adj.get(cur) ?? []) {
      if (seen.has(n)) continue;
      seen.add(n);
      prev.set(n, cur);
      queue.push(n);
    }
  }
  if (!seen.has(goal)) return [from.dev, to.dev];
  const path: string[] = [];
  for (let c: string | undefined = goal; c; c = prev.get(c)) path.unshift(c.split(':')[0]);
  return path;
}

/** Physischer Port einer (Sub-)Schnittstelle */
export const physPort = (net: ResolvedNetwork, dev: string, iface: number) => {
  const e = net.devices.get(dev)!;
  const f = e.ifaces[iface];
  if (f.phys !== undefined) return f.phys;
  return e.dev.ifaces.findIndex((x) => x.name === f.name);
};

const MAX_HOPS = 30;

const PROTO_NAME: Record<NetProto, string> = { icmp: 'ICMP', tcp: 'TCP', udp: 'UDP' };

function inCidr(spec: string, ip: bigint): boolean {
  const t = spec.trim().toLowerCase();
  if (!t || t === 'any' || t === '*' || t === 'alle') return true;
  const c = parseCidr(t) ?? (parseIp(t) !== null ? { ip: parseIp(t)!, prefix: 32 } : null);
  if (!c) return false;
  return sameNet(BigInt(c.ip), ip, c.prefix, 4);
}

/** Erste passende Firewall-Regel des Routers (keine Regel = erlaubt) */
export function firewallCheck(dev: NetDevice, src: bigint | null, dst: bigint, proto: NetProto, port?: number): { allow: boolean; rule?: number } {
  const rules = dev.firewall ?? [];
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (r.proto !== 'any' && r.proto !== proto) continue;
    if (r.port && r.port !== port) continue;
    if (src === null ? !!r.src.trim() && !['any', '*', 'alle'].includes(r.src.trim().toLowerCase()) : !inCidr(r.src, src)) continue;
    if (!inCidr(r.dst, dst)) continue;
    return { allow: r.action === 'allow', rule: i };
  }
  return { allow: true };
}

export const netProtoLabel = (proto: NetProto, port?: number) =>
  proto === 'icmp' ? 'ICMP (Ping)' : `${PROTO_NAME[proto]} ${port ?? ''}${port && NET_SERVICE_NAMES[port] ? ` (${NET_SERVICE_NAMES[port]})` : ''}`.trim();

export function forwardPath(net: ResolvedNetwork, fromId: string, dstIn: bigint, fam: NetFamily = 4, opts: NetPacketOpts = {}): NetPathResult {
  const log: string[] = [];
  const hops: NetHop[] = [{ dev: fromId }];
  const trail: string[] = [fromId];
  const fmt = (a: bigint) => fmtAddr(a, fam);
  const proto: NetProto = opts.proto ?? 'icmp';
  const state = opts.state ?? { entries: [] };
  let dst = dstIn;
  let port = opts.port;
  let src: bigint | null = opts.src !== undefined ? opts.src : sourceIpFor(net, fromId, dstIn, fam);
  let cur = net.devices.get(fromId);
  if (!cur) return { ok: false, hops, trail, log, error: 'Gerät nicht gefunden.' };
  const fail = (error: string, dev: string, timeout = false, blocked = false): NetPathResult => {
    log.push(`✗ ${error}`);
    return { ok: false, hops, trail, log, error, failDev: dev, timeout, blocked, finalSrc: src, finalDst: dst, finalPort: port };
  };
  if (!cur.ifaces.some((f) => addrOf(f, fam) !== null)) return fail(`${cur.dev.label} hat keine ${fam === 6 ? 'IPv6-' : 'IP-'}Adresse.`, cur.dev.id);
  for (let step = 0; step < MAX_HOPS; step++) {
    const hop = hops[hops.length - 1];
    const notes: string[] = [];
    const isRouter = cur.dev.type === 'router';
    const inIf = hop.inIface !== undefined ? cur.ifaces[hop.inIface] : undefined;
    // Rück-Übersetzung (Antwort auf NAT) bzw. Portweiterleitung an der Außen-Schnittstelle
    if (step > 0 && isRouter && fam === 4 && cur.ifaces.some((f) => f.nat === 'outside' && f.ip !== null && BigInt(f.ip) === dst)) {
      const e = state.entries.find((x) => x.router === cur!.dev.id && x.kind === 'snat' && x.publicIp === dst);
      const fwd = proto !== 'icmp' && !opts.reply ? (cur.dev.forwards ?? []).find((f) => f.proto === proto && f.port === port && parseIp(f.to) !== null) : undefined;
      if (opts.reply && e) {
        notes.push(`NAT: Antwort an ${fmt(dst)} gehört zu ${fmt(e.insideIp)} → Ziel-IP wird zurückübersetzt.`);
        dst = e.insideIp;
      } else if (fwd) {
        const to = BigInt(parseIp(fwd.to)!);
        notes.push(`Portweiterleitung: ${PROTO_NAME[proto]} ${port} an ${fmt(dst)} → ${fmt(to)}:${fwd.toPort}.`);
        state.entries.push({ router: cur.dev.id, kind: 'dnat', publicIp: dst, insideIp: to, publicPort: port, insidePort: fwd.toPort });
        dst = to;
        port = fwd.toPort;
      }
      notes.forEach((n) => log.push(n));
    }
    if (cur.ifaces.some((f) => addrOf(f, fam) === dst)) {
      hop.src = src;
      hop.dst = dst;
      hop.port = port;
      if (notes.length) hop.notes = notes;
      log.push(`✓ ${cur.dev.label} ist das Ziel (${fmt(dst)}).`);
      return { ok: true, hops, trail, log, finalSrc: src, finalDst: dst, finalPort: port };
    }
    if (step > 0 && !isRouter) return fail(`${cur.dev.label} ist kein Router und leitet keine Pakete weiter.`, cur.dev.id);
    // Firewall (nur erweitert, nur weitergeleitete Pakete; Antworten auf erlaubte Anfragen dürfen zurück)
    if (step > 0 && isRouter && net.advanced && fam === 4 && !opts.reply && cur.dev.firewall?.length) {
      const fw = firewallCheck(cur.dev, src, dst, proto, port);
      if (!fw.allow) {
        hop.notes = [...notes, `Firewall-Regel ${(fw.rule ?? 0) + 1} verbietet ${netProtoLabel(proto, port)} von ${src !== null ? fmt(src) : '?'} an ${fmt(dst)}.`];
        return fail(`Die Firewall von ${cur.dev.label} blockiert ${netProtoLabel(proto, port)} von ${src !== null ? fmt(src) : '?'} an ${fmt(dst)} (Regel ${(fw.rule ?? 0) + 1}).`, cur.dev.id, true, true);
      }
    }
    const r = routeLookup(cur, dst, fam);
    if ('error' in r) {
      if (notes.length) hop.notes = notes;
      return fail(r.error, cur.dev.id);
    }
    const out = cur.ifaces[r.outIface];
    // Quell-NAT (PAT) von innen nach außen, bzw. Antwort eines weitergeleiteten Dienstes
    if (step > 0 && isRouter && fam === 4 && out.nat === 'outside' && out.ip !== null && src !== null) {
      const pub = BigInt(out.ip);
      const d = state.entries.find((x) => x.router === cur!.dev.id && x.kind === 'dnat' && x.insideIp === src);
      if (opts.reply && d) {
        notes.push(`NAT: Quell-IP ${fmt(src)} → ${fmt(d.publicIp)} (Antwort des weitergeleiteten Dienstes).`);
        src = d.publicIp;
        if (d.publicPort) port = d.publicPort;
      } else if (!opts.reply && inIf?.nat === 'inside') {
        notes.push(`NAT: Quell-IP ${fmt(src)} → ${fmt(pub)} (öffentliche Adresse von ${out.name}), Eintrag in der NAT-Tabelle.`);
        state.entries.push({ router: cur.dev.id, kind: 'snat', publicIp: pub, insideIp: src });
        src = pub;
      }
      notes.slice(-1).forEach((n) => !log.includes(n) && log.push(n));
    }
    hop.src = src;
    hop.dst = dst;
    hop.port = port;
    if (notes.length) hop.notes = notes;
    const via = r.kind === 'connected' ? 'direkt ins eigene Netz' : r.kind === 'gateway' ? `an das Gateway ${fmt(r.nextHop)}` : `über die Route an ${fmt(r.nextHop)}`;
    log.push(`${cur.dev.label} sendet ${via} (Schnittstelle ${out.name}${out.vlan ? `, VLAN ${out.vlan}` : ''}).`);
    if (!out.linked || !out.segment) return fail(`An ${cur.dev.label} (${out.name}) ist kein Kabel angeschlossen.`, cur.dev.id);
    const target = neighbour(net, out.segment, r.nextHop, fam, cur.dev.id);
    const pr = fam === 4 ? 'ARP' : 'NDP';
    if (!target) return fail(`${pr}: Niemand im ${out.vlan ? `VLAN ${out.vlan}` : 'Netz'} antwortet auf ${fmt(r.nextHop)} – Zeitüberschreitung.`, cur.dev.id, true);
    const nextDev = net.devices.get(target.dev)!;
    log.push(`${pr}: ${fmt(r.nextHop)} ist ${nextDev.dev.label} (${netMac(target.dev, physPort(net, target.dev, target.iface))}).`);
    trail.push(...physicalTrail(net, { dev: cur.dev.id, port: physPort(net, cur.dev.id, r.outIface) }, { dev: target.dev, port: physPort(net, target.dev, target.iface) }).slice(1));
    hops.push({ dev: target.dev, inIface: target.iface, ip: addrOf(nextDev.ifaces[target.iface], fam) ?? undefined });
    cur = nextDev;
  }
  return fail('TTL abgelaufen – vermutlich eine Routing-Schleife.', cur.dev.id);
}

export function sourceIpFor(net: ResolvedNetwork, fromId: string, dst: bigint, fam: NetFamily = 4): bigint | null {
  const e = net.devices.get(fromId);
  if (!e) return null;
  const r = routeLookup(e, dst, fam);
  if ('error' in r) return e.ifaces.map((f) => addrOf(f, fam)).find((x) => x !== null) ?? null;
  return addrOf(e.ifaces[r.outIface], fam);
}

export interface PingResult {
  ok: boolean;
  fam: NetFamily;
  dst: bigint | null;
  name?: string;
  forward?: NetPathResult;
  back?: NetPathResult;
  dnsLog?: string[];
  error?: string;
  /** Ursache in einem Satz */
  reason?: string;
  timeout?: boolean;
  blocked?: boolean;
  /** TCP: Port am Ziel geschlossen */
  closed?: boolean;
}

export function findDeviceByAddr(net: ResolvedNetwork, a: bigint, fam: NetFamily): EffDevice | null {
  for (const e of net.devices.values()) if (e.ifaces.some((f) => addrOf(f, fam) === a)) return e;
  return null;
}

/** Ping mit Hin- und Rückweg */
export function pingAddr(net: ResolvedNetwork, fromId: string, dst: bigint, fam: NetFamily): PingResult {
  return exchange(net, fromId, dst, fam, 'icmp');
}

/** Anfrage und Antwort (Ping, TCP-Verbindung, UDP/DNS) */
export function exchange(net: ResolvedNetwork, fromId: string, dst: bigint, fam: NetFamily, proto: NetProto, port?: number): PingResult {
  const state: NatState = { entries: [] };
  const fwd = forwardPath(net, fromId, dst, fam, { proto, port, state });
  if (!fwd.ok) return { ok: false, fam, dst, forward: fwd, error: fwd.error, reason: fwd.error, timeout: fwd.timeout, blocked: fwd.blocked };
  const destDev = fwd.hops[fwd.hops.length - 1].dev;
  const src = fwd.finalSrc ?? null;
  if (src === null) return { ok: false, fam, dst, forward: fwd, error: 'Keine Absenderadresse.', reason: 'Keine Absenderadresse.' };
  if (proto === 'tcp') {
    const d = net.devices.get(destDev)!;
    const p = fwd.finalPort ?? port ?? 0;
    if (!netServices(d.dev).includes(p)) {
      const reason = `${d.dev.label} hat Port ${p}${NET_SERVICE_NAMES[p] ? ` (${NET_SERVICE_NAMES[p]})` : ''} nicht geöffnet – Verbindung abgelehnt.`;
      return { ok: false, fam, dst, forward: fwd, error: reason, reason, closed: true };
    }
  }
  if (destDev === fromId) return { ok: true, fam, dst, forward: fwd, back: fwd };
  const back = forwardPath(net, destDev, src, fam, { proto, port: fwd.finalPort, reply: true, src: fwd.finalDst, state });
  if (!back.ok) {
    const reason = `Die Anfrage kommt an, aber die Antwort nicht zurück: ${back.error}`;
    return { ok: false, fam, dst, forward: fwd, back, error: reason, reason, timeout: true };
  }
  const endDev = back.hops[back.hops.length - 1].dev;
  if (endDev !== fromId) {
    const reason = `Die Antwort landet bei ${net.devices.get(endDev)?.dev.label ?? '?'} statt beim Absender.`;
    return { ok: false, fam, dst, forward: fwd, back, error: reason, reason, timeout: true };
  }
  return { ok: true, fam, dst, forward: fwd, back };
}

/** TCP-Verbindung zu Adresse oder Name (curl, telnet) */
export function connect(net: ResolvedNetwork, fromId: string, target: string, port: number): PingResult {
  const t = target.trim();
  const a = parseAnyAddr(t);
  if (a) {
    if (a.fam === 6 && !net.advanced) return { ok: false, fam: 6, dst: null, error: 'IPv6 ist in diesem Netzwerk nicht eingeschaltet.', reason: 'IPv6 ist nicht eingeschaltet.' };
    return exchange(net, fromId, a.a, a.fam, 'tcp', port);
  }
  if (!/^[a-z0-9.-]+$/i.test(t)) return { ok: false, fam: 4, dst: null, error: `Ungültiges Ziel „${t}“.`, reason: `Ungültiges Ziel „${t}“.` };
  const r = resolveName(net, fromId, t);
  if (!r.addr) return { ok: false, fam: 4, dst: null, name: t, dnsLog: r.log, error: r.error, reason: r.error };
  return { ...exchange(net, fromId, r.addr.a, r.addr.fam, 'tcp', port), name: t.toLowerCase(), dnsLog: r.log };
}

/** Name über den DNS-Server des Geräts auflösen */
export function resolveName(net: ResolvedNetwork, fromId: string, name: string, fam: NetFamily | null = null): { addr: { fam: NetFamily; a: bigint } | null; log: string[]; error?: string } {
  const log: string[] = [];
  const e = net.devices.get(fromId);
  const q = name.trim().toLowerCase().replace(/\.$/, '');
  if (!e) return { addr: null, log, error: 'Gerät nicht gefunden.' };
  if (e.dns === null) return { addr: null, log, error: `${e.dev.label} hat keinen DNS-Server eingetragen – der Name „${q}“ kann nicht aufgelöst werden.` };
  log.push(`DNS-Anfrage an ${ipToString(e.dns)}: ${q}`);
  const reach = exchange(net, fromId, BigInt(e.dns), 4, 'udp', 53);
  if (!reach.ok) return { addr: null, log, error: `Der DNS-Server ${ipToString(e.dns)} ist nicht erreichbar. ${reach.reason ?? ''}`.trim() };
  const srv = findDeviceByAddr(net, BigInt(e.dns), 4);
  if (!srv?.dev.dnsServer) return { addr: null, log, error: `Auf ${srv?.dev.label ?? ipToString(e.dns)} läuft kein DNS-Server.` };
  const recs = (srv.dev.dnsRecords ?? []).filter((r) => r.name === q);
  const pick =
    recs.map((r) => parseAnyAddr(r.ip)).find((a) => a && (fam ? a.fam === fam : a.fam === 4)) ??
    (fam ? null : recs.map((r) => parseAnyAddr(r.ip)).find((a) => a && (a.fam === 4 || net.advanced)) ?? null);
  if (!pick) return { addr: null, log, error: `DNS: Der Name „${q}“ ist auf ${srv.dev.label} nicht eingetragen (NXDOMAIN).` };
  log.push(`DNS-Antwort von ${srv.dev.label}: ${q} = ${fmtAddr(pick.a, pick.fam)}`);
  return { addr: pick, log };
}

/** Ziel als Adresse oder DNS-Name; fam erzwingt IPv4/IPv6 (ping -4/-6) */
export function ping(net: ResolvedNetwork, fromId: string, target: string, fam: NetFamily | null = null): PingResult {
  const t = target.trim();
  const a = parseAnyAddr(t);
  if (a) {
    if (a.fam === 6 && !net.advanced) return { ok: false, fam: 6, dst: null, error: 'IPv6 ist in diesem Netzwerk nicht eingeschaltet.', reason: 'IPv6 ist nicht eingeschaltet.' };
    return pingAddr(net, fromId, a.a, a.fam);
  }
  if (!/^[a-z0-9.-]+$/i.test(t)) return { ok: false, fam: fam ?? 4, dst: null, error: `Ungültiges Ziel „${t}“.`, reason: `Ungültiges Ziel „${t}“.` };
  const r = resolveName(net, fromId, t, fam);
  if (!r.addr) return { ok: false, fam: fam ?? 4, dst: null, name: t, dnsLog: r.log, error: r.error, reason: r.error };
  return { ...pingAddr(net, fromId, r.addr.a, r.addr.fam), name: t.toLowerCase(), dnsLog: r.log };
}

/** Erste Adresse eines Geräts (IPv4 bevorzugt) */
export function deviceAddress(net: ResolvedNetwork, devId: string): { fam: NetFamily; a: bigint } | null {
  const e = net.devices.get(devId);
  if (!e) return null;
  const v4 = e.ifaces.find((f) => f.ip !== null)?.ip;
  if (v4 !== undefined && v4 !== null) return { fam: 4, a: BigInt(v4) };
  const v6 = e.ifaces.find((f) => f.ip6 !== null)?.ip6;
  return v6 ? { fam: 6, a: v6 } : null;
}

export function pingDevice(net: ResolvedNetwork, fromId: string, toId: string): PingResult {
  const a = deviceAddress(net, toId);
  const to = net.devices.get(toId);
  if (!a) return { ok: false, fam: 4, dst: null, error: `${to?.dev.label ?? 'Das Ziel'} hat keine IP-Adresse.`, reason: `${to?.dev.label ?? 'Das Ziel'} hat keine IP-Adresse.` };
  return pingAddr(net, fromId, a.a, a.fam);
}

export interface TraceHop {
  n: number;
  dev: string;
  ip: bigint | null;
  ok: boolean;
}

export function traceroute(net: ResolvedNetwork, fromId: string, dst: bigint, fam: NetFamily = 4): { hops: TraceHop[]; reached: boolean; forward: NetPathResult } {
  const state: NatState = { entries: [] };
  const fwd = forwardPath(net, fromId, dst, fam, { state });
  const hops: TraceHop[] = fwd.hops.slice(1).map((h, i) => {
    // Absender, wie er bei diesem Gerät ankommt (nach NAT davor)
    const seen = fwd.hops[i].src ?? null;
    const back = seen === null ? null : forwardPath(net, h.dev, seen, fam, { reply: true, state, src: h.ip ?? null });
    return { n: i + 1, dev: h.dev, ip: h.ip ?? null, ok: !!back?.ok && back.hops[back.hops.length - 1].dev === fromId };
  });
  const last = hops[hops.length - 1];
  return { hops, reached: fwd.ok && !!last?.ok, forward: fwd };
}

export type RouteRow = { dest: string; prefix: number; via: string; iface: string; kind: 'C' | 'S' | 'D' };

export function routingTable(e: EffDevice, fam: NetFamily = 4): RouteRow[] {
  const out: RouteRow[] = [];
  e.ifaces.forEach((f) => {
    const a = addrOf(f, fam);
    if (a === null) return;
    const p = prefOf(f, fam);
    out.push({ dest: fmtAddr(a & maskOf(p, fam), fam), prefix: p, via: 'direkt', iface: f.name, kind: 'C' });
  });
  for (const r of fam === 4 ? e.routes4 : e.routes6) {
    const f = e.ifaces.find((x) => addrOf(x, fam) !== null && sameNet(addrOf(x, fam)!, r.via, prefOf(x, fam), fam));
    out.push({ dest: fmtAddr(r.net, fam), prefix: r.prefix, via: fmtAddr(r.via, fam), iface: f?.name ?? '?', kind: 'S' });
  }
  const gw = gwOf(e, fam);
  if (isNetHost(e.dev.type) && gw !== null) {
    const f = e.ifaces.find((x) => addrOf(x, fam) !== null && sameNet(addrOf(x, fam)!, gw, prefOf(x, fam), fam));
    out.push({ dest: fam === 4 ? '0.0.0.0' : '::', prefix: 0, via: fmtAddr(gw, fam), iface: f?.name ?? '?', kind: 'D' });
  }
  return out;
}

export function arpNeighbours(net: ResolvedNetwork, devId: string): { ip: string; mac: string; dev: string }[] {
  const e = net.devices.get(devId);
  if (!e) return [];
  const out: { ip: string; mac: string; dev: string }[] = [];
  e.ifaces.forEach((f) => {
    if (!f.segment || f.ip === null) return;
    for (const m of net.segments.get(f.segment) ?? []) {
      if (m.dev === devId) continue;
      const o = net.devices.get(m.dev)!.ifaces[m.iface];
      if (o.ip === null || !sameSubnet(o.ip, f.ip, f.prefix)) continue;
      out.push({ ip: ipToString(o.ip), mac: netMac(m.dev, physPort(net, m.dev, m.iface)), dev: m.dev });
    }
  });
  return out;
}
