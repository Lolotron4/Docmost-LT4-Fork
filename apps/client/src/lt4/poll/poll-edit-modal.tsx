// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Umfragen. Wird auch von der LT4-Docs-App genutzt,
 * darum nur relative Importe; Gruppen kommen über loadGroups (nur Web).
 */
import { useState } from "react";
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowDown,
  IconArrowUp,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type PollAttributes,
  type PollKind,
  type PollOption,
  type PollResultsVisibility,
  newPollOption,
  normalizePollAttrs,
  POLL_MAX_OPTIONS,
  POLL_MAX_TEXT,
} from "@docmost/editor-ext";
import classes from "./poll.module.css";

type GroupRef = { id: string; name: string };

type Props = {
  opened: boolean;
  attrs: PollAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<PollAttributes>) => void;
  /** Nur in der Web-Version: Gruppen, die abstimmen dürfen */
  loadGroups?: () => Promise<GroupRef[]>;
  /** Es gibt schon Stimmen (Hinweis beim Ändern von Optionen) */
  hasVotes?: boolean;
  /** Hinweis (z. B. in der App) */
  hint?: string;
};

/** ISO -> Wert für <input type="datetime-local"> in Ortszeit */
function toLocalInput(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(value: string) {
  if (!value) return "";
  const d = new Date(value);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

export default function PollEditModal({
  opened,
  attrs,
  onClose,
  onSave,
  loadGroups,
  hasVotes,
  hint,
}: Props) {
  const { t } = useTranslation();
  const initial = normalizePollAttrs(attrs);
  const [question, setQuestion] = useState(initial.question);
  const [description, setDescription] = useState(initial.description);
  const [kind, setKind] = useState<PollKind>(initial.kind);
  const [options, setOptions] = useState<PollOption[]>(() =>
    initial.options.length
      ? initial.options
      : [newPollOption(), newPollOption()],
  );
  const [maxChoices, setMaxChoices] = useState<number>(initial.maxChoices);
  const [allowMaybe, setAllowMaybe] = useState(initial.allowMaybe);
  const [anonymous, setAnonymous] = useState(initial.anonymous);
  const [visibility, setVisibility] = useState<PollResultsVisibility>(
    initial.resultsVisibility,
  );
  const [allowChange, setAllowChange] = useState(initial.allowChange);
  const [closesAt, setClosesAt] = useState(toLocalInput(initial.closesAt));
  const [groupIds, setGroupIds] = useState<string[]>(initial.groupIds);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && !!loadGroups,
  });

  const update = (id: string, patch: Partial<PollOption>) =>
    setOptions((list) =>
      list.map((o) => (o.id === id ? { ...o, ...patch } : o)),
    );
  const move = (i: number, dir: -1 | 1) =>
    setOptions((list) => {
      const j = i + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const add = () =>
    setOptions((list) => {
      if (list.length >= POLL_MAX_OPTIONS) return list;
      // Terminumfrage: Datum der letzten Zeile vorschlagen (nächster Tag, gleiche Uhrzeit)
      const last = list[list.length - 1];
      const opt = newPollOption();
      if (kind === "schedule" && last?.date) {
        const d = new Date(`${last.date}T12:00:00`);
        d.setDate(d.getDate() + 1);
        const pad = (n: number) => String(n).padStart(2, "0");
        opt.date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        if (last.time) opt.time = last.time;
      }
      return [...list, opt];
    });

  const filled = options.filter(
    (o) => o.text.trim() || (kind === "schedule" && o.date),
  );
  const problems: string[] = [];
  if (!question.trim()) problems.push(t("Please enter a question."));
  if (filled.length < 2) problems.push(t("A poll needs at least two options."));

  const save = () => {
    const cleaned = filled.map((o) => {
      const out: PollOption = { id: o.id, text: o.text.trim() };
      if (kind === "schedule" && o.date) out.date = o.date;
      if (kind === "schedule" && o.date && o.time) out.time = o.time;
      return out;
    });
    onSave({
      question: question.trim(),
      description,
      kind,
      options: cleaned,
      maxChoices:
        kind === "multiple" ? Math.max(0, Math.floor(maxChoices || 0)) : 0,
      allowMaybe,
      anonymous,
      resultsVisibility: visibility,
      allowChange,
      closesAt: fromLocalInput(closesAt),
      groupIds,
    });
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Edit poll")}
      size="lg"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Stack gap="sm">
        <TextInput
          label={t("Question")}
          placeholder={t("e.g. Which day suits you best?")}
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
          maxLength={POLL_MAX_TEXT}
          data-autofocus
          required
        />
        <Textarea
          label={t("Description")}
          placeholder={t("Optional: more details")}
          value={description}
          onChange={(e) => setDescription(e.currentTarget.value)}
          autosize
          minRows={1}
          maxRows={5}
        />
        <div>
          <Text size="sm" fw={500} mb={4}>
            {t("Type")}
          </Text>
          <SegmentedControl
            fullWidth
            value={kind}
            onChange={(v) => setKind(v as PollKind)}
            data={[
              { value: "single", label: t("One option") },
              { value: "multiple", label: t("Several options") },
              { value: "schedule", label: t("Find a date") },
            ]}
          />
          <Text size="xs" c="dimmed" mt={4}>
            {kind === "single"
              ? t("Everyone picks exactly one option.")
              : kind === "multiple"
                ? t("Everyone picks one or more options.")
                : t("Everyone answers yes, maybe or no for each date.")}
          </Text>
        </div>

        <Text size="sm" fw={500} mt="xs">
          {kind === "schedule" ? t("Dates") : t("Options")}
        </Text>
        <Stack gap={6}>
          {options.map((o, i) => (
            <div key={o.id} className={classes.editOption}>
              {kind === "schedule" && (
                <>
                  <TextInput
                    type="date"
                    aria-label={t("Date")}
                    value={o.date ?? ""}
                    onChange={(e) =>
                      update(o.id, { date: e.currentTarget.value || undefined })
                    }
                    w={150}
                  />
                  <TextInput
                    type="time"
                    aria-label={t("Time")}
                    value={o.time ?? ""}
                    onChange={(e) =>
                      update(o.id, { time: e.currentTarget.value || undefined })
                    }
                    w={110}
                  />
                </>
              )}
              <TextInput
                style={{ flex: 1 }}
                placeholder={
                  kind === "schedule"
                    ? t("Note (optional)")
                    : t("Option {{n}}", { n: i + 1 })
                }
                aria-label={t("Option {{n}}", { n: i + 1 })}
                value={o.text}
                maxLength={POLL_MAX_TEXT}
                onChange={(e) => update(o.id, { text: e.currentTarget.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && i === options.length - 1) {
                    e.preventDefault();
                    add();
                  }
                }}
              />
              <Tooltip label={t("Move up")} withArrow>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <IconArrowUp size={16} />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={t("Move down")} withArrow>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  disabled={i === options.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <IconArrowDown size={16} />
                </ActionIcon>
              </Tooltip>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Remove option")}
                disabled={options.length <= 1}
                onClick={() =>
                  setOptions((list) => list.filter((x) => x.id !== o.id))
                }
              >
                <IconTrash size={14} />
              </ActionIcon>
            </div>
          ))}
        </Stack>
        <Group>
          <Button
            size="compact-sm"
            variant="subtle"
            leftSection={<IconPlus size={14} />}
            disabled={options.length >= POLL_MAX_OPTIONS}
            onClick={add}
          >
            {kind === "schedule" ? t("Add date") : t("Add option")}
          </Button>
        </Group>
        {hasVotes && (
          <Text size="xs" c="dimmed">
            {t(
              "There are already votes. Votes for removed options no longer count.",
            )}
          </Text>
        )}

        {kind === "multiple" && (
          <NumberInput
            label={t("Maximum choices per person")}
            description={t("0 = no limit")}
            min={0}
            max={POLL_MAX_OPTIONS}
            value={maxChoices}
            onChange={(v) => setMaxChoices(Number(v) || 0)}
            w={260}
          />
        )}
        {kind === "schedule" && (
          <Switch
            label={t("Allow “maybe”")}
            checked={allowMaybe}
            onChange={(e) => setAllowMaybe(e.currentTarget.checked)}
          />
        )}

        <Switch
          mt="xs"
          label={t("Anonymous poll")}
          description={t(
            "Nobody sees who voted for what, not even people who can edit the page. Only the numbers are shown.",
          )}
          checked={anonymous}
          onChange={(e) => setAnonymous(e.currentTarget.checked)}
        />
        {!anonymous && initial.anonymous && hasVotes && (
          <Text size="xs" c="orange">
            {t("Votes already cast anonymously stay anonymous.")}
          </Text>
        )}
        <Select
          label={t("Who sees the results?")}
          value={visibility}
          onChange={(v) => v && setVisibility(v as PollResultsVisibility)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "always", label: t("Everyone, live") },
            { value: "afterVote", label: t("Everyone, after voting") },
            {
              value: "afterClose",
              label: t("Everyone, after the poll has ended"),
            },
            { value: "editors", label: t("Only people who can edit the page") },
          ]}
          description={t(
            "People who can edit the page always see the results.",
          )}
        />
        <Switch
          label={t("Allow changing the vote")}
          description={t(
            "Voters can change or withdraw their vote while the poll is open.",
          )}
          checked={allowChange}
          onChange={(e) => setAllowChange(e.currentTarget.checked)}
        />
        <TextInput
          type="datetime-local"
          label={t("Ends automatically")}
          description={t("Optional. After this time nobody can vote any more.")}
          value={closesAt}
          onChange={(e) => setClosesAt(e.currentTarget.value)}
          w={260}
        />
        {loadGroups && (
          <MultiSelect
            label={t("Who may vote?")}
            placeholder={
              groupIds.length
                ? undefined
                : t("Everyone with access to the page")
            }
            description={t(
              "Leave empty so that everyone who can open the page may vote.",
            )}
            data={(groups.data ?? []).map((g) => ({
              value: g.id,
              label: g.name,
            }))}
            value={groupIds}
            onChange={setGroupIds}
            searchable
            clearable
            comboboxProps={{ withinPortal: true }}
          />
        )}
        {hint && (
          <Text size="xs" c="dimmed" className={classes.editHint}>
            {hint}
          </Text>
        )}

        {problems.length > 0 && (
          <Stack gap={2}>
            {problems.map((p) => (
              <Text key={p} size="sm" c="orange">
                {p}
              </Text>
            ))}
          </Stack>
        )}

        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save} disabled={problems.length > 0}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
