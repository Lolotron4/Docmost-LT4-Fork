// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Darstellung des Minecraft-Server-Status-Blocks. Wird von der Web-Version und
 * der LT4-Docs-App genutzt, darum nur relative Importe. Woher der Status kommt,
 * entscheidet der Aufrufer über `fetchStatus` (Web: LT4-Server, App: direkt).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Group, Loader, Progress, Text, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconCopy,
  IconCube,
  IconPencil,
  IconRefresh,
  IconUsers,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type McStatusResult,
  type MinecraftStatusAttributes,
  formatMcAddress,
  normalizeMcEdition,
  parseMcMotd,
} from "@docmost/editor-ext";
import MinecraftStatusEditModal from "./minecraft-status-edit-modal";
import classes from "./minecraft-status.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

export type McFetch = (
  attrs: Pick<MinecraftStatusAttributes, "host" | "port" | "edition" | "blockId">,
  force: boolean,
) => Promise<McStatusResult>;

type Props = NodeViewProps & {
  fetchStatus: McFetch;
  canEdit: boolean;
  /** Hinweis bei gesperrten privaten Adressen (nur Web) */
  privateHint?: boolean;
};

export function MinecraftMotd({ motd }: { motd: string }) {
  const lines = parseMcMotd(motd);
  if (!lines.length) return null;
  return (
    <div className={classes.motd}>
      {lines.map((segs, i) => (
        <div key={i} className={classes.motdLine}>
          {segs.map((s, j) => (
            <span
              key={j}
              className={clsx(s.obfuscated && classes.obfuscated)}
              style={{
                color: s.color ?? undefined,
                fontWeight: s.bold ? 700 : undefined,
                fontStyle: s.italic ? "italic" : undefined,
                textDecoration:
                  [s.underline && "underline", s.strike && "line-through"].filter(Boolean).join(" ") ||
                  undefined,
              }}
            >
              {s.obfuscated ? s.text.replace(/\S/g, "▒") : s.text}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

function PingBars({ ms }: { ms: number | null }) {
  const level = ms == null ? 0 : ms < 80 ? 4 : ms < 150 ? 3 : ms < 300 ? 2 : 1;
  return (
    <span className={classes.bars} aria-hidden>
      {[1, 2, 3, 4].map((b) => (
        <span
          key={b}
          className={clsx(classes.bar, b <= level && classes[`bar${level}`])}
          style={{ height: 4 + b * 3 }}
        />
      ))}
    </span>
  );
}

export function errorText(t: (k: string) => string, err: McStatusResult["error"]) {
  switch (err) {
    case "not_found":
      return t("The server address could not be found.");
    case "blocked":
      return t("This address is in a private network and may not be queried by this server.");
    case "timeout":
      return t("The server did not answer in time.");
    case "protocol":
      return t("Something answered, but it is not a Minecraft server.");
    case "invalid":
      return t("The server address is invalid.");
    case "unavailable":
      return t("The status cannot be checked here.");
    default:
      return t("The server is not reachable.");
  }
}

function fmtTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export default function MinecraftStatusBlock(props: Props) {
  const { node, editor, selected, updateAttributes, fetchStatus, canEdit, privateHint } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as MinecraftStatusAttributes;
  const edition = normalizeMcEdition(attrs.edition);
  const host = String(attrs.host || "");
  const port = Number(attrs.port) || 0;
  const address = formatMcAddress(host, port, edition);

  const [result, setResult] = useState<McStatusResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const reqRef = useRef(0);

  const load = useCallback(
    async (force: boolean) => {
      if (!host) return;
      const id = ++reqRef.current;
      setLoading(true);
      try {
        const r = await fetchStatus({ host, port, edition, blockId: attrs.blockId }, force);
        if (id !== reqRef.current) return;
        setResult(r);
        setFailed(null);
      } catch (e: any) {
        if (id !== reqRef.current) return;
        const status = e?.response?.status;
        setFailed(
          status === 429
            ? t("Too many checks. Please wait a moment.")
            : t("The status could not be loaded."),
        );
      } finally {
        if (id === reqRef.current) setLoading(false);
      }
    },
    [host, port, edition, attrs.blockId, fetchStatus],
  );

  // Erste Abfrage und bei geänderter Adresse
  useEffect(() => {
    setResult(null);
    setFailed(null);
    if (host) load(false);
  }, [host, port, edition]);

  // Automatisch aktualisieren, solange der Tab sichtbar ist
  useEffect(() => {
    const sec = Number(attrs.refreshSec) || 0;
    if (!host || sec <= 0) return;
    const tick = () => {
      if (document.visibilityState === "visible") load(false);
    };
    const iv = window.setInterval(tick, sec * 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [host, attrs.refreshSec, load]);

  // Nach dem Einfügen gleich die Einstellungen öffnen
  useEffect(() => {
    const storage = (editor.storage as any)?.minecraftStatus;
    if (storage?.autoOpenId && storage.autoOpenId === attrs.blockId && canEdit) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [attrs.blockId]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Zwischenablage nicht erlaubt */
    }
  };

  const online = !!result?.online;
  const checking = loading && !result;
  const playersOnline = result?.playersOnline ?? 0;
  const playersMax = result?.playersMax ?? 0;
  const names = result?.players ?? [];
  const hiddenCount = Math.max(0, playersOnline - names.length);
  const title = attrs.title?.trim() || address || t("Minecraft server");

  let badge = (
    <Badge color="gray" variant="light" leftSection={<Loader size={10} color="gray" />}>
      {t("Checking …")}
    </Badge>
  );
  if (!host) badge = <Badge color="gray" variant="light">{t("No address")}</Badge>;
  else if (failed && !result) badge = <Badge color="gray" variant="light">{t("Unknown")}</Badge>;
  else if (result && online)
    badge = (
      <Badge color="green" variant="light" leftSection={<span className={clsx(classes.dot, classes.dotOn)} />}>
        {t("Online")}
      </Badge>
    );
  else if (result)
    badge = (
      <Badge color="red" variant="light" leftSection={<span className={clsx(classes.dot, classes.dotOff)} />}>
        {t("Offline")}
      </Badge>
    );

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && editor.isEditable && classes.selected)}
      contentEditable={false}
      data-block-id={attrs.blockId}
      data-mc-online={result ? String(online) : undefined}
    >
      <Group justify="space-between" wrap="nowrap" gap="sm" className={classes.header}>
        <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
          {result?.favicon ? (
            <img src={result.favicon} alt="" className={classes.favicon} />
          ) : (
            <span className={classes.iconBox}>
              <IconCube size={26} stroke={1.6} />
            </span>
          )}
          <div style={{ minWidth: 0 }}>
            <Text fw={700} size="lg" truncate>
              {title}
            </Text>
            <Group gap={6} wrap="nowrap">
              <Text size="xs" c="dimmed">
                {edition === "bedrock" ? "Bedrock Edition" : "Java Edition"}
              </Text>
              {attrs.showVersion !== false && online && result?.version && (
                <Text size="xs" c="dimmed" truncate>
                  · {result.version}
                </Text>
              )}
            </Group>
          </div>
        </Group>
        <Group gap={6} wrap="nowrap" data-mc-interactive>
          {badge}
          {host && (
            <Tooltip label={t("Check now")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => load(true)}
                loading={loading && !!result}
                aria-label={t("Check now")}
              >
                <IconRefresh size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canEdit && (
            <Tooltip label={t("Edit")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {!host && (
        <Text size="sm" c="dimmed" py="xs">
          {canEdit
            ? t("Enter the address of your Minecraft server with the pencil.")
            : t("No server address has been set yet.")}
        </Text>
      )}

      {host && checking && (
        <Text size="sm" c="dimmed" py="xs">
          {t("Asking the server …")}
        </Text>
      )}

      {host && failed && !result && (
        <Text size="sm" c="dimmed" py="xs">
          {failed}
        </Text>
      )}

      {result && !online && (
        <div className={classes.offline}>
          <Text size="sm">{errorText(t, result.error)}</Text>
          {result.error === "blocked" && canEdit && privateHint && (
            <Text size="xs" c="dimmed" mt={4}>
              {t("Admins can allow this with LT4_MINECRAFT_ALLOW_PRIVATE=true (see docs/lt4/minecraft-status.md).")}
            </Text>
          )}
        </div>
      )}

      {result && online && (
        <>
          {attrs.showMotd !== false && result.motd && <MinecraftMotd motd={result.motd} />}

          <div className={classes.stats}>
            {attrs.showPlayers !== false && (
              <div className={classes.stat}>
                <Group gap={6} wrap="nowrap">
                  <IconUsers size={16} className={classes.statIcon} />
                  <Text size="sm" fw={600}>
                    {t("{{online}} of {{max}} players", { online: playersOnline, max: playersMax })}
                  </Text>
                </Group>
                <Progress
                  value={playersMax > 0 ? Math.min(100, (playersOnline / playersMax) * 100) : 0}
                  size="sm"
                  color="green"
                  mt={6}
                />
              </div>
            )}
            <div className={classes.statSmall}>
              <Group gap={6} wrap="nowrap">
                <PingBars ms={result.latencyMs} />
                <Text size="sm">{result.latencyMs != null ? `${result.latencyMs} ms` : "–"}</Text>
              </Group>
              <Text size="xs" c="dimmed">
                {t("Ping")}
              </Text>
            </div>
            {edition === "bedrock" && result.gameMode && (
              <div className={classes.statSmall}>
                <Text size="sm">{result.gameMode}</Text>
                <Text size="xs" c="dimmed">
                  {t("Game mode")}
                </Text>
              </div>
            )}
          </div>

          {attrs.showPlayers !== false && attrs.showNames !== false && edition === "java" && playersOnline > 0 && (
            <div className={classes.names}>
              {names.map((n) => (
                <span key={n} className={classes.name}>
                  <span className={classes.nameAvatar} style={{ background: nameColor(n) }}>
                    {n.slice(0, 1).toUpperCase()}
                  </span>
                  {n}
                </span>
              ))}
              {hiddenCount > 0 && names.length > 0 && (
                <Text size="xs" c="dimmed" component="span">
                  {t("+{{count}} more", { count: hiddenCount })}
                </Text>
              )}
              {names.length === 0 && (
                <Text size="xs" c="dimmed" component="span">
                  {t("The server does not show player names.")}
                </Text>
              )}
            </div>
          )}
        </>
      )}

      {host && (attrs.showAddress !== false || result) && (
        <Group justify="space-between" gap="xs" className={classes.footer} wrap="wrap">
          {attrs.showAddress !== false ? (
            <Group gap={4} wrap="nowrap" data-mc-interactive>
              <code className={classes.address}>{address}</code>
              <Tooltip label={copied ? t("Copied") : t("Copy address")} withArrow>
                <ActionIcon size="sm" variant="subtle" color={copied ? "green" : "gray"} onClick={copy} aria-label={t("Copy address")}>
                  {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                </ActionIcon>
              </Tooltip>
            </Group>
          ) : (
            <span />
          )}
          {result && (
            <Text size="xs" c="dimmed">
              {t("Checked at {{time}}", { time: fmtTime(result.checkedAt) })}
              {Number(attrs.refreshSec) > 0 && ` · ${t("updates every {{sec}} s", { sec: attrs.refreshSec })}`}
            </Text>
          )}
        </Group>
      )}

      {editOpen && (
        <MinecraftStatusEditModal
          opened={editOpen}
          attrs={attrs}
          fetchStatus={fetchStatus}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function nameColor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}
