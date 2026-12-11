// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Konsole mit ping, tracert, ipconfig, nslookup, arp,
 * route. Ausgaben angelehnt an die Windows-Eingabeaufforderung.
 */
import { useEffect, useRef, useState } from "react";
import { Button, NativeSelect, Tooltip } from "@mantine/core";
import { IconStairs, IconTerminal2 } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type NetDevice,
  type NetFamily,
  type PingResult,
  type ResolvedNetwork,
  arpNeighbours,
  connect,
  fmtAddr,
  ipToString,
  isNetHost,
  isNetL2,
  maskToString,
  netMac,
  parseAnyAddr,
  ping,
  resolveName,
  routingTable,
  traceroute,
} from "@docmost/editor-ext";
import { clsx } from "../science/sci-task";
import type { NetAnimation } from "./network-canvas";
import classes from "./network.module.css";

type Line = { text: string; cls?: "ok" | "err" | "info" | "dim" | "cmd" };

const HELP: Line[] = [
  { text: "Befehle:", cls: "info" },
  { text: "  ping <Adresse|Name>      Erreichbarkeit prüfen (ping -6 für IPv6)" },
  { text: "  tracert <Adresse|Name>   Weg über die Router anzeigen" },
  { text: "  ipconfig [/all]          eigene Adressen anzeigen" },
  { text: "  nslookup <Name>          Namen per DNS auflösen" },
  { text: "  curl <http(s)://Ziel[:Port]>  Webseite abrufen (Port 80, https 443)" },
  { text: "  telnet <Ziel> <Port>     TCP-Verbindung zu einem Dienst testen" },
  { text: "  tnc <Ziel> -Port <Port>  wie Test-NetConnection in PowerShell" },
  { text: "  arp -a                   bekannte Nachbarn im eigenen Netz" },
  { text: "  route print              Routingtabelle" },
  { text: "  cls                      Bildschirm leeren" },
];

export default function NetworkTerminal(props: {
  devices: NetDevice[];
  resolved: ResolvedNetwork;
  advanced: boolean;
  onPacket: (a: Omit<NetAnimation, "key">) => void;
  /** Vorauswahl (ausgewähltes Gerät) */
  preferId?: string | null;
  /** Ping Schritt für Schritt */
  stepMode?: boolean;
  onStepMode?: (on: boolean) => void;
  onSteps?: (from: string, target: string) => void;
}) {
  const { t } = useTranslation();
  const usable = props.devices.filter((d) => !isNetL2(d.type));
  const [devId, setDevId] = useState<string>(() => usable.find((d) => isNetHost(d.type))?.id ?? usable[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>([{ text: 'Tipp: "ping 192.168.1.1" oder "help" eingeben.', cls: "dim" }]);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [hIdx, setHIdx] = useState(-1);
  const outRef = useRef<HTMLDivElement>(null);
  const dev = usable.find((d) => d.id === devId) ?? usable[0];

  useEffect(() => {
    if (props.preferId && usable.some((d) => d.id === props.preferId)) setDevId(props.preferId);
  }, [props.preferId]);
  useEffect(() => {
    outRef.current?.scrollTo({ top: outRef.current.scrollHeight });
  }, [lines]);

  const prompt = dev ? (dev.type === "router" ? `${dev.label}#` : `C:\\Users\\${dev.label}>`) : ">";

  const run = (raw: string) => {
    const cmdLine = raw.trim();
    const out: Line[] = [{ text: `${prompt} ${cmdLine}`, cls: "cmd" }];
    if (!dev) return;
    const net = props.resolved;
    const e = net.devices.get(dev.id);
    const [cmd0, ...args] = cmdLine.split(/\s+/);
    const cmd = (cmd0 ?? "").toLowerCase();
    let fam: NetFamily | null = null;
    const rest = args.filter((a) => {
      if (a === "-6") fam = 6;
      else if (a === "-4") fam = 4;
      else if (/^-[tn]$/.test(a)) return false;
      else return true;
      return false;
    });
    const target = rest[0] ?? "";
    if (!cmd) {
      setLines((l) => [...l, ...out]);
      return;
    }
    if (cmd === "cls" || cmd === "clear") {
      setLines([]);
      return;
    }
    if (cmd === "help" || cmd === "hilfe" || cmd === "?") out.push(...HELP);
    else if (cmd === "ipconfig" || cmd === "ifconfig" || (cmd === "ip" && /^a/.test(target))) {
      const all = args.includes("/all");
      e?.ifaces.forEach((f, i) => {
        out.push({ text: "" }, { text: `Ethernet-Adapter ${f.name}${f.vlan ? ` (VLAN ${f.vlan})` : ""}:`, cls: "info" });
        if (!f.linked) out.push({ text: "   Medienstatus. . . . . . . . . . . : Medium getrennt", cls: "err" });
        if (all) {
          out.push({ text: `   Physische Adresse . . . . . . . . : ${netMac(dev.id, i)}` });
          out.push({ text: `   DHCP aktiviert. . . . . . . . . . : ${f.dhcp ? "Ja" : "Nein"}` });
        }
        if (f.ip6 !== null) out.push({ text: `   IPv6-Adresse. . . . . . . . . . . : ${fmtAddr(f.ip6, 6)}/${f.prefix6}${f.source6 === "slaac" ? " (SLAAC)" : ""}` });
        if (f.ip !== null) {
          out.push({ text: `   ${f.source === "apipa" ? "Autokonfig. IPv4" : "IPv4-Adresse"}  . . . . . . . . . : ${ipToString(f.ip)}` });
          out.push({ text: `   Subnetzmaske  . . . . . . . . . . : ${maskToString(f.prefix)}` });
        } else if (!f.ip6) out.push({ text: "   (keine Adresse)", cls: "dim" });
      });
      if (e && isNetHost(dev.type)) {
        out.push({ text: `   Standardgateway . . . . . . . . . : ${e.gateway !== null ? ipToString(e.gateway) : ""}${e.gateway6 !== null ? `  ${fmtAddr(e.gateway6, 6)}` : ""}` });
        out.push({ text: `   DNS-Server  . . . . . . . . . . . : ${e.dns !== null ? ipToString(e.dns) : ""}` });
        if (all && e.dhcpFrom) out.push({ text: `   DHCP-Server . . . . . . . . . . . : ${props.devices.find((d) => d.id === e.dhcpFrom)?.label ?? ""}` });
      }
    } else if (cmd === "ping") {
      if (!target) out.push({ text: "Syntax: ping <Adresse oder Name>", cls: "err" });
      else if (props.stepMode && props.onSteps) {
        props.onSteps(dev.id, target);
        out.push({ text: "Schritt für Schritt: unter dem Netzplan mit ▶ weiterklicken.", cls: "info" });
      } else out.push(...pingLines(net, dev.id, target, fam, props.devices, props.onPacket));
    } else if (cmd === "tracert" || cmd === "traceroute") {
      if (!target) out.push({ text: "Syntax: tracert <Adresse oder Name>", cls: "err" });
      else out.push(...traceLines(net, dev.id, target, fam, props.devices, props.onPacket));
    } else if (cmd === "curl" || cmd === "wget") {
      const url = args.find((a) => !a.startsWith("-")) ?? "";
      const m = /^(?:(https?):\/\/)?([^/:\s]+)(?::(\d{1,5}))?/i.exec(url);
      if (!m) out.push({ text: "Syntax: curl http://<Adresse oder Name>[:Port]", cls: "err" });
      else {
        const port = m[3] ? Number(m[3]) : m[1]?.toLowerCase() === "https" ? 443 : 80;
        out.push(...connLines(net, dev.id, m[2], port, "curl", props.devices, props.onPacket));
      }
    } else if (cmd === "telnet" || cmd === "nc" || cmd === "tnc" || cmd === "test-netconnection") {
      const rest = args.filter((a) => a.toLowerCase() !== "-port" && a !== "-v" && a !== "-z");
      const host = rest[0] ?? "";
      const port = Number(rest[1] ?? (cmd === "telnet" ? 23 : NaN));
      if (!host || !Number.isInteger(port) || port < 1 || port > 65535) out.push({ text: cmd === "telnet" ? "Syntax: telnet <Adresse oder Name> <Port>" : "Syntax: tnc <Adresse oder Name> -Port <Port>", cls: "err" });
      else out.push(...connLines(net, dev.id, host, port, cmd === "telnet" || cmd === "nc" ? "telnet" : "tnc", props.devices, props.onPacket));
    } else if (cmd === "nslookup") {
      if (!target) out.push({ text: "Syntax: nslookup <Name>", cls: "err" });
      else {
        const r = resolveName(net, dev.id, target, fam);
        if (e?.dns != null) out.push({ text: `Server:  ${ipToString(e.dns)}` });
        if (r.addr) out.push({ text: `Name:    ${target.toLowerCase()}` }, { text: `Address: ${fmtAddr(r.addr.a, r.addr.fam)}`, cls: "ok" });
        else out.push({ text: `*** ${r.error}`, cls: "err" });
      }
    } else if (cmd === "arp") {
      const list = arpNeighbours(net, dev.id);
      out.push({ text: "  Internetadresse      Physische Adresse     Gerät", cls: "info" });
      if (!list.length) out.push({ text: "  (keine Einträge – keine Nachbarn im eigenen Netz)", cls: "dim" });
      list.forEach((n) => out.push({ text: `  ${n.ip.padEnd(20)} ${n.mac.padEnd(21)} ${props.devices.find((d) => d.id === n.dev)?.label ?? ""}` }));
    } else if (cmd === "route" || cmd === "show" || (cmd === "ip" && target === "route") || cmd === "netstat") {
      if (!e) return;
      for (const f of [4, ...(props.advanced ? [6] : [])] as NetFamily[]) {
        const rows = routingTable(e, f);
        out.push({ text: f === 4 ? "IPv4-Routentabelle" : "IPv6-Routentabelle", cls: "info" });
        out.push({ text: "  Typ  Netzwerkziel              Gateway            Schnittstelle", cls: "dim" });
        if (!rows.length) out.push({ text: "  (leer)", cls: "dim" });
        rows.forEach((r) =>
          out.push({ text: `  ${r.kind}    ${`${r.dest}/${r.prefix}`.padEnd(25)} ${r.via.padEnd(18)} ${r.iface}` }),
        );
      }
      out.push({ text: "  C = direkt verbunden, S = statisch, D = Standardgateway", cls: "dim" });
    } else {
      out.push({ text: `Der Befehl "${cmd0}" ist entweder falsch geschrieben oder konnte nicht gefunden werden. "help" zeigt alle Befehle.`, cls: "err" });
    }
    setLines((l) => [...l, ...out].slice(-400));
  };

  if (!usable.length) return null;
  return (
    <div className={classes.terminal} data-network-interactive>
      <div className={classes.termHead}>
        <IconTerminal2 size={16} />
        <span>{t("Console")}</span>
        <NativeSelect
          size="xs"
          value={dev?.id ?? ""}
          aria-label={t("Device")}
          data={usable.map((d) => ({ value: d.id, label: d.label }))}
          onChange={(ev) => setDevId(ev.currentTarget.value)}
          styles={{ input: { background: "#2a3038", color: "#e6e8eb", borderColor: "#3a424c" } }}
        />
        {props.onStepMode && (
          <Tooltip label={t("ping shows each frame with MAC addresses, ARP and switch tables")} withArrow>
            <Button
              size="compact-xs"
              className={classes.stepTermBtn}
              variant={props.stepMode ? "filled" : "default"}
              leftSection={<IconStairs size={14} />}
              onClick={() => props.onStepMode?.(!props.stepMode)}
              aria-pressed={!!props.stepMode}
            >
              {t("Step by step")}
            </Button>
          </Tooltip>
        )}
      </div>
      <div className={classes.termOut} ref={outRef} aria-live="polite">
        {lines.map((l, i) => (
          <div
            key={i}
            className={clsx(
              l.cls === "ok" && classes.termOk,
              l.cls === "err" && classes.termErr,
              l.cls === "info" && classes.termInfo,
              l.cls === "dim" && classes.termDim,
              l.cls === "cmd" && classes.termPrompt,
            )}
          >
            {l.text || "\u00a0"}
          </div>
        ))}
      </div>
      <div className={classes.termLine}>
        <span className={classes.termPrompt}>{prompt}</span>
        <input
          className={classes.termInput}
          value={input}
          aria-label={t("Command")}
          spellCheck={false}
          autoComplete="off"
          placeholder="ping 192.168.1.1"
          onChange={(ev) => setInput(ev.currentTarget.value)}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") {
              ev.preventDefault();
              run(input);
              if (input.trim()) setHistory((h) => [...h.filter((x) => x !== input.trim()), input.trim()].slice(-30));
              setHIdx(-1);
              setInput("");
            } else if (ev.key === "ArrowUp") {
              ev.preventDefault();
              const i = hIdx < 0 ? history.length - 1 : Math.max(0, hIdx - 1);
              if (history[i] !== undefined) {
                setHIdx(i);
                setInput(history[i]);
              }
            } else if (ev.key === "ArrowDown") {
              ev.preventDefault();
              const i = hIdx < 0 ? -1 : hIdx + 1;
              if (i >= 0 && i < history.length) {
                setHIdx(i);
                setInput(history[i]);
              } else {
                setHIdx(-1);
                setInput("");
              }
            }
          }}
        />
      </div>
    </div>
  );
}

function routersOn(r: PingResult, devices: NetDevice[]) {
  return (r.forward?.hops ?? []).slice(1, -1).filter((h) => devices.find((d) => d.id === h.dev)?.type === "router").length;
}

function pingLines(
  net: ResolvedNetwork,
  from: string,
  target: string,
  fam: NetFamily | null,
  devices: NetDevice[],
  onPacket: (a: Omit<NetAnimation, "key">) => void,
): Line[] {
  const out: Line[] = [];
  const r = ping(net, from, target, fam);
  const label = (id?: string) => devices.find((d) => d.id === id)?.label ?? "";
  if (r.dst === null) {
    out.push({ text: `Ping-Anforderung konnte Host "${target}" nicht finden.`, cls: "err" });
    if (r.reason) out.push({ text: `ℹ ${r.reason}`, cls: "info" });
    return out;
  }
  const dstText = fmtAddr(r.dst, r.fam);
  out.push({ text: `Ping wird ausgeführt für ${r.name ? `${r.name} [${dstText}]` : dstText} mit 32 Bytes Daten:` });
  const ttl = (r.fam === 6 ? 64 : 128) - routersOn(r, devices);
  let received = 0;
  for (let i = 0; i < 4; i++) {
    if (r.ok) {
      received++;
      out.push({ text: `Antwort von ${dstText}: Bytes=32 Zeit<1ms TTL=${ttl}`, cls: "ok" });
    } else if (r.timeout || !r.forward?.failDev) out.push({ text: "Zeitüberschreitung der Anforderung.", cls: "err" });
    else {
      const fe = net.devices.get(r.forward.failDev);
      const ip = fe?.ifaces.find((f) => (r.fam === 4 ? f.ip !== null : f.ip6 !== null));
      const fromIp = ip ? (r.fam === 4 ? ipToString(ip.ip!) : fmtAddr(ip.ip6!, 6)) : label(r.forward.failDev);
      out.push({ text: r.forward.failDev === r.forward.hops[0]?.dev ? "PING: Fehler bei der Übertragung. Allgemeiner Fehler." : `Antwort von ${fromIp}: Zielhost nicht erreichbar.`, cls: "err" });
    }
  }
  out.push({ text: "" }, { text: `Ping-Statistik für ${dstText}:` });
  out.push({ text: `    Pakete: Gesendet = 4, Empfangen = ${received}, Verloren = ${4 - received} (${(4 - received) * 25}% Verlust)` });
  if (!r.ok && r.reason) out.push({ text: `ℹ ${r.reason}`, cls: "info" });
  const log = [...(r.dnsLog ?? []), ...(r.forward?.log ?? []), ...(r.ok ? [] : (r.back?.log ?? []).map((l) => `Antwort: ${l}`))];
  if (log.length) {
    out.push({ text: "Ablauf:", cls: "dim" });
    log.forEach((l) => out.push({ text: `  ${l}`, cls: "dim" }));
  }
  onPacket({
    forward: r.forward?.trail ?? [from],
    back: r.ok && r.back ? r.back.trail : null,
    ok: r.ok,
    failDev: r.ok ? undefined : (r.back?.failDev ?? r.forward?.failDev),
  });
  return out;
}

const PORT_NAMES: Record<number, string> = { 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 80: "HTTP", 110: "POP3", 143: "IMAP", 443: "HTTPS", 445: "SMB", 631: "IPP", 3389: "RDP", 9100: "Druck (RAW)" };

function connLines(
  net: ResolvedNetwork,
  from: string,
  target: string,
  port: number,
  style: "curl" | "telnet" | "tnc",
  devices: NetDevice[],
  onPacket: (a: Omit<NetAnimation, "key">) => void,
): Line[] {
  const out: Line[] = [];
  const r = connect(net, from, target, port);
  const label = (id?: string) => devices.find((d) => d.id === id)?.label ?? "";
  const dstText = r.dst !== null ? fmtAddr(r.dst, r.fam) : target;
  if (r.dst === null) {
    out.push({ text: style === "curl" ? `curl: (6) Could not resolve host: ${target}` : `Verbindung zu ${target} fehlgeschlagen: Host unbekannt.`, cls: "err" });
    if (r.reason) out.push({ text: `ℹ ${r.reason}`, cls: "info" });
    return out;
  }
  if (style === "telnet") out.push({ text: `Verbindungsaufbau zu ${dstText}:${port} …` });
  const realPort = r.forward?.finalPort ?? port;
  const svc = PORT_NAMES[realPort] ? ` (${PORT_NAMES[realPort]})` : "";
  const target2 = r.forward?.hops[r.forward.hops.length - 1]?.dev;
  if (r.ok) {
    if (style === "curl") {
      out.push({ text: "HTTP/1.1 200 OK", cls: "ok" }, { text: `Server: ${label(target2)}` }, { text: "Content-Type: text/html" }, { text: "" });
      out.push({ text: `<html><body><h1>${label(target2)}</h1>Port ${realPort}${svc}</body></html>`, cls: "ok" });
    } else if (style === "telnet") out.push({ text: `Verbunden mit ${dstText}:${port}${svc} – Dienst auf ${label(target2)} antwortet.`, cls: "ok" });
    else out.push({ text: `ComputerName     : ${r.name ?? dstText}` }, { text: `RemoteAddress    : ${dstText}` }, { text: `RemotePort       : ${port}` }, { text: "TcpTestSucceeded : True", cls: "ok" });
  } else {
    const why = r.closed ? "refused" : r.blocked ? "blocked" : "timeout";
    if (style === "curl") out.push({ text: why === "refused" ? `curl: (7) Failed to connect to ${dstText} port ${port}: Connection refused` : `curl: (28) Failed to connect to ${dstText} port ${port}: Timed out`, cls: "err" });
    else if (style === "telnet") out.push({ text: why === "refused" ? `Verbindung zu ${dstText} auf Port ${port} fehlgeschlagen: Verbindung abgelehnt.` : `Verbindung zu ${dstText} auf Port ${port} fehlgeschlagen: Zeitüberschreitung.`, cls: "err" });
    else out.push({ text: `RemoteAddress    : ${dstText}` }, { text: `RemotePort       : ${port}` }, { text: "TcpTestSucceeded : False", cls: "err" });
    if (r.reason) out.push({ text: `ℹ ${r.reason}`, cls: "info" });
  }
  const log = [...(r.dnsLog ?? []), ...(r.forward?.log ?? []), ...(r.ok ? [] : (r.back?.log ?? []).map((l) => `Antwort: ${l}`))];
  if (log.length) {
    out.push({ text: "Ablauf:", cls: "dim" });
    log.forEach((l) => out.push({ text: `  ${l}`, cls: "dim" }));
  }
  onPacket({
    forward: r.forward?.trail ?? [from],
    back: r.back?.trail && (r.ok || r.closed) ? r.back.trail : null,
    ok: r.ok,
    failDev: r.ok ? undefined : (r.back?.failDev ?? r.forward?.failDev),
  });
  return out;
}

function traceLines(
  net: ResolvedNetwork,
  from: string,
  target: string,
  fam: NetFamily | null,
  devices: NetDevice[],
  onPacket: (a: Omit<NetAnimation, "key">) => void,
): Line[] {
  const out: Line[] = [];
  let addr = parseAnyAddr(target);
  let name = "";
  if (!addr) {
    const r = resolveName(net, from, target, fam);
    if (!r.addr) {
      out.push({ text: `Der Zielname "${target}" konnte nicht aufgelöst werden.`, cls: "err" });
      if (r.error) out.push({ text: `ℹ ${r.error}`, cls: "info" });
      return out;
    }
    addr = r.addr;
    name = target.toLowerCase();
  }
  const dstText = fmtAddr(addr.a, addr.fam);
  out.push({ text: `Routenverfolgung zu ${name ? `${name} [${dstText}]` : dstText} über maximal 30 Hops:` }, { text: "" });
  const tr = traceroute(net, from, addr.a, addr.fam);
  const label = (id: string) => devices.find((d) => d.id === id)?.label ?? "";
  tr.hops.forEach((h) => {
    const n = String(h.n).padStart(3);
    if (h.ok) out.push({ text: `${n}    <1 ms    <1 ms    <1 ms  ${h.ip !== null ? fmtAddr(h.ip, addr!.fam) : "?"} (${label(h.dev)})`, cls: h.n === tr.hops.length && tr.reached ? "ok" : undefined });
    else out.push({ text: `${n}     *        *        *     Zeitüberschreitung der Anforderung.`, cls: "err" });
  });
  if (!tr.forward.ok) {
    out.push({ text: `${String(tr.hops.length + 1).padStart(3)}     *        *        *     Zeitüberschreitung der Anforderung.`, cls: "err" });
    if (tr.forward.error) out.push({ text: `ℹ ${tr.forward.error}`, cls: "info" });
  } else if (!tr.reached) out.push({ text: "ℹ Das Ziel wurde erreicht, aber die Antworten kommen nicht zurück (Rückroute fehlt?).", cls: "info" });
  out.push({ text: "" }, { text: "Ablaufverfolgung beendet." });
  onPacket({ forward: tr.forward.trail, back: null, ok: tr.reached, failDev: tr.reached ? undefined : tr.forward.failDev });
  return out;
}
