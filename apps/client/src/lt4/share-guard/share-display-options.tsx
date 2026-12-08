// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Teilen-Dialog: Darstellung für Gäste (Breitmodus, Seiteninfos).
import { Group, Stack, Switch, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  errorMessage,
  getShareDisplay,
  ShareDisplay,
  updateShareDisplay,
} from "./share-guard-service";

export function ShareDisplayOptions({
  shareId,
  readOnly,
}: {
  shareId: string;
  readOnly: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = ["lt4-share-display", shareId];
  const { data } = useQuery({
    queryKey,
    queryFn: () => getShareDisplay(shareId),
    enabled: !!shareId,
  });

  if (!data) return null;

  const save = async (changes: Partial<ShareDisplay>) => {
    queryClient.setQueryData(queryKey, { ...data, ...changes });
    try {
      const res = await updateShareDisplay({ shareId, ...changes });
      queryClient.setQueryData(queryKey, res);
    } catch (err) {
      notifications.show({
        message: t(errorMessage(err) ?? "Error"),
        color: "red",
      });
      queryClient.invalidateQueries({ queryKey });
    }
  };

  return (
    <Stack gap="sm" mt="sm">
      <Group justify="space-between" wrap="nowrap" gap="xl">
        <div>
          <Text size="sm">{t("Full width")}</Text>
          <Text size="xs" c="dimmed">
            {t("Show the page in full width by default (guests can switch)")}
          </Text>
        </div>
        <Switch
          size="xs"
          checked={data.fullWidth}
          disabled={readOnly}
          onChange={(e) => save({ fullWidth: e.currentTarget.checked })}
          aria-label={t("Full width")}
        />
      </Group>
      <Group justify="space-between" wrap="nowrap" gap="xl">
        <div>
          <Text size="sm">{t("Show page info")}</Text>
          <Text size="xs" c="dimmed">
            {t("Created, last edited and word count below the title")}
          </Text>
        </div>
        <Switch
          size="xs"
          checked={data.showPageInfo}
          disabled={readOnly}
          onChange={(e) => save({ showPageInfo: e.currentTarget.checked })}
          aria-label={t("Show page info")}
        />
      </Group>
    </Stack>
  );
}
