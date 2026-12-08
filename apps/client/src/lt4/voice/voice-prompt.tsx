// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Text zum Nachsprechen mit "Anhören"/"Langsam" (Sprachausgabe des Browsers).
// Relative Importe (auch für die App).
import { Button, Group, Text } from "@mantine/core";
import { IconPlayerStopFilled, IconVolume, IconVolume2 } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { readAloud, speakText, ttsSupported, useReadAloud } from "../read-aloud/speech";
import classes from "./voice.module.css";

export default function VoicePrompt({
  text,
  lang,
  voiceId,
  canListen,
  teacherHint,
}: {
  text: string;
  lang?: string;
  voiceId: string;
  canListen: boolean;
  /** Hinweis für Bearbeitende, wenn Lernende nicht anhören dürfen */
  teacherHint?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const s = useReadAloud();
  const source = `voice:${voiceId}`;
  const active = s.status !== "idle" && s.source === source;
  const showButtons = canListen && ttsSupported();
  return (
    <div className={classes.prompt} lang={lang || undefined}>
      {text}
      {showButtons && (
        <Group gap={6} mt={8} data-voice-interactive>
          {active ? (
            <Button size="compact-xs" variant="light" leftSection={<IconPlayerStopFilled size={12} />} onClick={() => readAloud.stop()}>
              {t("Stop")}
            </Button>
          ) : (
            <>
              <Button
                size="compact-xs"
                variant="light"
                leftSection={<IconVolume size={14} />}
                onClick={() => speakText(text, { lang: lang || i18n.resolvedLanguage, source })}
              >
                {t("Listen")}
              </Button>
              <Button
                size="compact-xs"
                variant="subtle"
                leftSection={<IconVolume2 size={14} />}
                onClick={() => speakText(text, { lang: lang || i18n.resolvedLanguage, source, rate: 0.7 })}
              >
                {t("Slowly")}
              </Button>
            </>
          )}
          {teacherHint && (
            <Text size="xs" c="dimmed">
              {t("Only you can listen; learners cannot.")}
            </Text>
          )}
        </Group>
      )}
    </div>
  );
}
