// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Darstellung und Steuerung des Timer-Blocks. Wird von der Web-Version und der
 * LT4-Docs-App genutzt, darum nur relative Importe. Die Uhrzeit kommt über
 * `now()` (Web: Server-Zeit, App: Gerätezeit); Start/Pause schreiben in die
 * Knoten-Attribute, die über die gemeinsame Bearbeitung bei allen ankommen.
 */
import { useEffect, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, Progress, Text, Tooltip } from "@mantine/core";
import {
  IconHourglassHigh,
  IconMaximize,
  IconMinimize,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconRotate,
  IconVolume,
  IconVolumeOff,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type TimerAttributes,
  TIMER_PRESETS_MIN,
  clampTimerSec,
  formatTimerMs,
  formatTimerTarget,
  parseTimerTarget,
  timerAdd,
  timerFinished,
  timerPause,
  timerRemainingMs,
  timerReset,
  timerStart,
  timerTotalMs,
} from "@docmost/editor-ext";
import TimerEditModal from "./timer-edit-modal";
import classes from "./timer.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const MUTE_KEY = "lt4-timer-muted";

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

let audioCtx: AudioContext | null = null;
function getAudio(): AudioContext | null {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => undefined);
    return audioCtx;
  } catch {
    return null;
  }
}

/** Kurzer Gong aus drei Tönen (ohne Audiodatei). */
export function playTimerGong() {
  const ctx = getAudio();
  if (!ctx) return;
  const start = ctx.currentTime + 0.05;
  [880, 660, 523.25].forEach((freq, i) => {
    const t = start + i * 0.45;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 1.25);
  });
}

type Props = NodeViewProps & {
  /** Aktuelle Zeit (ms), möglichst Server-Zeit */
  now: () => number;
  /** Darf starten/pausieren/einstellen (Schreibrecht) */
  canControl: boolean;
};

export default function TimerBlock({ node, editor, updateAttributes, selected, now, canControl }: Props) {
  const { t } = useTranslation();
  const attrs = node.attrs as TimerAttributes;
  const timerId = attrs.timerId || "";
  const [, setTick] = useState(0);
  const [muted, setMuted] = useState(readMuted);
  const [full, setFull] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const current = now();
  const remaining = timerRemainingMs(attrs, current);
  const finished = timerFinished(attrs, current);
  const isUntil = attrs.mode === "until";
  const running = isUntil ? !finished && parseTimerTarget(attrs.targetAt) !== null : attrs.status === "running" && !finished;
  const total = timerTotalMs(attrs);

  // Sekündlich neu zeichnen, solange etwas läuft.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTick((v) => v + 1), 250);
    return () => window.clearInterval(id);
  }, [running, attrs.endsAt, attrs.targetAt]);

  // Gong, wenn die Zeit abläuft, während die Seite offen ist.
  const wasRunning = useRef(running);
  useEffect(() => {
    if (wasRunning.current && finished && attrs.sound !== false && !muted) playTimerGong();
    wasRunning.current = running;
  }, [running, finished]);

  // Nach dem Einfügen gleich die Einstellungen öffnen.
  useEffect(() => {
    const storage = (editor.storage as any)?.timer;
    if (storage?.autoOpenId && storage.autoOpenId === timerId && canControl) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [timerId]);

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFull = () => {
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    else el.requestFullscreen?.().catch(() => undefined);
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem(MUTE_KEY, next ? "1" : "0");
    } catch {
      /* egal */
    }
    if (!next) getAudio();
  };

  const apply = (patch: Partial<TimerAttributes>) => {
    getAudio(); // Klick erlaubt dem Browser später den Gong
    updateAttributes(patch);
  };

  const warn = running && remaining <= 60_000 && (isUntil ? remaining > 0 : total > 60_000);
  const paused = !isUntil && attrs.status === "paused";
  const idle = !isUntil && attrs.status === "idle";
  const pct = !isUntil && total > 0 ? Math.min(100, Math.max(0, (remaining / total) * 100)) : 0;

  let statusLabel = "";
  if (finished) statusLabel = t("Time is up!");
  else if (paused) statusLabel = t("Paused");
  else if (idle) statusLabel = t("Ready");
  else if (isUntil && parseTimerTarget(attrs.targetAt) === null) statusLabel = t("No date set");

  return (
    <NodeViewWrapper
      ref={wrapRef}
      className={clsx(classes.wrapper, selected && editor.isEditable && classes.selected)}
      contentEditable={false}
      data-timer-id={timerId}
      onPointerDown={() => getAudio()}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap">
          <IconHourglassHigh size={18} className={classes.headerIcon} />
          <Text fw={600}>{attrs.title || t("Timer")}</Text>
          <Badge variant="light" color={isUntil ? "grape" : "blue"} tt="none" radius="sm">
            {isUntil ? t("Countdown to date") : formatTimerMs(total)}
          </Badge>
        </Group>
        <Group gap={4} wrap="nowrap" data-timer-interactive>
          {attrs.sound !== false && (
            <Tooltip label={muted ? t("Sound on") : t("Mute sound")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={toggleMute} aria-label={muted ? t("Sound on") : t("Mute sound")}>
                {muted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={full ? t("Exit full screen") : t("Full screen")} withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={toggleFull} aria-label={full ? t("Exit full screen") : t("Full screen")}>
              {full ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </ActionIcon>
          </Tooltip>
          {canControl && (
            <Tooltip label={t("Timer settings")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Timer settings")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      <div className={classes.face}>
        <div
          className={clsx(
            classes.digits,
            running && !warn && classes.digitsRunning,
            warn && classes.digitsWarn,
            finished && classes.digitsDone,
            paused && classes.digitsPaused,
          )}
          role="timer"
          aria-live="off"
        >
          {formatTimerMs(remaining)}
        </div>
        {!isUntil && (
          <Progress
            className={classes.progress}
            value={pct}
            size="sm"
            radius="xl"
            color={finished ? "red" : warn ? "orange" : undefined}
            transitionDuration={250}
          />
        )}
        {isUntil && parseTimerTarget(attrs.targetAt) !== null && (
          <Text size="sm" c="dimmed" className={classes.label}>
            {t("until {{date}}", { date: formatTimerTarget(attrs.targetAt) })}
          </Text>
        )}
        {statusLabel && (
          <Text size="sm" fw={finished ? 700 : 500} c={finished ? "red" : "dimmed"} className={classes.label}>
            {statusLabel}
          </Text>
        )}
      </div>

      {canControl && !isUntil && (
        <Group justify="center" gap="xs" className={classes.controls} data-timer-interactive>
          {running ? (
            <Button size="xs" leftSection={<IconPlayerPause size={14} />} onClick={() => apply(timerPause(attrs, now()))}>
              {t("Pause")}
            </Button>
          ) : !finished ? (
            <Button size="xs" leftSection={<IconPlayerPlay size={14} />} onClick={() => apply(timerStart(attrs, now()))}>
              {paused ? t("Resume") : t("Start")}
            </Button>
          ) : null}
          <Button size="xs" variant="default" onClick={() => apply(timerAdd(attrs, now(), 60_000))}>
            {t("+1 min")}
          </Button>
          {!idle && (
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconRotate size={14} />} onClick={() => apply(timerReset())}>
              {t("Reset")}
            </Button>
          )}
          {idle &&
            TIMER_PRESETS_MIN.map((m) => (
              <Button
                key={m}
                size="xs"
                variant={attrs.durationSec === m * 60 ? "light" : "subtle"}
                color="gray"
                onClick={() => apply({ durationSec: clampTimerSec(m * 60) })}
              >
                {t("{{count}} min", { count: m })}
              </Button>
            ))}
        </Group>
      )}

      {editOpen && (
        <TimerEditModal
          opened={editOpen}
          attrs={attrs}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
