// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Inhalt eines Lernkarten-Blocks: Übersicht mit Karteikasten (Fächer),
 * Lernrunde mit umdrehbarer Karte und Abschluss. Wird von der Web-Version und
 * der LT4-Docs-App genutzt, darum nur relative Importe. Speichern übernimmt
 * der Aufrufer (onRate / onSessionDone / onReset).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge, Box, Button, Group, Progress, Stack, Text, Tooltip } from "@mantine/core";
import {
  IconArrowsShuffle,
  IconCards,
  IconCheck,
  IconList,
  IconPlayerPlay,
  IconRefresh,
  IconRotate,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type FlashcardItem,
  type FlashcardProgress,
  type FlashcardProgressEntry,
  type FlashcardRating,
  type FlashcardsAttributes,
  buildFlashcardSession,
  FLASHCARD_BOXES,
  flashcardItems,
  flashcardStats,
  flashcardToday,
  normalizeFlashcards,
  rateFlashcard,
} from "@docmost/editor-ext";
import classes from "./flashcards.module.css";

const BOX_COLORS = ["gray", "red", "orange", "yellow", "lime", "green"];

type Phase = "overview" | "study" | "done";

type Props = {
  deckId: string;
  attrs: FlashcardsAttributes;
  progress: FlashcardProgress;
  /** Lernstand wird gespeichert (sonst nur für diese Runde) */
  persist: boolean;
  canEdit: boolean;
  onRate: (key: string, entry: FlashcardProgressEntry) => void;
  onSessionDone?: () => void;
  onReset?: () => void;
  /** Statuszeile rechts unten (z. B. "Gespeichert") */
  status?: React.ReactNode;
};

function daysBetween(from: string, to: string) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export default function FlashcardsPanel({
  deckId,
  attrs,
  progress,
  persist,
  canEdit,
  onRate,
  onSessionDone,
  onReset,
  status,
}: Props) {
  const { t, i18n } = useTranslation();
  const items = useMemo(
    () => flashcardItems(normalizeFlashcards(attrs.cards), attrs.direction || "front"),
    [attrs.cards, attrs.direction],
  );
  const today = flashcardToday();
  // Ohne Speichern zählt nur, was in dieser Runde passiert
  const [localProgress, setLocalProgress] = useState<FlashcardProgress>({});
  const effective = persist ? progress : localProgress;
  const stats = useMemo(() => flashcardStats(items, effective, today), [items, effective, today]);

  const [phase, setPhase] = useState<Phase>("overview");
  const [practice, setPractice] = useState(false);
  const [queue, setQueue] = useState<FlashcardItem[]>([]);
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState({ again: 0, hard: 0, good: 0 });
  const [firstSeen, setFirstSeen] = useState<Set<string>>(new Set());
  const [showList, setShowList] = useState(false);
  const studyRef = useRef<HTMLDivElement>(null);

  const newLimit = attrs.newPerSession > 0 ? attrs.newPerSession : undefined;
  const sessionSize = useMemo(
    () =>
      buildFlashcardSession(items, effective, { today, maxNew: newLimit, seed: deckId }).length,
    [items, effective, today, newLimit, deckId],
  );

  // Karten wurden bearbeitet: laufende Runde beenden, wenn Karten fehlen
  useEffect(() => {
    if (phase !== "study") return;
    const keys = new Set(items.map((i) => i.key));
    if (queue.some((q) => !keys.has(q.key))) setPhase("overview");
  }, [items]);

  useEffect(() => {
    if (phase === "study") studyRef.current?.focus({ preventScroll: true });
  }, [phase, pos]);

  const start = (all: boolean) => {
    const q = buildFlashcardSession(items, effective, {
      today,
      all,
      shuffle: all ? true : !!attrs.shuffle,
      maxNew: all ? undefined : newLimit,
      seed: `${deckId}:${Date.now()}`,
    });
    if (!q.length) return;
    setPractice(all);
    setQueue(q);
    setPos(0);
    setFlipped(false);
    setTally({ again: 0, hard: 0, good: 0 });
    setFirstSeen(new Set());
    setPhase("study");
  };

  const current = phase === "study" ? queue[pos] : null;
  const currentEntry = current ? effective[current.key] : null;

  const rate = (rating: FlashcardRating) => {
    if (!current || !flipped) return;
    const first = !firstSeen.has(current.key);
    if (first) {
      setFirstSeen((s) => new Set(s).add(current.key));
      setTally((v) => ({ ...v, [rating]: v[rating] + 1 }));
    }
    // Freies Üben ändert den Lernstand nicht
    if (!practice) {
      const entry = rateFlashcard(currentEntry, rating, today);
      if (persist) onRate(current.key, entry);
      else setLocalProgress((p) => ({ ...p, [current.key]: entry }));
    }
    let next = queue;
    if (rating === "again") {
      // nach ein paar anderen Karten noch einmal
      next = [...queue];
      next.splice(Math.min(next.length, pos + 4), 0, current);
      setQueue(next);
    }
    if (pos + 1 >= next.length) {
      setPhase("done");
      if (!practice && persist) onSessionDone?.();
    } else {
      setPos(pos + 1);
      setFlipped(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (phase !== "study") return;
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      setFlipped((f) => !f);
    } else if (flipped && (e.key === "1" || e.key === "2" || e.key === "3")) {
      e.preventDefault();
      rate(e.key === "1" ? "again" : e.key === "2" ? "hard" : "good");
    } else if (e.key === "Escape") {
      e.preventDefault();
      setPhase("overview");
    }
  };

  const formatDay = (day: string) => {
    const diff = daysBetween(today, day);
    if (diff <= 0) return t("today");
    if (diff === 1) return t("tomorrow");
    if (diff < 7) return t("in {{count}} days", { count: diff });
    const [y, m, d] = day.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(i18n.language || "de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: diff > 300 ? "numeric" : undefined,
    });
  };

  const whenFor = (rating: FlashcardRating) => {
    if (rating === "again") return t("again now");
    const e = rateFlashcard(currentEntry, rating, today);
    return formatDay(e.d);
  };

  const boxLabel = (b: number) => (b === 0 ? t("New") : t("Box {{n}}", { n: b }));

  if (!items.length) {
    return (
      <Text size="sm" c="dimmed" mt="sm">
        {canEdit
          ? t("No cards yet. Click the pencil to add cards with a front and a back.")
          : t("These flashcards are still empty.")}
      </Text>
    );
  }

  if (phase === "study" && current) {
    const front = current.reverse ? current.card.back : current.card.front;
    const back = current.reverse ? current.card.front : current.card.back;
    const remaining = queue.length - pos;
    const long = (s: string) => s.length > 120;
    return (
      <div
        ref={studyRef}
        className={classes.study}
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-flashcards-interactive
      >
        <Group justify="space-between" mt="sm" gap="xs">
          <Group gap="xs" wrap="nowrap">
            <Badge variant="light" color={BOX_COLORS[currentEntry?.b ?? 0]} tt="none" radius="sm">
              {boxLabel(currentEntry?.b ?? 0)}
            </Badge>
            {practice && (
              <Badge variant="outline" color="gray" tt="none" radius="sm">
                {t("Free practice")}
              </Badge>
            )}
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Text size="sm" c="dimmed" style={{ whiteSpace: "nowrap" }}>
              {t("{{count}} left", { count: remaining })}
            </Text>
            <Button size="compact-xs" variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={() => setPhase("overview")}>
              {t("End round")}
            </Button>
          </Group>
        </Group>
        <Progress
          mt={6}
          size="sm"
          radius="xl"
          value={queue.length ? (pos / queue.length) * 100 : 0}
          transitionDuration={200}
        />

        <div className={classes.stage}>
          <div
            className={`${classes.card} ${flipped ? classes.flipped : ""}`}
            onClick={() => setFlipped((f) => !f)}
            role="button"
            aria-label={flipped ? t("Show front") : t("Turn card")}
          >
            <div className={classes.face}>
              <span className={classes.faceLabel}>{current.reverse ? t("Back side") : t("Front side")}</span>
              <div className={`${classes.faceText} ${long(front) ? classes.long : ""}`}>{front}</div>
              <span className={classes.faceHint}>{t("Click or press space to turn")}</span>
            </div>
            <div className={`${classes.face} ${classes.faceBack}`}>
              <span className={classes.faceLabel}>{current.reverse ? t("Front side") : t("Back side")}</span>
              <div className={`${classes.faceText} ${long(back) ? classes.long : ""}`}>{back}</div>
            </div>
          </div>
        </div>

        {!flipped ? (
          <Group justify="center" mt="md">
            <Button leftSection={<IconRotate size={16} />} onClick={() => setFlipped(true)}>
              {t("Turn card")}
            </Button>
          </Group>
        ) : (
          <div className={classes.rateButtons}>
            {(
              [
                ["again", "red", t("Didn't know"), "1"],
                ["hard", "yellow", t("Unsure"), "2"],
                ["good", "green", t("Knew it"), "3"],
              ] as [FlashcardRating, string, string, string][]
            ).map(([rating, color, label, key]) => (
              <button
                key={rating}
                type="button"
                className={classes.rateButton}
                style={{ ["--rate-color" as any]: `var(--mantine-color-${color}-light-color)`, ["--rate-bg" as any]: `var(--mantine-color-${color}-light)`, ["--rate-hover" as any]: `var(--mantine-color-${color}-light-hover)` }}
                onClick={() => rate(rating)}
              >
                <span className={classes.rateLabel}>
                  {label}
                  <span className={classes.kbd}>{key}</span>
                </span>
                <span className={classes.rateWhen}>
                  {practice && rating !== "again" ? "–" : whenFor(rating)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (phase === "done") {
    const total = tally.again + tally.hard + tally.good;
    return (
      <div className={classes.done} data-flashcards-interactive>
        <IconCheck size={36} color="var(--mantine-color-green-6)" />
        <Text fw={700} size="lg" mt={4}>
          {practice ? t("Practice finished!") : t("Round finished!")}
        </Text>
        <Text size="sm" c="dimmed" mt={4}>
          {t("{{count}} cards", { count: total })} · {t("{{n}} known", { n: tally.good })} ·{" "}
          {t("{{n}} unsure", { n: tally.hard })} · {t("{{n}} not known", { n: tally.again })}
        </Text>
        {!practice && (
          <Text size="sm" mt={6}>
            {sessionSize > 0
              ? t("{{count}} more cards are waiting.", { count: sessionSize })
              : stats.nextDue
                ? t("Next review: {{when}}", { when: formatDay(stats.nextDue) })
                : null}
          </Text>
        )}
        <Group justify="center" mt="md" gap="xs">
          <Button variant="default" size="xs" onClick={() => setPhase("overview")}>
            {t("Back to overview")}
          </Button>
          {!practice && sessionSize > 0 && (
            <Button size="xs" leftSection={<IconPlayerPlay size={14} />} onClick={() => start(false)}>
              {t("Continue learning")}
            </Button>
          )}
          {practice && (
            <Button size="xs" leftSection={<IconArrowsShuffle size={14} />} onClick={() => start(true)}>
              {t("Practice again")}
            </Button>
          )}
        </Group>
      </div>
    );
  }

  // Übersicht
  const maxBox = Math.max(1, ...stats.boxes);
  return (
    <Box data-flashcards-interactive>
      <div className={classes.boxes}>
        {stats.boxes.map((count, b) => (
          <Tooltip
            key={b}
            withArrow
            label={
              b === 0
                ? t("Not learned yet")
                : b === FLASHCARD_BOXES
                  ? t("Box {{n}}: learned, again in 30 days", { n: b })
                  : t("Box {{n}}: again after {{days}} days", { n: b, days: [0, 1, 3, 7, 14, 30][b] })
            }
          >
            <div className={classes.box}>
              <span className={classes.boxCount}>{count}</span>
              <span className={classes.boxLabel}>{boxLabel(b)}</span>
              <div className={classes.boxBar}>
                <div
                  className={classes.boxBarFill}
                  style={{
                    width: `${(count / maxBox) * 100}%`,
                    background: `var(--mantine-color-${BOX_COLORS[b]}-6)`,
                  }}
                />
              </div>
            </div>
          </Tooltip>
        ))}
      </div>

      <Group justify="space-between" mt="sm" gap="xs">
        <Text size="sm">
          {sessionSize > 0 ? (
            <>
              <b>{t("{{count}} cards to learn today", { count: sessionSize })}</b>
              {stats.due > 0 && stats.fresh > 0 && (
                <Text span c="dimmed" size="sm">
                  {" "}
                  ({t("{{due}} due, {{fresh}} new", { due: stats.due, fresh: Math.max(0, sessionSize - stats.due) })})
                </Text>
              )}
            </>
          ) : (
            <>
              <b>{t("All done for today!")}</b>{" "}
              {stats.nextDue && (
                <Text span c="dimmed" size="sm">
                  {t("Next review: {{when}}", { when: formatDay(stats.nextDue) })}
                </Text>
              )}
            </>
          )}
        </Text>
        <Text size="sm" c="dimmed">
          {t("{{percent}} % learned", { percent: stats.percent })}
        </Text>
      </Group>
      <Progress.Root size="sm" radius="xl" mt={6}>
        {stats.boxes.map((count, b) =>
          b === 0 || !count ? null : (
            <Progress.Section key={b} value={(count / stats.total) * 100} color={BOX_COLORS[b]} />
          ),
        )}
      </Progress.Root>

      <Group justify="space-between" mt="md" pt="sm" style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}>
        <Group gap="xs">
          <Button
            size="xs"
            leftSection={<IconPlayerPlay size={14} />}
            disabled={sessionSize === 0}
            onClick={() => start(false)}
          >
            {t("Start learning")}
          </Button>
          <Tooltip label={t("All cards in random order. Does not change your progress.")} withArrow>
            <Button size="xs" variant="default" leftSection={<IconCards size={14} />} onClick={() => start(true)}>
              {t("Practise all cards")}
            </Button>
          </Tooltip>
          <Button
            size="xs"
            variant="subtle"
            color="gray"
            leftSection={<IconList size={14} />}
            onClick={() => setShowList((v) => !v)}
          >
            {showList ? t("Hide cards") : t("Show cards")}
          </Button>
          {onReset && stats.total - stats.fresh > 0 && (
            <Button
              size="xs"
              variant="subtle"
              color="gray"
              leftSection={<IconRefresh size={14} />}
              onClick={() => (persist ? onReset() : setLocalProgress({}))}
            >
              {t("Reset progress")}
            </Button>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          {status}
        </Text>
      </Group>

      {showList && (
        <Stack gap={0} className={classes.cardList}>
          {items.map((item, i) => {
            const e = effective[item.key];
            return (
              <div key={item.key} className={classes.cardListRow}>
                <Text size="xs" c="dimmed" ta="right">
                  {i + 1}.
                </Text>
                <span className={classes.cardListText}>
                  <b>{item.reverse ? item.card.back : item.card.front}</b>
                </span>
                <span className={classes.cardListText}>{item.reverse ? item.card.front : item.card.back}</span>
                <Badge size="sm" variant="light" color={BOX_COLORS[e?.b ?? 0]} tt="none" radius="sm">
                  {boxLabel(e?.b ?? 0)}
                </Badge>
              </div>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
