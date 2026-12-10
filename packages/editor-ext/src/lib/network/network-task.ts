// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Aufgaben und Bewertung (Browser, App und Server).
 *
 * - "subnet": Netz-/Broadcastadresse, Maske, Hostanzahl … zu einer Adresse
 *   (fest als CIDR oder von einem Gerät, auch per DHCP vergeben)
 * - "reach":  Lesende konfigurieren markierte Geräte so, dass ein Ping
 *   klappt (bewertet wird die Erreichbarkeit, nicht die genaue Adresse)
 * - "predict": Lesende sagen voraus, ob ein Ping klappt (ja/nein)
 *
 * Eigene Konfiguration der Lesenden steckt kompakt in den Antworten
 * (Schlüssel c./r./h./n.<Geräte-ID>, je höchstens 200 Zeichen).
 */
import { decodeSciAnswers } from '../science/science-common';
import {
  type NetDevice,
  type NetLink,
  ip6Full,
  ip6ToString,
  netAddress6,
  parseCidr6,
  parseIp6,
  NET_MAX_DNS_RECORDS,
  NET_MAX_ROUTES,
  ipToString,
  maskToString,
  normalizeNetDevices,
  normalizeNetLinks,
  parseCidr,
  parseIp,
  parseMask,
  subnetInfo,
} from './network-model';
import { type ResolvedNetwork, ping, pingDevice, resolveNetwork } from './network-sim';

export type NetSubnetField =
  | 'network'
  | 'broadcast'
  | 'mask'
  | 'prefix'
  | 'wildcard'
  | 'hosts'
  | 'first'
  | 'last'
  | 'ip'
  | 'gateway'
  | 'dns'
  | 'v6short'
  | 'v6full'
  | 'v6net';

export const NET_SUBNET_FIELDS: NetSubnetField[] = ['network', 'broadcast', 'mask', 'prefix', 'wildcard', 'hosts', 'first', 'last', 'ip', 'gateway', 'dns', 'v6short', 'v6full', 'v6net'];
/** Felder für IPv6-Adressen (nur erweitert) */
export const NET_V6_FIELDS: NetSubnetField[] = ['v6short', 'v6full', 'v6net'];
/** Felder, die nur mit Gerät sinnvoll sind */
export const NET_DEVICE_ONLY_FIELDS: NetSubnetField[] = ['ip', 'gateway', 'dns'];

export const NET_FIELD_NAME: Record<NetSubnetField, string> = {
  network: 'Netzadresse',
  broadcast: 'Broadcastadresse',
  mask: 'Subnetzmaske',
  prefix: 'Präfixlänge (CIDR)',
  wildcard: 'Wildcard-Maske',
  hosts: 'Anzahl nutzbarer Hosts',
  first: 'Erste Host-Adresse',
  last: 'Letzte Host-Adresse',
  ip: 'IP-Adresse',
  gateway: 'Standardgateway',
  dns: 'DNS-Server',
  v6short: 'IPv6-Adresse gekürzt',
  v6full: 'IPv6-Adresse ausgeschrieben',
  v6net: 'IPv6-Präfix (Netz)',
};

export interface NetQuestion {
  id: string;
  kind: 'subnet' | 'reach' | 'predict';
  field?: NetSubnetField;
  /** subnet: feste Adresse "192.168.10.77/26" */
  cidr?: string;
  /** subnet: Gerät statt fester Adresse; reach/predict: Absender */
  el?: string;
  iface?: number;
  /** reach/predict: Geräte-ID, IP-Adresse oder DNS-Name */
  target?: string;
  text?: string;
}

export const NET_MAX_QUESTIONS = 30;

export function normalizeNetQuestions(raw: unknown): NetQuestion[] {
  let list = raw;
  if (typeof list === 'string') {
    try {
      list = JSON.parse(list);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: NetQuestion[] = [];
  const seen = new Set<string>();
  for (const q of list.slice(0, NET_MAX_QUESTIONS)) {
    if (!q || typeof q !== 'object') continue;
    const kind = ['subnet', 'reach', 'predict'].includes((q as any).kind) ? (q as any).kind : null;
    if (!kind) continue;
    let id = typeof (q as any).id === 'string' && /^[a-z0-9]{1,12}$/i.test((q as any).id) ? (q as any).id : '';
    if (!id || seen.has(id)) id = 'q' + Math.random().toString(36).slice(2, 8);
    seen.add(id);
    const item: NetQuestion = { id, kind };
    if (typeof (q as any).el === 'string' && (q as any).el) item.el = (q as any).el.slice(0, 16);
    if (kind === 'subnet') {
      item.field = NET_SUBNET_FIELDS.includes((q as any).field) ? (q as any).field : 'network';
      if (typeof (q as any).cidr === 'string' && (q as any).cidr.trim()) item.cidr = (q as any).cidr.trim().slice(0, 60);
      const i = Math.round(Number((q as any).iface));
      if (item.el && Number.isFinite(i) && i > 0 && i < 8) item.iface = i;
    } else {
      item.target = typeof (q as any).target === 'string' ? (q as any).target.trim().slice(0, 60) : '';
    }
    if (typeof (q as any).text === 'string' && (q as any).text.trim()) item.text = (q as any).text.trim().slice(0, 300);
    out.push(item);
  }
  return out;
}

// ---------- Eigene Konfiguration der Lesenden ----------

const ipOrEmpty = (s: string | undefined) => (s && parseIp(s) !== null ? s : '');

/** Gerät so, wie Lesende es anfangs sehen (leer bei "blank") */
export function blankNetDevice(d: NetDevice): NetDevice {
  return {
    ...d,
    ifaces: d.ifaces.map((f) => ({ ...f, ip: '', prefix: 24, dhcp: false, ...(f.ip6 || f.slaac ? { ip6: '', prefix6: 64, slaac: false } : {}) })),
    gateway: '',
    dns: '',
    routes: [],
    ...(d.gateway6 ? { gateway6: '' } : {}),
    ...(d.routes6 ? { routes6: [] } : {}),
    ...(d.dhcp ? { dhcp: { enabled: false, start: '', end: '', prefix: 24, gateway: '', dns: '' } } : {}),
    ...(d.dnsRecords ? { dnsRecords: [], dnsServer: false } : {}),
  };
}

/** Konfiguration eines Geräts in Antwort-Schlüssel kodieren */
export function encodeNetDeviceConfig(d: NetDevice): Record<string, string> {
  const out: Record<string, string> = {};
  out[`c.${d.id}`] =
    d.ifaces
      .map((f) => {
        const v4 = f.dhcp ? 'd' : f.ip ? `${f.ip}/${f.prefix}` : '-';
        const v6 = f.slaac ? ',a' : f.ip6 ? `,${f.ip6}/${f.prefix6 ?? 64}` : '';
        return v4 + v6;
      })
      .join(';') + `|${d.gateway}|${d.dns}${d.gateway6 ? `|${d.gateway6}` : ''}`;
  if (d.type === 'router') out[`r.${d.id}`] = d.routes.map((r) => `${r.net}/${r.prefix}>${r.via}`).join(';') || '-';
  if (d.type === 'router' && d.routes6?.length) out[`s.${d.id}`] = d.routes6.map((r) => `${r.net}/${r.prefix}>${r.via}`).join(';');
  if (d.dhcp) {
    const p = d.dhcp;
    out[`h.${d.id}`] = [p.enabled ? 1 : 0, p.start, p.end, p.prefix, p.gateway, p.dns].join('|');
  }
  if (d.dnsRecords) {
    let s = (d.dnsServer ? '1' : '0') + '|';
    const parts: string[] = [];
    for (const r of d.dnsRecords) {
      const next = `${r.name}=${r.ip}`;
      if (s.length + parts.join(';').length + next.length + 1 > 200) break;
      parts.push(next);
    }
    out[`n.${d.id}`] = s + parts.join(';');
  }
  return out;
}

/** Eigene Konfiguration auf ein Gerät anwenden */
export function decodeNetDeviceConfig(base: NetDevice, values: Record<string, string>): NetDevice {
  const blank = base.reader === 'blank';
  let d: NetDevice = blank ? blankNetDevice(base) : { ...base, ifaces: base.ifaces.map((f) => ({ ...f })) };
  const c = values[`c.${base.id}`];
  if (c) {
    const [ifs = '', gw = '', dns = '', gw6 = ''] = c.split('|');
    const parts = ifs.split(';');
    const host = base.type !== 'router' && base.type !== 'cloud';
    d = {
      ...d,
      ifaces: d.ifaces.map((f, i) => {
        const [p4 = '', p6 = ''] = (parts[i] ?? '').trim().split(',');
        let nf = { ...f, dhcp: false, ip: '' };
        if (p4 === 'd' && host) nf = { ...nf, dhcp: true };
        else {
          const cidr = parseCidr(p4);
          if (cidr) nf = { ...nf, ip: ipToString(cidr.ip), prefix: cidr.prefix };
        }
        if (p6 === 'a' && host) return { ...nf, slaac: true, ip6: '' };
        const c6 = parseCidr6(p6);
        if (c6) return { ...nf, slaac: false, ip6: ip6ToString(c6.ip), prefix6: c6.prefix };
        return f.ip6 !== undefined || f.slaac ? { ...nf, slaac: false, ip6: '' } : nf;
      }),
      gateway: base.type === 'router' ? '' : ipOrEmpty(gw),
      dns: base.type === 'router' ? '' : ipOrEmpty(dns),
    };
    if (base.type !== 'router') {
      const g6 = parseIp6(gw6);
      if (g6 !== null) d.gateway6 = ip6ToString(g6);
      else if (d.gateway6) d.gateway6 = '';
    }
  }
  const r = values[`r.${base.id}`];
  if (r && base.type === 'router') {
    d.routes = r === '-' ? [] : r
      .split(';')
      .slice(0, NET_MAX_ROUTES)
      .map((x) => {
        const m = /^([\d.]+)\/(\d{1,2})>([\d.]+)$/.exec(x.trim());
        if (!m || parseIp(m[1]) === null || parseIp(m[3]) === null || Number(m[2]) > 32) return null;
        return { net: m[1], prefix: Number(m[2]), via: m[3] };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
  }
  const r6 = values[`s.${base.id}`];
  if (r6 !== undefined && base.type === 'router') {
    d.routes6 = r6
      .split(';')
      .slice(0, NET_MAX_ROUTES)
      .map((x) => {
        const i = x.lastIndexOf('>');
        const c6 = parseCidr6(x.slice(0, i));
        const via = parseIp6(x.slice(i + 1));
        return i > 0 && c6 && via !== null ? { net: ip6ToString(c6.ip), prefix: c6.prefix, via: ip6ToString(via) } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
  }
  const h = values[`h.${base.id}`];
  if (h && base.dhcp) {
    const [en, start, end, prefix, gw, dns] = h.split('|');
    const p = Number(prefix);
    d.dhcp = {
      enabled: en === '1',
      start: ipOrEmpty(start),
      end: ipOrEmpty(end),
      prefix: Number.isInteger(p) && p >= 0 && p <= 32 ? p : 24,
      gateway: ipOrEmpty(gw),
      dns: ipOrEmpty(dns),
    };
  }
  const n = values[`n.${base.id}`];
  if (n && base.dnsRecords) {
    const i = n.indexOf('|');
    const flag = i >= 0 ? n.slice(0, i) : n;
    const rest = i >= 0 ? n.slice(i + 1) : '';
    d.dnsServer = flag === '1';
    d.dnsRecords = rest
      .split(';')
      .slice(0, NET_MAX_DNS_RECORDS)
      .map((x) => {
        const [name, ip] = x.split('=');
        const nm = (name ?? '').trim().toLowerCase();
        return nm && /^[a-z0-9.-]+$/.test(nm) && (parseIp(ip ?? '') !== null || parseIp6(ip ?? '') !== null) ? { name: nm, ip: ip.trim() } : null;
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
  }
  return d;
}

/** Geräte mit den Eingaben der Lesenden (nur freigegebene Geräte) */
export function applyNetReaderConfig(devices: NetDevice[], values: Record<string, string>): NetDevice[] {
  return devices.map((d) => (d.reader ? decodeNetDeviceConfig(d, values) : d));
}

export const hasNetReaderConfig = (values: Record<string, string>) =>
  Object.keys(values).some((k) => /^[crshn]\./.test(k));

// ---------- Aufgaben ----------

export interface NetTaskAttrsLike {
  devices?: unknown;
  links?: unknown;
  questions?: unknown;
  taskMode?: boolean;
  advanced?: boolean;
}

export interface NetTaskItem {
  key: string;
  questionId: string;
  kind: NetQuestion['kind'];
  /** subnet: Lösung als Text; predict: '1'/'0'; reach: '1'; null = nicht berechenbar */
  expected: string | null;
  error?: string;
}

function subnetSource(net: ResolvedNetwork, q: NetQuestion): { ip: number; prefix: number; gateway: number | null; dns: number | null } | { error: string } {
  if (q.field && NET_V6_FIELDS.includes(q.field)) return { error: 'IPv6' };
  if (q.el) {
    const e = net.devices.get(q.el);
    if (!e) return { error: 'Gerät fehlt' };
    const f = e.ifaces[q.iface ?? 0] ?? e.ifaces[0];
    if (!f || f.ip === null) return { error: `${e.dev.label} hat keine IP-Adresse` };
    return { ip: f.ip, prefix: f.prefix, gateway: e.gateway, dns: e.dns };
  }
  const c = parseCidr(q.cidr ?? '');
  if (!c) return { error: 'Adresse fehlt' };
  return { ip: c.ip, prefix: c.prefix, gateway: null, dns: null };
}

function subnetExpected6(net: ResolvedNetwork, q: NetQuestion): { value: string | null; error?: string } {
  let ip: bigint | null = null;
  let prefix = 64;
  if (q.el) {
    const e = net.devices.get(q.el);
    const f = e?.ifaces[q.iface ?? 0] ?? e?.ifaces[0];
    if (!e || !f || f.ip6 === null) return { value: null, error: 'Keine IPv6-Adresse' };
    ip = f.ip6;
    prefix = f.prefix6;
  } else {
    const c = parseCidr6(q.cidr ?? '') ?? (parseIp6(q.cidr ?? '') !== null ? { ip: parseIp6(q.cidr ?? '')!, prefix: 64 } : null);
    if (!c) return { value: null, error: 'Adresse fehlt' };
    ip = c.ip;
    prefix = c.prefix;
  }
  if (q.field === 'v6full') return { value: ip6Full(ip) };
  if (q.field === 'v6net') return { value: `${ip6ToString(netAddress6(ip, prefix))}/${prefix}` };
  return { value: ip6ToString(ip) };
}

export function subnetExpected(net: ResolvedNetwork, q: NetQuestion): { value: string | null; error?: string } {
  if (q.field && NET_V6_FIELDS.includes(q.field)) return subnetExpected6(net, q);
  const src = subnetSource(net, q);
  if ('error' in src) return { value: null, error: src.error };
  const info = subnetInfo(src.ip, src.prefix);
  switch (q.field ?? 'network') {
    case 'network':
      return { value: info.network };
    case 'broadcast':
      return { value: info.broadcast };
    case 'mask':
      return { value: info.mask };
    case 'prefix':
      return { value: `/${info.prefix}` };
    case 'wildcard':
      return { value: info.wildcard };
    case 'hosts':
      return { value: String(info.hosts) };
    case 'first':
      return { value: info.first };
    case 'last':
      return { value: info.last };
    case 'ip':
      return { value: info.ip };
    case 'gateway':
      return src.gateway === null ? { value: null, error: 'Kein Gateway' } : { value: ipToString(src.gateway) };
    case 'dns':
      return src.dns === null ? { value: null, error: 'Kein DNS-Server' } : { value: ipToString(src.dns) };
  }
  return { value: null };
}

/** Ping für eine reach-/predict-Aufgabe */
export function netQuestionPing(net: ResolvedNetwork, devices: NetDevice[], q: NetQuestion) {
  if (!q.el || !net.devices.has(q.el)) return { ok: false, error: 'Absender fehlt', reason: 'Absender fehlt' };
  const t = q.target ?? '';
  if (devices.some((d) => d.id === t)) return pingDevice(net, q.el, t);
  if (!t) return { ok: false, error: 'Ziel fehlt', reason: 'Ziel fehlt' };
  return ping(net, q.el, t);
}

/** Bewertbare Einträge mit Lösungen (Grundlage: Konfiguration der Lehrkraft) */
export function networkTaskItems(attrs: NetTaskAttrsLike): NetTaskItem[] {
  if (!attrs?.taskMode) return [];
  const questions = normalizeNetQuestions(attrs.questions);
  if (!questions.length) return [];
  const devices = normalizeNetDevices(attrs.devices);
  const links = normalizeNetLinks(attrs.links, devices);
  const net = resolveNetwork(devices, links, { advanced: !!attrs.advanced });
  return questions.map((q) => {
    if (q.kind === 'subnet') {
      const r = subnetExpected(net, q);
      return { key: q.id, questionId: q.id, kind: q.kind, expected: r.value, error: r.error };
    }
    if (!q.el || !devices.some((d) => d.id === q.el)) return { key: q.id, questionId: q.id, kind: q.kind, expected: null, error: 'Absender fehlt' };
    if (!q.target) return { key: q.id, questionId: q.id, kind: q.kind, expected: null, error: 'Ziel fehlt' };
    if (q.kind === 'reach') return { key: q.id, questionId: q.id, kind: q.kind, expected: '1' };
    return { key: q.id, questionId: q.id, kind: q.kind, expected: netQuestionPing(net, devices, q).ok ? '1' : '0' };
  });
}

const normInt = (s: string) => {
  const t = s.replace(/\s+/g, '');
  if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  return /^\d+$/.test(t) ? Number(t) : null;
};

export function parseYesNo(s: string): '1' | '0' | null {
  const t = s.trim().toLowerCase();
  if (['1', 'ja', 'j', 'yes', 'y', 'true', 'wahr'].includes(t)) return '1';
  if (['0', 'nein', 'n', 'no', 'false', 'falsch'].includes(t)) return '0';
  return null;
}

/** Antwort für subnet/predict prüfen (reach prüft scoreNetwork per Simulation) */
export function checkNetAnswer(
  item: NetTaskItem,
  field: NetSubnetField | undefined,
  text: string,
): { empty: boolean; ok: boolean; error: string | null } {
  const raw = String(text ?? '').trim();
  if (!raw) return { empty: true, ok: false, error: null };
  if (item.expected === null) return { empty: false, ok: false, error: null };
  if (item.kind === 'predict') {
    const v = parseYesNo(raw);
    return v === null ? { empty: false, ok: false, error: 'Ja oder Nein' } : { empty: false, ok: v === item.expected, error: null };
  }
  if (item.kind !== 'subnet') return { empty: false, ok: false, error: null };
  if (field === 'hosts') {
    const n = normInt(raw);
    return n === null ? { empty: false, ok: false, error: 'Ganze Zahl eingeben' } : { empty: false, ok: String(n) === item.expected, error: null };
  }
  if (field === 'v6full') {
    const ok = raw.toLowerCase().replace(/\s/g, '') === item.expected;
    return { empty: false, ok, error: parseIp6(raw) === null ? 'IPv6-Adresse' : null };
  }
  if (field === 'v6short') {
    const n = parseIp6(raw);
    // gekürzt heißt: genau die kürzeste Schreibweise
    return n === null ? { empty: false, ok: false, error: 'IPv6-Adresse' } : { empty: false, ok: raw.toLowerCase() === item.expected, error: null };
  }
  if (field === 'v6net') {
    const c = parseCidr6(raw);
    const e = parseCidr6(item.expected);
    return !c || !e ? { empty: false, ok: false, error: 'z. B. 2001:db8:1::/64' } : { empty: false, ok: c.ip === e.ip && c.prefix === e.prefix, error: null };
  }
  if (field === 'mask' || field === 'prefix') {
    const p = parseMask(raw);
    const e = parseMask(item.expected);
    return p === null ? { empty: false, ok: false, error: 'z. B. 255.255.255.0 oder /24' } : { empty: false, ok: p === e, error: null };
  }
  const ip = parseIp(raw);
  return ip === null
    ? { empty: false, ok: false, error: 'IPv4-Adresse wie 192.168.1.0' }
    : { empty: false, ok: ipToString(ip) === item.expected, error: null };
}

/** Ergebnis aller Aufgaben mit den Antworten (inkl. eigener Konfiguration) */
export function evaluateNetwork(attrs: NetTaskAttrsLike, values: Record<string, string>) {
  const items = networkTaskItems(attrs).filter((i) => i.expected !== null);
  const questions = normalizeNetQuestions(attrs.questions);
  const reachItems = items.filter((i) => i.kind === 'reach');
  let reach: Record<string, { ok: boolean; reason?: string }> = {};
  if (reachItems.length) {
    const base = normalizeNetDevices(attrs.devices);
    const devices = applyNetReaderConfig(base, values);
    const net = resolveNetwork(devices, normalizeNetLinks(attrs.links, base), { advanced: !!attrs.advanced });
    for (const it of reachItems) {
      const q = questions.find((x) => x.id === it.questionId)!;
      const r = netQuestionPing(net, devices, q);
      reach[it.key] = { ok: r.ok, reason: r.reason };
    }
  }
  const configured = hasNetReaderConfig(values);
  const results = items.map((it) => {
    if (it.kind === 'reach') return { item: it, empty: !configured, ok: !!reach[it.key]?.ok, reason: reach[it.key]?.reason, error: null as string | null };
    const q = questions.find((x) => x.id === it.questionId);
    const c = checkNetAnswer(it, q?.field, values[it.key] ?? '');
    return { item: it, ...c, reason: undefined as string | undefined };
  });
  return results;
}

export function scoreNetwork(
  attrs: NetTaskAttrsLike,
  answers: unknown,
): { correct: number; total: number; filled: number; results: boolean[] } {
  const res = evaluateNetwork(attrs, decodeSciAnswers(answers));
  return {
    correct: res.filter((r) => r.ok).length,
    total: res.length,
    filled: res.filter((r) => !r.empty).length,
    results: res.map((r) => r.ok),
  };
}

export function networkTotal(attrs: NetTaskAttrsLike): number {
  return networkTaskItems(attrs).filter((i) => i.expected !== null).length;
}

/** Beschreibung einer Aufgabe in einem Satz */
export function describeNetQuestion(q: NetQuestion, devices: NetDevice[]): string {
  const label = (id?: string) => devices.find((d) => d.id === id)?.label ?? id ?? '?';
  if (q.kind === 'subnet') {
    const what = NET_FIELD_NAME[q.field ?? 'network'];
    if (q.el) {
      const d = devices.find((x) => x.id === q.el);
      const f = d?.ifaces[q.iface ?? 0];
      return `${what} von ${label(q.el)}${d && d.ifaces.length > 1 && f ? ` (${f.name})` : ''}`;
    }
    return `${what} zu ${q.cidr ?? '?'}`;
  }
  const target = devices.some((d) => d.id === q.target) ? label(q.target) : q.target || '?';
  if (q.kind === 'reach') return `${label(q.el)} soll ${target} erreichen (Ping).`;
  return `Klappt ein Ping von ${label(q.el)} zu ${target}?`;
}

export { maskToString };
export type { NetLink };
