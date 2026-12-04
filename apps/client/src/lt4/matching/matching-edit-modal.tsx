// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Zuordnungs-/Reihenfolge-Aufgaben. Wird auch von der
 * LT4-Docs-App genutzt, darum nur relative Importe; Gruppen kommen über
 * loadGroups (nur Web).
 */
import { useState } from "react";
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  MultiSelect,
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
  IconArrowRight,
  IconArrowUp,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import {
  type MatchingAttributes,
  type MatchingItem,
  type MatchingKind,
  type MatchingSaveMode,
  type MatchingTarget,
  createMatchingShortId,
  MATCHING_DEFAULT_INSTRUCTION,
  newMatchingContent,
  normalizeMatchingItems,
  normalizeMatchingKind,
  normalizeMatchingTargets,
  MATCHING_MAX_ITEMS,
  MATCHING_MAX_TARGETS,
} from "@docmost/editor-ext";
import classes from "./matching.module.css";

type GroupRef = { id: string; name: string };

type Props = {
  opened: boolean;
  attrs: MatchingAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<MatchingAttributes>) => void;
  /** Nur in der Web-Version: Gruppen für "Pro Gruppe" */
  loadGroups?: () => Promise<GroupRef[]>;
  /** Hinweis unter "Antworten speichern" (z. B. in der App) */
  saveModeHint?: string;
};

const sid = createMatchingShortId;

export default function MatchingEditModal({ opened, attrs, onClose, onSave, loadGroups, saveModeHint }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [instruction, setInstruction] = useState(attrs.instruction || "");
  const [kind, setKind] = useState<MatchingKind>(normalizeMatchingKind(attrs.kind));
  const [targets, setTargets] = useState<MatchingTarget[]>(() => normalizeMatchingTargets(attrs.targets));
  const [items, setItems] = useState<MatchingItem[]>(() => {
    const ts = normalizeMatchingTargets(attrs.targets);
    return normalizeMatchingItems(attrs.items, ts);
  });
  const [allowCheck, setAllowCheck] = useState(attrs.allowCheck ?? true);
  const [allowSolution, setAllowSolution] = useState(!!attrs.allowSolution);
  const [saveMode, setSaveMode] = useState<MatchingSaveMode>(attrs.saveMode || "person");
  const [groupIds, setGroupIds] = useState<string[]>(Array.isArray(attrs.groupIds) ? attrs.groupIds : []);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && saveMode === "group" && !!loadGroups,
  });

  const updateTarget = (id: string, text: string) =>
    setTargets((list) => list.map((x) => (x.id === id ? { ...x, text } : x)));
  const updateItem = (id: string, text: string) =>
    setItems((list) => list.map((x) => (x.id === id ? { ...x, text } : x)));
  const removeItem = (id: string) => setItems((list) => list.filter((x) => x.id !== id));
  const addItem = (targetId: string | null) =>
    setItems((list) => (list.length >= MATCHING_MAX_ITEMS ? list : [...list, { id: sid(), text: "", targetId }]));

  const isEmpty = !targets.some((x) => x.text.trim()) && !items.some((x) => x.text.trim());

  function changeKind(next: MatchingKind) {
    if (next === kind) return;
    if (isEmpty) {
      const fresh = newMatchingContent(next);
      setTargets(fresh.targets);
      setItems(fresh.items);
    } else if (next === "order") {
      setItems((list) => list.map((i) => ({ ...i, targetId: null })));
    } else if (kind === "order") {
      // Aus einer Reihenfolge werden Paare/Gruppen: Karten behalten, Ziele neu
      const ts = next === "pairs" ? items.map(() => ({ id: sid(), text: "" })) : [{ id: sid(), text: "" }, { id: sid(), text: "" }];
      setTargets(ts);
      setItems((list) => list.map((i, idx) => ({ ...i, targetId: next === "pairs" ? ts[idx]?.id ?? null : ts[0].id })));
    } else if (next === "pairs") {
      // Gruppen -> Paare: pro Gruppe eine Karte, weitere werden Ablenker
      const used = new Set<string>();
      setItems((list) =>
        list.map((i) => {
          if (!i.targetId || used.has(i.targetId)) return { ...i, targetId: null };
          used.add(i.targetId);
          return i;
        }),
      );
    }
    // Standard-Anweisung mitwechseln, wenn sie nicht angepasst wurde
    if (!instruction.trim() || instruction === MATCHING_DEFAULT_INSTRUCTION[kind]) {
      setInstruction(MATCHING_DEFAULT_INSTRUCTION[next]);
    }
    setKind(next);
  }

  // --- Paare ---
  const pairItem = (targetId: string) => items.find((i) => i.targetId === targetId);
  const addPair = () => {
    if (targets.length >= MATCHING_MAX_TARGETS) return;
    const tid = sid();
    setTargets((list) => [...list, { id: tid, text: "" }]);
    setItems((list) => [...list, { id: sid(), text: "", targetId: tid }]);
  };
  const setPairCard = (targetId: string, text: string) => {
    const existing = pairItem(targetId);
    if (existing) updateItem(existing.id, text);
    else setItems((list) => [...list, { id: sid(), text, targetId }]);
  };
  const removeTarget = (targetId: string) => {
    setTargets((list) => list.filter((x) => x.id !== targetId));
    setItems((list) => list.filter((i) => i.targetId !== targetId));
  };
  const moveTarget = (idx: number, dir: -1 | 1) =>
    setTargets((list) => {
      const j = idx + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  // --- Reihenfolge ---
  const moveItem = (idx: number, dir: -1 | 1) =>
    setItems((list) => {
      const j = idx + dir;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const distractors = items.filter((i) => !i.targetId);

  const problems: string[] = [];
  if (kind === "order") {
    if (items.filter((i) => i.text.trim()).length < 2) problems.push(t("Add at least two cards."));
  } else if (kind === "pairs") {
    const full = targets.filter((x) => x.text.trim() && pairItem(x.id)?.text.trim());
    if (full.length < 2) problems.push(t("Add at least two complete pairs."));
    targets.forEach((x, i) => {
      const card = pairItem(x.id)?.text.trim();
      if (!!x.text.trim() !== !!card) problems.push(t("Pair {{n}} is incomplete.", { n: i + 1 }));
    });
  } else {
    const named = targets.filter((x) => x.text.trim());
    if (named.length < 2) problems.push(t("Add at least two groups."));
    if (!items.some((i) => i.targetId && i.text.trim() && named.some((x) => x.id === i.targetId)))
      problems.push(t("Add cards to the groups."));
  }

  const save = () => {
    const ts = kind === "order" ? [] : targets.map((x) => ({ ...x, text: x.text.trim() })).filter((x) => x.text);
    const valid = new Set(ts.map((x) => x.id));
    const its = items
      .map((i) => ({
        ...i,
        text: i.text.trim(),
        targetId: kind === "order" ? null : i.targetId && valid.has(i.targetId) ? i.targetId : null,
      }))
      .filter((i) => i.text);
    onSave({
      kind,
      title: title.trim(),
      instruction,
      targets: ts,
      items: its,
      allowCheck,
      allowSolution,
      saveMode,
      groupIds: saveMode === "group" ? groupIds : [],
    });
  };

  const cardInput = (it: MatchingItem, placeholder: string, extra?: React.ReactNode) => (
    <div key={it.id} className={classes.editRow}>
      <TextInput
        style={{ flex: 1 }}
        placeholder={placeholder}
        value={it.text}
        maxLength={300}
        onChange={(e) => updateItem(it.id, e.currentTarget.value)}
      />
      {extra}
      <ActionIcon variant="subtle" color="gray" aria-label={t("Remove card")} onClick={() => removeItem(it.id)}>
        <IconTrash size={14} />
      </ActionIcon>
    </div>
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Edit matching task")}
      size="xl"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Stack gap="sm">
        <SegmentedControl
          value={kind}
          onChange={(v) => changeKind(v as MatchingKind)}
          data={[
            { value: "pairs", label: t("Match pairs") },
            { value: "categories", label: t("Sort into groups") },
            { value: "order", label: t("Put in order") },
          ]}
        />
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Exercise 1")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          maxLength={200}
        />
        <Textarea
          label={t("Instruction")}
          value={instruction}
          onChange={(e) => setInstruction(e.currentTarget.value)}
          autosize
          minRows={1}
          maxRows={5}
        />

        {kind === "pairs" && (
          <div className={classes.editBox}>
            <Text size="sm" fw={500} mb={4}>
              {t("Pairs")}
            </Text>
            <Text size="xs" c="dimmed" mb={8}>
              {t("Left the fixed term, right the card that belongs to it. Readers get the cards mixed up.")}
            </Text>
            <Stack gap={6}>
              {targets.map((x, idx) => (
                <div key={x.id} className={classes.editRow}>
                  <Text size="sm" fw={700} c="blue" w={22}>
                    {idx + 1}.
                  </Text>
                  <TextInput
                    style={{ flex: 1 }}
                    placeholder={t("Term")}
                    value={x.text}
                    maxLength={300}
                    onChange={(e) => updateTarget(x.id, e.currentTarget.value)}
                    data-autofocus={idx === 0 ? true : undefined}
                  />
                  <IconArrowRight size={16} color="var(--mantine-color-dimmed)" />
                  <TextInput
                    style={{ flex: 1 }}
                    placeholder={t("Matching card")}
                    value={pairItem(x.id)?.text ?? ""}
                    maxLength={300}
                    onChange={(e) => setPairCard(x.id, e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && idx === targets.length - 1) {
                        e.preventDefault();
                        addPair();
                      }
                    }}
                  />
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Move up")} disabled={idx === 0} onClick={() => moveTarget(idx, -1)}>
                    <IconArrowUp size={14} />
                  </ActionIcon>
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Move down")} disabled={idx === targets.length - 1} onClick={() => moveTarget(idx, 1)}>
                    <IconArrowDown size={14} />
                  </ActionIcon>
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Remove pair")} onClick={() => removeTarget(x.id)}>
                    <IconTrash size={14} />
                  </ActionIcon>
                </div>
              ))}
            </Stack>
            <Button mt={8} size="compact-xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={addPair} disabled={targets.length >= MATCHING_MAX_TARGETS}>
              {t("Add pair")}
            </Button>
          </div>
        )}

        {kind === "categories" && (
          <Stack gap="xs">
            {targets.map((x, idx) => (
              <div key={x.id} className={classes.editBox}>
                <div className={classes.editRow}>
                  <TextInput
                    style={{ flex: 1 }}
                    label={t("Group {{n}}", { n: idx + 1 })}
                    placeholder={t("Name of the group")}
                    value={x.text}
                    maxLength={300}
                    onChange={(e) => updateTarget(x.id, e.currentTarget.value)}
                    data-autofocus={idx === 0 ? true : undefined}
                  />
                  <Tooltip label={t("Delete group")} withArrow>
                    <ActionIcon mt={22} variant="subtle" color="red" aria-label={t("Delete group")} onClick={() => removeTarget(x.id)}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Tooltip>
                </div>
                <Text size="xs" c="dimmed" mt={8} mb={4}>
                  {t("Cards that belong in this group")}
                </Text>
                <Stack gap={6}>
                  {items.filter((i) => i.targetId === x.id).map((it) => cardInput(it, t("Card")))}
                </Stack>
                <Button mt={6} size="compact-xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => addItem(x.id)}>
                  {t("Add card")}
                </Button>
              </div>
            ))}
            <Group>
              <Button
                variant="light"
                size="xs"
                leftSection={<IconPlus size={14} />}
                disabled={targets.length >= MATCHING_MAX_TARGETS}
                onClick={() => setTargets((list) => [...list, { id: sid(), text: "" }])}
              >
                {t("Add group")}
              </Button>
            </Group>
          </Stack>
        )}

        {kind === "order" && (
          <div className={classes.editBox}>
            <Text size="sm" fw={500} mb={4}>
              {t("Cards in the correct order")}
            </Text>
            <Text size="xs" c="dimmed" mb={8}>
              {t("Enter the cards from first to last. Readers get them mixed up.")}
            </Text>
            <Stack gap={6}>
              {items.map((it, idx) => (
                <div key={it.id} className={classes.editRow}>
                  <Text size="sm" fw={700} c="blue" w={22}>
                    {idx + 1}.
                  </Text>
                  <TextInput
                    style={{ flex: 1 }}
                    placeholder={t("Card {{n}}", { n: idx + 1 })}
                    value={it.text}
                    maxLength={300}
                    onChange={(e) => updateItem(it.id, e.currentTarget.value)}
                    data-autofocus={idx === 0 ? true : undefined}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && idx === items.length - 1) {
                        e.preventDefault();
                        addItem(null);
                      }
                    }}
                  />
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Move up")} disabled={idx === 0} onClick={() => moveItem(idx, -1)}>
                    <IconArrowUp size={14} />
                  </ActionIcon>
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Move down")} disabled={idx === items.length - 1} onClick={() => moveItem(idx, 1)}>
                    <IconArrowDown size={14} />
                  </ActionIcon>
                  <ActionIcon variant="subtle" color="gray" aria-label={t("Remove card")} onClick={() => removeItem(it.id)}>
                    <IconTrash size={14} />
                  </ActionIcon>
                </div>
              ))}
            </Stack>
            <Button mt={8} size="compact-xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => addItem(null)} disabled={items.length >= MATCHING_MAX_ITEMS}>
              {t("Add card")}
            </Button>
          </div>
        )}

        {kind !== "order" && (
          <div className={classes.editBox}>
            <Text size="sm" fw={500} mb={4}>
              {t("Distractors (optional)")}
            </Text>
            <Text size="xs" c="dimmed" mb={8}>
              {t("Extra cards that belong nowhere. Placing one costs a point.")}
            </Text>
            <Stack gap={6}>{distractors.map((it) => cardInput(it, t("Wrong card")))}</Stack>
            <Button mt={6} size="compact-xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={() => addItem(null)} disabled={items.length >= MATCHING_MAX_ITEMS}>
              {t("Add distractor")}
            </Button>
          </div>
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

        <Select
          mt="xs"
          label={t("Save answers")}
          value={saveMode}
          onChange={(v) => v && setSaveMode(v as MatchingSaveMode)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "person", label: t("Per person (e.g. exercises, tests)") },
            {
              group: t("For everyone"),
              items: [
                { value: "allEdit", label: t("For everyone: editing (everyone fills in together)") },
                { value: "all", label: t("For everyone: solutions (only editors fill in)") },
              ],
            },
            { value: "group", label: t("Per group (e.g. group work)") },
            { value: "none", label: t("Do not save (e.g. repeated practice)") },
          ]}
          description={
            saveModeHint ??
            (saveMode === "all"
              ? t("Everyone sees the same answers. Only people who can edit the page can fill them in.")
              : saveMode === "allEdit"
                ? t("Everyone sees and fills in the same answers together, also with read access.")
                : saveMode === "group"
                  ? t("Members of a group share their answers. People in several groups choose one.")
                  : saveMode === "none"
                    ? t("Nothing is stored, the answers are empty again after reloading.")
                    : t("Everyone fills in their own answers. You see all results via the chart icon."))
          }
        />
        {saveMode === "group" && loadGroups && (
          <MultiSelect
            label={t("Groups")}
            placeholder={groupIds.length ? undefined : t("All groups")}
            description={t("Leave empty to allow all groups.")}
            data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
            value={groupIds}
            onChange={setGroupIds}
            searchable
            clearable
            comboboxProps={{ withinPortal: true }}
          />
        )}

        <Switch
          label={t("Readers may check their answers")}
          checked={allowCheck}
          onChange={(e) => setAllowCheck(e.currentTarget.checked)}
        />
        <Switch
          label={t("Readers may show the solution")}
          checked={allowSolution}
          onChange={(e) => setAllowSolution(e.currentTarget.checked)}
        />

        <Group justify="flex-end" mt="md">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
