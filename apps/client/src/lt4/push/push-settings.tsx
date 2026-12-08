// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Einstellungen > Einstellungen: Push-Benachrichtigungen pro Person und Gerät.
import { useCallback, useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Checkbox,
  Code,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconBellRinging,
  IconDeviceDesktop,
  IconDeviceMobile,
  IconInfoCircle,
  IconLink,
  IconTrash,
  IconWorld,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import dayjs from "dayjs";
import {
  PUSH_CATEGORIES,
  createPairCode,
  getPushInfo,
  removePushDevice,
  savePushSettings,
  sendPushTest,
  subscribePush,
  unsubscribePush,
  type IPushInfo,
  type IPushSettings,
  type PushCategory,
} from "./push-service";
import {
  currentSubscription,
  deviceLabel,
  pushSupport,
  subscribeBrowser,
  unsubscribeBrowser,
} from "./push-browser";

const CATEGORY_LABELS: Record<PushCategory, string> = {
  mentions: "Mentions",
  comments: "Comments",
  pageUpdates: "Page updates",
  tasks: "Tasks and due dates",
  feedback: "Feedback and grading",
  readConfirm: "Read confirmations",
  access: "Page access",
  reviews: "Page reviews",
  system: "System messages",
  other: "Other",
};

export default function Lt4PushSettings() {
  const { t } = useTranslation();
  const [info, setInfo] = useState<IPushInfo | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pair, setPair] = useState<{ code: string; expiresAt: string; serverUrl: string } | null>(null);
  const support = pushSupport();

  const load = useCallback(async () => {
    try {
      const sub = await currentSubscription();
      setInfo(await getPushInfo(sub?.endpoint));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (patch: Partial<IPushSettings>) => {
    if (!info) return;
    const next = { ...info.settings, ...patch };
    setInfo({ ...info, settings: next });
    try {
      const saved = await savePushSettings(next);
      setInfo((cur) => (cur ? { ...cur, settings: saved } : cur));
    } catch {
      notifications.show({ color: "red", message: t("Failed to save") });
      load();
    }
  };

  const toggleThisDevice = async (on: boolean) => {
    if (!info?.publicKey) return;
    setBusy(true);
    try {
      if (on) {
        const res = await subscribeBrowser(info.publicKey);
        if (!res.ok) {
          notifications.show({
            color: "red",
            message:
              (res as { reason?: string }).reason === "denied"
                ? t("Notifications are blocked in this browser. Allow them in the site settings and try again.")
                : t("Could not turn on push notifications on this device."),
          });
          return;
        }
        await subscribePush({
          endpoint: res.endpoint,
          p256dh: res.p256dh,
          auth: res.auth,
          label: deviceLabel(),
        });
      } else {
        const endpoint = await unsubscribeBrowser();
        if (endpoint) await unsubscribePush(endpoint);
      }
      await load();
    } catch (err: any) {
      notifications.show({
        color: "red",
        message: err?.response?.data?.message || t("Could not turn on push notifications on this device."),
      });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    try {
      const res = await sendPushTest();
      notifications.show({
        message:
          res.web + res.apps === 0
            ? t("No device is set up for push notifications yet.")
            : t("Test sent to {{web}} browser(s) and {{apps}} app(s).", res),
      });
    } catch {
      notifications.show({ color: "red", message: t("Failed to send") });
    }
  };

  const removeDevice = async (id: string) => {
    await removePushDevice(id);
    load();
  };

  const startPairing = async () => {
    try {
      setPair(await createPairCode());
      load();
    } catch (err: any) {
      notifications.show({ color: "red", message: err?.response?.data?.message || t("Failed") });
    }
  };

  if (error) return null;

  const thisDeviceOn = !!info?.devices.some((d) => d.current);
  const settings = info?.settings;
  const devices = info?.devices.filter((d) => d.paired) ?? [];
  const quietOn = !!settings?.quietFrom && !!settings?.quietTo;

  return (
    <Stack gap="sm" data-testid="lt4-push-settings">
      <div>
        <Title order={4}>{t("Push notifications")}</Title>
        <Text size="sm" c="dimmed">
          {t("Get your notifications on this device even when LT4-Docs is closed.")}
        </Text>
      </div>

      {info && !info.enabled && (
        <Alert color="gray" icon={<IconInfoCircle size={18} />}>
          {t("Push notifications are turned off on this server.")}
        </Alert>
      )}

      {info?.enabled && (
        <>
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <div>
              <Text size="sm" fw={500}>
                {t("This device")}
              </Text>
              <Text size="xs" c="dimmed">
                {deviceLabel()}
              </Text>
            </div>
            <Switch
              checked={thisDeviceOn}
              disabled={busy || support !== "ok"}
              onChange={(e) => toggleThisDevice(e.currentTarget.checked)}
              aria-label={t("Push notifications on this device")}
            />
          </Group>

          {support === "ios-install" && (
            <Alert color="blue" icon={<IconInfoCircle size={18} />}>
              {t("On iPhone and iPad, add LT4-Docs to the home screen first (Share > Add to Home Screen), then open it from there.")}
            </Alert>
          )}
          {support === "insecure" && (
            <Alert color="yellow" icon={<IconInfoCircle size={18} />}>
              {t("Push notifications need an HTTPS address.")}
            </Alert>
          )}
          {support === "unsupported" && (
            <Alert color="gray" icon={<IconInfoCircle size={18} />}>
              {t("This browser does not support push notifications.")}
            </Alert>
          )}
          {support === "dev" && (
            <Alert color="gray" icon={<IconInfoCircle size={18} />}>
              {t("Push notifications only work in the built app (not in the development server).")}
            </Alert>
          )}

          {settings && (
            <>
              <Text size="sm" fw={500} mt="xs">
                {t("What should be sent?")}
              </Text>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing={6} verticalSpacing={6}>
                {PUSH_CATEGORIES.map((key) => (
                  <Checkbox
                    key={key}
                    size="sm"
                    label={t(CATEGORY_LABELS[key])}
                    checked={settings.categories[key]}
                    onChange={(e) =>
                      update({
                        categories: { ...settings.categories, [key]: e.currentTarget.checked },
                      })
                    }
                  />
                ))}
              </SimpleGrid>

              <Switch
                mt="xs"
                label={t("Don't send while I have LT4-Docs open")}
                description={t("You will still see everything in the notification bell.")}
                checked={settings.skipWhenOnline}
                onChange={(e) => update({ skipWhenOnline: e.currentTarget.checked })}
              />
              <Switch
                label={t("Hide content on the lock screen")}
                description={t("Only shows “You have a new notification.”")}
                checked={settings.hideContent}
                onChange={(e) => update({ hideContent: e.currentTarget.checked })}
              />
              <Switch
                label={t("Quiet hours")}
                description={
                  info.timezone
                    ? t("No push notifications during this time (time zone {{tz}}).", { tz: info.timezone })
                    : t("No push notifications during this time.")
                }
                checked={quietOn}
                onChange={(e) =>
                  update(
                    e.currentTarget.checked
                      ? { quietFrom: "22:00", quietTo: "07:00" }
                      : { quietFrom: null, quietTo: null },
                  )
                }
              />
              {quietOn && (
                <Group gap="xs" ml={52}>
                  <TextInput
                    type="time"
                    size="xs"
                    label={t("From")}
                    value={settings.quietFrom ?? ""}
                    onChange={(e) => e.currentTarget.value && update({ quietFrom: e.currentTarget.value })}
                  />
                  <TextInput
                    type="time"
                    size="xs"
                    label={t("To")}
                    value={settings.quietTo ?? ""}
                    onChange={(e) => e.currentTarget.value && update({ quietTo: e.currentTarget.value })}
                  />
                </Group>
              )}
            </>
          )}

          <Group gap="xs" mt="xs">
            <Button
              variant="default"
              size="xs"
              leftSection={<IconBellRinging size={16} />}
              onClick={test}
            >
              {t("Send test")}
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconLink size={16} />}
              onClick={startPairing}
            >
              {t("Connect LT4-Docs app")}
            </Button>
          </Group>

          {devices.length > 0 && (
            <Table verticalSpacing={4} mt="xs" withRowBorders>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{t("Device")}</Table.Th>
                  <Table.Th>{t("Last used")}</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {devices.map((d) => (
                  <Table.Tr key={d.id}>
                    <Table.Td>
                      <Group gap={6} wrap="nowrap">
                        {d.kind === "app" ? (
                          /Android/i.test(d.label ?? "") ? (
                            <IconDeviceMobile size={16} />
                          ) : (
                            <IconDeviceDesktop size={16} />
                          )
                        ) : (
                          <IconWorld size={16} />
                        )}
                        <Text size="sm">{d.label || (d.kind === "app" ? "LT4-Docs App" : t("Browser"))}</Text>
                        {d.kind === "app" && (
                          <Badge size="xs" variant="light">
                            {t("App")}
                          </Badge>
                        )}
                        {d.current && (
                          <Badge size="xs" variant="outline">
                            {t("This device")}
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">
                        {d.lastUsedAt ? dayjs(d.lastUsedAt).format("DD.MM.YYYY HH:mm") : "–"}
                      </Text>
                    </Table.Td>
                    <Table.Td w={40}>
                      <Tooltip label={t("Remove")}>
                        <ActionIcon
                          variant="subtle"
                          color="red"
                          onClick={() => removeDevice(d.id)}
                          aria-label={t("Remove")}
                        >
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </>
      )}

      <Modal
        opened={!!pair}
        onClose={() => {
          setPair(null);
          load();
        }}
        title={t("Connect LT4-Docs app")}
        centered
      >
        {pair && (
          <Stack gap="sm">
            <Text size="sm">
              {t("In the LT4-Docs app, open Settings > Notifications and enter this server and code:")}
            </Text>
            <div>
              <Text size="xs" c="dimmed">
                {t("Server")}
              </Text>
              <Code block>{pair.serverUrl}</Code>
            </div>
            <div>
              <Text size="xs" c="dimmed">
                {t("Pairing code")}
              </Text>
              <Text ff="monospace" fz={32} fw={700} ta="center" data-testid="lt4-push-pair-code">
                {pair.code}
              </Text>
            </div>
            <Text size="xs" c="dimmed">
              {t("Valid until {{time}}. The app does not need your password.", {
                time: dayjs(pair.expiresAt).format("HH:mm"),
              })}
            </Text>
          </Stack>
        )}
      </Modal>
    </Stack>
  );
}
