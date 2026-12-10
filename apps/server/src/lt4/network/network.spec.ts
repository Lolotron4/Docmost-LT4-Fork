// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Tests für den Netzwerk-Simulator: Subnetting, DHCP/APIPA, Routing, Ping
// mit Rückweg, DNS, VLANs, IPv6, Aufgaben-Bewertung und Prüfungsmodus.
import {
  applyNetReaderConfig,
  encodeNetDeviceConfig,
  encodeSciAnswers,
  ip6Full,
  ip6ToString,
  networkExample,
  networkTaskItems,
  normalizeNetDevices,
  normalizeNetLinks,
  parseIp6,
  parseMask,
  ping,
  resolveNetwork,
  scoreScienceBlock,
  subnetInfo,
  parseIp,
  traceroute,
  type NetDevice,
} from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from '../../collaboration/collaboration.util';
import { sanitizeExamContent } from '../exam/exam-sanitize';

function load(name: string, patch?: (d: NetDevice[]) => NetDevice[]) {
  const ex = networkExample(name);
  let devices = normalizeNetDevices(ex.devices);
  if (patch) devices = patch(devices);
  const links = normalizeNetLinks(ex.links, devices);
  return { devices, links, net: resolveNetwork(devices, links, { advanced: !!ex.advanced }) };
}
const setDev = (id: string, p: Partial<NetDevice>) => (l: NetDevice[]) => l.map((d) => (d.id === id ? { ...d, ...p } : d));

describe('LT4 Netzwerk-Simulator – Adressen', () => {
  it('Subnetting /26', () => {
    const s = subnetInfo(parseIp('192.168.10.77')!, 26);
    expect(s).toMatchObject({ network: '192.168.10.64', broadcast: '192.168.10.127', first: '192.168.10.65', last: '192.168.10.126', hosts: 62, mask: '255.255.255.192', wildcard: '0.0.0.63' });
  });
  it('Masken in beiden Schreibweisen, ungültige Maske abgelehnt', () => {
    expect(parseMask('255.255.240.0')).toBe(20);
    expect(parseMask('/27')).toBe(27);
    expect(parseMask('255.0.255.0')).toBeNull();
  });
  it('IPv6 kürzen und ausschreiben', () => {
    const n = parseIp6('2001:0db8:0000:0000:0000:ff00:0042:8329')!;
    expect(ip6ToString(n)).toBe('2001:db8::ff00:42:8329');
    expect(ip6Full(parseIp6('fe80::1')!)).toBe('fe80:0000:0000:0000:0000:0000:0000:0001');
    expect(parseIp6('1::2::3')).toBeNull();
  });
});

describe('LT4 Netzwerk-Simulator – Weiterleitung', () => {
  it('LAN: Ping im selben Netz klappt, Weg über den Switch', () => {
    const { net } = load('lan');
    const r = ping(net, 'pc1', '192.168.10.2');
    expect(r.ok).toBe(true);
    expect(r.forward!.trail).toEqual(['pc1', 'sw1', 'srv']);
  });
  it('Falsches Subnetz ohne Gateway scheitert mit Erklärung', () => {
    const { net } = load('lan', setDev('pc1', { ifaces: [{ name: 'eth0', ip: '192.168.11.11', prefix: 24, dhcp: false }] }));
    const r = ping(net, 'pc1', '192.168.10.2');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/kein Standardgateway/);
  });
  it('Router: fehlendes Gateway beim Ziel → Antwort kommt nicht zurück', () => {
    const { net } = load('routed', setDev('srv', { gateway: '' }));
    const r = ping(net, 'pc1', '192.168.20.10');
    expect(r.ok).toBe(false);
    expect(r.forward!.ok).toBe(true);
    expect(r.reason).toMatch(/Antwort nicht zurück/);
  });
  it('Traceroute zeigt den Router', () => {
    const { net } = load('routed');
    const tr = traceroute(net, 'pc1', BigInt(parseIp('192.168.20.10')!));
    expect(tr.reached).toBe(true);
    expect(tr.hops.map((h) => h.dev)).toEqual(['r1', 'srv']);
  });
  it('Heimnetz: DHCP, WLAN, statische Route beim Provider und DNS', () => {
    const { net } = load('home');
    expect(net.devices.get('ph')!.ifaces[0].source).toBe('dhcp');
    const r = ping(net, 'ph', 'www.lt4-schule.de');
    expect(r.ok).toBe(true);
    expect(r.dnsLog!.join(' ')).toMatch(/8\.8\.8\.80/);
    expect(ping(net, 'pc1', 'gibtsnicht.de').reason).toMatch(/NXDOMAIN/);
  });
  it('Ohne DHCP-Server: APIPA-Adresse', () => {
    const { net } = load('home', setDev('r1', { dhcp: { enabled: false, start: '', end: '', prefix: 24, gateway: '', dns: '' } }));
    const f = net.devices.get('pc1')!.ifaces[0];
    expect(f.source).toBe('apipa');
    expect(ping(net, 'pc1', '8.8.8.8').ok).toBe(false);
  });
  it('Doppelte IP wird gemeldet', () => {
    const { net } = load('lan', setDev('pc2', { ifaces: [{ name: 'eth0', ip: '192.168.10.11', prefix: 24, dhcp: false }] }));
    expect(net.warnings.some((w) => /doppelt/.test(w.text))).toBe(true);
  });
});

describe('LT4 Netzwerk-Simulator – erweitert', () => {
  it('VLANs trennen, Router-on-a-Stick verbindet', () => {
    const { net } = load('vlan');
    expect(ping(net, 'pc1', '10.0.20.11').ok).toBe(true);
    expect(ping(net, 'pc1', '10.0.10.12').ok).toBe(true);
    // Ohne Trunk zum Router kein Weg zwischen den VLANs
    const noTrunk = load('vlan', setDev('sw1', { vlanPorts: [10, 20, 10, 1, 1, 1, 1, 10] }));
    expect(ping(noTrunk.net, 'pc1', '10.0.20.11').ok).toBe(false);
  });
  it('VLANs zählen nur im erweiterten Modus', () => {
    const ex = networkExample('vlan');
    const devices = normalizeNetDevices(ex.devices);
    const net = resolveNetwork(devices, normalizeNetLinks(ex.links, devices), { advanced: false });
    // ohne VLANs ein Netz, Subschnittstellen gibt es nicht → kein Gateway erreichbar
    expect(ping(net, 'pc1', '10.0.10.12').ok).toBe(true);
    expect(ping(net, 'pc1', '10.0.20.11').ok).toBe(false);
  });
  it('IPv6 mit SLAAC über den Router', () => {
    const { net } = load('ipv6');
    const f = net.devices.get('pc1')!.ifaces[0];
    expect(f.source6).toBe('slaac');
    expect(ip6ToString(f.ip6!).startsWith('2001:db8:1:')).toBe(true);
    expect(ping(net, 'pc1', '2001:db8:2::10').ok).toBe(true);
  });
});

describe('LT4 Netzwerk-Simulator – Aufgaben', () => {
  const base = () => {
    const ex = networkExample('routed');
    const devices = normalizeNetDevices(ex.devices).map((d) => (d.id === 'pc1' ? { ...d, reader: 'blank' as const } : d));
    return {
      networkId: 'n1',
      taskMode: true,
      devices,
      links: ex.links,
      questions: [
        { id: 'a', kind: 'reach', el: 'pc1', target: 'srv' },
        { id: 'b', kind: 'subnet', cidr: '172.16.5.130/25', field: 'network' },
        { id: 'c', kind: 'predict', el: 'pc2', target: 'prn' },
        { id: 'd', kind: 'subnet', el: 'srv', field: 'gateway' },
      ],
    };
  };
  it('Lösungen und leere Abgabe', () => {
    const attrs = base();
    expect(networkTaskItems(attrs).map((i) => i.expected)).toEqual(['1', '172.16.5.128', '1', '192.168.20.1']);
    expect(scoreScienceBlock('network', attrs, [])).toMatchObject({ correct: 0, total: 4, filled: 0 });
  });
  it('Eigene Konfiguration der Lesenden wird simuliert', () => {
    const attrs = base();
    const pc1 = attrs.devices.find((d) => d.id === 'pc1')!;
    // falsches Gateway → nicht erreichbar
    const bad = encodeNetDeviceConfig({ ...pc1, ifaces: [{ name: 'eth0', ip: '192.168.10.50', prefix: 24, dhcp: false }], gateway: '192.168.10.254' });
    expect(scoreScienceBlock('network', attrs, encodeSciAnswers({ ...bad, b: '172.16.5.128', c: 'ja', d: '192.168.20.1' }))).toMatchObject({ correct: 3, total: 4 });
    const good = encodeNetDeviceConfig({ ...pc1, ifaces: [{ name: 'eth0', ip: '192.168.10.50', prefix: 24, dhcp: false }], gateway: '192.168.10.1' });
    expect(scoreScienceBlock('network', attrs, encodeSciAnswers({ ...good, b: '172.16.5.128', c: '1', d: '192.168.20.1' }))).toMatchObject({ correct: 4, total: 4 });
  });
  it('Nicht freigegebene Geräte lassen sich nicht über Antworten ändern', () => {
    const attrs = base();
    const devs = applyNetReaderConfig(attrs.devices, { 'c.srv': '-|-|' });
    expect(devs.find((d) => d.id === 'srv')!.ifaces[0].ip).toBe('192.168.20.10');
    expect(devs.find((d) => d.id === 'pc1')!.ifaces[0].ip).toBe('');
  });
  it('Knoten übersteht HTML hin und zurück', () => {
    const attrs = base();
    const doc = { type: 'doc', content: [{ type: 'network', attrs }] };
    const back = htmlToJson(jsonToHtml(doc as any)) as any;
    const a = back.content[0].attrs;
    expect(a.networkId).toBe('n1');
    expect(a.devices).toHaveLength(7);
    expect(a.questions).toHaveLength(4);
  });
  it('Prüfungsmodus: Musterlösung leerer Geräte entfernt, Konsole bei Vorhersage aus', () => {
    const doc = { type: 'doc', content: [{ type: 'network', attrs: { ...base(), allowTerminal: true } }] };
    const a = sanitizeExamContent(doc).content[0].attrs;
    expect(a).toMatchObject({ allowCheck: false, allowSolution: false, allowTerminal: false });
    expect(a.devices.find((d: any) => d.id === 'pc1').ifaces[0].ip).toBe('');
    expect(a.devices.find((d: any) => d.id === 'pc1').gateway).toBe('');
  });
});
