// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Einstellungen des Sitzplans: Titel, Raumgröße, Personen (Namensliste oder
// aus einer Gruppe), Anwesenheit.
import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { IconLink, IconUsersGroup } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type SeatingAttributes,
  type SeatingPerson,
  SEATING_MAX_COLS,
  SEATING_MAX_PEOPLE,
  SEATING_MAX_ROWS,
  createSeatingShortId,
  defaultSeatingSeats,
  normalizeSeatingSeats,
  peopleFromLines,
} from "@docmost/editor-ext";
import type { SeatingBackend } from "./seating-types";

export default function SeatingSettingsModal(props: {
  opened: boolean;
  attrs: SeatingAttributes;
  backend: SeatingBackend;
  onClose: () => void;
  onSave: (next: Partial<SeatingAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs, backend } = props;
  const [title, setTitle] = useState(attrs.title);
  const [cols, setCols] = useState<number>(attrs.cols);
  const [rows, setRows] = useState<number>(attrs.rows);
  const [people, setPeople] = useState<SeatingPerson[]>(attrs.people);
  const [text, setText] = useState(attrs.people.map((p) => p.name).join("\n"));
  const [attendance, setAttendance] = useState(attrs.attendance);
  const [showOwn, setShowOwn] = useState(attrs.showOwn);
  const [latePresent, setLatePresent] = useState(attrs.lateCountsPresent);
  const [autoSeat, setAutoSeat] = useState(true);
  const [groups, setGroups] = useState<{ value: string; label: string }[]>([]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!backend.loadGroups) return;
    backend
      .loadGroups()
      .then((g) => setGroups(g.map((x) => ({ value: x.id, label: x.name }))))
      .catch(() => setGroups([]));
  }, []);

  // Textfeld -> Personen (IDs und verknüpfte Konten bleiben über den Namen erhalten)
  const parsed = useMemo(() => peopleFromLines(text, people), [text, people]);
  const linked = parsed.filter((p) => p.userId).length;

  async function importGroup() {
    if (!groupId || !backend.loadGroupMembers) return;
    setBusy(true);
    setMsg(null);
    try {
      const members = await backend.loadGroupMembers(groupId);
      const current = peopleFromLines(text, people);
      const known = new Set(current.map((p) => p.userId).filter(Boolean));
      const added: SeatingPerson[] = [];
      for (const m of members) {
        if (known.has(m.userId)) continue;
        // Gleichnamige Person ohne Konto wird verknüpft statt doppelt angelegt
        const same = current.find(
          (p) => !p.userId && p.name.toLowerCase() === m.name.toLowerCase(),
        );
        if (same) {
          same.userId = m.userId;
          continue;
        }
        added.push({ id: createSeatingShortId(), name: m.name, userId: m.userId });
      }
      const next = [...current, ...added].slice(0, SEATING_MAX_PEOPLE);
      setPeople(next);
      setText(next.map((p) => p.name).join("\n"));
      setMsg(t("{{count}} people added from the group.", { count: added.length }));
    } catch {
      setMsg(t("Could not load the group."));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    const c = Math.min(SEATING_MAX_COLS, Math.max(1, Number(cols) || 1));
    const r = Math.min(SEATING_MAX_ROWS, Math.max(1, Number(rows) || 1));
    const nextPeople = parsed;
    let seats =
      c !== attrs.cols || r !== attrs.rows
        ? (() => {
            // Größe geändert: vorhandene Plätze im neuen Raster behalten, sonst Standard
            const kept = normalizeSeatingSeats(attrs.seats, c, r, nextPeople);
            return kept.length ? kept : defaultSeatingSeats(c, r);
          })()
        : normalizeSeatingSeats(attrs.seats, c, r, nextPeople);
    if (autoSeat) {
      const seated = new Set(seats.map((s) => s.personId).filter(Boolean));
      const waiting = nextPeople.filter((p) => !seated.has(p.id)).map((p) => p.id);
      seats = seats.map((s) => (s.personId || !waiting.length ? s : { ...s, personId: waiting.shift()! }));
    }
    const ids = new Set(nextPeople.map((p) => p.id));
    props.onSave({
      title: title.trim(),
      cols: c,
      rows: r,
      people: nextPeople,
      seats,
      groups: attrs.groups
        .map((g) => ({ ...g, personIds: g.personIds.filter((id) => ids.has(id)) }))
        .filter((g) => g.personIds.length),
      attendance,
      showOwn,
      lateCountsPresent: latePresent,
    });
  }

  return (
    <Modal
      opened={props.opened}
      onClose={props.onClose}
      title={t("Seating plan settings")}
      size="lg"
    >
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Class 7b, room 104")}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.currentTarget.value)}
        />
        <Group grow>
          <NumberInput
            label={t("Columns (seats side by side)")}
            min={1}
            max={SEATING_MAX_COLS}
            value={cols}
            onChange={(v) => setCols(Number(v) || 1)}
          />
          <NumberInput
            label={t("Rows")}
            min={1}
            max={SEATING_MAX_ROWS}
            value={rows}
            onChange={(v) => setRows(Number(v) || 1)}
          />
        </Group>

        <Textarea
          label={t("People (one name per line)")}
          description={
            linked
              ? t("{{count}} of them are linked to an account.", { count: linked })
              : t("People without an account work too, e.g. for a class list.")
          }
          autosize
          minRows={5}
          maxRows={14}
          value={text}
          onChange={(e) => setText(e.currentTarget.value)}
        />
        {backend.loadGroupMembers && (
          <Group align="flex-end" gap="xs">
            <Select
              style={{ flex: 1 }}
              label={t("Add members of a group")}
              placeholder={groups.length ? t("Choose group") : t("No groups yet")}
              data={groups}
              value={groupId}
              onChange={(v) => setGroupId(v ? String(v) : null)}
              searchable
              leftSection={<IconUsersGroup size={16} />}
              comboboxProps={{ withinPortal: true }}
            />
            <Button
              variant="light"
              onClick={importGroup}
              loading={busy}
              disabled={!groupId}
              leftSection={<IconLink size={14} />}
            >
              {t("Add")}
            </Button>
          </Group>
        )}
        {msg && (
          <Text size="xs" c="dimmed">
            {msg}
          </Text>
        )}
        <Checkbox
          label={t("Put new people on free seats")}
          checked={autoSeat}
          onChange={(e) => setAutoSeat(e.currentTarget.checked)}
        />

        <Switch
          mt="xs"
          label={t("Keep attendance")}
          description={t(
            "Only people who can edit the page (or have the role permission) see and record attendance.",
          )}
          checked={attendance}
          onChange={(e) => setAttendance(e.currentTarget.checked)}
        />
        {attendance && (
          <>
            <Switch
              label={t("Students see their own attendance")}
              description={t("Only for people linked to an account. Nobody sees the others.")}
              checked={showOwn}
              onChange={(e) => setShowOwn(e.currentTarget.checked)}
            />
            <Switch
              label={t("Late counts as present in the rate")}
              checked={latePresent}
              onChange={(e) => setLatePresent(e.currentTarget.checked)}
            />
          </>
        )}

        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save}>{t("Save")}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
