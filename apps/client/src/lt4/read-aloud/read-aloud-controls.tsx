// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Vorlesen in der Web-App: Menüeintrag "Seite vorlesen", Knopf im Auswahlmenü
// und die Leiste samt Markierung für den Seiten-Editor.
import { useEffect } from "react";
import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import { IconVolume } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import type { Editor } from "@tiptap/core";
import ReadAloudBar from "./read-aloud-bar";
import { attachReadAloudHighlight } from "./read-aloud-highlight";
import { readAloudEditor } from "./read-aloud";
import { readAloud, ttsSupported, useReadAloud } from "./speech";

function useStartReading() {
  const { t, i18n } = useTranslation();
  return (editor: Editor | null | undefined, opts: { title?: string | null; selectionOnly?: boolean }) => {
    const result = readAloudEditor(editor, { ...opts, uiLang: i18n.resolvedLanguage });
    if (result === "unsupported") {
      notifications.show({
        color: "orange",
        message: t("This browser cannot read text aloud. Try a current Chrome, Edge, Firefox or Safari."),
      });
    } else if (result === "empty") {
      notifications.show({ message: t("There is no text to read aloud.") });
    }
  };
}

/** Eintrag im Seitenmenü (drei Punkte). */
export function ReadAloudMenuItem({ editor, title }: { editor: Editor | null | undefined; title?: string | null }) {
  const { t } = useTranslation();
  const start = useStartReading();
  const s = useReadAloud();
  if (!ttsSupported()) return null;
  return (
    <Menu.Item
      leftSection={<IconVolume size={16} />}
      onClick={() => (s.status !== "idle" ? readAloud.stop() : start(editor, { title }))}
    >
      {s.status !== "idle" ? t("Stop reading") : t("Read page aloud")}
    </Menu.Item>
  );
}

/** Knopf im Auswahlmenü (markierten Text vorlesen). */
export function ReadAloudSelectionButton({
  editor,
  className,
  radius = "0",
}: {
  editor: Editor | null | undefined;
  className?: string;
  radius?: string;
}) {
  const { t } = useTranslation();
  const start = useStartReading();
  if (!ttsSupported()) return null;
  return (
    <Tooltip label={t("Read selection aloud")} withArrow withinPortal={false}>
      <ActionIcon
        variant="default"
        size="lg"
        radius={radius}
        className={className}
        style={{ border: "none" }}
        aria-label={t("Read selection aloud")}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => start(editor, { selectionOnly: true })}
      >
        <IconVolume size={16} stroke={2} />
      </ActionIcon>
    </Tooltip>
  );
}

/** Leiste + Markierung für den Seiten-Editor (einmal pro Seite einbinden). */
export function ReadAloudHost({ editor }: { editor: Editor | null | undefined }) {
  useEffect(() => {
    if (!editor) return;
    return attachReadAloudHighlight(editor);
  }, [editor]);
  // Seitenwechsel beendet das Vorlesen
  useEffect(() => () => readAloud.stop(), [editor]);
  return <ReadAloudBar />;
}
