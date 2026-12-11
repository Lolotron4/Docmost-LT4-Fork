// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator: Gerätenamen und Symbole (Web + App, nur relative Importe). */
import {
  IconAccessPoint,
  IconCloud,
  IconDeviceDesktop,
  IconDeviceLaptop,
  IconDeviceMobile,
  IconPrinter,
  IconRouter,
  IconServer2,
  IconSwitch3,
} from "@tabler/icons-react";
import type { NetDevice, NetDeviceType, NetQuestion, NetSubnetField, NetTaskItem } from "@docmost/editor-ext";

export const NET_TYPE_LABEL: Record<NetDeviceType, string> = {
  pc: "PC",
  laptop: "Laptop",
  phone: "Smartphone",
  server: "Server",
  printer: "Printer",
  cloud: "Internet",
  switch: "Network switch",
  ap: "Access point",
  router: "Router",
};

export const NET_TYPE_ICON: Record<NetDeviceType, typeof IconRouter> = {
  pc: IconDeviceDesktop,
  laptop: IconDeviceLaptop,
  phone: IconDeviceMobile,
  server: IconServer2,
  printer: IconPrinter,
  cloud: IconCloud,
  switch: IconSwitch3,
  ap: IconAccessPoint,
  router: IconRouter,
};

export const NET_PALETTE: NetDeviceType[] = ["pc", "laptop", "phone", "server", "printer", "switch", "ap", "router", "cloud"];

export const NET_EXAMPLE_LABEL: Record<string, string> = {
  lan: "Small LAN",
  routed: "Two networks with a router",
  home: "Home network with DHCP, Wi-Fi and internet",
  vlan: "VLANs with router-on-a-stick",
  ipv6: "IPv6 with SLAAC",
  empty: "Empty",
};

/** Beispiele, die erweiterte Funktionen brauchen */
export const NET_ADVANCED_EXAMPLES = ["vlan", "ipv6"];


export const NET_FIELD_LABEL: Record<NetSubnetField, string> = {
  network: "Network address",
  broadcast: "Broadcast address",
  mask: "Subnet mask",
  prefix: "Prefix length (CIDR)",
  wildcard: "Wildcard mask",
  hosts: "Number of usable hosts",
  first: "First host address",
  last: "Last host address",
  ip: "IP address",
  gateway: "Default gateway",
  dns: "DNS server",
  v6short: "IPv6 address, shortened",
  v6full: "IPv6 address, written out in full",
  v6net: "IPv6 prefix (network)",
};

/** Aufgabe in einem Satz (übersetzt) */
export function describeQuestion(t: (k: string, o?: any) => string, q: NetQuestion, devices: NetDevice[], item?: NetTaskItem): string {
  const label = (id?: string) => devices.find((d) => d.id === id)?.label ?? id ?? "?";
  if (q.kind === "vlsm") {
    if (item?.cidr) return t("Split {{base}} into subnets (VLSM, largest first).", { base: item.cidr });
    return t("Split {{base}} into subnets (VLSM, largest first).", { base: q.base || t("a random network") });
  }
  if (q.kind === "subnet") {
    const what = t(NET_FIELD_LABEL[q.field ?? "network"]);
    if (q.random) {
      if (item?.cidr) return t("{{what}} for {{address}}", { what, address: item.cidr });
      return t("{{what}} for random address {{slot}} (/{{min}} to /{{max}})", { what, slot: q.random.slot, min: q.random.min, max: q.random.max });
    }
    if (q.el) {
      const d = devices.find((x) => x.id === q.el);
      const f = d?.ifaces[q.iface ?? 0];
      const name = `${label(q.el)}${d && d.ifaces.length > 1 && f ? ` (${f.name})` : ""}`;
      return t("{{what}} of {{name}}", { what, name });
    }
    return t("{{what}} for {{address}}", { what, address: q.cidr ?? "?" });
  }
  const target = devices.some((d) => d.id === q.target) ? label(q.target) : q.target || "?";
  if (q.port) {
    if (q.kind === "reach") return t("{{from}} should reach {{to}} on port {{port}}.", { from: label(q.el), to: target, port: q.port });
    return t("Does a connection from {{from}} to {{to}} on port {{port}} succeed?", { from: label(q.el), to: target, port: q.port });
  }
  if (q.kind === "reach") return t("{{from}} should reach {{to}} (ping).", { from: label(q.el), to: target });
  return t("Does a ping from {{from}} to {{to}} succeed?", { from: label(q.el), to: target });
}
