// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Gast-Freigabe für Seiten mit eigenen Rechten: Ohne sie zeigen geteilte Links
// solche Seiten nicht an (Verhalten des Docmost-Kerns).
import { Alert, Group, Switch, Text } from "@mantine/core";
import { IconUserQuestion } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  usePagePermissionInfoQuery,
  usePagePermissionMutations,
} from "@/lt4/page-permission/page-permission-query";
import { IPagePermissionInfo } from "@/lt4/page-permission/page-permission.types";

/** Schalter "Gäste geteilter Links dürfen lesen" (für Rechte-Dialog und Teilen). */
export function GuestAccessSwitch({
  pageId,
  pageKeys,
  info,
  compact,
}: {
  pageId: string;
  pageKeys: string[];
  info: IPagePermissionInfo;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const mutations = usePagePermissionMutations(pageId, pageKeys);
  const checked = info.guestAccess || !info.guestBlocked;

  return (
    <Group justify="space-between" wrap="nowrap" gap="md">
      <div style={{ minWidth: 0 }}>
        <Text size="sm" fw={compact ? undefined : 500}>
          {t("Guests of shared links")}
        </Text>
        <Text size="xs" c="dimmed">
          {checked
            ? t("Can view this page via a public link")
            : t("Cannot see this page, even if it is shared")}
        </Text>
      </div>
      <Switch
        size="xs"
        checked={checked}
        disabled={
          !info.canManage ||
          mutations.guestAccess.isPending ||
          // ohne eigene Freigabe sichtbar => nichts zu schalten
          (!info.guestAccess && !info.guestBlocked)
        }
        onChange={(e) => mutations.guestAccess.mutate(e.currentTarget.checked)}
        aria-label={t("Guests of shared links")}
      />
    </Group>
  );
}

/**
 * Hinweis im Teilen-Dialog: Die Seite hat eigene Rechte. Zeigt den Schalter
 * für die Gast-Freigabe, damit der Link auch funktioniert.
 */
export function ShareGuestAccessNotice({
  pageId,
  pageKeys,
}: {
  pageId: string | undefined;
  pageKeys: string[];
}) {
  const { t } = useTranslation();
  const { data: info } = usePagePermissionInfoQuery(pageId);
  if (!pageId || !info) return null;
  const restricted = info.isRestricted || !!info.inheritedFrom;
  if (!restricted) return null;

  return (
    <Alert
      variant="light"
      color={info.guestBlocked ? "orange" : "blue"}
      icon={<IconUserQuestion size={18} />}
      p="xs"
      my="xs"
    >
      <Text size="xs" mb={6}>
        {info.guestBlocked
          ? t(
              "This page has its own permissions. Guests only see it if you allow it.",
            )
          : t("This page has its own permissions and is visible to guests.")}
      </Text>
      <GuestAccessSwitch
        pageId={pageId}
        pageKeys={pageKeys}
        info={info}
        compact
      />
      {!info.canManage && info.guestBlocked && (
        <Text size="xs" c="dimmed" mt={4}>
          {t("Only editors of this page can change its access.")}
        </Text>
      )}
    </Alert>
  );
}

/** Für den Teilen-Dialog: darf ein Link erstellt werden? */
export function useGuestBlocked(pageId: string | undefined) {
  const { data: info } = usePagePermissionInfoQuery(pageId);
  return !!info?.guestBlocked;
}
