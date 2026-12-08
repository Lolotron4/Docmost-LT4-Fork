// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Sitzplan & Anwesenheit – gemeinsame Oberfläche für Web-App und Client-App.
 * Reiter: Sitzplan (ziehen/tauschen, zufällig verteilen, Person ziehen),
 * Anwesenheit (pro Datum, Klick auf den Platz), Auswertung (Quote, Tage,
 * CSV) und Gruppen (Zufallsgruppen). Wo die Anwesenheit liegt, bestimmt das
 * übergebene Backend. Nur relative Importe (Client-App bindet die Datei ein).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Checkbox,
  Group,
  Menu,
  NumberInput,
  Progress,
  SegmentedControl,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconArmchair,
  IconArrowsShuffle,
  IconChevronLeft,
  IconChevronRight,
  IconChecks,
  IconDice5,
  IconDownload,
  IconLayoutGrid,
  IconList,
  IconPencil,
  IconRefresh,
  IconSettings,
  IconSortAZ,
  IconTrash,
  IconUsersGroup,
  IconX,
} from "@tabler/icons-react";
import { modals } from "@mantine/modals";
import { useTranslation } from "react-i18next";
import {
  type AttendanceRecord,
  type AttendanceStatus,
  type GroupingMode,
  type SeatingAttributes,
  type SeatingSeat,
  ATTENDANCE_STATUSES,
  ATTENDANCE_MAX_NOTE,
  assignSeats,
  attendanceCsv,
  attendanceDates,
  localDateString,
  makeRandomGroups,
  moveSeatPerson,
  pickRandomPerson,
  placePerson,
  shuffle,
  sortPeopleByName,
  summarizeAttendance,
} from "@docmost/editor-ext";
import clozeClasses from "../cloze/cloze.module.css";
import classes from "./seating.module.css";
import SeatingGrid, { parseSeatKey, seatKey } from "./seating-grid";
import SeatingSettingsModal from "./seating-settings-modal";
import type { AttendanceMarkEntry, SeatingBackend } from "./seating-types";
import { useSeatDrag } from "./use-seat-drag";

type Tab = "plan" | "attendance" | "summary" | "groups" | "own";
type DayMap = Record<string, { status: AttendanceStatus; note?: string }>;

const cx = (...c: unknown[]) => c.filter(Boolean).join(" ");

export const GROUP_COLORS = [
  "#228be6",
  "#40c057",
  "#fd7e14",
  "#be4bdb",
  "#fa5252",
  "#15aabf",
  "#fab005",
  "#7950f2",
  "#82c91e",
  "#e64980",
  "#12b886",
  "#868e96",
];

export const STATUS_COLORS: Record<AttendanceStatus, string> = {
  present: "green",
  absent: "red",
  late: "orange",
  excused: "blue",
};

const NEXT_STATUS: Record<string, AttendanceStatus | null> = {
  none: "present",
  present: "absent",
  absent: "late",
  late: "excused",
  excused: null,
};

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDateString(d);
}

function errorText(err: any): string {
  const msg = err?.response?.data?.message;
  if (typeof msg === "string") return msg;
  if (Array.isArray(msg)) return String(msg[0]);
  return err?.message || "Could not save";
}

function toDayMap(records: AttendanceRecord[]): DayMap {
  const out: DayMap = {};
  for (const r of records) out[r.personId] = { status: r.status, ...(r.note ? { note: r.note } : {}) };
  return out;
}

function download(name: string, text: string) {
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SeatingBlock(props: {
  attrs: SeatingAttributes;
  updateAttributes: (attrs: Partial<SeatingAttributes>) => void;
  /** Sitzplan, Personen und Gruppen ändern */
  canEdit: boolean;
  backend: SeatingBackend;
  selected?: boolean;
  autoOpenSettings?: boolean;
  initialTab?: string | null;
  /** eigenes Konto (für die Markierung im Sitzplan) */
  userId?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const { attrs, canEdit, backend } = props;
  const locale = i18n.resolvedLanguage || "de-DE";
  const update = props.updateAttributes;

  const [tab, setTab] = useState<Tab>(
    (["plan", "attendance", "summary", "groups"] as string[]).includes(props.initialTab || "")
      ? (props.initialTab as Tab)
      : "plan",
  );
  const [settingsOpen, setSettingsOpen] = useState(!!props.autoOpenSettings);
  const [editLayout, setEditLayout] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [date, setDate] = useState(() => localDateString());
  const [day, setDay] = useState<DayMap>({});
  const [canRecord, setCanRecord] = useState(false);
  const [own, setOwn] = useState<{ personId: string; records: AttendanceRecord[] } | null>(null);
  const [dayLoaded, setDayLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attView, setAttView] = useState<"grid" | "list">("grid");
  const [all, setAll] = useState<AttendanceRecord[] | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [showDays, setShowDays] = useState(false);
  const [sortBy, setSortBy] = useState<"name" | "absent" | "rate">("name");
  const [picked, setPicked] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<string[]>([]);
  const [noRepeat, setNoRepeat] = useState(true);
  const [groupMode, setGroupMode] = useState<GroupingMode>("size");
  const [groupValue, setGroupValue] = useState<number>(4);
  const [onlyPresent, setOnlyPresent] = useState(true);
  const loadSeq = useRef(0);

  const people = attrs.people;
  const nameOf = (id: string | null | undefined) =>
    id ? people.find((p) => p.id === id)?.name ?? "?" : "";
  const myPersonId = props.userId
    ? people.find((p) => p.userId === props.userId)?.id ?? null
    : null;

  const statusLabel: Record<AttendanceStatus, string> = {
    present: t("Present"),
    absent: t("Absent"),
    late: t("Late"),
    excused: t("Excused"),
  };

  // --- Anwesenheit eines Tages laden ------------------------------------
  async function loadDay(d = date) {
    if (!backend.available || !attrs.seatingId) return;
    const seq = ++loadSeq.current;
    try {
      const st = await backend.loadDay(d);
      if (seq !== loadSeq.current) return;
      setCanRecord(st.canRecord);
      setDay(toDayMap(st.records));
      setOwn(st.own);
      setDayLoaded(true);
      setError(null);
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setDayLoaded(true);
      setError(errorText(err));
    }
  }

  useEffect(() => {
    loadDay(date);
  }, [date, attrs.seatingId, backend.available]);

  // Andere Lehrkraft trägt gleichzeitig ein: ab und zu nachladen
  useEffect(() => {
    if (!canRecord || tab !== "attendance") return;
    const id = window.setInterval(() => loadDay(), 20_000);
    return () => window.clearInterval(id);
  }, [canRecord, tab, date]);

  async function loadAll() {
    if (!backend.available) return;
    try {
      setAll(await backend.loadAll());
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => {
    if (tab === "summary" && canRecord) loadAll();
  }, [tab, canRecord]);

  const showAttendance = attrs.attendance && canRecord && backend.available;
  const showOwnTab = attrs.attendance && !canRecord && !!own;

  useEffect(() => {
    if ((tab === "attendance" || tab === "summary") && dayLoaded && !showAttendance) setTab("plan");
    if (tab === "own" && !showOwnTab) setTab("plan");
  }, [showAttendance, showOwnTab, dayLoaded]);

  async function mark(entries: AttendanceMarkEntry[]) {
    const before = day;
    const next: DayMap = { ...day };
    for (const e of entries) {
      if (e.status) next[e.personId] = { status: e.status, ...(e.note ? { note: e.note } : {}) };
      else delete next[e.personId];
    }
    setDay(next);
    setError(null);
    try {
      const records = await backend.mark(date, entries);
      setDay(toDayMap(records));
      setAll(null);
    } catch (err) {
      setDay(before);
      setError(errorText(err));
    }
  }

  const cycle = (personId: string) => {
    const cur = day[personId];
    const status = NEXT_STATUS[cur?.status ?? "none"];
    mark([{ personId, status, note: status ? cur?.note ?? null : null }]);
  };

  const markRestPresent = () => {
    const rest = people.filter((p) => !day[p.id]).map((p) => ({ personId: p.id, status: "present" as const }));
    if (rest.length) mark(rest);
  };

  const counts = useMemo(() => {
    const c: Record<AttendanceStatus | "none", number> = { present: 0, absent: 0, late: 0, excused: 0, none: 0 };
    for (const p of people) c[day[p.id]?.status ?? "none"] += 1;
    return c;
  }, [day, people]);

  /** Wer heute fehlt (fehlt/entschuldigt) – für Zufallsziehung und Gruppen. */
  const missingToday = useMemo(
    () => new Set(people.filter((p) => ["absent", "excused"].includes(day[p.id]?.status ?? "")).map((p) => p.id)),
    [day, people],
  );
  const hasDayData = Object.keys(day).length > 0;

  // --- Sitzplan: ziehen, tauschen, verteilen -----------------------------
  const seatedIds = new Set(attrs.seats.map((s) => s.personId).filter(Boolean) as string[]);
  const unseated = people.filter((p) => !seatedIds.has(p.id));

  function applyDrop(source: string, target: string) {
    setSelectedKey(null);
    // Gruppen: Person in andere Gruppe schieben
    if (source.startsWith("member:") && target.startsWith("group:")) {
      const pid = source.slice(7);
      const gi = Number(target.slice(6));
      const groups = attrs.groups.map((g, i) => ({
        ...g,
        personIds: i === gi ? [...g.personIds.filter((x) => x !== pid), pid] : g.personIds.filter((x) => x !== pid),
      }));
      update({ groups });
      return;
    }
    const to = parseSeatKey(target);
    const fromSeat = parseSeatKey(source);
    if (to && fromSeat) {
      update({ seats: moveSeatPerson(attrs.seats, fromSeat, to) });
    } else if (to && source.startsWith("person:")) {
      update({ seats: placePerson(attrs.seats, source.slice(7), to) });
    } else if (fromSeat && target === "unseated") {
      update({
        seats: attrs.seats.map((s) => (s.x === fromSeat.x && s.y === fromSeat.y ? { ...s, personId: null } : s)),
      });
    }
  }

  function handleClick(source: string) {
    if (tab === "groups") {
      setSelectedKey((k) => (k === source ? null : source));
      return;
    }
    const seat = parseSeatKey(source);
    const occupied = seat ? !!attrs.seats.find((s) => s.x === seat.x && s.y === seat.y)?.personId : true;
    if (!selectedKey) {
      if (occupied) setSelectedKey(source);
      return;
    }
    if (selectedKey === source) {
      setSelectedKey(null);
      return;
    }
    if (seat) applyDrop(selectedKey, source);
    else setSelectedKey(source);
  }

  const { drag, bind } = useSeatDrag({ onDrop: applyDrop, onClick: handleClick });

  function toggleCell(x: number, y: number) {
    const exists = attrs.seats.some((s) => s.x === x && s.y === y);
    update({
      seats: exists
        ? attrs.seats.filter((s) => !(s.x === x && s.y === y))
        : [...attrs.seats, { x, y, personId: null }],
    });
  }

  function distribute(kind: "random" | "alpha" | "clear") {
    setSelectedKey(null);
    if (kind === "clear") {
      update({ seats: attrs.seats.map((s) => ({ ...s, personId: null })) });
      return;
    }
    const ids =
      kind === "alpha" ? sortPeopleByName(people, locale).map((p) => p.id) : shuffle(people.map((p) => p.id));
    if (ids.length > attrs.seats.length) setError(t("Not enough seats for everyone."));
    update({ seats: assignSeats(attrs.seats, ids) });
  }

  function pick() {
    const pool = people.map((p) => p.id).filter((id) => !missingToday.has(id));
    let next = pickRandomPerson(pool, noRepeat ? drawn : []);
    if (!next && noRepeat && pool.length) {
      // alle waren dran: von vorn
      next = pickRandomPerson(pool, picked ? [picked] : []);
      setDrawn(next ? [next] : []);
    } else if (next) {
      setDrawn((d) => [...d, next!]);
    }
    setPicked(next);
  }

  // --- Gruppen ----------------------------------------------------------
  const groupColor = useMemo(() => {
    const m = new Map<string, string>();
    attrs.groups.forEach((g, i) => g.personIds.forEach((id) => m.set(id, GROUP_COLORS[i % GROUP_COLORS.length])));
    return m;
  }, [attrs.groups]);

  function buildGroups() {
    const ids = people
      .map((p) => p.id)
      .filter((id) => !(onlyPresent && showAttendance && hasDayData && missingToday.has(id)));
    update({ groups: makeRandomGroups(ids, groupMode, groupValue, Math.random, t("Group")) });
  }

  // --- Auswertung ---------------------------------------------------------
  const range = { from: from || undefined, to: to || undefined, lateCountsPresent: attrs.lateCountsPresent };
  const summary = useMemo(() => {
    if (!all) return [];
    const rows = summarizeAttendance(people, all, range);
    const named = rows.map((r) => ({ ...r, name: nameOf(r.personId) }));
    if (sortBy === "absent") named.sort((a, b) => b.absent - a.absent || a.name.localeCompare(b.name, locale));
    else if (sortBy === "rate") named.sort((a, b) => (a.rate ?? 2) - (b.rate ?? 2));
    else named.sort((a, b) => a.name.localeCompare(b.name, locale));
    return named;
  }, [all, people, from, to, sortBy, attrs.lateCountsPresent]);
  const summaryDates = useMemo(
    () => (all ? attendanceDates(all.filter((r) => (!from || r.date >= from) && (!to || r.date <= to))) : []),
    [all, from, to],
  );
  const recordIndex = useMemo(() => new Map((all ?? []).map((r) => [`${r.personId}|${r.date}`, r])), [all]);

  function resetAll() {
    modals.openConfirmModal({
      title: t("Delete all attendance"),
      children: (
        <Text size="sm">
          {t("Delete all attendance entries of this seating plan? This cannot be undone.")}
        </Text>
      ),
      labels: { confirm: t("Delete"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        try {
          await backend.reset();
          setDay({});
          setAll([]);
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  const fmtDate = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(locale, { weekday: "short", day: "2-digit", month: "2-digit" });

  // --- Ansicht ------------------------------------------------------------
  const tabs: { value: Tab; label: string }[] = [{ value: "plan", label: t("Seating plan") }];
  if (showAttendance) {
    tabs.push({ value: "attendance", label: t("Attendance") }, { value: "summary", label: t("Evaluation") });
  }
  if (showOwnTab) tabs.push({ value: "own", label: t("My attendance") });
  if (canEdit || attrs.groups.length) tabs.push({ value: "groups", label: t("Groups") });

  const canMove = canEdit && tab === "plan";

  return (
    <Box>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header} align="flex-start">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconArmchair size={18} className={clozeClasses.headerIcon} />
          <Text fw={600} style={{ wordBreak: "break-word" }}>
            {attrs.title || t("Seating plan")}
          </Text>
          <Badge variant="light" color="gray" tt="none" radius="sm">
            {t("{{count}} people", { count: people.length })}
          </Badge>
        </Group>
        <Group gap={6} wrap="nowrap" data-seating-interactive className={classes.noPrint}>
          {tabs.length > 1 && (
            <SegmentedControl
              size="xs"
              value={tab}
              onChange={(v) => {
                setTab(v as Tab);
                setSelectedKey(null);
                setEditLayout(false);
              }}
              data={tabs}
            />
          )}
          {canEdit && (
            <Tooltip label={t("Seating plan settings")} withArrow>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => setSettingsOpen(true)}
                aria-label={t("Seating plan settings")}
              >
                <IconSettings size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {people.length === 0 && (
        <Text size="sm" c="dimmed" mb="sm">
          {canEdit
            ? t("No people yet. Open the settings to add names or a group.")
            : t("This seating plan is still empty.")}
        </Text>
      )}

      {/* ---------------- Sitzplan ---------------- */}
      {tab === "plan" && (
        <>
          {(canEdit || canRecord) && people.length > 0 && (
            <Group gap="xs" mb="sm" data-seating-interactive className={classes.noPrint}>
              {canEdit && (
                <Button
                  size="xs"
                  variant={editLayout ? "filled" : "light"}
                  leftSection={<IconLayoutGrid size={14} />}
                  onClick={() => {
                    setEditLayout((v) => !v);
                    setSelectedKey(null);
                  }}
                >
                  {editLayout ? t("Done") : t("Edit seats")}
                </Button>
              )}
              {canEdit && !editLayout && (
                <Menu withinPortal position="bottom-start">
                  <Menu.Target>
                    <Button size="xs" variant="light" leftSection={<IconArrowsShuffle size={14} />}>
                      {t("Arrange")}
                    </Button>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item leftSection={<IconArrowsShuffle size={14} />} onClick={() => distribute("random")}>
                      {t("Random seats")}
                    </Menu.Item>
                    <Menu.Item leftSection={<IconSortAZ size={14} />} onClick={() => distribute("alpha")}>
                      {t("Alphabetical")}
                    </Menu.Item>
                    <Menu.Divider />
                    <Menu.Item color="red" leftSection={<IconX size={14} />} onClick={() => distribute("clear")}>
                      {t("Clear all seats")}
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              )}
              {!editLayout && (
                <Button size="xs" variant="light" color="orange" leftSection={<IconDice5 size={14} />} onClick={pick}>
                  {t("Random person")}
                </Button>
              )}
              {canEdit && !editLayout && (
                <Text size="xs" c="dimmed">
                  {selectedKey ? t("Now click the target seat.") : t("Drag names or click two seats to swap.")}
                </Text>
              )}
            </Group>
          )}

          <SeatingGrid
            attrs={attrs}
            editLayout={editLayout}
            canMove={canMove}
            onToggleCell={toggleCell}
            onSeatClick={canMove ? (s: SeatingSeat) => handleClick(seatKey(s)) : undefined}
            selectedKey={selectedKey}
            pickedPersonId={picked}
            myPersonId={myPersonId}
            groupColorOf={attrs.showGroups ? (id) => groupColor.get(id) ?? null : undefined}
            statusOf={showAttendance && date === localDateString() ? (id) => day[id]?.status ?? null : undefined}
            drag={drag}
            bind={bind}
          />

          {picked && (
            <Group className={classes.pickBanner} justify="space-between" data-seating-interactive>
              <Box>
                <Text size="xs" c="dimmed">
                  {t("Random person")}
                </Text>
                <div className={classes.pickName}>{nameOf(picked)}</div>
                {noRepeat && (
                  <Text size="xs" c="dimmed">
                    {t("{{done}} of {{total}} drawn", {
                      done: drawn.length,
                      total: people.filter((p) => !missingToday.has(p.id)).length,
                    })}
                  </Text>
                )}
              </Box>
              <Group gap="xs">
                <Checkbox
                  size="xs"
                  label={t("No repeats")}
                  checked={noRepeat}
                  onChange={(e) => setNoRepeat(e.currentTarget.checked)}
                />
                <Button size="xs" variant="light" color="orange" leftSection={<IconDice5 size={14} />} onClick={pick}>
                  {t("Next person")}
                </Button>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={() => {
                    setPicked(null);
                    setDrawn([]);
                  }}
                  aria-label={t("Close")}
                >
                  <IconX size={16} />
                </ActionIcon>
              </Group>
            </Group>
          )}

          {canEdit && unseated.length > 0 && !editLayout && (
            <div
              className={cx(classes.unseated, drag?.over === "unseated" && classes.unseatedDrop)}
              data-drop="unseated"
              data-seating-interactive
            >
              <Text size="xs" c="dimmed" mb={6}>
                {t("Without seat ({{count}})", { count: unseated.length })}
              </Text>
              <Group gap={6}>
                {unseated.map((p) => (
                  <span
                    key={p.id}
                    className={cx(
                      classes.chip,
                      classes.chipGrab,
                      selectedKey === `person:${p.id}` && classes.chipSelected,
                    )}
                    {...bind({ source: `person:${p.id}`, label: p.name })}
                  >
                    {p.name}
                  </span>
                ))}
              </Group>
            </div>
          )}
          {canEdit && unseated.length === 0 && people.length > 0 && drag && parseSeatKey(drag.payload.source) && (
            <div
              className={cx(classes.unseated, drag.over === "unseated" && classes.unseatedDrop)}
              data-drop="unseated"
            >
              <Text size="xs" c="dimmed">
                {t("Drop here to remove from the seat")}
              </Text>
            </div>
          )}
        </>
      )}

      {/* ---------------- Anwesenheit ---------------- */}
      {tab === "attendance" && showAttendance && (
        <>
          <Group gap="xs" mb="sm" justify="space-between" data-seating-interactive>
            <Group gap={4}>
              <ActionIcon variant="default" onClick={() => setDate((d) => shiftDate(d, -1))} aria-label={t("Previous day")}>
                <IconChevronLeft size={16} />
              </ActionIcon>
              <TextInput
                type="date"
                size="xs"
                value={date}
                onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)}
                style={{ width: 150 }}
              />
              <ActionIcon variant="default" onClick={() => setDate((d) => shiftDate(d, 1))} aria-label={t("Next day")}>
                <IconChevronRight size={16} />
              </ActionIcon>
              {date !== localDateString() && (
                <Button size="xs" variant="subtle" onClick={() => setDate(localDateString())}>
                  {t("Today")}
                </Button>
              )}
            </Group>
            <Group gap="xs">
              <Button
                size="xs"
                variant="light"
                color="green"
                leftSection={<IconChecks size={14} />}
                onClick={markRestPresent}
                disabled={!counts.none}
              >
                {t("Everyone else present")}
              </Button>
              <SegmentedControl
                size="xs"
                value={attView}
                onChange={(v) => setAttView(v as "grid" | "list")}
                data={[
                  { value: "grid", label: <IconLayoutGrid size={14} aria-label={t("Seating plan")} /> },
                  { value: "list", label: <IconList size={14} aria-label={t("List")} /> },
                ]}
              />
            </Group>
          </Group>
          <Group gap={6} mb="sm">
            {ATTENDANCE_STATUSES.map((s) => (
              <Badge key={s} variant="light" color={STATUS_COLORS[s]} tt="none">
                {statusLabel[s]}: {counts[s]}
              </Badge>
            ))}
            {counts.none > 0 && (
              <Badge variant="light" color="gray" tt="none">
                {t("Not recorded")}: {counts.none}
              </Badge>
            )}
          </Group>

          {attView === "grid" ? (
            <>
              <SeatingGrid
                attrs={attrs}
                onSeatClick={(s) => s.personId && cycle(s.personId)}
                statusOf={(id) => day[id]?.status ?? null}
              />
              {unseated.length > 0 && (
                <Group gap={6} mt="sm" data-seating-interactive>
                  <Text size="xs" c="dimmed">
                    {t("Without seat")}:
                  </Text>
                  {unseated.map((p) => {
                    const st = day[p.id]?.status;
                    return (
                      <Badge
                        key={p.id}
                        variant={st ? "filled" : "outline"}
                        color={st ? STATUS_COLORS[st] : "gray"}
                        tt="none"
                        style={{ cursor: "pointer" }}
                        onClick={() => cycle(p.id)}
                      >
                        {p.name}
                        {st ? ` · ${statusLabel[st]}` : ""}
                      </Badge>
                    );
                  })}
                </Group>
              )}
              <Text size="xs" c="dimmed" ta="center" mt={6}>
                {t("Click a seat: present → absent → late → excused → not recorded.")}
              </Text>
            </>
          ) : (
            <Box data-seating-interactive>
              {sortPeopleByName(people, locale).map((p) => {
                const cur = day[p.id];
                return (
                  <Group key={p.id} className={classes.listRow} gap="xs" wrap="nowrap">
                    <Text size="sm" style={{ flex: "0 0 160px" }} truncate>
                      {p.name}
                    </Text>
                    <SegmentedControl
                      size="xs"
                      value={cur?.status ?? ""}
                      color={cur ? STATUS_COLORS[cur.status] : undefined}
                      onChange={(v) =>
                        mark([{ personId: p.id, status: (v || null) as AttendanceStatus | null, note: cur?.note ?? null }])
                      }
                      data={ATTENDANCE_STATUSES.map((s) => ({ value: s, label: statusLabel[s] }))}
                    />
                    <TextInput
                      size="xs"
                      style={{ flex: 1, minWidth: 100 }}
                      placeholder={t("Attendance note")}
                      maxLength={ATTENDANCE_MAX_NOTE}
                      defaultValue={cur?.note ?? ""}
                      key={`${date}-${p.id}-${cur?.note ?? ""}`}
                      disabled={!cur}
                      onBlur={(e) => {
                        const note = e.currentTarget.value.trim();
                        if (cur && note !== (cur.note ?? "")) mark([{ personId: p.id, status: cur.status, note }]);
                      }}
                    />
                    {cur && (
                      <ActionIcon
                        variant="subtle"
                        color="gray"
                        size="sm"
                        onClick={() => mark([{ personId: p.id, status: null }])}
                        aria-label={t("Remove entry")}
                      >
                        <IconX size={14} />
                      </ActionIcon>
                    )}
                  </Group>
                );
              })}
            </Box>
          )}
        </>
      )}

      {/* ---------------- Auswertung ---------------- */}
      {tab === "summary" && showAttendance && (
        <Box data-seating-interactive>
          <Group gap="xs" mb="sm" justify="space-between">
            <Group gap="xs">
              <TextInput type="date" size="xs" label={t("From")} value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
              <TextInput type="date" size="xs" label={t("To")} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
              {(from || to) && (
                <Button size="xs" variant="subtle" mt={20} onClick={() => { setFrom(""); setTo(""); }}>
                  {t("All days")}
                </Button>
              )}
            </Group>
            <Group gap="xs" mt={18}>
              <Switch size="xs" label={t("Show days")} checked={showDays} onChange={(e) => setShowDays(e.currentTarget.checked)} />
              <Tooltip label={t("Reload")} withArrow>
                <ActionIcon variant="default" onClick={loadAll} aria-label={t("Reload")}>
                  <IconRefresh size={16} />
                </ActionIcon>
              </Tooltip>
              <Button
                size="xs"
                variant="light"
                leftSection={<IconDownload size={14} />}
                disabled={!all}
                onClick={() =>
                  download(
                    `${(attrs.title || "anwesenheit").replace(/[^\p{L}\p{N}_-]+/gu, "-")}.csv`,
                    attendanceCsv(sortPeopleByName(people, locale), all ?? [], range),
                  )
                }
              >
                CSV
              </Button>
              <Tooltip label={t("Delete all attendance")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={resetAll} aria-label={t("Delete all attendance")}>
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
          <Text size="xs" c="dimmed" mb={6}>
            {t("{{count}} days recorded", { count: summaryDates.length })}
            {attrs.lateCountsPresent ? "" : ` · ${t("late does not count as present")}`}
          </Text>
          <Box style={{ overflowX: "auto" }}>
            <Table className={classes.table} striped highlightOnHover withTableBorder>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th className={classes.nameCell} style={{ cursor: "pointer" }} onClick={() => setSortBy("name")}>
                    {t("Name")}
                  </Table.Th>
                  {showDays &&
                    summaryDates.map((d) => (
                      <Table.Th key={d} className={classes.matrixCell} title={d}>
                        {fmtDate(d).replace(/^\S+\s/, "")}
                      </Table.Th>
                    ))}
                  <Table.Th>{statusLabel.present}</Table.Th>
                  <Table.Th style={{ cursor: "pointer" }} onClick={() => setSortBy("absent")}>
                    {statusLabel.absent} ↓
                  </Table.Th>
                  <Table.Th>{statusLabel.late}</Table.Th>
                  <Table.Th>{statusLabel.excused}</Table.Th>
                  <Table.Th style={{ cursor: "pointer", minWidth: 130 }} onClick={() => setSortBy("rate")}>
                    {t("Rate")} ↑
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {summary.map((r) => (
                  <Table.Tr key={r.personId}>
                    <Table.Td className={classes.nameCell}>{r.name}</Table.Td>
                    {showDays &&
                      summaryDates.map((d) => {
                        const rec = recordIndex.get(`${r.personId}|${d}`);
                        return (
                          <Table.Td
                            key={d}
                            className={cx(classes.matrixCell, rec && classes[`mtx-${rec.status}`])}
                            title={rec ? `${statusLabel[rec.status]}${rec.note ? `: ${rec.note}` : ""}` : undefined}
                          >
                            {rec ? statusLabel[rec.status].charAt(0).toUpperCase() : ""}
                          </Table.Td>
                        );
                      })}
                    <Table.Td>{r.present}</Table.Td>
                    <Table.Td fw={r.absent ? 600 : undefined} c={r.absent ? "red" : undefined}>
                      {r.absent}
                    </Table.Td>
                    <Table.Td>{r.late}</Table.Td>
                    <Table.Td>{r.excused}</Table.Td>
                    <Table.Td>
                      {r.rate === null ? (
                        <Text size="xs" c="dimmed">–</Text>
                      ) : (
                        <Group gap={6} wrap="nowrap">
                          <Progress
                            value={r.rate * 100}
                            color={r.rate >= 0.9 ? "green" : r.rate >= 0.75 ? "yellow" : "red"}
                            style={{ width: 60 }}
                            size="sm"
                          />
                          <Text size="xs">{Math.round(r.rate * 100)} %</Text>
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Box>
          {all && !all.length && (
            <Text size="sm" c="dimmed" mt="sm">
              {t("No attendance recorded yet.")}
            </Text>
          )}
        </Box>
      )}

      {/* ---------------- Eigene Anwesenheit (Lernende) ---------------- */}
      {tab === "own" && own && (
        <OwnAttendance own={own} lateCountsPresent={attrs.lateCountsPresent} statusLabel={statusLabel} fmtDate={fmtDate} />
      )}

      {/* ---------------- Gruppen ---------------- */}
      {tab === "groups" && (
        <Box data-seating-interactive>
          {canEdit && people.length > 0 && (
            <Group gap="xs" align="flex-end" className={classes.noPrint}>
              <SegmentedControl
                size="xs"
                value={groupMode}
                onChange={(v) => setGroupMode(v as GroupingMode)}
                data={[
                  { value: "size", label: t("People per group") },
                  { value: "count", label: t("Number of groups") },
                ]}
              />
              <NumberInput
                size="xs"
                min={1}
                max={Math.max(1, people.length)}
                value={groupValue}
                onChange={(v) => setGroupValue(Math.max(1, Number(v) || 1))}
                style={{ width: 80 }}
              />
              <Button size="xs" leftSection={<IconArrowsShuffle size={14} />} onClick={buildGroups}>
                {attrs.groups.length ? t("Shuffle again") : t("Make groups")}
              </Button>
              {showAttendance && (
                <Checkbox
                  size="xs"
                  label={t("Only people present today")}
                  checked={onlyPresent}
                  onChange={(e) => setOnlyPresent(e.currentTarget.checked)}
                  disabled={!hasDayData}
                  title={hasDayData ? undefined : t("No attendance recorded for this day yet.")}
                />
              )}
              <Switch
                size="xs"
                label={t("Show in seating plan")}
                checked={attrs.showGroups}
                onChange={(e) => update({ showGroups: e.currentTarget.checked })}
              />
              {attrs.groups.length > 0 && (
                <Tooltip label={t("Delete groups")} withArrow>
                  <ActionIcon variant="subtle" color="gray" onClick={() => update({ groups: [] })} aria-label={t("Delete groups")}>
                    <IconTrash size={16} />
                  </ActionIcon>
                </Tooltip>
              )}
            </Group>
          )}
          {attrs.groups.length === 0 ? (
            <Text size="sm" c="dimmed" mt="sm">
              {canEdit ? t("No groups yet. Choose a size and click Make groups.") : t("No groups yet.")}
            </Text>
          ) : (
            <>
              <div className={classes.groups}>
                {attrs.groups.map((g, i) => {
                  const color = GROUP_COLORS[i % GROUP_COLORS.length];
                  const target = `group:${i}`;
                  return (
                    <div
                      key={i}
                      className={cx(classes.groupCard, drag?.over === target && classes.groupDrop)}
                      style={{ borderTopColor: color }}
                      data-drop={canEdit ? target : undefined}
                      onClick={() => {
                        if (canEdit && selectedKey?.startsWith("member:")) applyDrop(selectedKey, target);
                      }}
                    >
                      <Group justify="space-between" gap={4} mb={4}>
                        {canEdit ? (
                          <TextInput
                            size="xs"
                            variant="unstyled"
                            fw={600}
                            defaultValue={g.name}
                            key={`${i}-${g.name}`}
                            maxLength={60}
                            onBlur={(e) => {
                              const name = e.currentTarget.value.trim() || `${t("Group")} ${i + 1}`;
                              if (name !== g.name)
                                update({ groups: attrs.groups.map((x, j) => (j === i ? { ...x, name } : x)) });
                            }}
                            style={{ flex: 1 }}
                          />
                        ) : (
                          <Text fw={600} size="sm">
                            {g.name}
                          </Text>
                        )}
                        <Badge size="xs" variant="light" color="gray">
                          {g.personIds.length}
                        </Badge>
                      </Group>
                      {g.personIds.map((pid) => (
                        <span
                          key={pid}
                          className={cx(
                            classes.groupMember,
                            canEdit && classes.groupMemberGrab,
                            selectedKey === `member:${pid}` && classes.chipSelected,
                          )}
                          {...(canEdit ? bind({ source: `member:${pid}`, label: nameOf(pid) }) : {})}
                        >
                          {nameOf(pid)}
                          {pid === myPersonId ? " ★" : ""}
                        </span>
                      ))}
                    </div>
                  );
                })}
              </div>
              {canEdit && (
                <Text size="xs" c="dimmed" mt={6} className={classes.noPrint}>
                  {t("Drag names to move them to another group.")}
                </Text>
              )}
            </>
          )}
        </Box>
      )}

      {error && (
        <Text size="xs" c="red" mt="xs">
          {t(error)}
        </Text>
      )}
      {!backend.available && attrs.attendance && canEdit && backend.unavailableHint && (
        <Text size="xs" c="dimmed" mt="xs">
          {backend.unavailableHint}
        </Text>
      )}

      {drag && (
        <div className={classes.ghost} style={{ left: drag.x, top: drag.y }}>
          {drag.payload.label}
        </div>
      )}

      {settingsOpen && (
        <SeatingSettingsModal
          opened={settingsOpen}
          attrs={attrs}
          backend={backend}
          onClose={() => setSettingsOpen(false)}
          onSave={(next) => {
            update(next);
            setSettingsOpen(false);
          }}
        />
      )}
    </Box>
  );
}

function OwnAttendance(props: {
  own: { personId: string; records: AttendanceRecord[] };
  lateCountsPresent: boolean;
  statusLabel: Record<AttendanceStatus, string>;
  fmtDate: (d: string) => string;
}) {
  const { t } = useTranslation();
  const { own, statusLabel } = props;
  const [row] = summarizeAttendance([{ id: own.personId, name: "" }], own.records, {
    lateCountsPresent: props.lateCountsPresent,
  });
  const notable = own.records.filter((r) => r.status !== "present").reverse();
  return (
    <Box>
      <Group gap={6} mb="sm">
        {ATTENDANCE_STATUSES.map((s) => (
          <Badge key={s} variant="light" color={STATUS_COLORS[s]} tt="none">
            {statusLabel[s]}: {row[s]}
          </Badge>
        ))}
        {row.rate !== null && (
          <Badge variant="filled" color={row.rate >= 0.9 ? "green" : row.rate >= 0.75 ? "yellow" : "red"} tt="none">
            {t("Rate")}: {Math.round(row.rate * 100)} %
          </Badge>
        )}
      </Group>
      {notable.length === 0 ? (
        <Text size="sm" c="dimmed">
          {row.marked ? t("No absences so far.") : t("No attendance recorded yet.")}
        </Text>
      ) : (
        notable.slice(0, 60).map((r) => (
          <Group key={r.date} gap="xs" className={classes.listRow}>
            <Text size="sm" style={{ width: 110 }}>
              {props.fmtDate(r.date)}
            </Text>
            <Badge variant="light" color={STATUS_COLORS[r.status]} tt="none">
              {statusLabel[r.status]}
            </Badge>
            {r.note && (
              <Text size="xs" c="dimmed">
                {r.note}
              </Text>
            )}
          </Group>
        ))
      )}
    </Box>
  );
}
