// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Timer-Blocks: Titel, Art (Dauer oder bis Termin), Dauer,
 * Zieltermin und Gong. Wird auch von der LT4-Docs-App genutzt (nur relative
 * Importe).
 */
import { useState } from "react";
import { Button, Group, Modal, NumberInput, SegmentedControl, Stack, Switch, Text, TextInput } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  type TimerAttributes,
  type TimerMode,
  TIMER_PRESETS_MIN,
  clampTimerSec,
  defaultTimerTarget,
  parseTimerTarget,
  timerReset,
  toLocalInputValue,
} from "@docmost/editor-ext";

type Props = {
  opened: boolean;
  attrs: TimerAttributes;
  onClose: () => void;
  onSave: (next: Partial<TimerAttributes>) => void;
};

export default function TimerEditModal({ opened, attrs, onClose, onSave }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [mode, setMode] = useState<TimerMode>(attrs.mode === "until" ? "until" : "duration");
  const dur = clampTimerSec(attrs.durationSec || 600);
  const [minutes, setMinutes] = useState<number>(Math.floor(dur / 60));
  const [seconds, setSeconds] = useState<number>(dur % 60);
  const [target, setTarget] = useState(() =>
    toLocalInputValue(parseTimerTarget(attrs.targetAt) ?? parseTimerTarget(defaultTimerTarget())!),
  );
  const [sound, setSound] = useState(attrs.sound !== false);

  const durationSec = clampTimerSec((Number(minutes) || 0) * 60 + (Number(seconds) || 0));
  const targetMs = target ? Date.parse(target) : NaN;
  const targetOk = Number.isFinite(targetMs);

  const save = () => {
    const next: Partial<TimerAttributes> = { title: title.trim(), mode, sound };
    if (mode === "duration") next.durationSec = durationSec;
    if (mode === "until" && targetOk) next.targetAt = new Date(targetMs).toISOString();
    // Andere Dauer oder Art: laufenden Timer zurücksetzen
    if (mode !== attrs.mode || (mode === "duration" && durationSec !== attrs.durationSec)) {
      Object.assign(next, timerReset());
    }
    onSave(next);
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("Timer settings")} size="md">
      <Stack gap="md">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Work phase")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          data-autofocus
        />
        <SegmentedControl
          fullWidth
          value={mode}
          onChange={(v) => setMode(v as TimerMode)}
          data={[
            { value: "duration", label: t("Fixed duration") },
            { value: "until", label: t("Until a date") },
          ]}
        />
        {mode === "duration" ? (
          <Stack gap={6}>
            <Group grow>
              <NumberInput label={t("Minutes")} min={0} max={1439} value={minutes} onChange={(v) => setMinutes(Number(v) || 0)} />
              <NumberInput label={t("Seconds")} min={0} max={59} value={seconds} onChange={(v) => setSeconds(Number(v) || 0)} />
            </Group>
            <Group gap={4}>
              {TIMER_PRESETS_MIN.map((m) => (
                <Button
                  key={m}
                  size="compact-xs"
                  variant={durationSec === m * 60 ? "light" : "default"}
                  onClick={() => {
                    setMinutes(m);
                    setSeconds(0);
                  }}
                >
                  {t("{{count}} min", { count: m })}
                </Button>
              ))}
            </Group>
            <Text size="xs" c="dimmed">
              {t("People who can edit the page start, pause and reset the timer. Everyone who has the page open sees the same time.")}
            </Text>
          </Stack>
        ) : (
          <Stack gap={6}>
            <TextInput
              type="datetime-local"
              label={t("Date and time")}
              value={target}
              onChange={(e) => setTarget(e.currentTarget.value)}
              error={!targetOk ? t("Please enter a date and time") : undefined}
            />
            <Text size="xs" c="dimmed">
              {t("Counts down automatically until this time, e.g. for a submission deadline or an event.")}
            </Text>
          </Stack>
        )}
        <Switch
          label={t("Play a gong when the time is up")}
          checked={sound}
          onChange={(e) => setSound(e.currentTarget.checked)}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save} disabled={mode === "until" && !targetOk}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
