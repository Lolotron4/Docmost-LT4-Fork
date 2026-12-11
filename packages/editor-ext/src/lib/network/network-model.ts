// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator (Lernfeld 5): Datenmodell, IPv4-Hilfen und Normalisierung.
 * Läuft in Browser, Client-App und auf dem Server (Bewertung).
 */

export type NetDeviceType =
  | 'pc'
  | 'laptop'
  | 'phone'
  | 'server'
  | 'printer'
  | 'cloud'
  | 'switch'
  | 'ap'
  | 'router';

export const NET_DEVICE_TYPES: NetDeviceType[] = ['pc', 'laptop', 'phone', 'server', 'printer', 'cloud', 'switch', 'ap', 'router'];

/** Endgeräte (eine Schnittstelle, leiten nichts weiter) */
export const NET_HOST_TYPES: NetDeviceType[] = ['pc', 'laptop', 'phone', 'server', 'printer', 'cloud'];
/** Geräte, die per WLAN an einen Access Point können */
export const NET_WIFI_TYPES: NetDeviceType[] = ['laptop', 'phone'];
/** Geräte mit Diensten (DHCP-/DNS-Server) */
export const NET_SERVICE_TYPES: NetDeviceType[] = ['server', 'cloud', 'router'];

export const isNetHost = (t: NetDeviceType) => NET_HOST_TYPES.includes(t);
export const isNetL2 = (t: NetDeviceType) => t === 'switch' || t === 'ap';

export interface NetIface {
  name: string;
  /** '' = keine Adresse */
  ip: string;
  prefix: number;
  /** Adresse per DHCP beziehen (nur Endgeräte) */
  dhcp: boolean;
  /** Erweitert: Router-Subschnittstelle (VLAN-Tag) auf Schnittstelle `phys` */
  vlan?: number;
  phys?: number;
  /** Erweitert: IPv6-Adresse ('' = keine) */
  ip6?: string;
  prefix6?: number;
  /** Erweitert: IPv6 automatisch (SLAAC) */
  slaac?: boolean;
  /** Router: NAT-Seite der Schnittstelle */
  nat?: 'inside' | 'outside';
}

export interface NetRoute {
  net: string;
  prefix: number;
  via: string;
}

export interface NetDhcpPool {
  enabled: boolean;
  start: string;
  end: string;
  prefix: number;
  gateway: string;
  dns: string;
}

export interface NetDnsRecord {
  name: string;
  ip: string;
}

export type NetProto = 'icmp' | 'tcp' | 'udp';

/** Portweiterleitung am Router (Ziel-NAT auf der Außen-Schnittstelle) */
export interface NetForward {
  proto: 'tcp' | 'udp';
  port: number;
  to: string;
  toPort: number;
}

/** Firewall-Regel am Router (erste passende Regel gilt) */
export interface NetFwRule {
  action: 'allow' | 'deny';
  /** Quelle/Ziel als Netz "192.168.10.0/24", Adresse oder "" = alle */
  src: string;
  dst: string;
  proto: 'any' | NetProto;
  /** nur tcp/udp, 0 = alle */
  port: number;
}

/** Bekannte Dienste für die Anzeige */
export const NET_SERVICE_NAMES: Record<number, string> = {
  20: 'FTP-Daten',
  21: 'FTP',
  22: 'SSH',
  23: 'Telnet',
  25: 'SMTP',
  53: 'DNS',
  80: 'HTTP',
  110: 'POP3',
  143: 'IMAP',
  443: 'HTTPS',
  445: 'SMB',
  587: 'SMTP',
  631: 'IPP',
  993: 'IMAPS',
  3306: 'MySQL',
  3389: 'RDP',
  9100: 'Drucken (RAW)',
  25565: 'Minecraft',
};

/** Offene Ports, wenn nichts eingestellt ist */
export function defaultNetServices(type: NetDeviceType): number[] {
  if (type === 'server') return [80, 443];
  if (type === 'printer') return [631, 9100];
  if (type === 'cloud') return [80, 443];
  return [];
}

/** Offene TCP-Ports eines Geräts */
export const netServices = (d: NetDevice) => d.services ?? defaultNetServices(d.type);

export const NET_MAX_FW_RULES = 12;
export const NET_MAX_FORWARDS = 8;

/** Lesende konfigurieren das Gerät selbst: vorausgefüllt (Fehlersuche) oder leer */
export type NetReaderMode = 'edit' | 'blank';

export interface NetDevice {
  id: string;
  type: NetDeviceType;
  x: number;
  y: number;
  label: string;
  ifaces: NetIface[];
  /** Switch: Anzahl Ports */
  ports?: number;
  gateway: string;
  dns: string;
  routes: NetRoute[];
  dhcp?: NetDhcpPool;
  dnsServer?: boolean;
  dnsRecords?: NetDnsRecord[];
  /** Access Point */
  ssid?: string;
  /** Erweitert: Switch-Ports, je Port VLAN-ID (Access) oder 0 = Trunk */
  vlanPorts?: number[];
  /** Erweitert: IPv6-Gateway und statische IPv6-Routen */
  gateway6?: string;
  routes6?: NetRoute[];
  /** Offene TCP-Ports (Dienste); fehlt = Standard je Gerätetyp */
  services?: number[];
  /** Router: Portweiterleitungen */
  forwards?: NetForward[];
  /** Router (erweitert): Firewall-Regeln */
  firewall?: NetFwRule[];
  reader?: NetReaderMode;
}

/**
 * Verbindung zwischen zwei Ports. Port = Index der Schnittstelle (Endgerät,
 * Router), Portnummer (Switch) bzw. 0 = LAN-Anschluss / -1 = WLAN (Access Point).
 */
export interface NetLink {
  id: string;
  a: string;
  ap: number;
  b: string;
  bp: number;
  wifi?: boolean;
}

export const NET_MAX_DEVICES = 60;
export const NET_MAX_LINKS = 120;
export const NET_MAX_ROUTER_IFACES = 8;
export const NET_MAX_ROUTES = 12;
export const NET_MAX_DNS_RECORDS = 12;
export const NET_SWITCH_PORTS = [4, 8, 16, 24];

// ---------- IPv4 ----------

export function parseIp(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  let n = 0;
  for (let i = 1; i <= 4; i++) {
    const p = Number(m[i]);
    if (p > 255 || (m[i].length > 1 && m[i][0] === '0')) return null;
    n = n * 256 + p;
  }
  return n >>> 0;
}

export function ipToString(n: number): string {
  n = n >>> 0;
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

export function prefixToMask(prefix: number): number {
  if (prefix <= 0) return 0;
  if (prefix >= 32) return 0xffffffff;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

export function maskToString(prefix: number): string {
  return ipToString(prefixToMask(prefix));
}

/** Präfixlänge aus "255.255.255.0", "/24" oder "24"; null = ungültig */
export function parseMask(s: unknown): number | null {
  if (typeof s !== 'string') return null;
  const t = s.trim();
  const m = /^\/?\s*(\d{1,2})$/.exec(t);
  if (m) {
    const p = Number(m[1]);
    return p >= 0 && p <= 32 ? p : null;
  }
  const n = parseIp(t);
  if (n === null) return null;
  const inv = ~n >>> 0;
  if ((inv & (inv + 1)) !== 0) return null; // keine zusammenhängenden Einsen
  let p = 0;
  for (let i = 31; i >= 0; i--) {
    if ((n >>> i) & 1) p++;
    else break;
  }
  return p;
}

export const netAddress = (ip: number, prefix: number) => (ip & prefixToMask(prefix)) >>> 0;
export const broadcastAddress = (ip: number, prefix: number) => (netAddress(ip, prefix) | (~prefixToMask(prefix) >>> 0)) >>> 0;
export const sameSubnet = (a: number, b: number, prefix: number) => netAddress(a, prefix) === netAddress(b, prefix);

export function hostCount(prefix: number): number {
  if (prefix >= 32) return 1;
  if (prefix === 31) return 2;
  return Math.pow(2, 32 - prefix) - 2;
}

export interface SubnetInfo {
  ip: string;
  prefix: number;
  mask: string;
  wildcard: string;
  network: string;
  broadcast: string;
  first: string;
  last: string;
  hosts: number;
}

export function subnetInfo(ip: number, prefix: number): SubnetInfo {
  const net = netAddress(ip, prefix);
  const bc = broadcastAddress(ip, prefix);
  const small = prefix >= 31;
  return {
    ip: ipToString(ip),
    prefix,
    mask: maskToString(prefix),
    wildcard: ipToString(~prefixToMask(prefix) >>> 0),
    network: ipToString(net),
    broadcast: ipToString(bc),
    first: ipToString(small ? net : net + 1),
    last: ipToString(small ? bc : bc - 1),
    hosts: hostCount(prefix),
  };
}

/** "192.168.1.10/24" → {ip, prefix} */
export function parseCidr(s: unknown): { ip: number; prefix: number } | null {
  if (typeof s !== 'string') return null;
  const m = /^\s*([\d.]+)\s*\/\s*(\d{1,2})\s*$/.exec(s);
  if (m) {
    const ip = parseIp(m[1]);
    const p = Number(m[2]);
    return ip === null || p > 32 ? null : { ip, prefix: p };
  }
  const m2 = /^\s*([\d.]+)\s+([\d.]+)\s*$/.exec(s);
  if (m2) {
    const ip = parseIp(m2[1]);
    const p = parseMask(m2[2]);
    return ip === null || p === null ? null : { ip, prefix: p };
  }
  return null;
}

/** Spezielle Adressbereiche (für Hinweise) */
export function ipKind(ip: number): 'loopback' | 'apipa' | 'private' | 'multicast' | 'public' | 'zero' {
  const a = ip >>> 24;
  const b = (ip >>> 16) & 255;
  if (ip === 0) return 'zero';
  if (a === 127) return 'loopback';
  if (a === 169 && b === 254) return 'apipa';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';
  if (a >= 224) return 'multicast';
  return 'public';
}

// ---------- IPv6 (erweitert) ----------

const MASK128 = (1n << 128n) - 1n;

export function parseIp6(s: unknown): bigint | null {
  if (typeof s !== 'string') return null;
  let t = s.trim().toLowerCase();
  if (!t || !/^[0-9a-f:]+$/.test(t) || t.length > 39) return null;
  const dbl = t.split('::');
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(':') : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(':') : [];
  if ([...head, ...tail].some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  let groups: string[];
  if (dbl.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    groups = [...head, ...Array(fill).fill('0'), ...tail];
  } else groups = head;
  if (groups.length !== 8) return null;
  let n = 0n;
  for (const g of groups) n = (n << 16n) | BigInt(parseInt(g, 16));
  return n;
}

const groups6 = (n: bigint) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));

/** Kurzform nach RFC 5952 */
export function ip6ToString(n: bigint): string {
  const g = groups6(n);
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen && j - i >= 2) {
      bestStart = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (bestStart < 0) return hex.join(':');
  return `${hex.slice(0, bestStart).join(':')}::${hex.slice(bestStart + bestLen).join(':')}`;
}

/** Ausgeschriebene Form (8 Blöcke à 4 Stellen) */
export const ip6Full = (n: bigint) => groups6(n).map((x) => x.toString(16).padStart(4, '0')).join(':');

export const prefixMask6 = (p: number) => (p <= 0 ? 0n : p >= 128 ? MASK128 : (MASK128 << BigInt(128 - p)) & MASK128);
export const netAddress6 = (ip: bigint, p: number) => ip & prefixMask6(p);

/** Interface-ID per EUI-64 aus der (Pseudo-)MAC */
export function eui64(deviceId: string, iface: number): bigint {
  const b = netMac(deviceId, iface).split('-').map((x) => parseInt(x, 16));
  const bytes = [b[0] ^ 0x02, b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]];
  return bytes.reduce((acc, x) => (acc << 8n) | BigInt(x), 0n);
}

export function parseCidr6(s: unknown): { ip: bigint; prefix: number } | null {
  if (typeof s !== 'string') return null;
  const m = /^\s*([0-9a-fA-F:]+)\s*\/\s*(\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  const ip = parseIp6(m[1]);
  const p = Number(m[2]);
  return ip === null || p > 128 ? null : { ip, prefix: p };
}

/** Pseudo-MAC-Adresse aus der Geräte-ID (stabil, nur zur Anzeige) */
export function netMac(deviceId: string, iface: number): string {
  let h = 2166136261;
  const s = `${deviceId}:${iface}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bytes = [0x02, 0x4c, (h >>> 24) & 255, (h >>> 16) & 255, (h >>> 8) & 255, h & 255];
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('-').toUpperCase();
}

// ---------- Geräte ----------

export const NET_TYPE_PREFIX: Record<NetDeviceType, string> = {
  pc: 'PC',
  laptop: 'Laptop',
  phone: 'Handy',
  server: 'Server',
  printer: 'Drucker',
  cloud: 'Internet',
  switch: 'Switch',
  ap: 'AP',
  router: 'Router',
};

export function netIfaceName(type: NetDeviceType, i: number): string {
  if (type === 'router') return `G0/${i}`;
  if (type === 'phone') return 'wlan0';
  return 'eth0';
}

/** Portname für die Anzeige an der Leitung */
export function netPortName(dev: NetDevice, port: number): string {
  if (dev.type === 'switch') return `P${port + 1}`;
  if (dev.type === 'ap') return port < 0 ? 'WLAN' : 'LAN';
  return dev.ifaces[port]?.name ?? '?';
}

export function netPortCount(dev: NetDevice): number {
  if (dev.type === 'switch') return dev.ports ?? 8;
  if (dev.type === 'ap') return 1;
  return dev.ifaces.length;
}

/** Physischer Anschluss (keine Subschnittstelle) */
export const isPhysIface = (f: NetIface | undefined) => !!f && f.phys === undefined;

export const createNetId = () => Math.random().toString(36).slice(2, 10);

export function newNetDevice(type: NetDeviceType, x: number, y: number, label: string): NetDevice {
  const d: NetDevice = { id: createNetId(), type, x, y, label, ifaces: [], gateway: '', dns: '', routes: [] };
  if (type === 'router') {
    d.ifaces = [0, 1].map((i) => ({ name: netIfaceName(type, i), ip: '', prefix: 24, dhcp: false }));
  } else if (isNetHost(type)) {
    d.ifaces = [{ name: netIfaceName(type, 0), ip: '', prefix: 24, dhcp: type === 'laptop' || type === 'phone' }];
  }
  if (type === 'switch') d.ports = 8;
  if (type === 'ap') d.ssid = 'LT4-WLAN';
  return d;
}

/** Nächster freier Name wie "PC3" */
export function nextNetLabel(devices: NetDevice[], type: NetDeviceType): string {
  const base = NET_TYPE_PREFIX[type];
  const used = new Set(devices.map((d) => d.label));
  for (let i = 1; i < 999; i++) if (!used.has(`${base}${i}`)) return `${base}${i}`;
  return base;
}

// ---------- Normalisierung ----------

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ipStr = (v: unknown) => {
  const s = str(v, 15);
  return parseIp(s) === null ? '' : s;
};
const prefixNum = (v: unknown, def = 24, max = 32) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : def;
};
const ip6Str = (v: unknown) => {
  const s = str(v, 45);
  const n = parseIp6(s);
  return n === null ? '' : ip6ToString(n);
};
const coord = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(0, Math.min(4000, n)) : 0;
};
const parseJson = (raw: unknown) => {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export function normalizeNetDevices(raw: unknown): NetDevice[] {
  const list = parseJson(raw);
  if (!Array.isArray(list)) return [];
  const out: NetDevice[] = [];
  const seen = new Set<string>();
  for (const r of list.slice(0, NET_MAX_DEVICES)) {
    if (!r || typeof r !== 'object') continue;
    const type = NET_DEVICE_TYPES.includes((r as any).type) ? ((r as any).type as NetDeviceType) : null;
    if (!type) continue;
    let id = typeof (r as any).id === 'string' && /^[a-z0-9_-]{1,16}$/i.test((r as any).id) ? (r as any).id : '';
    if (!id || seen.has(id)) id = createNetId();
    seen.add(id);
    const d: NetDevice = {
      id,
      type,
      x: coord((r as any).x),
      y: coord((r as any).y),
      label: str((r as any).label, 24) || NET_TYPE_PREFIX[type],
      ifaces: [],
      gateway: '',
      dns: '',
      routes: [],
    };
    if (!isNetL2(type)) {
      const rawIf = Array.isArray((r as any).ifaces) ? (r as any).ifaces : [];
      const max = type === 'router' ? NET_MAX_ROUTER_IFACES : 1;
      const want = type === 'router' ? Math.max(1, Math.min(max, rawIf.length || 2)) : 1;
      for (let i = 0; i < want; i++) {
        const f = rawIf[i] && typeof rawIf[i] === 'object' ? rawIf[i] : {};
        const nf: NetIface = {
          name: str(f.name, 12) || netIfaceName(type, i),
          ip: ipStr(f.ip),
          prefix: prefixNum(f.prefix),
          dhcp: isNetHost(type) && type !== 'cloud' ? !!f.dhcp : false,
        };
        if (typeof f.ip6 === 'string') nf.ip6 = ip6Str(f.ip6);
        if (f.prefix6 !== undefined) nf.prefix6 = prefixNum(f.prefix6, 64, 128);
        if (f.slaac && isNetHost(type) && type !== 'cloud') nf.slaac = true;
        if (type === 'router' && (f.nat === 'inside' || f.nat === 'outside')) nf.nat = f.nat;
        if (type === 'router') {
          const ph = Math.round(Number(f.phys));
          const vl = Math.round(Number(f.vlan));
          if (f.phys !== undefined && Number.isInteger(ph) && ph >= 0 && ph < i && rawIf[ph] && (rawIf[ph] as any).phys === undefined && vl >= 1 && vl <= 4094) {
            nf.phys = ph;
            nf.vlan = vl;
          }
        }
        d.ifaces.push(nf);
      }
      if (type !== 'router') {
        d.gateway = ipStr((r as any).gateway);
        d.dns = ipStr((r as any).dns);
        const g6 = ip6Str((r as any).gateway6);
        if (g6) d.gateway6 = g6;
      }
      d.routes = normalizeNetRoutes((r as any).routes);
      if (type === 'router') {
        const r6 = normalizeNetRoutes6((r as any).routes6);
        if (r6.length) d.routes6 = r6;
      }
    }
    if (type === 'switch') {
      const p = Number((r as any).ports);
      d.ports = NET_SWITCH_PORTS.includes(p) ? p : 8;
      const vp = (r as any).vlanPorts;
      if (Array.isArray(vp) && vp.some((x) => Number(x) !== 1)) {
        d.vlanPorts = Array.from({ length: d.ports }, (_, i) => {
          const v = Math.round(Number(vp[i] ?? 1));
          return Number.isInteger(v) && v >= 0 && v <= 4094 ? v : 1;
        });
      }
    }
    if (type === 'ap') d.ssid = str((r as any).ssid, 32) || 'LT4-WLAN';
    if (NET_SERVICE_TYPES.includes(type)) {
      const p = (r as any).dhcp;
      if (p && typeof p === 'object') {
        d.dhcp = {
          enabled: !!p.enabled,
          start: ipStr(p.start),
          end: ipStr(p.end),
          prefix: prefixNum(p.prefix),
          gateway: ipStr(p.gateway),
          dns: ipStr(p.dns),
        };
      }
      if (type !== 'router') {
        d.dnsServer = !!(r as any).dnsServer;
        d.dnsRecords = normalizeDnsRecords((r as any).dnsRecords);
      }
    }
    if (isNetHost(type) && Array.isArray((r as any).services)) d.services = normalizeNetPorts((r as any).services);
    if (type === 'router') {
      const fw = normalizeNetForwards((r as any).forwards);
      if (fw.length) d.forwards = fw;
      const rules = normalizeNetFwRules((r as any).firewall);
      if (rules.length) d.firewall = rules;
    }
    const rm = (r as any).reader;
    if (rm === 'edit' || rm === 'blank') if (!isNetL2(type)) d.reader = rm;
    out.push(d);
  }
  return out;
}

const portNum = (v: unknown) => {
  const n = Math.round(Number(v));
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 0;
};

/** Portliste "80, 443" oder Array → sortierte, eindeutige Ports */
export function normalizeNetPorts(raw: unknown): number[] {
  const list = typeof raw === 'string' ? raw.split(/[,;\s]+/) : Array.isArray(raw) ? raw : [];
  return [...new Set(list.map(portNum).filter((n) => n > 0))].sort((a, b) => a - b).slice(0, 16);
}

export function normalizeNetForwards(raw: unknown): NetForward[] {
  if (!Array.isArray(raw)) return [];
  const out: NetForward[] = [];
  for (const r of raw.slice(0, NET_MAX_FORWARDS)) {
    if (!r || typeof r !== 'object') continue;
    const port = portNum((r as any).port);
    out.push({ proto: (r as any).proto === 'udp' ? 'udp' : 'tcp', port, to: ipStr((r as any).to), toPort: portNum((r as any).toPort) || port });
  }
  return out;
}

export function normalizeNetFwRules(raw: unknown): NetFwRule[] {
  if (!Array.isArray(raw)) return [];
  const out: NetFwRule[] = [];
  for (const r of raw.slice(0, NET_MAX_FW_RULES)) {
    if (!r || typeof r !== 'object') continue;
    const proto = ['icmp', 'tcp', 'udp'].includes((r as any).proto) ? (r as any).proto : 'any';
    const net = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 20) : '');
    out.push({
      action: (r as any).action === 'deny' ? 'deny' : 'allow',
      src: net((r as any).src),
      dst: net((r as any).dst),
      proto,
      port: proto === 'tcp' || proto === 'udp' ? portNum((r as any).port) : 0,
    });
  }
  return out;
}

export function normalizeNetRoutes(raw: unknown): NetRoute[] {
  if (!Array.isArray(raw)) return [];
  const out: NetRoute[] = [];
  for (const r of raw.slice(0, NET_MAX_ROUTES)) {
    if (!r || typeof r !== 'object') continue;
    // unvollständige Einträge bleiben (werden gerade bearbeitet), zählen aber nicht
    out.push({ net: ipStr((r as any).net), prefix: prefixNum((r as any).prefix, 0), via: ipStr((r as any).via) });
  }
  return out;
}

export function normalizeNetRoutes6(raw: unknown): NetRoute[] {
  if (!Array.isArray(raw)) return [];
  const out: NetRoute[] = [];
  for (const r of raw.slice(0, NET_MAX_ROUTES)) {
    if (!r || typeof r !== 'object') continue;
    out.push({ net: ip6Str((r as any).net), prefix: prefixNum((r as any).prefix, 0, 128), via: ip6Str((r as any).via) });
  }
  return out;
}

export function normalizeDnsRecords(raw: unknown): NetDnsRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: NetDnsRecord[] = [];
  for (const r of raw.slice(0, NET_MAX_DNS_RECORDS)) {
    if (!r || typeof r !== 'object') continue;
    const name = str((r as any).name, 40).toLowerCase().replace(/\.$/, '');
    const ip = ipStr((r as any).ip) || ip6Str((r as any).ip);
    if (!/^[a-z0-9.-]*$/.test(name)) continue;
    out.push({ name, ip });
  }
  return out;
}

export function normalizeNetLinks(raw: unknown, devices: NetDevice[]): NetLink[] {
  const list = parseJson(raw);
  if (!Array.isArray(list)) return [];
  const byId = new Map(devices.map((d) => [d.id, d]));
  const used = new Set<string>();
  const out: NetLink[] = [];
  for (const r of list.slice(0, NET_MAX_LINKS)) {
    if (!r || typeof r !== 'object') continue;
    const a = byId.get((r as any).a);
    const b = byId.get((r as any).b);
    if (!a || !b || a.id === b.id) continue;
    const ap = Math.round(Number((r as any).ap));
    const bp = Math.round(Number((r as any).bp));
    if (!validPort(a, ap) || !validPort(b, bp)) continue;
    const wifi = ap === -1 || bp === -1;
    if (wifi && !((a.type === 'ap' && ap === -1 && NET_WIFI_TYPES.includes(b.type)) || (b.type === 'ap' && bp === -1 && NET_WIFI_TYPES.includes(a.type)))) continue;
    const ka = `${a.id}:${ap}`;
    const kb = `${b.id}:${bp}`;
    if ((ap >= 0 && used.has(ka)) || (bp >= 0 && used.has(kb))) continue;
    if (ap >= 0) used.add(ka);
    if (bp >= 0) used.add(kb);
    let id = typeof (r as any).id === 'string' && /^[a-z0-9_-]{1,16}$/i.test((r as any).id) ? (r as any).id : createNetId();
    if (out.some((l) => l.id === id)) id = createNetId();
    out.push({ id, a: a.id, ap, b: b.id, bp, ...(wifi ? { wifi: true } : {}) });
  }
  return out;
}

function validPort(d: NetDevice, p: number): boolean {
  if (!Number.isInteger(p)) return false;
  if (d.type === 'ap') return p === 0 || p === -1;
  if (d.type === 'switch') return p >= 0 && p < netPortCount(d);
  return p >= 0 && p < d.ifaces.length && isPhysIface(d.ifaces[p]);
}

/** Freier Port für eine neue Verbindung (oder null) */
export function freeNetPort(dev: NetDevice, links: NetLink[], other?: NetDevice): number | null {
  if (dev.type === 'ap' && other && NET_WIFI_TYPES.includes(other.type)) return -1;
  const used = new Set(links.flatMap((l) => [l.a === dev.id ? l.ap : null, l.b === dev.id ? l.bp : null]).filter((x) => x !== null));
  const n = netPortCount(dev);
  for (let i = 0; i < n; i++) if (!used.has(i) && (isNetL2(dev.type) || isPhysIface(dev.ifaces[i]))) return i;
  return null;
}

export function netLabels(devices: NetDevice[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of devices) out[d.id] = d.label;
  return out;
}

export function networkToPlainText(attrs: { title?: string; devices?: unknown; links?: unknown }): string {
  const devices = normalizeNetDevices(attrs?.devices);
  const links = normalizeNetLinks(attrs?.links, devices);
  const head = attrs?.title ? `${attrs.title}: ` : 'Netzwerk: ';
  const parts = devices
    .slice(0, 12)
    .map((d) => {
      const ips = d.ifaces.filter((f) => f.ip).map((f) => `${f.ip}/${f.prefix}`);
      return ips.length ? `${d.label} (${ips.join(', ')})` : d.label;
    })
    .join(', ');
  return `${head}${devices.length} Geräte, ${links.length} Verbindungen${parts ? ` – ${parts}` : ''}`;
}
