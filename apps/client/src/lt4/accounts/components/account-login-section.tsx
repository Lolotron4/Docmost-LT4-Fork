// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Profil > Anmeldung: E-Mail und Benutzername, beide optional (mindestens eins bleibt).
import { useState } from "react";
import { Button, Group, Modal, PasswordInput, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import api from "@/lib/api-client";
import { USERNAME_PATTERN } from "../username";

type LoginInfo = { email: string | null; username: string | null; canRemoveEmail?: boolean };

const KEY = ["lt4-account-login"];
const getInfo = async () => (await api.post<LoginInfo>("/account-login/info")).data;

const errorMessage = (err: any) => {
  const msg = err?.response?.data?.message ?? err?.message;
  return Array.isArray(msg) ? msg.join(", ") : msg;
};

type Dialog = null | "username" | "email" | "remove-email";

export function AccountLoginSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: getInfo });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  if (!data) return null;

  const open = (d: Dialog) => {
    setUsername(data.username ?? "");
    setEmail(data.email ?? "");
    setPassword("");
    setDialog(d);
  };

  const call = async (url: string, body: Record<string, unknown>, message: string) => {
    setBusy(true);
    try {
      const res = await api.post<LoginInfo>(url, body);
      queryClient.setQueryData(KEY, res.data);
      queryClient.invalidateQueries({ queryKey: ["currentUser"] });
      notifications.show({ message });
      setDialog(null);
    } catch (err) {
      notifications.show({ message: t(errorMessage(err) ?? "Error"), color: "red" });
    } finally {
      setBusy(false);
    }
  };

  const usernameValid = USERNAME_PATTERN.test(username.trim().toLowerCase());

  return (
    <Stack gap="lg">
      <Group justify="space-between" wrap="nowrap" gap="xl">
        <div style={{ minWidth: 0, flex: 1 }}>
          <Text size="md">{t("Email")}</Text>
          <Text size="sm" c="dimmed">
            {data.email ?? t("No email address – you sign in with your username.")}
          </Text>
        </div>
        <Group gap="xs" wrap="nowrap">
          {data.email && data.username && data.canRemoveEmail !== false && (
            <Button variant="subtle" color="red" onClick={() => open("remove-email")}>
              {t("Remove")}
            </Button>
          )}
          <Button variant="default" onClick={() => open("email")} style={{ whiteSpace: "nowrap" }}>
            {data.email ? t("Change email") : t("Add email")}
          </Button>
        </Group>
      </Group>

      <Group justify="space-between" wrap="nowrap" gap="xl">
        <div style={{ minWidth: 0, flex: 1 }}>
          <Text size="md">{t("Username")}</Text>
          <Text size="sm" c="dimmed">
            {data.username
              ? t("@{{name}} – you can also sign in with it instead of your email.", { name: data.username })
              : t("Optional. Lets you sign in with a short name instead of your email.")}
          </Text>
        </div>
        <Group gap="xs" wrap="nowrap">
          {data.username && data.email && (
            <Button
              variant="subtle"
              color="red"
              loading={busy && dialog === null}
              onClick={() => call("/account-login/username", { username: null }, t("Username removed"))}
            >
              {t("Remove")}
            </Button>
          )}
          <Button variant="default" onClick={() => open("username")} style={{ whiteSpace: "nowrap" }}>
            {data.username ? t("Change username") : t("Set username")}
          </Button>
        </Group>
      </Group>

      <Modal opened={dialog === "username"} onClose={() => setDialog(null)} title={t("Username")} centered>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (usernameValid) call("/account-login/username", { username: username.trim() }, t("Username saved"));
          }}
        >
          <Stack gap="md">
            <TextInput
              label={t("Username")}
              description={t("3–32 characters: lowercase letters, digits, dot, dash or underscore")}
              value={username}
              onChange={(e) => setUsername(e.currentTarget.value)}
              error={username && !usernameValid ? t("Invalid username") : undefined}
              autoFocus
              autoComplete="username"
            />
            <Button type="submit" loading={busy} disabled={!usernameValid}>
              {t("Save")}
            </Button>
          </Stack>
        </form>
      </Modal>

      <Modal
        opened={dialog === "email"}
        onClose={() => setDialog(null)}
        title={data.email ? t("Change email") : t("Add email")}
        centered
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            call("/account-login/email", { email: email.trim(), password }, t("Email saved"));
          }}
        >
          <Stack gap="md">
            {!data.email && (
              <Text size="sm" c="dimmed">
                {t("Your username stays. You can then sign in with both and reset a forgotten password by email.")}
              </Text>
            )}
            <TextInput
              label={t("Email")}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
              autoFocus
              autoComplete="email"
            />
            <PasswordInput
              label={t("Current password")}
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              autoComplete="current-password"
            />
            <Button type="submit" loading={busy} disabled={!email.includes("@") || !password}>
              {t("Save")}
            </Button>
          </Stack>
        </form>
      </Modal>

      <Modal opened={dialog === "remove-email"} onClose={() => setDialog(null)} title={t("Remove email")} centered>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            call("/account-login/email", { email: null, password }, t("Email removed"));
          }}
        >
          <Stack gap="md">
            <Text size="sm">
              {t("You then sign in only with @{{name}}. A forgotten password can only be reset by an admin.", {
                name: data.username,
              })}
            </Text>
            <PasswordInput
              label={t("Current password")}
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              autoComplete="current-password"
              autoFocus
            />
            <Button type="submit" color="red" loading={busy} disabled={!password}>
              {t("Remove email")}
            </Button>
          </Stack>
        </form>
      </Modal>
    </Stack>
  );
}
