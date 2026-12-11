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
  pingSteps,
  connect,
  freeNetPort,
  newNetDevice,
  vlsmPlan,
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
  it('Heimnetz: DHCP, WLAN, NAT und DNS', () => {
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

describe('LT4 Netzwerk-Simulator – Schritt für Schritt', () => {
  it('Ping im LAN: ARP-Broadcast, Antwort, Switch lernt MACs', () => {
    const { net, devices } = load('routed');
    const pc1 = devices.find((d) => d.label === 'PC1')!;
    const run = pingSteps(net, pc1.id, '192.168.10.12');
    expect(run.ok).toBe(true);
    const kinds = run.steps.map((s) => s.kind);
    expect(kinds.slice(0, 4)).toEqual(['route', 'arp-req', 'arp-rep', 'frame']);
    const req = run.steps[1];
    expect(req.frame?.dstMac).toBe('FF-FF-FF-FF-FF-FF');
    expect(req.switchNotes[0]).toMatch(/Switch1: lernt .* an P1; Broadcast/);
    const frame = run.steps[3];
    expect(frame.switchNotes[0]).toMatch(/Ziel-MAC bekannt/);
    // Rückweg braucht kein ARP mehr
    expect(run.steps.filter((s) => s.reply).map((s) => s.kind)).toEqual(['route', 'frame', 'deliver']);
    expect(frame.macTables.find((m) => m.rows.length)?.rows).toHaveLength(2);
  });
  it('Über den Router: TTL sinkt, neuer Frame', () => {
    const { net, devices } = load('routed');
    const pc1 = devices.find((d) => d.label === 'PC1')!;
    const srv = net.devices.get(devices.find((d) => d.label === 'Server1')!.id)!;
    const run = pingSteps(net, pc1.id, ipToStr(srv.ifaces[0].ip!));
    expect(run.ok).toBe(true);
    const fwd = run.steps.find((s) => s.kind === 'forward')!;
    expect(fwd.lines[0]).toMatch(/TTL sinkt auf 127/);
    const frames = run.steps.filter((s) => s.kind === 'frame' && !s.reply);
    expect(frames).toHaveLength(2);
    expect(frames[0].frame!.dstIp).toBe(frames[1].frame!.dstIp);
    expect(frames[0].frame!.dstMac).not.toBe(frames[1].frame!.dstMac);
  });
  it('Ohne Gateway: Fehler-Schritt mit Grund', () => {
    const { net, devices } = load('routed', (l) => l.map((d) => (d.label === 'PC1' ? { ...d, gateway: '' } : d)));
    const pc1 = devices.find((d) => d.label === 'PC1')!;
    const run = pingSteps(net, pc1.id, '192.168.20.10');
    expect(run.ok).toBe(false);
    expect(run.steps[run.steps.length - 1].kind).toBe('fail');
    expect(run.steps[run.steps.length - 1].lines.join(' ')).toMatch(/Standardgateway/);
  });
});

describe('LT4 Netzwerk-Simulator – Zufallszahlen und VLSM', () => {
  const attrs = (questions: any[]) => ({ networkId: 'z1', taskMode: true, devices: [], links: [], questions });
  it('Zufallsadresse je Person, gleich für gleichen Buchstaben', () => {
    const a = attrs([
      { id: 'a', kind: 'subnet', field: 'network', random: { slot: 'A', min: 26, max: 27 } },
      { id: 'b', kind: 'subnet', field: 'broadcast', random: { slot: 'A', min: 26, max: 27 } },
    ]);
    const anna = networkTaskItems(a, { seed: 'z1|u:anna|0' });
    const ben = networkTaskItems(a, { seed: 'z1|u:ben|0' });
    expect(anna[0].cidr).toBe(anna[1].cidr);
    expect(anna[0].cidr).toMatch(/^192\.168\.\d+\.\d+\/2[67]$/);
    expect(networkTaskItems(a, { seed: 'z1|u:anna|0' })[0].cidr).toBe(anna[0].cidr);
    expect([ben[0].cidr, networkTaskItems(a, { seed: 'z1|u:anna|1' })[0].cidr]).not.toEqual([anna[0].cidr, anna[0].cidr]);
    // Server bewertet mit dem Speicherschlüssel
    const right = encodeSciAnswers({ a: anna[0].expected!, b: anna[1].expected! });
    expect(scoreScienceBlock('network', a, right, 'u:anna')).toMatchObject({ correct: 2, total: 2 });
  });
  it('VLSM: Musterlösung, andere gültige Aufteilung zählt, Überlappung nicht', () => {
    const q = { id: 'v', kind: 'vlsm', base: '192.168.10.0/24', hosts: '50, 25, 10' };
    const plan = vlsmPlan(q as any, { seed: 'x' });
    expect(plan.solution.map((s) => s.prefix)).toEqual([26, 27, 28]);
    const a = attrs([q]);
    const items = networkTaskItems(a);
    expect(items.map((i) => i.expected)).toEqual(['192.168.10.0/26', '192.168.10.64/27', '192.168.10.96/28']);
    // andere Reihenfolge im Netz ist auch richtig
    const alt = { 'v.0': '192.168.10.128/26', 'v.1': '192.168.10.0/27', 'v.2': '192.168.10.32/28' };
    expect(scoreScienceBlock('network', a, encodeSciAnswers(alt))).toMatchObject({ correct: 3, total: 3 });
    const overlap = { 'v.0': '192.168.10.0/26', 'v.1': '192.168.10.32/27', 'v.2': '192.168.10.200/28' };
    const r = scoreScienceBlock('network', a, encodeSciAnswers(overlap));
    expect(r.results).toEqual([false, false, false]);
    const wrongPrefix = { 'v.0': '192.168.10.0/25', 'v.1': '192.168.10.128/27', 'v.2': '192.168.10.160/28' };
    expect(scoreScienceBlock('network', a, encodeSciAnswers(wrongPrefix)).results).toEqual([false, true, true]);
  });
  it('VLSM zufällig passt immer ins Netz', () => {
    const a = attrs([{ id: 'v', kind: 'vlsm', count: 4 }]);
    for (let i = 0; i < 30; i++) {
      const items = networkTaskItems(a, { seed: `z1|u:p${i}|0` });
      expect(items).toHaveLength(4);
      expect(items.every((it) => it.expected !== null)).toBe(true);
    }
  });
});

function ipToStr(n: number) {
  return [24, 16, 8, 0].map((b) => (n >>> b) & 255).join('.');
}

describe('LT4 Netzwerk-Simulator – Verkabeln', () => {
  it('Access Point: LAN-Port frei, auch wenn schon Geräte per WLAN verbunden sind', () => {
    const ap = newNetDevice('ap', 100, 100, 'AP1');
    const lap = newNetDevice('laptop', 200, 100, 'Laptop1');
    const r = newNetDevice('router', 300, 100, 'Router1');
    const wifi = { id: 'l1', a: lap.id, ap: 0, b: ap.id, bp: freeNetPort(ap, [], lap)!, wifi: true };
    expect(wifi.bp).toBe(-1);
    expect(freeNetPort(ap, [wifi], r)).toBe(0);
    const lan = { id: 'l2', a: ap.id, ap: 0, b: r.id, bp: 0 };
    expect(freeNetPort(ap, [wifi, lan], r)).toBeNull();
  });
});

describe('LT4 Netzwerk-Simulator – NAT, Dienste, Firewall', () => {
  const home = (advanced = false, patch?: (d: NetDevice[]) => NetDevice[]) => {
    const ex = networkExample('home');
    let devices = normalizeNetDevices(ex.devices);
    if (patch) devices = patch(devices);
    const links = normalizeNetLinks(ex.links, devices);
    return { devices, net: resolveNetwork(devices, links, { advanced }) };
  };
  it('NAT: Heimnetz erreicht das Internet ohne Rückroute beim Provider', () => {
    const { net } = home();
    const r = ping(net, 'pc1', 'www.lt4-schule.de');
    expect(r.ok).toBe(true);
    expect(r.forward!.log.join(' ')).toMatch(/NAT: Quell-IP 192\.168\.178\.\d+ → 203\.0\.113\.2/);
    expect(r.back!.log.join(' ')).toMatch(/zurückübersetzt/);
    expect(traceroute(net, 'pc1', BigInt(parseIp('8.8.8.80')!)).reached).toBe(true);
  });
  it('Ohne NAT fehlt die Rückroute', () => {
    const { net } = home(false, (l) => l.map((d) => (d.id === 'r1' ? { ...d, ifaces: d.ifaces.map((f) => ({ ...f, nat: undefined })) } : d)));
    const r = ping(net, 'pc1', '8.8.8.80');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Antwort nicht zurück/);
  });
  it('Aus dem Internet: private Adresse nicht erreichbar, Portweiterleitung schon', () => {
    const { net } = home();
    expect(ping(net, 'web', '192.168.178.10').ok).toBe(false);
    const ok = connect(net, 'web', '203.0.113.2', 8080);
    expect(ok.ok).toBe(true);
    expect(ok.forward!.log.join(' ')).toMatch(/Portweiterleitung: TCP 8080/);
    const closed = connect(net, 'web', '203.0.113.2', 22);
    expect(closed.ok).toBe(false);
  });
  it('Dienste: geschlossener Port wird abgelehnt', () => {
    const { net } = home();
    expect(connect(net, 'pc1', 'www.lt4-schule.de', 80).ok).toBe(true);
    const r = connect(net, 'pc1', 'www.lt4-schule.de', 22);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Port 22 \(SSH\) nicht geöffnet/);
  });
  it('Firewall (erweitert): Regel blockiert, Antworten kommen zurück', () => {
    const rules = (fw: any[]) => (l: NetDevice[]) => l.map((d) => (d.id === 'r1' ? { ...d, firewall: fw } : d));
    const deny = home(true, rules([{ action: 'deny', src: '', dst: '', proto: 'icmp', port: 0 }]));
    const r = ping(deny.net, 'pc1', '8.8.8.80');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/Firewall von Router1 blockiert ICMP/);
    // HTTP erlaubt, Rest verboten
    const web = home(true, rules([
      { action: 'allow', src: '192.168.178.0/24', dst: '', proto: 'tcp', port: 443 },
      { action: 'allow', src: '', dst: '', proto: 'udp', port: 53 },
      { action: 'deny', src: '', dst: '', proto: 'any', port: 0 },
    ]));
    expect(connect(web.net, 'pc1', 'www.lt4-schule.de', 443).ok).toBe(true);
    expect(connect(web.net, 'pc1', 'www.lt4-schule.de', 80).ok).toBe(false);
    // ohne erweiterten Modus gilt die Firewall nicht
    expect(ping(home(false, rules([{ action: 'deny', src: '', dst: '', proto: 'any', port: 0 }])).net, 'pc1', '8.8.8.80').ok).toBe(true);
  });
  it('Lesende: NAT, Portweiterleitung, Firewall und Dienste über Antworten', () => {
    const { devices } = home(true);
    const r1 = devices.find((d) => d.id === 'r1')!;
    const changed: NetDevice = {
      ...r1,
      forwards: [{ proto: 'tcp', port: 2222, to: '192.168.178.10', toPort: 22 }],
      firewall: [{ action: 'deny', src: '192.168.178.20', dst: '', proto: 'tcp', port: 80 }],
    };
    const enc = encodeNetDeviceConfig(changed);
    expect(enc['x.r1']).toMatch(/^[io-]+\|t2222>192\.168\.178\.10:22$/);
    const nas = devices.find((d) => d.type === 'server' && d.ifaces[0]?.ip === '192.168.178.10')!;
    const encNas = encodeNetDeviceConfig({ ...nas, services: [22, 80] });
    const shared = devices.map((d) => (d.id === 'r1' || d.id === nas.id ? { ...d, reader: 'edit' as const } : d)) as NetDevice[];
    const applied = applyNetReaderConfig(shared, { ...enc, ...encNas });
    const ar1 = applied.find((d) => d.id === 'r1')!;
    expect(ar1.forwards).toEqual(changed.forwards);
    expect(ar1.firewall).toEqual(changed.firewall);
    expect(ar1.ifaces.map((f) => f.nat)).toEqual(r1.ifaces.map((f) => f.nat));
    expect(applied.find((d) => d.id === nas.id)!.services).toEqual([22, 80]);
  });
  it('Aufgabe mit Port: Verbindung statt Ping', () => {
    const ex = networkExample('home');
    const attrs = {
      networkId: 'n1',
      taskMode: true,
      devices: ex.devices,
      links: ex.links,
      advanced: false,
      questions: [
        { id: 'a', kind: 'predict', el: 'pc1', target: 'www.lt4-schule.de', port: 80 },
        { id: 'b', kind: 'predict', el: 'pc1', target: 'www.lt4-schule.de', port: 22 },
      ],
    } as any;
    const items = networkTaskItems(attrs);
    expect(items.map((i) => i.expected)).toEqual(['1', '0']);
  });
});
