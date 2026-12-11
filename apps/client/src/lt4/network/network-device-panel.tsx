// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Einstellungen des ausgewählten Geräts (IP, Maske,
 * Gateway, DNS, DHCP, Routen, DNS-Server, Switch-Ports/VLANs, IPv6).
 * Lehrkräfte ändern das Netz, Lesende ggf. ihre eigene Konfiguration.
 */
import { useEffect, useState } from "react";
import {
  ActionIcon,
  Button,
  Group,
  NativeSelect,
  SegmentedControl,
  Stack,
  Switch,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type EffDevice,
  type NetDevice,
  type NetIface,
  type NetLink,
  type NetRoute,
  type NetForward,
  type NetFwRule,
  NET_MAX_DNS_RECORDS,
  NET_MAX_FORWARDS,
  NET_MAX_FW_RULES,
  NET_SERVICE_NAMES,
  netServices,
  normalizeNetPorts,
  parseCidr,
  NET_MAX_ROUTER_IFACES,
  NET_MAX_ROUTES,
  NET_SWITCH_PORTS,
  fmtAddr,
  ipToString,
  isNetHost,
  isPhysIface,
  maskToString,
  netMac,
  parseIp,
  parseIp6,
  parseMask,
} from "@docmost/editor-ext";
import { NET_TYPE_LABEL } from "./network-texts";
import classes from "./network.module.css";

type Kind = "ip" | "ip6" | "mask" | "prefix6" | "name" | "cidr";

function validate(kind: Kind, v: string): boolean {
  const s = v.trim();
  if (!s) return true;
  if (kind === "ip") return parseIp(s) !== null;
  if (kind === "ip6") return parseIp6(s) !== null;
  if (kind === "mask") return parseMask(s) !== null;
  if (kind === "cidr") return /^(any|\*|alle)$/i.test(s) || parseIp(s) !== null || parseCidr(s) !== null;
  if (kind === "prefix6") return /^\/?\d{1,3}$/.test(s) && Number(s.replace("/", "")) <= 128;
  return /^[a-z0-9.-]*$/i.test(s);
}

/** Textfeld, das nur gültige Werte übernimmt */
function AddrField(props: {
  label?: string;
  value: string;
  kind: Kind;
  disabled?: boolean;
  placeholder?: string;
  w?: number | string;
  description?: string;
  right?: string;
  onCommit: (v: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(props.value);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(props.value);
  }, [props.value, focus]);
  const ok = validate(props.kind, text);
  return (
    <TextInput
      size="xs"
      label={props.label}
      w={props.w}
      value={text}
      disabled={props.disabled}
      placeholder={props.placeholder}
      description={props.description}
      rightSection={props.right ? <Text size="xs" c="dimmed">{props.right}</Text> : undefined}
      rightSectionWidth={props.right ? 34 : undefined}
      classNames={{ input: classes.mono }}
      error={!ok ? (props.kind === "mask" ? t("e.g. 255.255.255.0 or /24") : t("Invalid")) : undefined}
      autoComplete="off"
      spellCheck={false}
      onFocus={() => setFocus(true)}
      onBlur={() => {
        setFocus(false);
        if (!ok) setText(props.value);
      }}
      onChange={(e) => {
        const v = e.currentTarget.value;
        setText(v);
        if (validate(props.kind, v)) props.onCommit(v.trim());
      }}
    />
  );
}

export default function NetworkDevicePanel(props: {
  device: NetDevice;
  eff: EffDevice | undefined;
  links: NetLink[];
  allDevices: NetDevice[];
  /** Felder änderbar */
  editable: boolean;
  /** Lehrkraft (Name, Ports usw. änderbar) */
  writer: boolean;
  advanced: boolean;
  onChange: (d: NetDevice) => void;
  /** Kodierte Länge zu groß (Lesende) */
  tooLong?: boolean;
}) {
  const { t } = useTranslation();
  const { device: d, eff, editable, writer, advanced } = props;
  const set = (patch: Partial<NetDevice>) => props.onChange({ ...d, ...patch });
  const setIface = (i: number, patch: Partial<NetIface>) =>
    set({ ifaces: d.ifaces.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
  const host = isNetHost(d.type);

  const peerOf = (port: number) => {
    const l = props.links.find((x) => (x.a === d.id && x.ap === port) || (x.b === d.id && x.bp === port));
    if (!l) return null;
    const other = props.allDevices.find((x) => x.id === (l.a === d.id ? l.b : l.a));
    return other?.label ?? null;
  };

  const ifaceBlock = (f: NetIface, i: number) => {
    const e = eff?.ifaces.find((x) => x.name === f.name);
    const sub = !isPhysIface(f);
    const canDhcp = host && d.type !== "cloud";
    const peer = sub ? null : peerOf(i);
    return (
      <div key={i} className={classes.panelSection}>
        <Group justify="space-between" gap={4} wrap="nowrap">
          <Text size="sm" fw={600}>
            {f.name}
            {sub && f.vlan ? ` (VLAN ${f.vlan})` : ""}
          </Text>
          <Group gap={4} wrap="nowrap">
            <Text size="xs" c="dimmed" truncate maw={150}>
              {sub ? t("Subinterface") : peer ? `↔ ${peer}` : t("no cable")}
            </Text>
            {writer && d.type === "router" && d.ifaces.length > 1 && (
              <Tooltip label={t("Remove interface")} withArrow>
                <ActionIcon
                  size="sm"
                  variant="subtle"
                  color="gray"
                  aria-label={t("Remove interface")}
                  disabled={!editable || props.links.some((l) => (l.a === d.id && l.ap === i) || (l.b === d.id && l.bp === i)) || d.ifaces.some((x) => x.phys === i)}
                  onClick={() => {
                    const ifaces = d.ifaces
                      .filter((_, k) => k !== i)
                      .map((x) => (x.phys !== undefined && x.phys > i ? { ...x, phys: x.phys - 1 } : x));
                    set({ ifaces });
                  }}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </Group>
        {writer && d.type === "router" && (
          <Group gap={6} grow mt={4}>
            <TextInput size="xs" label={t("Name")} value={f.name} disabled={!editable} onChange={(ev) => setIface(i, { name: ev.currentTarget.value.slice(0, 12) })} />
            {sub && (
              <TextInput
                size="xs"
                label={t("VLAN ID")}
                value={String(f.vlan ?? "")}
                disabled={!editable}
                onChange={(ev) => {
                  const v = Number(ev.currentTarget.value.replace(/\D/g, ""));
                  if (v >= 1 && v <= 4094) setIface(i, { vlan: v });
                }}
              />
            )}
          </Group>
        )}
        {d.type === "router" && (
          <NativeSelect
            size="xs"
            mt={6}
            label={t("NAT")}
            disabled={!editable}
            value={f.nat ?? ""}
            onChange={(ev) => setIface(i, { nat: (ev.currentTarget.value || undefined) as NetIface["nat"] })}
            data={[
              { value: "", label: t("No NAT") },
              { value: "inside", label: t("Inside (private network)") },
              { value: "outside", label: t("Outside (internet)") },
            ]}
          />
        )}
        {canDhcp && (
          <SegmentedControl
            size="xs"
            mt={6}
            fullWidth
            disabled={!editable}
            value={f.dhcp ? "dhcp" : "static"}
            onChange={(v) => setIface(i, { dhcp: v === "dhcp" })}
            data={[
              { value: "static", label: t("Static") },
              { value: "dhcp", label: "DHCP" },
            ]}
          />
        )}
        {f.dhcp ? (
          <Text size="xs" mt={6} className={classes.mono}>
            {e?.ip != null
              ? `${e.source === "apipa" ? "APIPA " : ""}${ipToString(e.ip)} / ${maskToString(e.prefix)}`
              : t("No address yet")}
            {e?.source === "apipa" && (
              <Text span size="xs" c="orange" display="block">
                {t("No DHCP server answered – Windows uses an APIPA address (169.254.x.x).")}
              </Text>
            )}
          </Text>
        ) : (
          <Group gap={6} grow mt={6} align="flex-start">
            <AddrField label={t("IP address")} kind="ip" value={f.ip} disabled={!editable} placeholder="192.168.1.10" onCommit={(v) => setIface(i, { ip: v })} />
            <AddrField
              label={t("Subnet mask")}
              kind="mask"
              value={maskToString(f.prefix)}
              disabled={!editable}
              right={`/${f.prefix}`}
              onCommit={(v) => {
                const p = parseMask(v);
                if (p !== null) setIface(i, { prefix: p });
              }}
            />
          </Group>
        )}
        {advanced && (
          <>
            {canDhcp && (
              <SegmentedControl
                size="xs"
                mt={6}
                fullWidth
                disabled={!editable}
                value={f.slaac ? "slaac" : f.ip6 !== undefined && f.ip6 !== "" ? "static" : f.ip6 === "" ? "static" : "none"}
                onChange={(v) => setIface(i, v === "slaac" ? { slaac: true, ip6: "" } : v === "static" ? { slaac: false, ip6: f.ip6 ?? "" } : { slaac: false, ip6: undefined })}
                data={[
                  { value: "none", label: t("No IPv6") },
                  { value: "static", label: t("IPv6 static") },
                  { value: "slaac", label: "SLAAC" },
                ]}
              />
            )}
            {f.slaac ? (
              <Text size="xs" mt={6} className={classes.mono}>
                {e?.ip6 != null ? `${fmtAddr(e.ip6, 6)}/${e.prefix6}` : t("No router advertises a /64 prefix.")}
              </Text>
            ) : (canDhcp ? f.ip6 !== undefined : true) ? (
              <Group gap={6} mt={6} align="flex-start" wrap="nowrap">
                <AddrField label={t("IPv6 address")} kind="ip6" value={f.ip6 ?? ""} disabled={!editable} placeholder="2001:db8:1::10" w="100%" onCommit={(v) => setIface(i, { ip6: v })} />
                <AddrField
                  label={t("Prefix")}
                  kind="prefix6"
                  value={`/${f.prefix6 ?? 64}`}
                  disabled={!editable}
                  w={70}
                  onCommit={(v) => v && setIface(i, { prefix6: Number(v.replace("/", "")) })}
                />
              </Group>
            ) : null}
          </>
        )}
        {!sub && (
          <Text size="xs" c="dimmed" mt={4} className={classes.mono}>
            MAC {netMac(d.id, i)}
          </Text>
        )}
      </div>
    );
  };

  const routesBlock = (fam: 4 | 6) => {
    const list: NetRoute[] = (fam === 4 ? d.routes : d.routes6) ?? [];
    const setList = (l: NetRoute[]) => set(fam === 4 ? { routes: l } : { routes6: l });
    const kind = fam === 4 ? "ip" : "ip6";
    return (
      <div className={classes.panelSection}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            {fam === 4 ? t("Static routes") : t("IPv6 routes")}
          </Text>
          {editable && list.length < NET_MAX_ROUTES && (
            <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => setList([...list, { net: fam === 4 ? "0.0.0.0" : "::", prefix: 0, via: "" }])}>
              {t("Route")}
            </Button>
          )}
        </Group>
        {list.length === 0 && (
          <Text size="xs" c="dimmed">
            {t("Only directly connected networks are known.")}
          </Text>
        )}
        {list.map((r, k) => (
          <Group key={k} gap={4} mt={4} wrap="nowrap" align="flex-end">
            <AddrField label={k === 0 ? t("Network") : undefined} kind={kind} value={r.net} disabled={!editable} w="38%" onCommit={(v) => setList(list.map((x, j) => (j === k ? { ...x, net: v } : x)))} />
            <AddrField
              label={k === 0 ? "/" : undefined}
              kind={fam === 4 ? "mask" : "prefix6"}
              value={`/${r.prefix}`}
              disabled={!editable}
              w={58}
              onCommit={(v) => {
                const p = fam === 4 ? parseMask(v) : Number(v.replace("/", ""));
                if (p !== null && Number.isFinite(p)) setList(list.map((x, j) => (j === k ? { ...x, prefix: p } : x)));
              }}
            />
            <AddrField label={k === 0 ? t("Next hop") : undefined} kind={kind} value={r.via} disabled={!editable} w="38%" onCommit={(v) => setList(list.map((x, j) => (j === k ? { ...x, via: v } : x)))} />
            {editable && (
              <ActionIcon size="sm" variant="subtle" color="gray" mb={4} aria-label={t("Delete route")} onClick={() => setList(list.filter((_, j) => j !== k))}>
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        ))}
        <Text size="xs" c="dimmed" mt={4}>
          {fam === 4 ? t("Default route: network 0.0.0.0 /0.") : t("Default route: network :: /0.")}
        </Text>
      </div>
    );
  };

  const forwardsBlock = () => {
    const list: NetForward[] = d.forwards ?? [];
    const setList = (l: NetForward[]) => set({ forwards: l });
    const portIn = (v: string) => Math.min(65535, Number(v.replace(/\D/g, "")) || 0);
    return (
      <div className={classes.panelSection}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            {t("Port forwarding")}
          </Text>
          {editable && list.length < NET_MAX_FORWARDS && (
            <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => setList([...list, { proto: "tcp", port: 80, to: "", toPort: 80 }])}>
              {t("Rule")}
            </Button>
          )}
        </Group>
        {list.length === 0 && (
          <Text size="xs" c="dimmed">
            {t("Connections from outside to the router's outside address go to an inside device.")}
          </Text>
        )}
        {list.map((r, k) => (
          <Group key={k} gap={4} mt={4} wrap="nowrap" align="flex-end">
            <NativeSelect size="xs" w={64} label={k === 0 ? t("Protocol") : undefined} disabled={!editable} value={r.proto} data={["tcp", "udp"]} onChange={(ev) => setList(list.map((x, j) => (j === k ? { ...x, proto: ev.currentTarget.value as "tcp" | "udp" } : x)))} />
            <TextInput size="xs" w={60} label={k === 0 ? t("Port") : undefined} disabled={!editable} value={String(r.port || "")} classNames={{ input: classes.mono }} onChange={(ev) => setList(list.map((x, j) => (j === k ? { ...x, port: portIn(ev.currentTarget.value) } : x)))} />
            <AddrField label={k === 0 ? t("to address") : undefined} kind="ip" value={r.to} disabled={!editable} w="40%" placeholder="192.168.1.10" onCommit={(v) => setList(list.map((x, j) => (j === k ? { ...x, to: v } : x)))} />
            <TextInput size="xs" w={60} label={k === 0 ? t("Port") : undefined} disabled={!editable} value={String(r.toPort || "")} classNames={{ input: classes.mono }} onChange={(ev) => setList(list.map((x, j) => (j === k ? { ...x, toPort: portIn(ev.currentTarget.value) } : x)))} />
            {editable && (
              <ActionIcon size="sm" variant="subtle" color="gray" mb={4} aria-label={t("Delete entry")} onClick={() => setList(list.filter((_, j) => j !== k))}>
                <IconTrash size={14} />
              </ActionIcon>
            )}
          </Group>
        ))}
      </div>
    );
  };

  const firewallBlock = () => {
    const list: NetFwRule[] = d.firewall ?? [];
    const setList = (l: NetFwRule[]) => set({ firewall: l });
    const upd = (k: number, patch: Partial<NetFwRule>) => setList(list.map((x, j) => (j === k ? { ...x, ...patch } : x)));
    return (
      <div className={classes.panelSection}>
        <Group justify="space-between">
          <Text size="sm" fw={600}>
            {t("Firewall (ACL)")}
          </Text>
          {editable && list.length < NET_MAX_FW_RULES && (
            <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => setList([...list, { action: "deny", src: "", dst: "", proto: "any", port: 0 }])}>
              {t("Rule")}
            </Button>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          {list.length === 0
            ? t("No rules: the router forwards everything.")
            : t("Checked top to bottom, the first matching rule applies. Without a match the packet passes. Replies to allowed connections always pass.")}
        </Text>
        {list.map((r, k) => (
          <div key={k} className={classes.fwRule}>
            <Group gap={4} wrap="nowrap" align="flex-end">
              <NativeSelect
                size="xs"
                w={104}
                label={k === 0 ? t("Action") : undefined}
                disabled={!editable}
                value={r.action}
                data={[
                  { value: "allow", label: t("allow") },
                  { value: "deny", label: t("deny") },
                ]}
                onChange={(ev) => upd(k, { action: ev.currentTarget.value as NetFwRule["action"] })}
              />
              <NativeSelect
                size="xs"
                w={76}
                label={k === 0 ? t("Protocol") : undefined}
                disabled={!editable}
                value={r.proto}
                data={[
                  { value: "any", label: t("all") },
                  { value: "icmp", label: "ICMP" },
                  { value: "tcp", label: "TCP" },
                  { value: "udp", label: "UDP" },
                ]}
                onChange={(ev) => upd(k, { proto: ev.currentTarget.value as NetFwRule["proto"], port: ev.currentTarget.value === "tcp" || ev.currentTarget.value === "udp" ? r.port : 0 })}
              />
              <TextInput
                size="xs"
                w={62}
                label={k === 0 ? t("Port") : undefined}
                placeholder={t("all")}
                disabled={!editable || (r.proto !== "tcp" && r.proto !== "udp")}
                value={r.port ? String(r.port) : ""}
                classNames={{ input: classes.mono }}
                onChange={(ev) => upd(k, { port: Math.min(65535, Number(ev.currentTarget.value.replace(/\D/g, "")) || 0) })}
              />
              {editable && (
                <ActionIcon size="sm" variant="subtle" color="gray" mb={4} aria-label={t("Delete entry")} onClick={() => setList(list.filter((_, j) => j !== k))}>
                  <IconTrash size={14} />
                </ActionIcon>
              )}
            </Group>
            <Group gap={4} mt={2} grow wrap="nowrap" align="flex-start">
              <AddrField label={k === 0 ? t("Source") : undefined} kind="cidr" value={r.src} disabled={!editable} placeholder={t("any")} onCommit={(v) => upd(k, { src: v })} />
              <AddrField label={k === 0 ? t("Destination") : undefined} kind="cidr" value={r.dst} disabled={!editable} placeholder={t("any")} onCommit={(v) => upd(k, { dst: v })} />
            </Group>
          </div>
        ))}
        {list.length > 0 && (
          <Text size="xs" c="dimmed" mt={4}>
            {t("Source/destination: network such as 192.168.10.0/24, single address or empty for any.")}
          </Text>
        )}
      </div>
    );
  };

  const servicesBlock = () => {
    const list = netServices(d);
    return (
      <div className={classes.panelSection}>
        <ServicesField value={list} disabled={!editable} onCommit={(v) => set({ services: v })} />
        <Text size="xs" c="dimmed" mt={2}>
          {list.length ? list.map((p) => `${p}${NET_SERVICE_NAMES[p] ? ` ${NET_SERVICE_NAMES[p]}` : ""}`).join(" · ") : t("No services – curl and telnet to this device fail.")}
        </Text>
      </div>
    );
  };

  const dhcp = d.dhcp;
  return (
    <Stack gap={0}>
      <Group justify="space-between" wrap="nowrap" mb={4}>
        {writer && editable ? (
          <TextInput size="xs" value={d.label} aria-label={t("Name")} onChange={(e) => set({ label: e.currentTarget.value.slice(0, 24) })} style={{ flex: 1 }} />
        ) : (
          <Text fw={700}>{d.label}</Text>
        )}
        <Text size="xs" c="dimmed">
          {t(NET_TYPE_LABEL[d.type])}
        </Text>
      </Group>
      {props.tooLong && (
        <Text size="xs" c="red">
          {t("Too many entries – not everything can be saved.")}
        </Text>
      )}

      {d.type === "switch" && (
        <div className={classes.panelSection}>
          <NativeSelect
            size="xs"
            label={t("Ports")}
            disabled={!editable || !writer}
            value={String(d.ports ?? 8)}
            data={NET_SWITCH_PORTS.filter((n) => !props.links.some((l) => (l.a === d.id && l.ap >= n) || (l.b === d.id && l.bp >= n))).map(String)}
            onChange={(e) => {
              const n = Number(e.currentTarget.value);
              set({ ports: n, ...(d.vlanPorts ? { vlanPorts: Array.from({ length: n }, (_, i) => d.vlanPorts![i] ?? 1) } : {}) });
            }}
          />
          {advanced ? (
            <>
              <Text size="sm" fw={600} mt={8}>
                {t("VLANs per port")}
              </Text>
              <Text size="xs" c="dimmed">
                {t("Number = access VLAN, T = trunk (all VLANs tagged, native VLAN 1).")}
              </Text>
              {Array.from({ length: d.ports ?? 8 }, (_, p) => {
                const v = d.vlanPorts?.[p] ?? 1;
                return (
                  <Group key={p} gap={6} mt={4} wrap="nowrap">
                    <Text size="xs" w={28} className={classes.mono}>
                      P{p + 1}
                    </Text>
                    <TextInput
                      size="xs"
                      w={70}
                      value={v === 0 ? "T" : String(v)}
                      disabled={!editable || !writer}
                      aria-label={t("VLAN of port {{n}}", { n: p + 1 })}
                      onChange={(e) => {
                        const raw = e.currentTarget.value.trim().toUpperCase();
                        const nv = raw === "T" ? 0 : Number(raw);
                        if (!(raw === "T" || (Number.isInteger(nv) && nv >= 1 && nv <= 4094))) return;
                        const vp = Array.from({ length: d.ports ?? 8 }, (_, i) => d.vlanPorts?.[i] ?? 1);
                        vp[p] = nv;
                        set({ vlanPorts: vp });
                      }}
                    />
                    <Text size="xs" c="dimmed" truncate>
                      {peerOf(p) ? `↔ ${peerOf(p)}` : ""}
                    </Text>
                  </Group>
                );
              })}
            </>
          ) : (
            <Text size="xs" c="dimmed" mt={6}>
              {t("A switch connects all devices on its ports into one network. It needs no IP address.")}
            </Text>
          )}
        </div>
      )}

      {d.type === "ap" && (
        <div className={classes.panelSection}>
          <TextInput size="xs" label="SSID" value={d.ssid ?? ""} disabled={!editable || !writer} onChange={(e) => set({ ssid: e.currentTarget.value.slice(0, 32) })} />
          <Text size="xs" c="dimmed" mt={6}>
            {t("Laptops and smartphones connect via Wi-Fi. The access point bridges them into the network on its LAN port.")}
          </Text>
        </div>
      )}

      {d.ifaces.map(ifaceBlock)}

      {writer && editable && d.type === "router" && d.ifaces.length < NET_MAX_ROUTER_IFACES && (
        <Group gap={4} mt={6}>
          <Button
            size="compact-xs"
            variant="light"
            leftSection={<IconPlus size={12} />}
            onClick={() => set({ ifaces: [...d.ifaces, { name: `G0/${d.ifaces.filter(isPhysIface).length}`, ip: "", prefix: 24, dhcp: false }] })}
          >
            {t("Interface")}
          </Button>
          {advanced && (
            <Button
              size="compact-xs"
              variant="light"
              leftSection={<IconPlus size={12} />}
              onClick={() => {
                const phys = Math.max(0, d.ifaces.findIndex(isPhysIface));
                const used = d.ifaces.filter((f) => f.phys === phys).map((f) => f.vlan ?? 0);
                let vlan = 10;
                while (used.includes(vlan)) vlan += 10;
                set({ ifaces: [...d.ifaces, { name: `${d.ifaces[phys].name}.${vlan}`, ip: "", prefix: 24, dhcp: false, phys, vlan }] });
              }}
            >
              {t("Subinterface (VLAN)")}
            </Button>
          )}
        </Group>
      )}

      {host && (
        <div className={classes.panelSection}>
          {d.ifaces[0]?.dhcp ? (
            <Text size="xs" className={classes.mono}>
              {t("Gateway")}: {eff?.gateway != null ? ipToString(eff.gateway) : "–"}
              <br />
              DNS: {eff?.dns != null ? ipToString(eff.dns) : "–"}
              {eff?.dhcpFrom && (
                <>
                  <br />
                  {t("from DHCP server {{name}}", { name: props.allDevices.find((x) => x.id === eff.dhcpFrom)?.label ?? "?" })}
                </>
              )}
            </Text>
          ) : (
            <Group gap={6} grow align="flex-start">
              <AddrField label={t("Default gateway")} kind="ip" value={d.gateway} disabled={!editable} placeholder="192.168.1.1" onCommit={(v) => set({ gateway: v })} />
              <AddrField label={t("DNS server")} kind="ip" value={d.dns} disabled={!editable} onCommit={(v) => set({ dns: v })} />
            </Group>
          )}
          {advanced && (
            <AddrField
              label={t("IPv6 gateway")}
              kind="ip6"
              value={d.gateway6 ?? ""}
              disabled={!editable}
              description={d.ifaces[0]?.slaac ? t("Empty = router from SLAAC") : undefined}
              onCommit={(v) => set({ gateway6: v })}
            />
          )}
        </div>
      )}

      {d.type === "router" && routesBlock(4)}
      {d.type === "router" && advanced && routesBlock(6)}
      {d.type === "router" && (d.ifaces.some((f) => f.nat === "outside") || (d.forwards ?? []).length > 0) && forwardsBlock()}
      {d.type === "router" && advanced && firewallBlock()}

      {(d.type === "router" || d.type === "server" || d.type === "cloud") && (
        <div className={classes.panelSection}>
          <Switch
            size="xs"
            label={t("DHCP server")}
            disabled={!editable}
            checked={!!dhcp?.enabled}
            onChange={(e) =>
              set({
                dhcp: {
                  ...(dhcp ?? { start: "", end: "", prefix: 24, gateway: "", dns: "" }),
                  enabled: e.currentTarget.checked,
                },
              })
            }
          />
          {dhcp?.enabled && (
            <Stack gap={4} mt={6}>
              <Group gap={6} grow align="flex-start">
                <AddrField label={t("Range from")} kind="ip" value={dhcp.start} disabled={!editable} onCommit={(v) => set({ dhcp: { ...dhcp, start: v } })} />
                <AddrField label={t("to")} kind="ip" value={dhcp.end} disabled={!editable} onCommit={(v) => set({ dhcp: { ...dhcp, end: v } })} />
              </Group>
              <Group gap={6} grow align="flex-start">
                <AddrField
                  label={t("Subnet mask")}
                  kind="mask"
                  value={maskToString(dhcp.prefix)}
                  disabled={!editable}
                  onCommit={(v) => {
                    const p = parseMask(v);
                    if (p !== null) set({ dhcp: { ...dhcp, prefix: p } });
                  }}
                />
                <AddrField label={t("Gateway")} kind="ip" value={dhcp.gateway} disabled={!editable} onCommit={(v) => set({ dhcp: { ...dhcp, gateway: v } })} />
              </Group>
              <AddrField label={t("DNS server")} kind="ip" value={dhcp.dns} disabled={!editable} onCommit={(v) => set({ dhcp: { ...dhcp, dns: v } })} />
              <Text size="xs" c="dimmed">
                {t("Hands out addresses on the network of the interface whose subnet contains the range.")}
              </Text>
            </Stack>
          )}
        </div>
      )}

      {(d.type === "server" || d.type === "cloud") && (
        <div className={classes.panelSection}>
          <Switch size="xs" label={t("DNS server")} disabled={!editable} checked={!!d.dnsServer} onChange={(e) => set({ dnsServer: e.currentTarget.checked, dnsRecords: d.dnsRecords ?? [] })} />
          {d.dnsServer && (
            <Stack gap={4} mt={6}>
              {(d.dnsRecords ?? []).map((r, k) => (
                <Group key={k} gap={4} wrap="nowrap" align="flex-end">
                  <AddrField
                    label={k === 0 ? t("Name") : undefined}
                    kind="name"
                    value={r.name}
                    disabled={!editable}
                    w="52%"
                    onCommit={(v) => set({ dnsRecords: (d.dnsRecords ?? []).map((x, j) => (j === k ? { ...x, name: v.toLowerCase() } : x)) })}
                  />
                  <AddrField
                    label={k === 0 ? t("Address") : undefined}
                    kind={advanced ? "name" : "ip"}
                    value={r.ip}
                    disabled={!editable}
                    w="40%"
                    onCommit={(v) => {
                      if (v && parseIp(v) === null && !(advanced && parseIp6(v) !== null)) return;
                      set({ dnsRecords: (d.dnsRecords ?? []).map((x, j) => (j === k ? { ...x, ip: v } : x)) });
                    }}
                  />
                  {editable && (
                    <ActionIcon size="sm" variant="subtle" color="gray" mb={4} aria-label={t("Delete entry")} onClick={() => set({ dnsRecords: (d.dnsRecords ?? []).filter((_, j) => j !== k) })}>
                      <IconTrash size={14} />
                    </ActionIcon>
                  )}
                </Group>
              ))}
              {editable && (d.dnsRecords ?? []).length < NET_MAX_DNS_RECORDS && (
                <Button
                  size="compact-xs"
                  variant="subtle"
                  leftSection={<IconPlus size={12} />}
                  onClick={() => set({ dnsRecords: [...(d.dnsRecords ?? []), { name: "", ip: "" }] })}
                >
                  {t("DNS entry")}
                </Button>
              )}
            </Stack>
          )}
        </div>
      )}
      {host && servicesBlock()}
    </Stack>
  );
}

/** Kommagetrennte Portliste, übernimmt beim Verlassen */
function ServicesField(props: { value: number[]; disabled: boolean; onCommit: (v: number[]) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(props.value.join(", "));
  const [focus, setFocus] = useState(false);
  const joined = props.value.join(", ");
  useEffect(() => {
    if (!focus) setText(joined);
  }, [joined, focus]);
  return (
    <TextInput
      size="xs"
      label={t("Services (open TCP ports)")}
      placeholder="80, 443"
      value={text}
      disabled={props.disabled}
      classNames={{ input: classes.mono }}
      onFocus={() => setFocus(true)}
      onChange={(e) => {
        setText(e.currentTarget.value);
        props.onCommit(normalizeNetPorts(e.currentTarget.value));
      }}
      onBlur={() => setFocus(false)}
    />
  );
}
