// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Darstellung einer Umfrage: Optionen zum Anklicken (mit Ergebnisbalken) bzw.
 * bei Terminumfragen eine Tabelle Personen × Termine mit Ja/Vielleicht/Nein.
 * Wird auch von der LT4-Docs-App genutzt, darum nur relative Importe.
 */
import { Avatar, Checkbox, Radio, Text, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconQuestionMark,
  IconTrophy,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type PollAnswer,
  type PollAttributes,
  type PollChoices,
  type PollOption,
  type PollOptionCount,
  pollVisibleOptions,
} from "@docmost/editor-ext";
import classes from "./poll.module.css";

export interface PollBallot {
  userId: string;
  name: string | null;
  avatarUrl?: string | null;
  choices: PollChoices;
}

export interface PollResultsData {
  voters: number;
  options: PollOptionCount[];
  leaders: string[];
  ballots: PollBallot[];
  hiddenBallots?: number;
}

type Props = {
  attrs: PollAttributes;
  draft: PollChoices;
  /** undefined = nur ansehen */
  onChange?: (next: PollChoices) => void;
  results?: PollResultsData | null;
  /** Eigene ID, damit die eigene Zeile nicht doppelt erscheint */
  meId?: string | null;
};

const cx = (...c: unknown[]) => c.filter(Boolean).join(" ");

export function usePollDateFormat() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || "de-DE";
  return (o: PollOption) => {
    if (!o.date) return null;
    const d = new Date(`${o.date}T${o.time || "00:00"}:00`);
    if (isNaN(d.getTime())) return null;
    return {
      weekday: d.toLocaleDateString(locale, { weekday: "short" }),
      day: d.toLocaleDateString(locale, { day: "numeric", month: "short" }),
      year: d.getFullYear(),
      time: o.time || null,
    };
  };
}

export function pollOptionText(
  o: PollOption,
  fmt: ReturnType<typeof usePollDateFormat>,
) {
  const d = fmt(o);
  const parts: string[] = [];
  if (d) parts.push(`${d.weekday} ${d.day}${d.time ? ` ${d.time}` : ""}`);
  if (o.text.trim()) parts.push(o.text.trim());
  return parts.join(" – ");
}

function NameStack({ names }: { names: string[] }) {
  if (!names.length) return null;
  const shown = names.slice(0, 5);
  return (
    <Tooltip label={names.join(", ")} withArrow multiline maw={320}>
      <Avatar.Group spacing={6}>
        {shown.map((n, i) => (
          <Avatar
            key={`${n}-${i}`}
            size={22}
            radius="xl"
            name={n}
            color="initials"
          />
        ))}
        {names.length > shown.length && (
          <Avatar size={22} radius="xl">
            +{names.length - shown.length}
          </Avatar>
        )}
      </Avatar.Group>
    </Tooltip>
  );
}

export default function PollBody({
  attrs,
  draft,
  onChange,
  results,
  meId,
}: Props) {
  const { t } = useTranslation();
  const fmt = usePollDateFormat();
  const options = pollVisibleOptions(attrs.kind, attrs.options);
  const counts = new Map((results?.options ?? []).map((c) => [c.id, c]));
  const leaders = new Set(results?.leaders ?? []);
  const voters = results?.voters ?? 0;

  if (!options.length) return null;

  if (attrs.kind === "schedule") {
    const cycle = (cur: PollAnswer | undefined): PollAnswer | undefined => {
      if (!cur) return "yes";
      if (cur === "yes") return attrs.allowMaybe ? "maybe" : "no";
      if (cur === "maybe") return "no";
      return undefined;
    };
    const setCell = (id: string) => {
      if (!onChange) return;
      const next = { ...draft };
      const v = cycle(draft[id]);
      if (v) next[id] = v;
      else delete next[id];
      onChange(next);
    };
    const label = (v: PollAnswer | undefined) =>
      v === "yes"
        ? t("Yes")
        : v === "maybe"
          ? t("Maybe")
          : v === "no"
            ? t("No")
            : t("No answer");
    const icon = (v: PollAnswer | undefined, size = 16) =>
      v === "yes" ? (
        <IconCheck size={size} />
      ) : v === "maybe" ? (
        <IconQuestionMark size={size} />
      ) : v === "no" ? (
        <IconX size={size} />
      ) : null;
    const others = (results?.ballots ?? []).filter((b) => b.userId !== meId);

    return (
      <div className={classes.gridWrap} data-poll-interactive>
        <table className={classes.grid}>
          <thead>
            <tr>
              <th>
                <Text size="xs" c="dimmed">
                  {results ? t("{{count}} votes", { count: voters }) : ""}
                </Text>
              </th>
              {options.map((o) => {
                const d = fmt(o);
                return (
                  <th
                    key={o.id}
                    className={cx(
                      classes.dateHead,
                      leaders.has(o.id) && classes.leaderCol,
                    )}
                  >
                    {d ? (
                      <>
                        <Text size="xs" c="dimmed" tt="uppercase">
                          {d.weekday}
                        </Text>
                        <div className={classes.dateDay}>{d.day}</div>
                        {d.time && <Text size="xs">{d.time}</Text>}
                      </>
                    ) : null}
                    {o.text.trim() && (
                      <Text
                        size="xs"
                        c={d ? "dimmed" : undefined}
                        fw={d ? 400 : 600}
                      >
                        {o.text}
                      </Text>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {(onChange || Object.keys(draft).length > 0) && (
              <tr className={classes.meRow}>
                <td>
                  <Text size="sm" fw={600}>
                    {t("Your vote")}
                  </Text>
                </td>
                {options.map((o) => {
                  const v = draft[o.id];
                  return (
                    <td
                      key={o.id}
                      className={cx(leaders.has(o.id) && classes.leaderCol)}
                    >
                      <Tooltip label={label(v)} withArrow openDelay={300}>
                        <button
                          type="button"
                          className={cx(classes.cellBtn, v && classes[v])}
                          disabled={!onChange}
                          aria-label={`${pollOptionText(o, fmt)}: ${label(v)}`}
                          onClick={() => setCell(o.id)}
                        >
                          {icon(v)}
                        </button>
                      </Tooltip>
                    </td>
                  );
                })}
              </tr>
            )}
            {others.map((b) => (
              <tr key={b.userId}>
                <td>
                  <Text size="sm" truncate="end">
                    {b.name || t("Unknown")}
                  </Text>
                </td>
                {options.map((o) => {
                  const v = b.choices[o.id];
                  return (
                    <td
                      key={o.id}
                      className={cx(leaders.has(o.id) && classes.leaderCol)}
                    >
                      <span
                        className={
                          v === "yes"
                            ? classes.iconYes
                            : v === "maybe"
                              ? classes.iconMaybe
                              : classes.iconNo
                        }
                        title={label(v)}
                      >
                        {icon(v, 18)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
            {results &&
              (results.hiddenBallots ?? 0) > 0 &&
              others.length > 0 && (
                <tr>
                  <td colSpan={options.length + 1}>
                    <Text size="xs" c="dimmed">
                      {t("{{count}} more votes without names", {
                        count: results.hiddenBallots,
                      })}
                    </Text>
                  </td>
                </tr>
              )}
            {results && (
              <tr className={classes.sumRow}>
                <td>
                  <Text size="sm" fw={600}>
                    {t("Total")}
                  </Text>
                </td>
                {options.map((o) => {
                  const c = counts.get(o.id);
                  return (
                    <td
                      key={o.id}
                      className={cx(leaders.has(o.id) && classes.leaderCol)}
                    >
                      <Tooltip
                        label={t("{{yes}} yes, {{maybe}} maybe, {{no}} no", {
                          yes: c?.yes ?? 0,
                          maybe: c?.maybe ?? 0,
                          no: c?.no ?? 0,
                        })}
                        withArrow
                      >
                        <span>
                          {leaders.has(o.id) && (
                            <IconTrophy
                              size={13}
                              style={{ verticalAlign: -2, marginRight: 2 }}
                            />
                          )}
                          <span className={classes.iconYes}>{c?.yes ?? 0}</span>
                          {attrs.allowMaybe && (c?.maybe ?? 0) > 0 && (
                            <Text span size="xs" c="dimmed">
                              {" "}
                              (+{c?.maybe})
                            </Text>
                          )}
                        </span>
                      </Tooltip>
                    </td>
                  );
                })}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  // Eine bzw. mehrere Optionen
  const chosen = new Set(
    Object.keys(draft).filter((id) => draft[id] === "yes"),
  );
  const limitReached =
    attrs.kind === "multiple" &&
    attrs.maxChoices > 0 &&
    chosen.size >= attrs.maxChoices;
  const toggle = (id: string) => {
    if (!onChange) return;
    if (attrs.kind === "single") return onChange({ [id]: "yes" });
    const next = { ...draft };
    if (next[id] === "yes") delete next[id];
    else if (!limitReached) next[id] = "yes";
    onChange(next);
  };

  return (
    <div className={classes.options} data-poll-interactive>
      {options.map((o) => {
        const c = counts.get(o.id);
        const n = c?.yes ?? 0;
        const pct = voters ? Math.round((n / voters) * 100) : 0;
        const isChosen = chosen.has(o.id);
        const disabled = !onChange || (!isChosen && limitReached);
        const names = (results?.ballots ?? [])
          .filter((b) => b.choices[o.id] === "yes")
          .map((b) => b.name || t("Unknown"));
        return (
          <div
            key={o.id}
            role={attrs.kind === "single" ? "radio" : "checkbox"}
            aria-checked={isChosen}
            aria-disabled={disabled}
            tabIndex={disabled ? -1 : 0}
            className={cx(
              classes.option,
              disabled && classes.optionDisabled,
              isChosen && classes.optionChosen,
            )}
            onClick={() => !disabled && toggle(o.id)}
            onKeyDown={(e) => {
              if ((e.key === " " || e.key === "Enter") && !disabled) {
                e.preventDefault();
                toggle(o.id);
              }
            }}
          >
            {results && (
              <div
                className={cx(
                  classes.bar,
                  leaders.has(o.id) && classes.barLeader,
                )}
                style={{ width: `${pct}%` }}
              />
            )}
            <div className={classes.optionContent}>
              {attrs.kind === "single" ? (
                <Radio
                  checked={isChosen}
                  readOnly
                  tabIndex={-1}
                  disabled={disabled && !isChosen}
                  aria-hidden
                />
              ) : (
                <Checkbox
                  checked={isChosen}
                  readOnly
                  tabIndex={-1}
                  disabled={disabled && !isChosen}
                  aria-hidden
                />
              )}
              <Text
                size="sm"
                className={classes.optionText}
                fw={isChosen ? 600 : 400}
              >
                {pollOptionText(o, fmt)}
              </Text>
              {results && leaders.has(o.id) && voters > 0 && (
                <Tooltip label={t("Most votes")} withArrow>
                  <IconTrophy size={16} color="var(--mantine-color-green-7)" />
                </Tooltip>
              )}
              {results && <NameStack names={names} />}
            </div>
            {results && (
              <Text size="sm" c="dimmed" className={classes.count}>
                {n} · {pct} %
              </Text>
            )}
          </div>
        );
      })}
    </div>
  );
}
