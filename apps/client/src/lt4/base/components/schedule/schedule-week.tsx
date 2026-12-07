// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Wochenplan-Ansicht der Datenbanken: Raster Tage × Stunden/Schichten (Stundenplan, Dienstplan).
import { useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconArrowDown,
  IconArrowUp,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconCopy,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { IBase, IBaseProperty, IBaseRow, IBaseView, ISelectOption, ISlotTime, IViewConfig } from "../../types/base.types";
import { BaseActions } from "../../queries/base-query";
import { dateValueOf, newOptionId, nextOptionColor, optionsOf, timeOf } from "../../base.utils";
import {
  cardColor,
  cellsForPlace,
  copyWeekCells,
  formatSlotTime,
  isTime,
  normalizeTime,
  isoWeekday,
  placeRows,
  presetSlots,
  ScheduleColumn,
  scheduleColumns,
  ScheduleMode,
  scheduleSetup,
  startOfIsoWeek,
  timeInSlot,
  titleColors,
  WEEKDAY_OPTION_NAMES,
} from "../../schedule.utils";
import { CardValue } from "../kanban/kanban-board";
import classes from "../base.module.css";

interface Props {
  base: IBase;
  view: IBaseView;
  properties: IBaseProperty[];
  rows: IBaseRow[];
  /** Alle Einträge (ungefiltert), damit Farben beim Filtern gleich bleiben */
  allRows?: IBaseRow[];
  editable: boolean;
  actions: BaseActions;
  onOpenRow: (rowId: string) => void;
}

const DRAG_TYPE = "application/x-lt4-base-row";

function useNow() {
  const [now, setNow] = useState(() => dayjs());
  useEffect(() => {
    const id = window.setInterval(() => setNow(dayjs()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

export function ScheduleWeek({ base, view, properties, rows, allRows, editable, actions, onOpenRow }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "de";
  const setup = scheduleSetup(base, view.config);
  const now = useNow();
  const [weekStart, setWeekStart] = useState(() => startOfIsoWeek(dayjs()));
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [timesOpen, setTimesOpen] = useState(false);
  const [copying, setCopying] = useState(false);
  const primaryId = base.properties.find((p) => p.isPrimary)?.id;
  const colors = useMemo(() => titleColors(allRows ?? rows, primaryId), [allRows, rows, primaryId]);

  const columns = useMemo(
    () => (setup.ready ? scheduleColumns(setup, view.config, weekStart, lang) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setup.ready, setup.mode, setup.dayProp, view.config.showWeekend, weekStart, lang],
  );

  if (!setup.ready) {
    return <ScheduleSetupPanel base={base} view={view} editable={editable} actions={actions} />;
  }

  const slotProp = setup.slotProp!;
  const slots = optionsOf(slotProp);
  const slotTimes = view.config.slotTimes ?? {};
  const { cells, unplaced } = placeRows(setup, rows, columns);
  const primary = base.properties.find((p) => p.isPrimary);
  const hiddenIds = new Set([setup.dayProp?.id, setup.dateProp?.id, slotProp.id, setup.colorProp?.id, primary?.id]);
  const shownProps = properties.filter((p) => !hiddenIds.has(p.id));
  const title = (row: IBaseRow) => (primary && String(row.cells[primary.id] ?? "")) || "";

  const todayIso = now.format("YYYY-MM-DD");
  const todayWeekday = isoWeekday(now);
  const nowTime = now.format("HH:mm");
  const isTodayCol = (c: ScheduleColumn) => (c.date ? c.date === todayIso : c.weekday === todayWeekday);

  const place = async (col: ScheduleColumn, slotId: string, copy: boolean) => {
    const id = dragId;
    setDragId(null);
    setDropKey(null);
    if (!id) return;
    const row = rows.find((r) => r.id === id);
    if (!row) return;
    const target = cellsForPlace(setup, col, slotId, setup.dateProp ? row.cells[setup.dateProp.id] : undefined);
    if (copy) {
      const copied: Record<string, any> = {};
      for (const p of base.properties) if (p.type !== "formula" && row.cells[p.id] !== undefined) copied[p.id] = row.cells[p.id];
      await actions.addRow({ cells: { ...copied, ...target } });
    } else {
      await actions.updateCells(id, target);
    }
  };

  const copyLastWeek = async () => {
    const list = copyWeekCells(setup, base, allRows ?? rows, weekStart);
    setCopying(true);
    try {
      for (const c of list) await actions.addRow({ cells: c });
    } finally {
      setCopying(false);
    }
  };

  const weekEnd = weekStart.add(setup.mode === "dated" && view.config.showWeekend ? 6 : 4, "day");
  const fmt = (d: dayjs.Dayjs, opts: Intl.DateTimeFormatOptions) => d.toDate().toLocaleDateString(lang, opts);

  return (
    <Stack gap="xs">
      <Group justify="space-between" wrap="wrap" gap="xs">
        {setup.mode === "dated" ? (
          <Group gap={4}>
            <Text fw={600} size="lg" miw={220}>
              {t("Week {{n}}", { n: isoWeekNumber(weekStart) })} · {fmt(weekStart, { day: "2-digit", month: "2-digit" })}–
              {fmt(weekEnd, { day: "2-digit", month: "2-digit", year: "numeric" })}
            </Text>
            <ActionIcon variant="subtle" color="gray" onClick={() => setWeekStart((w) => w.subtract(7, "day"))} aria-label={t("Previous")}>
              <IconChevronLeft size={16} />
            </ActionIcon>
            <Button size="compact-sm" variant="default" onClick={() => setWeekStart(startOfIsoWeek(dayjs()))}>
              {t("This week")}
            </Button>
            <ActionIcon variant="subtle" color="gray" onClick={() => setWeekStart((w) => w.add(7, "day"))} aria-label={t("Next")}>
              <IconChevronRight size={16} />
            </ActionIcon>
          </Group>
        ) : (
          <Text size="sm" c="dimmed">
            {t("Same every week")}
          </Text>
        )}
        <Group gap={6}>
          {unplaced > 0 && (
            <Text size="xs" c="dimmed">
              {t("{{count}} entries without day or slot", { count: unplaced })}
            </Text>
          )}
          {editable && setup.mode === "dated" && (
            <Tooltip label={t("Copies all entries of the previous week into this week.")} withinPortal>
              <Button size="compact-sm" variant="default" leftSection={<IconCopy size={14} />} loading={copying} onClick={copyLastWeek}>
                {t("Copy previous week")}
              </Button>
            </Tooltip>
          )}
          {editable && (
            <Button size="compact-sm" variant="default" leftSection={<IconClock size={14} />} onClick={() => setTimesOpen(true)}>
              {t("Edit slots")}
            </Button>
          )}
        </Group>
      </Group>

      {slots.length === 0 || columns.length === 0 ? (
        <Text size="sm" c="dimmed" py="md">
          {slots.length === 0 ? t("Add slots (lessons or shifts) to fill the schedule.") : t("Add days to the day property.")}
        </Text>
      ) : (
        <div
          className={classes.schedGrid}
          style={{ gridTemplateColumns: `minmax(84px, max-content) repeat(${columns.length}, minmax(120px, 1fr))` }}
          data-lt4-base-drag
        >
          <div className={classes.schedCorner} />
          {columns.map((c) => (
            <div key={c.key} className={classes.schedHead} data-today={isTodayCol(c) || undefined}>
              <Text span size="sm" fw={600}>
                {c.label}
              </Text>
              {c.sub && (
                <Text span size="xs" c="dimmed" ml={6}>
                  {c.sub}
                </Text>
              )}
            </div>
          ))}
          {slots.map((slot) => {
            const time = slotTimes[slot.id];
            const current = timeInSlot(nowTime, time);
            return (
              <SlotRow
                key={slot.id}
                slot={slot}
                time={time}
                columns={columns}
                render={(col) => {
                  const key = `${col.key}|${slot.id}`;
                  const items = cells.get(key) ?? [];
                  const highlight = current && isTodayCol(col);
                  return (
                    <div
                      key={key}
                      className={classes.schedCell}
                      data-today={isTodayCol(col) || undefined}
                      data-now={highlight || undefined}
                      data-drop={dropKey === key || undefined}
                      onDragOver={(e) => {
                        if (!dragId) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = e.ctrlKey || e.altKey || e.metaKey ? "copy" : "move";
                        if (dropKey !== key) setDropKey(key);
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropKey((k) => (k === key ? null : k));
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        place(col, slot.id, e.ctrlKey || e.altKey || e.metaKey);
                      }}
                    >
                      {items.map((row) => {
                        const name = title(row);
                        const color = cardColor(setup, row, name, colors);
                        const dv = setup.dateProp ? dateValueOf(row.cells[setup.dateProp.id]) : null;
                        const t1 = timeOf(dv?.start);
                        const t2 = dv?.end && dv.end.slice(0, 10) === dv.start.slice(0, 10) ? timeOf(dv.end) : null;
                        return (
                          <UnstyledButton
                            key={row.id}
                            className={classes.schedCard}
                            style={{
                              borderLeftColor: `var(--mantine-color-${color}-6)`,
                              background: `light-dark(var(--mantine-color-${color}-0), color-mix(in srgb, var(--mantine-color-${color}-9) 35%, var(--mantine-color-dark-6)))`,
                            }}
                            draggable={editable}
                            data-dragging={dragId === row.id || undefined}
                            onDragStart={(e) => {
                              e.stopPropagation();
                              e.dataTransfer.setData(DRAG_TYPE, row.id);
                              e.dataTransfer.effectAllowed = "copyMove";
                              setDragId(row.id);
                            }}
                            onDragEnd={() => {
                              setDragId(null);
                              setDropKey(null);
                            }}
                            onClick={() => onOpenRow(row.id)}
                          >
                            <Text size="sm" fw={600} lineClamp={2}>
                              {name || (
                                <Text span c="dimmed" size="sm">
                                  {t("Untitled")}
                                </Text>
                              )}
                            </Text>
                            {t1 && (
                              <Text size="xs" c="dimmed">
                                {t2 ? `${t1}–${t2}` : t1}
                              </Text>
                            )}
                            {shownProps.length > 0 && (
                              <Stack gap={2} mt={2}>
                                {shownProps.map((p) => (
                                  <CardValue key={p.id} prop={p} row={row} />
                                ))}
                              </Stack>
                            )}
                          </UnstyledButton>
                        );
                      })}
                      {editable && (
                        <ActionIcon
                          size="xs"
                          variant="subtle"
                          className={classes.schedAdd}
                          aria-label={t("New")}
                          onClick={async () => {
                            const row = await actions.addRow({ cells: cellsForPlace(setup, col, slot.id) });
                            if (row) onOpenRow(row.id);
                          }}
                        >
                          <IconPlus size={12} />
                        </ActionIcon>
                      )}
                    </div>
                  );
                }}
              />
            );
          })}
        </div>
      )}
      {editable && (
        <Text size="xs" c="dimmed">
          {t("Tip: drag entries to move them. Hold Ctrl (or Alt) while dropping to copy.")}
        </Text>
      )}
      {timesOpen && (
        <SlotEditor
          slotProp={slotProp}
          view={view}
          actions={actions}
          onClose={() => setTimesOpen(false)}
        />
      )}
    </Stack>
  );
}

function SlotRow({
  slot,
  time,
  columns,
  render,
}: {
  slot: ISelectOption;
  time?: ISlotTime;
  columns: ScheduleColumn[];
  render: (c: ScheduleColumn) => React.ReactNode;
}) {
  const label = formatSlotTime(time);
  return (
    <>
      <div className={classes.schedSlot}>
        <Text size="sm" fw={600}>
          {slot.name}
        </Text>
        {label && label !== slot.name && (
          <Text size="xs" c="dimmed">
            {label}
          </Text>
        )}
      </div>
      {columns.map((c) => render(c))}
    </>
  );
}

/** ISO-Kalenderwoche (Woche mit dem ersten Donnerstag des Jahres = KW 1). */
export function isoWeekNumber(d: dayjs.Dayjs): number {
  const thursday = startOfIsoWeek(d).add(3, "day");
  const firstThursday = startOfIsoWeek(thursday.startOf("year").add(3, "day")).add(3, "day");
  return Math.round(thursday.diff(firstThursday, "day") / 7) + 1;
}

// ------------------------------------------------------------ Einrichten

const NEW = "__new__";

function ScheduleSetupPanel({
  base,
  view,
  editable,
  actions,
}: {
  base: IBase;
  view: IBaseView;
  editable: boolean;
  actions: BaseActions;
}) {
  const { t } = useTranslation();
  const selects = base.properties.filter((p) => p.type === "select");
  const dates = base.properties.filter((p) => p.type === "date");
  const [mode, setMode] = useState<ScheduleMode>(view.config.scheduleMode === "dated" ? "dated" : "weekly");
  const guessDay = selects.find((p) => /^(tag|wochentag|day|weekday)$/i.test(p.name.trim()));
  const [dayId, setDayId] = useState<string>(view.config.dayPropertyId ?? guessDay?.id ?? NEW);
  const [dateId, setDateId] = useState<string>(view.config.datePropertyId ?? dates[0]?.id ?? NEW);
  const guessSlot = selects.find((p) => p.id !== (guessDay?.id ?? dayId) && /stunde|schicht|slot|lesson|shift|zeit/i.test(p.name));
  const [slotId, setSlotId] = useState<string>(view.config.slotPropertyId ?? guessSlot?.id ?? NEW);
  const [preset, setPreset] = useState<"school" | "shifts" | "hours">(mode === "dated" ? "shifts" : "school");
  const [busy, setBusy] = useState(false);

  const opts = (list: IBaseProperty[], newLabel: string, exclude?: string) => [
    ...list.filter((p) => p.id !== exclude).map((p) => ({ value: p.id, label: p.name })),
    { value: NEW, label: newLabel },
  ];

  const apply = async () => {
    setBusy(true);
    try {
      const config: IViewConfig = { ...view.config, scheduleMode: mode };
      if (mode === "weekly") {
        let id = dayId;
        if (id === NEW) {
          const prop = await actions.addProperty(t("Day"), "select", {
            options: WEEKDAY_OPTION_NAMES.slice(0, 5).map((name) => ({ id: newOptionId(), name, color: "gray" })),
          });
          if (!prop) return;
          id = prop.id;
        }
        config.dayPropertyId = id;
      } else {
        let id = dateId;
        if (id === NEW) {
          const prop = await actions.addProperty(t("Date"), "date");
          if (!prop) return;
          id = prop.id;
        }
        config.datePropertyId = id;
      }
      let sid = slotId;
      if (sid === NEW) {
        const p = presetSlots(preset, newOptionId, (i) => (preset === "shifts" ? ["yellow", "orange", "violet"][i] ?? "gray" : "gray"));
        const prop = await actions.addProperty(preset === "shifts" ? t("Shift") : t("Lesson"), "select", { options: p.options });
        if (!prop) return;
        sid = prop.id;
        config.slotTimes = { ...(config.slotTimes ?? {}), ...p.slotTimes };
      }
      config.slotPropertyId = sid;
      await actions.updateView(view.id, { config });
    } finally {
      setBusy(false);
    }
  };

  if (!editable) {
    return (
      <Text size="sm" c="dimmed" py="md">
        {t("This schedule is not set up yet.")}
      </Text>
    );
  }

  return (
    <Stack gap="sm" py="md" maw={460}>
      <Text fw={600}>{t("Set up schedule")}</Text>
      <SegmentedControl
        size="xs"
        value={mode}
        onChange={(v) => {
          setMode(v as ScheduleMode);
          setPreset(v === "dated" ? "shifts" : "school");
        }}
        data={[
          { value: "weekly", label: t("Same every week (timetable)") },
          { value: "dated", label: t("With dates (duty roster)") },
        ]}
      />
      {mode === "weekly" ? (
        <Select
          size="xs"
          label={t("Columns: day property")}
          description={t("A select property whose options are the days.")}
          data={opts(selects, t("New property “Day” (Mon–Fri)"), slotId)}
          value={dayId}
          onChange={(v) => v && setDayId(v)}
          allowDeselect={false}
        />
      ) : (
        <Select
          size="xs"
          label={t("Columns: date property")}
          data={opts(dates, t("New date property"))}
          value={dateId}
          onChange={(v) => v && setDateId(v)}
          allowDeselect={false}
        />
      )}
      <Select
        size="xs"
        label={t("Rows: lessons or shifts")}
        description={t("A select property whose options are the rows.")}
        data={opts(selects, t("New property from template"), mode === "weekly" ? dayId : undefined)}
        value={slotId}
        onChange={(v) => v && setSlotId(v)}
        allowDeselect={false}
      />
      {slotId === NEW && (
        <SegmentedControl
          size="xs"
          value={preset}
          onChange={(v) => setPreset(v as any)}
          data={[
            { value: "school", label: t("School lessons (8 × 45 min)") },
            { value: "shifts", label: t("Shifts (early/late/night)") },
            { value: "hours", label: t("Hourly (8–20)") },
          ]}
        />
      )}
      <Button size="xs" onClick={apply} loading={busy} style={{ alignSelf: "flex-start" }}>
        {t("Set up")}
      </Button>
    </Stack>
  );
}

// ------------------------------------------------------------ Zeilen bearbeiten

interface DraftSlot {
  id: string;
  name: string;
  color: string;
  start: string;
  end: string;
}

function SlotEditor({
  slotProp,
  view,
  actions,
  onClose,
}: {
  slotProp: IBaseProperty;
  view: IBaseView;
  actions: BaseActions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<DraftSlot[]>(() =>
    optionsOf(slotProp).map((o) => ({
      ...o,
      start: view.config.slotTimes?.[o.id]?.start ?? "",
      end: view.config.slotTimes?.[o.id]?.end ?? "",
    })),
  );
  const [busy, setBusy] = useState(false);
  const update = (i: number, patch: Partial<DraftSlot>) => setDraft((d) => d.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir;
      if (j < 0 || j >= d.length) return d;
      const next = [...d];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const save = async () => {
    setBusy(true);
    try {
      const options: ISelectOption[] = draft
        .filter((s) => s.name.trim())
        .map((s) => ({ id: s.id, name: s.name.trim(), color: s.color }));
      const slotTimes: Record<string, ISlotTime> = {};
      for (const s of draft) {
        if (!s.name.trim() || !isTime(s.start)) continue;
        slotTimes[s.id] = isTime(s.end) ? { start: s.start, end: s.end } : { start: s.start };
      }
      await actions.updateProperty(slotProp.id, { typeOptions: { ...(slotProp.typeOptions ?? {}), options } });
      await actions.updateView(view.id, { config: { ...view.config, slotTimes } });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened onClose={onClose} title={t("Edit slots")} size="lg" centered>
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          {t("Each row of the schedule is an option of “{{name}}”. Times are optional.", { name: slotProp.name })}
        </Text>
        {draft.map((s, i) => (
          <Group key={s.id} gap={6} wrap="nowrap">
            <TextInput
              size="xs"
              style={{ flex: 1 }}
              value={s.name}
              placeholder={t("Name")}
              onChange={(e) => update(i, { name: e.currentTarget.value })}
              aria-label={t("Name")}
            />
            <TimeField value={s.start} onChange={(v) => update(i, { start: v })} label={t("Start")} />
            <Text size="xs">–</Text>
            <TimeField value={s.end} onChange={(v) => update(i, { end: v })} label={t("End")} />
            <ActionIcon variant="subtle" color="gray" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("Move up")}>
              <IconArrowUp size={14} />
            </ActionIcon>
            <ActionIcon variant="subtle" color="gray" onClick={() => move(i, 1)} disabled={i === draft.length - 1} aria-label={t("Move down")}>
              <IconArrowDown size={14} />
            </ActionIcon>
            <ActionIcon variant="subtle" color="red" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} aria-label={t("Remove")}>
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
        ))}
        <Button
          size="xs"
          variant="subtle"
          leftSection={<IconPlus size={14} />}
          style={{ alignSelf: "flex-start" }}
          onClick={() => {
            const last = draft[draft.length - 1];
            setDraft((d) => [
              ...d,
              { id: newOptionId(), name: "", color: nextOptionColor(d as any), start: last?.end ?? "", end: "" },
            ]);
          }}
        >
          {t("Add row")}
        </Button>
        <Group justify="flex-end" mt="sm">
          <Button size="xs" variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button size="xs" onClick={save} loading={busy}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Uhrzeit immer im 24-Stunden-Format (native Zeitfelder zeigen je nach System AM/PM). */
function TimeField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const invalid = value !== "" && !isTime(value);
  return (
    <TextInput
      size="xs"
      w={80}
      placeholder="hh:mm"
      value={value}
      error={invalid || undefined}
      onChange={(e) => onChange(e.currentTarget.value)}
      onBlur={() => onChange(normalizeTime(value))}
      aria-label={label}
    />
  );
}
