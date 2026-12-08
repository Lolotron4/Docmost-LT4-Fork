// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einfacher Audio-Player für Aufnahmen. Browser-Aufnahmen (WebM) kennen ihre
 * Länge oft nicht – darum wird die gespeicherte Dauer angezeigt.
 * Relative Importe (auch für die App).
 */
import { useEffect, useRef, useState } from "react";
import { ActionIcon, Group, Slider, Text, Tooltip } from "@mantine/core";
import { IconPlayerPauseFilled, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { formatVoiceDuration } from "@docmost/editor-ext";
import classes from "./voice.module.css";

const RATES = [1, 0.75, 1.25, 1.5];

export default function VoicePlayer({
  src,
  durationMs,
  compact = false,
}: {
  src: string;
  durationMs?: number | null;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState<number>((durationMs ?? 0) / 1000);
  const [rate, setRate] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setPos(0);
    setFailed(false);
    setDur((durationMs ?? 0) / 1000);
  }, [src, durationMs]);

  const onMeta = () => {
    const d = audio.current?.duration;
    if (d && Number.isFinite(d)) setDur(d);
  };

  const toggle = async () => {
    const a = audio.current;
    if (!a) return;
    if (a.paused) {
      try {
        // andere Player auf der Seite anhalten
        document.querySelectorAll("audio[data-lt4-voice]").forEach((el) => {
          if (el !== a) (el as HTMLAudioElement).pause();
        });
        await a.play();
      } catch {
        setFailed(true);
      }
    } else {
      a.pause();
    }
  };

  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
    setRate(next);
    if (audio.current) audio.current.playbackRate = next;
  };

  return (
    <div className={classes.player} data-voice-interactive>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        data-lt4-voice
        onLoadedMetadata={onMeta}
        onDurationChange={onMeta}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPos(0);
        }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onError={() => setFailed(true)}
      />
      <Group gap={8} wrap="nowrap">
        <ActionIcon
          radius="xl"
          size={compact ? "md" : "lg"}
          variant="filled"
          onClick={toggle}
          aria-label={playing ? t("Pause") : t("Play")}
        >
          {playing ? <IconPlayerPauseFilled size={16} /> : <IconPlayerPlayFilled size={16} />}
        </ActionIcon>
        <Slider
          className={classes.slider}
          size="sm"
          min={0}
          max={Math.max(dur, pos, 0.1)}
          step={0.1}
          value={Math.min(pos, Math.max(dur, pos))}
          label={(v) => formatVoiceDuration(v * 1000)}
          onChange={(v) => {
            setPos(v);
            if (audio.current) audio.current.currentTime = v;
          }}
          aria-label={t("Position")}
        />
        <Text size="xs" c="dimmed" className={classes.time}>
          {formatVoiceDuration(pos * 1000)} / {formatVoiceDuration(dur * 1000)}
        </Text>
        {!compact && (
          <Tooltip label={t("Playback speed")} withArrow>
            <ActionIcon variant="subtle" color="gray" w="auto" px={4} onClick={cycleRate} aria-label={t("Playback speed")}>
              <Text size="xs" fw={600}>
                {String(rate).replace(".", ",")}×
              </Text>
            </ActionIcon>
          </Tooltip>
        )}
      </Group>
      {failed && (
        <Text size="xs" c="orange" mt={4}>
          {t("This recording cannot be played in this browser. Try another browser (e.g. Chrome or Firefox).")}
        </Text>
      )}
    </div>
  );
}
