// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Netzwerk-Simulator: Ping Schritt für Schritt (Frame-Ansicht, ARP-Caches,
 * MAC-Tabellen). Texte der Schritte kommen deutsch aus der Simulation.
 */
import { useEffect, useState } from "react";
import { ActionIcon, Button, Group, Text, Tooltip } from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconPlayerPause, IconPlayerPlay, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { type NetDevice, type NetFrame, type NetStep, type NetStepRun } from "@docmost/editor-ext";
import { clsx } from "../science/sci-task";
import classes from "./network.module.css";

const KIND_LABEL: Record<NetStep["kind"], string> = {
  dns: "DNS",
  route: "Routing",
  "arp-req": "ARP",
  "arp-rep": "ARP",
  frame: "Frame",
  forward: "Router",
  deliver: "Ankunft",
  fail: "Fehler",
};

function FrameView({ f }: { f: NetFrame }) {
  const { t } = useTranslation();
  const isNdp = f.etherType === "IPv6" && !!f.arp;
  return (
    <div className={classes.frame}>
      <div className={clsx(classes.frameLayer, classes.frameL2)}>
        <div className={classes.frameLayerTitle}>{t("Layer 2 – Ethernet frame")}</div>
        <div className={classes.frameRow}>
          <span>{t("Destination MAC")}</span>
          <code>{f.dstMac}</code>
        </div>
        <div className={classes.frameRow}>
          <span>{t("Source MAC")}</span>
          <code>{f.srcMac}</code>
        </div>
        {f.vlan ? (
          <div className={classes.frameRow}>
            <span>{t("VLAN tag (802.1Q)")}</span>
            <code>{f.vlan}</code>
          </div>
        ) : null}
        <div className={classes.frameRow}>
          <span>{t("Type")}</span>
          <code>{f.etherType}</code>
        </div>
      </div>
      {f.srcIp && (
        <div className={clsx(classes.frameLayer, classes.frameL3)}>
          <div className={classes.frameLayerTitle}>{t("Layer 3 – IP packet")}</div>
          <div className={classes.frameRow}>
            <span>{t("Source IP")}</span>
            <code>{f.srcIp}</code>
          </div>
          <div className={classes.frameRow}>
            <span>{t("Destination IP")}</span>
            <code>{f.dstIp}</code>
          </div>
          {f.ttl !== undefined && (
            <div className={classes.frameRow}>
              <span>{f.etherType === "IPv6" ? t("Hop limit") : "TTL"}</span>
              <code>{f.ttl}</code>
            </div>
          )}
          {f.proto && (
            <div className={classes.frameRow}>
              <span>{t("Content")}</span>
              <code>{f.proto}</code>
            </div>
          )}
        </div>
      )}
      {f.arp && (
        <div className={clsx(classes.frameLayer, classes.frameArp)}>
          <div className={classes.frameLayerTitle}>
            {isNdp ? "NDP" : "ARP"} – {f.arp.op === "request" ? t("Request") : t("Reply")}
          </div>
          <div className={classes.frameRow}>
            <span>{t("Sender")}</span>
            <code>
              {f.arp.senderIp} / {f.arp.senderMac}
            </code>
          </div>
          <div className={classes.frameRow}>
            <span>{t("Wanted")}</span>
            <code>
              {f.arp.targetIp} / {f.arp.op === "request" ? "?" : f.arp.targetMac}
            </code>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NetworkStepsPanel(props: {
  run: NetStepRun;
  title: string;
  index: number;
  devices: NetDevice[];
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { run, index } = props;
  const step = run.steps[index];
  const [playing, setPlaying] = useState(false);
  const last = run.steps.length - 1;
  const label = (id: string) => props.devices.find((d) => d.id === id)?.label ?? id;

  useEffect(() => {
    if (!playing) return;
    if (index >= last) {
      setPlaying(false);
      return;
    }
    const tm = window.setTimeout(() => props.onIndex(index + 1), 2200);
    return () => window.clearTimeout(tm);
  }, [playing, index, last]);

  if (!step) {
    return (
      <div className={classes.steps} data-network-interactive>
        <Group justify="space-between">
          <Text size="sm" c="red">
            {run.error ?? t("Nothing to show.")}
          </Text>
          <ActionIcon variant="subtle" color="gray" onClick={props.onClose} aria-label={t("Close")}>
            <IconX size={16} />
          </ActionIcon>
        </Group>
      </div>
    );
  }
  const kindCls =
    step.kind === "fail"
      ? classes.stepKindFail
      : step.kind === "arp-req" || step.kind === "arp-rep"
        ? classes.stepKindArp
        : step.reply
          ? classes.stepKindReply
          : undefined;
  const macTables = step.macTables.filter((m) => m.rows.length);
  const arpTables = step.arpTables.filter((m) => m.rows.length);

  return (
    <div className={classes.steps} data-network-interactive>
      <div className={classes.stepHead}>
        <Text size="sm" fw={700}>
          {props.title}
        </Text>
        <Text size="xs" c="dimmed">
          {t("Step {{n}} of {{total}}", { n: index + 1, total: run.steps.length })}
        </Text>
        <Group gap={4} ml="auto" wrap="nowrap">
          <Tooltip label={t("Previous step")} withArrow>
            <ActionIcon variant="default" disabled={index <= 0} onClick={() => (setPlaying(false), props.onIndex(index - 1))} aria-label={t("Previous step")}>
              <IconChevronLeft size={16} />
            </ActionIcon>
          </Tooltip>
          <Button
            size="compact-sm"
            variant="light"
            leftSection={playing ? <IconPlayerPause size={14} /> : <IconPlayerPlay size={14} />}
            onClick={() => {
              if (!playing && index >= last) props.onIndex(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? t("Pause") : t("Play")}
          </Button>
          <Tooltip label={t("Next step")} withArrow>
            <ActionIcon variant="filled" disabled={index >= last} onClick={() => (setPlaying(false), props.onIndex(index + 1))} aria-label={t("Next step")}>
              <IconChevronRight size={16} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t("Close")} withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={props.onClose} aria-label={t("Close")}>
              <IconX size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>
      <Group gap={6} mt={6} wrap="nowrap" align="center">
        <span className={clsx(classes.stepKind, kindCls)}>{step.reply && step.kind !== "fail" ? `${KIND_LABEL[step.kind]} ↩` : KIND_LABEL[step.kind]}</span>
        <Text size="sm" fw={600}>
          {step.title}
        </Text>
      </Group>
      {step.lines.map((l, i) => (
        <Text size="sm" key={i} mt={2}>
          {l}
        </Text>
      ))}
      {step.switchNotes.map((l, i) => (
        <Text size="sm" key={`s${i}`} mt={2} c="dimmed">
          ⇄ {l}
        </Text>
      ))}
      {(step.frame || macTables.length > 0 || arpTables.length > 0) && (
        <div className={classes.stepGrid}>
          {step.frame && <FrameView f={step.frame} />}
          {macTables.map((m) => (
            <div key={m.dev}>
              <Text size="xs" fw={700}>
                {t("MAC address table of {{name}}", { name: label(m.dev) })}
              </Text>
              <table className={classes.tableMini}>
                <thead>
                  <tr>
                    <th>MAC</th>
                    <th>Port</th>
                  </tr>
                </thead>
                <tbody>
                  {m.rows.map((r) => (
                    <tr key={r.mac}>
                      <td>
                        <code>{r.mac}</code>
                      </td>
                      <td>{r.port}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          {arpTables.map((m) => (
            <div key={m.dev}>
              <Text size="xs" fw={700}>
                {t("ARP cache of {{name}}", { name: label(m.dev) })}
              </Text>
              <table className={classes.tableMini}>
                <thead>
                  <tr>
                    <th>{t("IP address")}</th>
                    <th>MAC</th>
                  </tr>
                </thead>
                <tbody>
                  {m.rows.map((r) => (
                    <tr key={r.ip}>
                      <td>
                        <code>{r.ip}</code>
                      </td>
                      <td>
                        <code>{r.mac}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
