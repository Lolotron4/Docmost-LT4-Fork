// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Hinweis unten auf der Seite, wenn jemand diese Seite gerade live präsentiert.
 * Ein Klick öffnet den Präsentationsmodus und folgt der präsentierenden Person.
 */
import { useMemo } from "react";
import type { Editor } from "@tiptap/core";
import { Affix, Button, Group, Paper, Text, Transition } from "@mantine/core";
import { IconBroadcast } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { getLiveCollab, useRemotePresenter } from "./live-presentation";

type Props = {
  pageId: string;
  editor: Editor | null;
  onFollow: () => void;
};

export function LivePresentationBanner({ pageId, editor, onFollow }: Props) {
  const { t } = useTranslation();
  const awareness = useMemo(() => getLiveCollab(editor)?.awareness ?? null, [editor]);
  const presenter = useRemotePresenter(awareness, pageId);

  return (
    <Affix position={{ bottom: 24, left: "50%" }} style={{ transform: "translateX(-50%)" }}>
      <Transition transition="slide-up" mounted={!!presenter}>
        {(styles) => (
          <Paper
            style={styles}
            shadow="lg"
            radius="xl"
            withBorder
            px="md"
            py={6}
            data-lt4-live-banner
          >
            <Group gap="sm" wrap="nowrap">
              <IconBroadcast size={18} color="var(--mantine-color-red-6)" />
              <Text size="sm" fw={500}>
                {t("{{name}} is presenting this page live", {
                  name: presenter?.name,
                })}
              </Text>
              <Button size="compact-sm" radius="xl" onClick={onFollow}>
                {t("Follow")}
              </Button>
            </Group>
          </Paper>
        )}
      </Transition>
    </Affix>
  );
}
