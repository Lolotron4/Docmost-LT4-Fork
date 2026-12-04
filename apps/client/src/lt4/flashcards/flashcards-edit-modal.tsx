// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Bearbeiten-Dialog für Lernkarten. Wird auch von der LT4-Docs-App genutzt,
 * darum nur relative Importe.
 */
import { useState } from "react";
import {
  ActionIcon,
  Button,
  Collapse,
  Group,
  Modal,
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
  IconArrowsExchange,
  IconClipboardText,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type Flashcard,
  type FlashcardDirection,
  type FlashcardSaveMode,
  type FlashcardsAttributes,
  FLASHCARD_MAX_CARDS,
  FLASHCARD_MAX_TEXT,
  newFlashcard,
  normalizeFlashcards,
  parseFlashcardBulk,
} from "@docmost/editor-ext";
import classes from "./flashcards.module.css";

type Props = {
  opened: boolean;
  attrs: FlashcardsAttributes;
  onClose: () => void;
  onSave: (attrs: Partial<FlashcardsAttributes>) => void;
  /** Hinweis unter "Lernstand speichern" (z. B. in der App) */
  saveModeHint?: string;
};

export default function FlashcardsEditModal({ opened, attrs, onClose, onSave, saveModeHint }: Props) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(attrs.title || "");
  const [instruction, setInstruction] = useState(attrs.instruction || "");
  const [cards, setCards] = useState<Flashcard[]>(() => {
    const list = normalizeFlashcards(attrs.cards);
    return list.length ? list : [newFlashcard(), newFlashcard()];
  });
  const [direction, setDirection] = useState<FlashcardDirection>(attrs.direction || "front");
  const [shuffle, setShuffle] = useState(attrs.shuffle ?? true);
  const [saveMode, setSaveMode] = useState<FlashcardSaveMode>(attrs.saveMode || "person");
  const [newPerSession, setNewPerSession] = useState<number>(attrs.newPerSession || 0);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulk, setBulk] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);

  const bulkCards = bulk.trim() ? parseFlashcardBulk(bulk) : [];
  const full = cards.length >= FLASHCARD_MAX_CARDS;

  const update = (id: string, patch: Partial<Flashcard>) =>
    setCards((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  const move = (i: number, dir: -1 | 1) =>
    setCards((list) => {
      const next = [...list];
      const j = i + dir;
      if (j < 0 || j >= next.length) return list;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const add = () => {
    if (full) return;
    const c = newFlashcard();
    setCards((list) => [...list, c]);
    setFocusId(c.id);
  };

  const applyBulk = () => {
    // leere Karten am Ende durch die eingefügten ersetzen
    setCards((list) => {
      const kept = list.filter((c) => c.front.trim() || c.back.trim());
      return [...kept, ...bulkCards].slice(0, FLASHCARD_MAX_CARDS);
    });
    setBulk("");
    setBulkOpen(false);
  };

  const halfFilled = cards
    .map((c, i) => ((c.front.trim() ? 1 : 0) + (c.back.trim() ? 1 : 0) === 1 ? i + 1 : null))
    .filter(Boolean) as number[];

  const save = () => {
    const cleaned = cards
      .map((c) => ({ ...c, front: c.front.trim(), back: c.back.trim() }))
      .filter((c) => c.front || c.back);
    onSave({
      title: title.trim(),
      instruction,
      cards: cleaned,
      direction,
      shuffle,
      saveMode,
      newPerSession: Math.max(0, Math.round(newPerSession || 0)),
    });
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Edit flashcards")}
      size="xl"
      onKeyDown={(e) => e.stopPropagation()}
    >
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. English vocabulary unit 3")}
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
          maxRows={4}
        />

        <Group justify="space-between" mt="xs">
          <Text size="sm" fw={500}>
            {t("Cards")} <Text span c="dimmed" size="sm">({cards.length})</Text>
          </Text>
          <Group gap={4}>
            <Tooltip label={t("Swap front and back of all cards")} withArrow>
              <Button
                size="compact-xs"
                variant="subtle"
                color="gray"
                leftSection={<IconArrowsExchange size={14} />}
                onClick={() => setCards((list) => list.map((c) => ({ ...c, front: c.back, back: c.front })))}
              >
                {t("Swap sides")}
              </Button>
            </Tooltip>
            <Button
              size="compact-xs"
              variant={bulkOpen ? "light" : "subtle"}
              leftSection={<IconClipboardText size={14} />}
              onClick={() => setBulkOpen((v) => !v)}
            >
              {t("Paste many cards")}
            </Button>
          </Group>
        </Group>

        <Collapse expanded={bulkOpen}>
          <Stack gap={6}>
            <Textarea
              placeholder={"Hund ; dog\nKatze ; cat\nPferd ; horse"}
              description={t(
                "One card per line, front and back separated by a semicolon, tab (e.g. from Excel), \" - \" or \"=\".",
              )}
              value={bulk}
              onChange={(e) => setBulk(e.currentTarget.value)}
              autosize
              minRows={4}
              maxRows={12}
            />
            <Group justify="flex-end">
              <Button size="xs" disabled={!bulkCards.length} onClick={applyBulk}>
                {t("Add {{count}} cards", { count: bulkCards.length })}
              </Button>
            </Group>
          </Stack>
        </Collapse>

        <Stack gap={6}>
          {cards.map((c, i) => (
            <div key={c.id} className={classes.editCard}>
              <Text size="sm" className={classes.editNumber}>
                {i + 1}.
              </Text>
              <Textarea
                placeholder={t("Front side")}
                aria-label={t("Front side")}
                value={c.front}
                onChange={(e) => update(c.id, { front: e.currentTarget.value })}
                autosize
                minRows={1}
                maxRows={5}
                maxLength={FLASHCARD_MAX_TEXT}
                autoFocus={focusId === c.id}
                data-autofocus={i === 0 ? true : undefined}
              />
              <Textarea
                placeholder={t("Back side")}
                aria-label={t("Back side")}
                value={c.back}
                onChange={(e) => update(c.id, { back: e.currentTarget.value })}
                autosize
                minRows={1}
                maxRows={5}
                maxLength={FLASHCARD_MAX_TEXT}
                onKeyDown={(e) => {
                  // Enter (ohne Umschalt) in der letzten Karte: neue Karte
                  if (e.key === "Enter" && !e.shiftKey && i === cards.length - 1) {
                    e.preventDefault();
                    add();
                  }
                }}
              />
              <div className={classes.editActions}>
                <ActionIcon variant="subtle" color="gray" size="sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Move up")}>
                  <IconArrowUp size={14} />
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  disabled={i === cards.length - 1}
                  onClick={() => move(i, 1)}
                  aria-label={t("Move down")}
                >
                  <IconArrowDown size={14} />
                </ActionIcon>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  size="sm"
                  disabled={cards.length <= 1}
                  onClick={() => setCards((list) => list.filter((x) => x.id !== c.id))}
                  aria-label={t("Delete card")}
                >
                  <IconTrash size={14} />
                </ActionIcon>
              </div>
            </div>
          ))}
        </Stack>
        <Group justify="space-between">
          <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} disabled={full} onClick={add}>
            {t("Add card")}
          </Button>
          <Text size="xs" c="dimmed">
            {t("Tip: Enter in the last back side adds a new card.")}
          </Text>
        </Group>
        {halfFilled.length > 0 && (
          <Text size="sm" c="orange">
            {t("Cards {{list}} only have one side and are skipped when learning.", {
              list: halfFilled.join(", "),
            })}
          </Text>
        )}

        <Text size="sm" fw={500} mt="xs">
          {t("Ask for")}
        </Text>
        <SegmentedControl
          value={direction}
          onChange={(v) => setDirection(v as FlashcardDirection)}
          data={[
            { value: "front", label: t("Front → back") },
            { value: "back", label: t("Back → front") },
            { value: "both", label: t("Both directions") },
          ]}
        />
        <Text size="xs" c="dimmed" mt={-4}>
          {direction === "both"
            ? t("Each card is asked both ways, progress is tracked for each direction.")
            : direction === "back"
              ? t("The back is shown first, e.g. to translate the other way round.")
              : t("The front is shown first, the back is the answer.")}
        </Text>

        <Select
          mt="xs"
          label={t("Save learning progress")}
          value={saveMode}
          onChange={(v) => v && setSaveMode(v as FlashcardSaveMode)}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data={[
            { value: "person", label: t("Per person (repetition by learning progress)") },
            { value: "none", label: t("Do not save (practice only)") },
          ]}
          description={
            saveModeHint ??
            (saveMode === "none"
              ? t("Nothing is stored, every visit starts from the beginning.")
              : t("Everyone has their own card box. You see everyone's progress via the chart icon."))
          }
        />
        <NumberInput
          label={t("New cards per round")}
          description={t("0 = all new cards at once. Useful for large decks.")}
          min={0}
          max={FLASHCARD_MAX_CARDS}
          value={newPerSession}
          onChange={(v) => setNewPerSession(typeof v === "number" ? v : Number(v) || 0)}
          w={240}
        />
        <Switch
          label={t("Ask new cards in random order")}
          checked={shuffle}
          onChange={(e) => setShuffle(e.currentTarget.checked)}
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
