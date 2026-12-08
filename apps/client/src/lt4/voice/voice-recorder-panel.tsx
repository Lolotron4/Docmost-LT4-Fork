// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Aufnahme-Knopf bzw. laufende Aufnahme mit Pegel und Zeit. Relative Importe (App).
import { Button, Group, Text } from "@mantine/core";
import { IconMicrophone, IconPlayerStopFilled } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { formatVoiceDuration } from "@docmost/editor-ext";
import { RECORDER_ERROR_TEXT, useVoiceRecorder, type Recording } from "./use-voice-recorder";
import classes from "./voice.module.css";

export default function VoiceRecorderPanel({
  maxSeconds,
  onRecorded,
  label,
  disabled,
  hint,
}: {
  maxSeconds: number;
  onRecorded: (rec: Recording) => void;
  label?: string;
  disabled?: boolean;
  hint?: string | null;
}) {
  const { t } = useTranslation();
  const rec = useVoiceRecorder({ maxSeconds, onDone: onRecorded });
  const maxMs = maxSeconds * 1000;
  const left = Math.max(0, maxMs - rec.elapsedMs);

  if (rec.status === "recording") {
    return (
      <div className={classes.recorder} data-voice-interactive>
        <span className={classes.dot} aria-hidden />
        <Text size="sm" fw={600} className={classes.time}>
          {formatVoiceDuration(rec.elapsedMs)} / {formatVoiceDuration(maxMs)}
        </Text>
        <div className={classes.level} aria-hidden>
          <div className={classes.levelFill} style={{ width: `${Math.round(rec.level * 100)}%` }} />
        </div>
        {left <= 10_000 && (
          <Text size="xs" c="red">
            {t("{{seconds}} s left", { seconds: Math.ceil(left / 1000) })}
          </Text>
        )}
        <Button color="red" size="xs" leftSection={<IconPlayerStopFilled size={14} />} onClick={rec.stop}>
          {t("Stop")}
        </Button>
      </div>
    );
  }

  return (
    <div data-voice-interactive>
      <Group gap="sm">
        <Button
          color="red"
          variant="light"
          leftSection={<IconMicrophone size={16} />}
          loading={rec.status === "requesting"}
          disabled={disabled}
          onClick={rec.start}
        >
          {label || t("Start recording")}
        </Button>
        <Text size="xs" c="dimmed">
          {hint ?? t("Up to {{time}} min", { time: formatVoiceDuration(maxMs) })}
        </Text>
      </Group>
      {rec.status === "error" && rec.error && (
        <Text size="xs" c="red" mt={6}>
          {t(RECORDER_ERROR_TEXT[rec.error])}
        </Text>
      )}
    </div>
  );
}
