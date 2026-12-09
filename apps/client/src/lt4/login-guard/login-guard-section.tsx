// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Einstellungen > Sicherheit > Anmeldeschutz: Drosselung pausieren, IP-Register,
// gesperrte IPs und Konten freigeben.
import { useState } from "react";
import { Alert, Badge, Button, Group, ScrollArea, Select, Stack, Table, Text, Title, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@/lib/api-client";
import { formatFullDateTime, timeAgo } from "@/lib/time.ts";

type LoginIpEntry = {
  ip: string;
  attempts: number;
  failures: number;
  successes: number;
  lastSeen: string | null;
  accounts: string[];
  blocked: boolean;
  blockedForSeconds: number;
};

type LockedAccount = { identifier: string; failures: number; locked: boolean; expiresInSeconds: number };

type LoginGuardStatus = {
  paused: boolean;
  pausedUntil: string | null;
  maxPauseMinutes: number;
  limits: { ipPerMinute: number; accountPerMinute: number; lockAttempts: number; lockMinutes: number };
  ips: LoginIpEntry[];
  accounts: LockedAccount[];
};

const KEY = ["lt4-login-guard"];
const getStatus = async () => (await api.post<LoginGuardStatus>("/login-guard/status")).data;

const errorMessage = (err: any) => {
  const msg = err?.response?.data?.message ?? err?.message;
  return Array.isArray(msg) ? msg.join(", ") : msg;
};

const PAUSE_OPTIONS = [
  { value: "15", label: "15 min" },
  { value: "60", label: "1 h" },
  { value: "240", label: "4 h" },
  { value: "1440", label: "24 h" },
];

/** Konten ohne E-Mail heißen intern name@benutzer.invalid; angezeigt wird nur der Name. */
const showAccount = (id: string) => id.replace(/@benutzer\.invalid$/i, "");

function seconds(s: number) {
  if (s >= 60) return `${Math.ceil(s / 60)} min`;
  return `${s} s`;
}

export function LoginGuardSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: KEY,
    queryFn: getStatus,
    refetchInterval: 10_000,
    retry: false,
  });
  const [minutes, setMinutes] = useState("60");
  const [busy, setBusy] = useState<string | null>(null);

  if (isError || !data) return null;

  const run = async (id: string, url: string, body: Record<string, unknown>, message: string) => {
    setBusy(id);
    try {
      await api.post(url, body);
      notifications.show({ message });
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (err) {
      notifications.show({ message: t(errorMessage(err) ?? "Error"), color: "red" });
    } finally {
      setBusy(null);
    }
  };

  const blockedCount = data.ips.filter((e) => e.blocked).length;
  const lockedCount = data.accounts.filter((a) => a.locked).length;

  return (
    <Stack gap="sm">
      <div>
        <Title order={4}>{t("Login protection")}</Title>
        <Text size="sm" c="dimmed">
          {t(
            "Limits sign-in attempts: {{ip}} per minute per IP address, {{account}} per minute per IP and account. After {{attempts}} wrong passwords an account is locked for {{minutes}} minutes.",
            {
              ip: data.limits.ipPerMinute,
              account: data.limits.accountPerMinute,
              attempts: data.limits.lockAttempts,
              minutes: data.limits.lockMinutes,
            },
          )}
        </Text>
      </div>

      {data.paused ? (
        <Alert color="orange" title={t("Login protection is paused")}>
          <Stack gap="xs">
            <Text size="sm">
              {t("Until {{time}}. Afterwards it switches back on by itself.", {
                time: formatFullDateTime(new Date(data.pausedUntil!)),
              })}
            </Text>
            <Group>
              <Button
                size="xs"
                color="orange"
                loading={busy === "resume"}
                onClick={() => run("resume", "/login-guard/resume", {}, t("Login protection is active again"))}
              >
                {t("Switch on now")}
              </Button>
            </Group>
          </Stack>
        </Alert>
      ) : (
        <Group align="end">
          <Select
            label={t("Pause temporarily")}
            data={PAUSE_OPTIONS}
            value={minutes}
            onChange={(v) => setMinutes(v ?? "60")}
            w={140}
            allowDeselect={false}
          />
          <Button
            variant="default"
            loading={busy === "pause"}
            onClick={() =>
              run("pause", "/login-guard/pause", { minutes: Number(minutes) }, t("Login protection paused"))
            }
          >
            {t("Pause")}
          </Button>
        </Group>
      )}

      <Group justify="space-between" mt="sm">
        <Group gap="xs">
          <Text fw={500}>{t("IP addresses (last 24 hours)")}</Text>
          {blockedCount > 0 && (
            <Badge color="red" variant="light">
              {t("{{count}} blocked", { count: blockedCount })}
            </Badge>
          )}
        </Group>
        <Button
          size="xs"
          variant="default"
          disabled={blockedCount === 0}
          loading={busy === "reset-all"}
          onClick={() => run("reset-all", "/login-guard/reset-all-ips", {}, t("All IP addresses released"))}
        >
          {t("Release all")}
        </Button>
      </Group>
      {data.ips.length === 0 ? (
        <Text size="sm" c="dimmed">
          {t("No sign-in attempts yet.")}
        </Text>
      ) : (
        <ScrollArea.Autosize mah={420}>
        <Table.ScrollContainer minWidth={560}>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t("IP address")}</Table.Th>
                <Table.Th>{t("Attempts")}</Table.Th>
                <Table.Th>{t("Accounts")}</Table.Th>
                <Table.Th>{t("Last attempt")}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.ips.map((e) => (
                <Table.Tr key={e.ip}>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Text size="sm" ff="monospace">
                        {e.ip}
                      </Text>
                      {e.blocked && (
                        <Badge color="red" size="sm" variant="light">
                          {t("blocked {{time}}", { time: seconds(e.blockedForSeconds) })}
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Tooltip label={t("successful / failed")}>
                      <Text size="sm">
                        <Text span c="teal" inherit>
                          {e.successes}
                        </Text>
                        {" / "}
                        <Text span c={e.failures ? "red" : undefined} inherit>
                          {e.failures}
                        </Text>
                      </Text>
                    </Tooltip>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" lineClamp={1} maw={220}>
                      {e.accounts.map(showAccount).join(", ") || "–"}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{e.lastSeen ? timeAgo(new Date(e.lastSeen)) : "–"}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Button
                      size="compact-xs"
                      variant={e.blocked ? "filled" : "subtle"}
                      loading={busy === `ip:${e.ip}`}
                      onClick={() =>
                        run(`ip:${e.ip}`, "/login-guard/reset-ip", { ip: e.ip }, t("IP address released"))
                      }
                    >
                      {t("Release")}
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        </ScrollArea.Autosize>
      )}

      {data.accounts.length > 0 && (
        <>
          <Group justify="space-between" mt="sm">
            <Group gap="xs">
              <Text fw={500}>{t("Accounts with wrong passwords")}</Text>
              {lockedCount > 0 && (
                <Badge color="red" variant="light">
                  {t("{{count}} locked", { count: lockedCount })}
                </Badge>
              )}
            </Group>
            <Button
              size="xs"
              variant="default"
              loading={busy === "unlock-all"}
              onClick={() =>
                run("unlock-all", "/login-guard/unlock-all-accounts", {}, t("All accounts unlocked"))
              }
            >
              {t("Unlock all")}
            </Button>
          </Group>
          <Table verticalSpacing="xs" striped>
            <Table.Tbody>
              {data.accounts.map((a) => (
                <Table.Tr key={a.identifier}>
                  <Table.Td>
                    <Text size="sm">{showAccount(a.identifier)}</Text>
                  </Table.Td>
                  <Table.Td>
                    {a.locked ? (
                      <Badge color="red" size="sm" variant="light">
                        {t("locked {{time}}", { time: seconds(a.expiresInSeconds) })}
                      </Badge>
                    ) : (
                      <Text size="sm" c="dimmed">
                        {t("{{count}} of {{max}} wrong", { count: a.failures, max: data.limits.lockAttempts })}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td align="right">
                    <Button
                      size="compact-xs"
                      variant={a.locked ? "filled" : "subtle"}
                      loading={busy === `acc:${a.identifier}`}
                      onClick={() =>
                        run(
                          `acc:${a.identifier}`,
                          "/login-guard/unlock-account",
                          { identifier: a.identifier },
                          t("Account unlocked"),
                        )
                      }
                    >
                      {t("Unlock account")}
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}
      <Text size="xs" c="dimmed">
        {t(
          "Shows only IPs as the server sees them. If every entry has the same 172.x address, all users share one counter (see docs/lt4/login-drosselung.md).",
        )}
      </Text>
    </Stack>
  );
}
