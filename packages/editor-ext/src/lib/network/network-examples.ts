// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator: Beispielnetze zum Einfügen. */
import type { NetDevice, NetIface, NetLink } from './network-model';

export interface NetExample {
  title: string;
  devices: NetDevice[];
  links: NetLink[];
  advanced?: boolean;
  width?: number;
  height?: number;
}

const ifc = (name: string, ip: string, prefix = 24, extra: Partial<NetIface> = {}): NetIface => ({ name, ip, prefix, dhcp: false, ...extra });
const host = (id: string, type: NetDevice['type'], label: string, x: number, y: number, ip: string, prefix = 24, gateway = '', dns = '', extra: Partial<NetDevice> = {}): NetDevice => ({
  id,
  type,
  label,
  x,
  y,
  ifaces: [ifc(type === 'phone' ? 'wlan0' : 'eth0', ip, prefix)],
  gateway,
  dns,
  routes: [],
  ...extra,
});
const sw = (id: string, label: string, x: number, y: number, ports = 8, extra: Partial<NetDevice> = {}): NetDevice => ({ id, type: 'switch', label, x, y, ifaces: [], gateway: '', dns: '', routes: [], ports, ...extra });
const link = (id: string, a: string, ap: number, b: string, bp: number, wifi = false): NetLink => ({ id, a, ap, b, bp, ...(wifi ? { wifi: true } : {}) });

export const NET_EXAMPLES: Record<string, () => NetExample> = {
  empty: () => ({ title: 'Netzwerk', devices: [], links: [] }),
  lan: () => ({
    title: 'Kleines LAN',
    devices: [
      host('pc1', 'pc', 'PC1', 140, 110, '192.168.10.11'),
      host('pc2', 'pc', 'PC2', 140, 330, '192.168.10.12'),
      sw('sw1', 'Switch1', 420, 220),
      host('srv', 'server', 'Server1', 700, 220, '192.168.10.2'),
    ],
    links: [link('l1', 'pc1', 0, 'sw1', 0), link('l2', 'pc2', 0, 'sw1', 1), link('l3', 'srv', 0, 'sw1', 7)],
  }),
  routed: () => ({
    title: 'Zwei Netze mit Router',
    devices: [
      host('pc1', 'pc', 'PC1', 90, 110, '192.168.10.11', 24, '192.168.10.1'),
      host('pc2', 'pc', 'PC2', 90, 330, '192.168.10.12', 24, '192.168.10.1'),
      sw('sw1', 'Switch1', 280, 220),
      {
        id: 'r1',
        type: 'router',
        label: 'Router1',
        x: 470,
        y: 220,
        ifaces: [ifc('G0/0', '192.168.10.1'), ifc('G0/1', '192.168.20.1')],
        gateway: '',
        dns: '',
        routes: [],
      },
      sw('sw2', 'Switch2', 660, 220),
      host('srv', 'server', 'Server1', 830, 110, '192.168.20.10', 24, '192.168.20.1'),
      host('prn', 'printer', 'Drucker1', 830, 330, '192.168.20.20', 24, '192.168.20.1'),
    ],
    links: [
      link('l1', 'pc1', 0, 'sw1', 0),
      link('l2', 'pc2', 0, 'sw1', 1),
      link('l3', 'sw1', 7, 'r1', 0),
      link('l4', 'r1', 1, 'sw2', 7),
      link('l5', 'srv', 0, 'sw2', 0),
      link('l6', 'prn', 0, 'sw2', 1),
    ],
  }),
  home: () => ({
    title: 'Heimnetz mit DHCP, WLAN und Internet',
    devices: [
      { ...host('pc1', 'pc', 'PC1', 100, 90, ''), ifaces: [{ name: 'eth0', ip: '', prefix: 24, dhcp: true }] },
      { ...host('lap', 'laptop', 'Laptop1', 100, 360, ''), ifaces: [{ name: 'eth0', ip: '', prefix: 24, dhcp: true }] },
      { ...host('ph', 'phone', 'Handy1', 290, 390, ''), ifaces: [{ name: 'wlan0', ip: '', prefix: 24, dhcp: true }] },
      { id: 'ap1', type: 'ap', label: 'AP1', x: 290, y: 240, ifaces: [], gateway: '', dns: '', routes: [], ssid: 'Zuhause' },
      sw('sw1', 'Switch1', 290, 90, 8),
      {
        id: 'r1',
        type: 'router',
        label: 'Router1',
        x: 520,
        y: 170,
        // NAT: privates Heimnetz hinter einer öffentlichen Adresse, Portweiterleitung zum NAS
        ifaces: [{ ...ifc('LAN', '192.168.178.1'), nat: 'inside' }, { ...ifc('WAN', '203.0.113.2', 30), nat: 'outside' }],
        gateway: '',
        dns: '',
        routes: [{ net: '0.0.0.0', prefix: 0, via: '203.0.113.1' }],
        forwards: [{ proto: 'tcp', port: 8080, to: '192.168.178.10', toPort: 80 }],
        dhcp: { enabled: true, start: '192.168.178.20', end: '192.168.178.200', prefix: 24, gateway: '192.168.178.1', dns: '8.8.8.8' },
      },
      {
        id: 'isp',
        type: 'router',
        label: 'Provider',
        x: 700,
        y: 170,
        ifaces: [ifc('G0/0', '203.0.113.1', 30), ifc('G0/1', '8.8.8.1')],
        gateway: '',
        dns: '',
        // keine Route ins private Heimnetz – das erledigt NAT
        routes: [],
      },
      {
        ...host('net', 'cloud', 'Internet', 860, 330, '8.8.8.8', 24, '8.8.8.1'),
        dnsServer: true,
        dnsRecords: [
          { name: 'www.lt4-schule.de', ip: '8.8.8.80' },
          { name: 'dns.google', ip: '8.8.8.8' },
        ],
      },
      host('web', 'server', 'Webserver', 860, 70, '8.8.8.80', 24, '8.8.8.1'),
      { ...host('nas', 'server', 'NAS', 100, 225, '192.168.178.10', 24, '192.168.178.1'), dns: '8.8.8.8', services: [80, 445] },
      sw('sw2', 'Switch2', 860, 200, 4),
    ],
    links: [
      link('l1', 'pc1', 0, 'sw1', 0),
      link('l2', 'lap', 0, 'sw1', 1),
      link('l2n', 'nas', 0, 'sw1', 4),
      link('l3', 'sw1', 3, 'r1', 0),
      link('l4', 'ap1', 0, 'sw1', 2),
      link('l5', 'ap1', -1, 'ph', 0, true),
      link('l6', 'r1', 1, 'isp', 0),
      link('l7', 'isp', 1, 'sw2', 0),
      link('l8', 'net', 0, 'sw2', 1),
      link('l9', 'web', 0, 'sw2', 2),
    ],
    width: 960,
  }),
  vlan: () => ({
    title: 'VLANs mit Router-on-a-Stick',
    advanced: true,
    devices: [
      host('pc1', 'pc', 'PC-Verwaltung', 110, 90, '10.0.10.11', 24, '10.0.10.1'),
      host('pc2', 'pc', 'PC-Schüler', 110, 340, '10.0.20.11', 24, '10.0.20.1'),
      host('pc3', 'pc', 'PC-Lehrer', 340, 390, '10.0.10.12', 24, '10.0.10.1'),
      sw('sw1', 'Switch1', 340, 220, 8, { vlanPorts: [10, 20, 10, 1, 1, 1, 1, 0] }),
      {
        id: 'r1',
        type: 'router',
        label: 'Router1',
        x: 620,
        y: 220,
        ifaces: [
          ifc('G0/0', ''),
          ifc('G0/0.10', '10.0.10.1', 24, { phys: 0, vlan: 10 }),
          ifc('G0/0.20', '10.0.20.1', 24, { phys: 0, vlan: 20 }),
        ],
        gateway: '',
        dns: '',
        routes: [],
      },
    ],
    links: [link('l1', 'pc1', 0, 'sw1', 0), link('l2', 'pc2', 0, 'sw1', 1), link('l3', 'pc3', 0, 'sw1', 2), link('l4', 'sw1', 7, 'r1', 0)],
  }),
  ipv6: () => ({
    title: 'IPv6 mit SLAAC',
    advanced: true,
    devices: [
      { ...host('pc1', 'pc', 'PC1', 110, 110, ''), ifaces: [{ name: 'eth0', ip: '', prefix: 24, dhcp: false, slaac: true }] },
      { ...host('pc2', 'pc', 'PC2', 110, 330, ''), ifaces: [{ name: 'eth0', ip: '', prefix: 24, dhcp: false, slaac: true }] },
      sw('sw1', 'Switch1', 320, 220),
      {
        id: 'r1',
        type: 'router',
        label: 'Router1',
        x: 520,
        y: 220,
        ifaces: [ifc('G0/0', '', 24, { ip6: '2001:db8:1::1', prefix6: 64 }), ifc('G0/1', '', 24, { ip6: '2001:db8:2::1', prefix6: 64 })],
        gateway: '',
        dns: '',
        routes: [],
      },
      { ...host('srv', 'server', 'Server1', 760, 220, ''), ifaces: [ifc('eth0', '', 24, { ip6: '2001:db8:2::10', prefix6: 64 })], gateway6: '2001:db8:2::1' },
    ],
    links: [link('l1', 'pc1', 0, 'sw1', 0), link('l2', 'pc2', 0, 'sw1', 1), link('l3', 'sw1', 7, 'r1', 0), link('l4', 'r1', 1, 'srv', 0)],
  }),
};

export function networkExample(name: string): NetExample {
  return (NET_EXAMPLES[name] ?? NET_EXAMPLES.lan)();
}
