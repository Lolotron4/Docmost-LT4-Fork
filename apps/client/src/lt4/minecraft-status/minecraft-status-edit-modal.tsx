// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Minecraft-Status-Blocks: Titel, Adresse, Edition, was
 * angezeigt wird und wie oft neu geprüft wird. "Verbindung testen" fragt den
 * Server sofort ab. Wird auch von der LT4-Docs-App genutzt (nur relative Importe).
 */
import { useState } from "react";
import {
  Alert,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type McEdition,
  type McStatusResult,
  type MinecraftStatusAttributes,
  MC_DEFAULT_PORT,
  MC_REFRESH_CHOICES_SEC,
  formatMcAddress,
  normalizeMcEdition,
  parseMcAddress,
  stripMcCodes,
} from "@docmost/editor-ext";
import type { McFetch } from "./minecraft-status-block";
import { errorText } from "./minecraft-status-block";

type Props = {
  opened: boolean;
  attrs: MinecraftStatusAttributes;
  fetchStatus: McFetch;
  onClose: () => void;
  onSave: (next: Partial<MinecraftStatusAttributes>) => void;
};

export default function MinecraftStatusEditModal({ opened, attrs, fetchStatus, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [edition, setEdition] = useState<McEdition>(normalizeMcEdition(attrs.edition));
  const [address, setAddress] = useState(
    formatMcAddress(attrs.host || "", Number(attrs.port) || 0, normalizeMcEdition(attrs.edition)),
  );
  const [showPlayers, setShowPlayers] = useState(attrs.showPlayers !== false);
  const [showNames, setShowNames] = useState(attrs.showNames !== false);
  const [showMotd, setShowMotd] = useState(attrs.showMotd !== false);
  const [showVersion, setShowVersion] = useState(attrs.showVersion !== false);
  const [showAddress, setShowAddress] = useState(attrs.showAddress !== false);
  const [refreshSec, setRefreshSec] = useState(String(Number(attrs.refreshSec) || 0));
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<McStatusResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const parsed = address.trim() ? parseMcAddress(address) : null;
  const addressError = address.trim() && !parsed ? t("Please enter a valid address, e.g. play.example.com or 1.2.3.4:25565") : null;

  const runTest = async () => {
    if (!parsed) return;
    setTesting(true);
    setTest(null);
    setTestError(null);
    try {
      setTest(await fetchStatus({ host: parsed.host, port: parsed.port, edition, blockId: attrs.blockId }, true));
    } catch {
      setTestError(t("The status could not be loaded."));
    } finally {
      setTesting(false);
    }
  };

  const save = () => {
    onSave({
      title: title.trim(),
      host: parsed?.host ?? "",
      port: parsed?.port ?? 0,
      edition,
      showPlayers,
      showNames,
      showMotd,
      showVersion,
      showAddress,
      refreshSec: Number(refreshSec) || 0,
    });
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("Minecraft server status")} size="lg" centered>
      <Stack gap="md">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Our survival server")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          maxLength={120}
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            {t("Edition")}
          </Text>
          <SegmentedControl
            fullWidth
            value={edition}
            onChange={(v) => {
              setEdition(v as McEdition);
              setTest(null);
            }}
            data={[
              { value: "java", label: "Java Edition" },
              { value: "bedrock", label: "Bedrock Edition" },
            ]}
          />
        </div>
        <TextInput
          label={t("Server address")}
          description={t("Without a port, {{port}} is used (Java also follows SRV records).", {
            port: MC_DEFAULT_PORT[edition],
          })}
          placeholder="play.example.com"
          value={address}
          onChange={(e) => {
            setAddress(e.currentTarget.value);
            setTest(null);
          }}
          error={addressError}
          data-autofocus
        />
        <Group gap="sm" align="center">
          <Button variant="light" onClick={runTest} loading={testing} disabled={!parsed}>
            {t("Test connection")}
          </Button>
          {test && test.online && (
            <Text size="sm" c="green">
              {t("Online")} · {test.version || ""} · {t("{{online}} of {{max}} players", { online: test.playersOnline ?? 0, max: test.playersMax ?? 0 })}
              {test.motd ? ` · ${stripMcCodes(test.motd).split("\n")[0].slice(0, 60)}` : ""}
            </Text>
          )}
          {test && !test.online && (
            <Text size="sm" c="red">
              {errorText(t, test.error)}
            </Text>
          )}
          {testError && (
            <Text size="sm" c="red">
              {testError}
            </Text>
          )}
        </Group>

        <Stack gap={8}>
          <Text size="sm" fw={500}>
            {t("Show")}
          </Text>
          <Switch label={t("Message of the day (MOTD)")} checked={showMotd} onChange={(e) => setShowMotd(e.currentTarget.checked)} />
          <Switch label={t("Player count")} checked={showPlayers} onChange={(e) => setShowPlayers(e.currentTarget.checked)} />
          <Switch
            label={t("Names of players online")}
            description={t("Only if the server shares them (Java, up to 12 names).")}
            checked={showNames && showPlayers}
            disabled={!showPlayers}
            onChange={(e) => setShowNames(e.currentTarget.checked)}
          />
          <Switch label={t("Version")} checked={showVersion} onChange={(e) => setShowVersion(e.currentTarget.checked)} />
          <Switch
            label={t("Address with copy button")}
            checked={showAddress}
            onChange={(e) => setShowAddress(e.currentTarget.checked)}
          />
        </Stack>

        <Select
          label={t("Update automatically")}
          value={refreshSec}
          onChange={(v) => setRefreshSec(v ?? "0")}
          allowDeselect={false}
          data={[
            ...MC_REFRESH_CHOICES_SEC.map((s) => ({
              value: String(s),
              label:
                s < 60
                  ? t("every {{sec}} seconds", { sec: s })
                  : s === 60
                    ? t("every minute")
                    : t("every {{min}} minutes", { min: s / 60 }),
            })),
            { value: "0", label: t("only with the button") },
          ]}
          comboboxProps={{ withinPortal: true }}
        />

        {edition === "bedrock" && (
          <Alert variant="light" color="gray">
            {t("Bedrock servers do not share player names, only the number of players.")}
          </Alert>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save} disabled={!!addressError}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
