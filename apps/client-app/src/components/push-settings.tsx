// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Einstellungen > Benachrichtigungen: App mit LT4-Servern koppeln, damit neue
// Benachrichtigungen (Aufgaben, Feedback, Erwähnungen …) als System-Meldung erscheinen.
import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconRefresh, IconTrash } from "@tabler/icons-react";
import {
  isPermissionGranted,
  requestPermission,
} from "@tauri-apps/plugin-notification";
import { useStore } from "../lib/store";
import { appDeviceLabel, errorText, isAndroid, push, type PushServer } from "../lib/native";
import { normalizeServerUrl } from "./settings";

async function ensurePermission(): Promise<boolean> {
  try {
    if (await isPermissionGranted()) return true;
    return (await requestPermission()) === "granted";
  } catch {
    return true; // Plattform ohne Abfrage (z. B. Linux)
  }
}

export function PushSettings() {
  const store = useStore();
  const [servers, setServers] = useState<PushServer[]>([]);
  const [url, setUrl] = useState<string>(
    store.state.servers.find((s) => s.isDefault)?.url ?? store.state.servers[0]?.url ?? "",
  );
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  const load = useCallback(async () => {
    try {
      setServers(await push.list());
    } catch {
      setServers([]);
    }
  }, []);

  useEffect(() => {
    load();
    isPermissionGranted()
      .then((ok) => setDenied(!ok))
      .catch(() => undefined);
  }, [load]);

  const connect = async () => {
    const norm = normalizeServerUrl(url);
    if (!norm) {
      notifications.show({ color: "red", message: "Bitte eine gültige Server-Adresse eingeben." });
      return;
    }
    if (code.replace(/[^A-Za-z0-9]/g, "").length !== 8) {
      notifications.show({ color: "red", message: "Der Kopplungscode hat 8 Zeichen, z. B. ABCD-EF23." });
      return;
    }
    setBusy(true);
    try {
      const ok = await ensurePermission();
      setDenied(!ok);
      const entry = await push.pair(norm, code, appDeviceLabel());
      notifications.show({
        color: "green",
        message: `Verbunden${entry.userName ? ` als ${entry.userName}` : ""}. Neue Benachrichtigungen erscheinen jetzt hier.`,
      });
      setCode("");
      await load();
    } catch (e) {
      notifications.show({ color: "red", title: "Nicht verbunden", message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const serverOptions = store.state.servers.map((s) => ({ value: s.url, label: `${s.name} (${s.url})` }));

  return (
    <Stack>
      <Text size="sm">
        Die App kann Benachrichtigungen eines LT4-Servers (Aufgaben, Feedback, Erwähnungen …) als
        System-Meldung anzeigen. Einen Kopplungscode bekommst du im Web unter{" "}
        <b>Einstellungen &gt; Einstellungen &gt; Push-Benachrichtigungen &gt; LT4-Docs-App verbinden</b>.
      </Text>

      {denied && (
        <Alert color="yellow">
          Benachrichtigungen sind für die App noch nicht erlaubt. Beim Verbinden wird gefragt, sonst in
          den Systemeinstellungen erlauben.
        </Alert>
      )}

      <Group grow align="flex-end">
        {serverOptions.length > 0 ? (
          <Select
            label="Server"
            data={serverOptions}
            value={url}
            onChange={(v) => setUrl(v ?? "")}
            searchable
          />
        ) : (
          <TextInput
            label="Server"
            placeholder="https://newdocmost.lolotron4.de"
            value={url}
            onChange={(e) => setUrl(e.currentTarget.value)}
          />
        )}
        <TextInput
          label="Kopplungscode"
          placeholder="ABCD-EF23"
          value={code}
          onChange={(e) => setCode(e.currentTarget.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && connect()}
          styles={{ input: { fontFamily: "monospace", letterSpacing: 2 } }}
        />
      </Group>
      <Group justify="flex-end">
        <Button onClick={connect} loading={busy}>
          Verbinden
        </Button>
      </Group>

      {servers.length > 0 && (
        <>
          <Group justify="space-between">
            <Text size="sm" fw={500}>
              Verbundene Konten
            </Text>
            <Button
              size="xs"
              variant="default"
              leftSection={<IconRefresh size={14} />}
              onClick={async () => setServers(await push.pollNow())}
            >
              Jetzt abrufen
            </Button>
          </Group>
          <Table verticalSpacing={4}>
            <Table.Tbody>
              {servers.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td>
                    <Text size="sm" fw={500}>
                      {s.userName ?? "Konto"}
                      {s.workspaceName ? ` · ${s.workspaceName}` : ""}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {s.url}
                    </Text>
                    {s.lastError ? (
                      <Badge color="red" variant="light" size="xs" mt={2}>
                        {s.lastError}
                      </Badge>
                    ) : (
                      s.lastOk > 0 && (
                        <Text size="xs" c="dimmed">
                          Zuletzt abgerufen {new Date(s.lastOk * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr
                        </Text>
                      )
                    )}
                  </Table.Td>
                  <Table.Td w={60}>
                    <Switch
                      checked={s.enabled}
                      aria-label="Benachrichtigungen an"
                      onChange={async (e) => {
                        await push.setEnabled(s.id, e.currentTarget.checked);
                        load();
                      }}
                    />
                  </Table.Td>
                  <Table.Td w={40}>
                    <Tooltip label="Verbindung trennen">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label="Verbindung trennen"
                        onClick={async () => {
                          await push.unpair(s.id);
                          load();
                        }}
                      >
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Tooltip>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}

      <Text size="xs" c="dimmed">
        Die App fragt alle 30 Sekunden nach, solange sie läuft (auch wenn sie gesperrt ist). Ist die
        App geschlossen, kommt nichts an.
        {isAndroid()
          ? " Auf Android zuverlässiger: LT4-Docs in Chrome öffnen, als App installieren und dort Push einschalten – das geht auch bei geschlossener App."
          : ""}
      </Text>
    </Stack>
  );
}
