// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Einstellungen des Funktionen-Blocks: Funktionen (Farbe, Bereich, gesucht),
 * Parameter, Punkte, Ansicht/Anzeige und Aufgabenmodus. Wird auch von der
 * LT4-Docs-App genutzt (nur relative Importe; Gruppen nur im Web).
 */
import { useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Button,
  Checkbox,
  ColorSwatch,
  Fieldset,
  Group,
  Menu,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Tabs,
  Text,
  Textarea,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { IconLineDashed, IconPlus, IconTarget, IconTrash, IconEye, IconEyeOff } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  type PlotAttributes,
  type PlotFunction,
  type PlotParam,
  type PlotPoint,
  type PlotSaveMode,
  type PlotSettings,
  type PlotTask,
  type PlotView,
  PLOT_COLORS,
  compilePlot,
  createPlotId,
  evaluatePlotValue,
  normalizePlotTask,
  normalizeSettings,
  normalizeView,
  paramValues,
  syncParams,
} from "@docmost/editor-ext";

type Props = {
  opened: boolean;
  attrs: PlotAttributes;
  onClose: () => void;
  onSave: (next: Partial<PlotAttributes>) => void;
  loadGroups?: () => Promise<{ id: string; name: string }[]>;
  /** Ungespeicherter Entwurf (falls die Block-Ansicht neu aufgebaut wurde) */
  draft?: Partial<PlotAttributes>;
  onDraft?: (draft: Partial<PlotAttributes>) => void;
};

/** Vorlagen für typische Schulfunktionen */
const PRESETS: Array<{ label: string; expr: string }> = [
  { label: "Linear: f(x) = mx + b", expr: "f(x) = m x + b" },
  { label: "Quadratic (vertex form): a(x − d)² + c", expr: "f(x) = a(x - d)^2 + c" },
  { label: "Quadratic (standard form): ax² + bx + c", expr: "f(x) = a x^2 + b x + c" },
  { label: "Cubic: ax³ + bx² + cx + d", expr: "f(x) = a x^3 + b x^2 + c x + d" },
  { label: "Power: x^n", expr: "f(x) = x^n" },
  { label: "Exponential: a · b^x", expr: "f(x) = a b^x" },
  { label: "Sine: a · sin(b(x − c)) + d", expr: "f(x) = a sin(b(x - c)) + d" },
  { label: "Reciprocal: 1/x", expr: "f(x) = 1/x" },
  { label: "Square root: √x", expr: "f(x) = sqrt(x)" },
  { label: "Absolute value: |x|", expr: "f(x) = |x|" },
];

export default function PlotEditModal({ opened, attrs: saved, onClose, onSave, loadGroups, draft, onDraft }: Props) {
  const { t } = useTranslation();
  const [attrs] = useState<PlotAttributes>(() => ({ ...saved, ...(draft || {}) }));
  const [title, setTitle] = useState(attrs.title || "");
  const [functions, setFunctions] = useState<PlotFunction[]>(() =>
    (Array.isArray(attrs.functions) ? attrs.functions : []).map((f) => ({ ...f })),
  );
  const [params, setParams] = useState<PlotParam[]>(() => (Array.isArray(attrs.params) ? attrs.params : []).map((p) => ({ ...p })));
  const [points, setPoints] = useState<PlotPoint[]>(() => (Array.isArray(attrs.points) ? attrs.points : []).map((p) => ({ ...p })));
  const [view, setView] = useState<PlotView>(() => normalizeView(attrs.view));
  const [settings, setSettings] = useState<PlotSettings>(() => normalizeSettings(attrs.settings));
  const [task, setTask] = useState<PlotTask>(() => normalizePlotTask(attrs.task));

  const plot = useMemo(() => compilePlot(functions, paramValues(params), points), [functions, params, points]);
  const synced = useMemo(() => syncParams(params, plot.paramNames), [params, plot.paramNames]);
  const groups = useQuery({
    queryKey: ["lt4-cloze-groups"],
    queryFn: () => loadGroups!(),
    enabled: opened && task.saveMode === "group" && !!loadGroups,
  });

  const setFn = (id: string, patch: Partial<PlotFunction>) =>
    setFunctions((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const addFn = (expr = "") => {
    const used = new Set(functions.map((f) => f.color));
    const color = PLOT_COLORS.find((c) => !used.has(c)) ?? PLOT_COLORS[functions.length % PLOT_COLORS.length];
    // Vorlage: Funktionsnamen anpassen, wenn f schon vergeben ist
    let e = expr;
    const names = new Set(plot.entries.map((x) => x.name));
    if (e.startsWith("f(x)") && names.has("f")) {
      const free = ["g", "h", "k", "p", "q", "r", "s", "u", "v", "w"].find((n) => !names.has(n));
      if (free) e = `${free}${e.slice(1)}`;
    }
    setFunctions((list) => [...list, { id: createPlotId(), expr: e, color }]);
  };
  const setParam = (name: string, patch: Partial<PlotParam>) => {
    setParams(synced.map((p) => (p.name === name ? { ...p, ...patch } : p)));
  };
  const setPoint = (id: string, patch: Partial<PlotPoint>) =>
    setPoints((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const set = <K extends keyof PlotSettings>(k: K, v: PlotSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const setT = <K extends keyof PlotTask>(k: K, v: PlotTask[K]) => setTask((s) => ({ ...s, [k]: v }));

  useEffect(() => {
    onDraft?.({ title, functions, params, points, view, settings, task });
  }, [title, functions, params, points, view, settings, task]);

  const taskCount = functions.filter((f) => f.task).length;
  const viewOk = view.xMax > view.xMin && view.yMax > view.yMin;

  const save = () => {
    onSave({
      title: title.trim(),
      functions: functions.filter((f) => f.expr.trim()),
      params: synced,
      points: points.filter((p) => p.x.trim() && p.y.trim()),
      view: viewOk ? view : normalizeView(attrs.view),
      settings,
      task,
    });
  };

  return (
    <Modal opened={opened} onClose={onClose} title={t("Edit functions")} size="xl">
      <Stack gap="md">
        <TextInput
          label={t("Title")}
          placeholder={t("e.g. Linear functions")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
        />

        <Tabs defaultValue="functions" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="functions">{t("Functions")}</Tabs.Tab>
            <Tabs.Tab value="params">{t("Sliders and points")}</Tabs.Tab>
            <Tabs.Tab value="view">{t("View")}</Tabs.Tab>
            <Tabs.Tab value="task">
              {t("Task")}
              {taskCount > 0 ? ` (${taskCount})` : ""}
            </Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="functions" pt="md">
            <Stack gap="xs">
              {plot.entries.map((e) => (
                <Stack key={e.fn.id} gap={4}>
                  <Group gap="xs" wrap="nowrap" align="flex-start">
                    <Menu withinPortal position="bottom-start">
                      <Menu.Target>
                        <ColorSwatch component="button" type="button" color={e.fn.color} size={22} mt={6} style={{ cursor: "pointer", flexShrink: 0 }} aria-label={t("Color")} />
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Group gap={6} p={4} maw={180}>
                          {PLOT_COLORS.map((c) => (
                            <ColorSwatch key={c} component="button" type="button" color={c} size={22} style={{ cursor: "pointer" }} onClick={() => setFn(e.fn.id, { color: c })} />
                          ))}
                        </Group>
                      </Menu.Dropdown>
                    </Menu>
                    <TextInput
                      style={{ flex: 1 }}
                      value={e.fn.expr}
                      placeholder={t("e.g. f(x) = 2x + 1")}
                      error={e.error && e.fn.expr.trim() ? e.error : undefined}
                      spellCheck={false}
                      onChange={(ev) => setFn(e.fn.id, { expr: ev.currentTarget.value })}
                      styles={{ input: { fontFamily: "Cambria Math, Cambria, Georgia, serif", fontSize: 15 } }}
                    />
                    <Tooltip label={t("Sought: readers have to find this term")} withArrow>
                      <ActionIcon
                        mt={4}
                        variant={e.fn.task ? "filled" : "subtle"}
                        color={e.fn.task ? "grape" : "gray"}
                        onClick={() => setFn(e.fn.id, { task: !e.fn.task })}
                        aria-label={t("Sought: readers have to find this term")}
                      >
                        <IconTarget size={17} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={t("Dashed line")} withArrow>
                      <ActionIcon mt={4} variant={e.fn.dashed ? "light" : "subtle"} color="gray" onClick={() => setFn(e.fn.id, { dashed: !e.fn.dashed })} aria-label={t("Dashed line")}>
                        <IconLineDashed size={17} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={e.fn.hidden ? t("Show graph") : t("Hide graph")} withArrow>
                      <ActionIcon mt={4} variant="subtle" color="gray" onClick={() => setFn(e.fn.id, { hidden: !e.fn.hidden })} aria-label={t("Hide graph")}>
                        {e.fn.hidden ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                      </ActionIcon>
                    </Tooltip>
                    <ActionIcon mt={4} variant="subtle" color="red" onClick={() => setFunctions((l) => l.filter((f) => f.id !== e.fn.id))} aria-label={t("Delete function")}>
                      <IconTrash size={17} />
                    </ActionIcon>
                  </Group>
                  <Group gap="xs" pl={30}>
                    <Text size="xs" c="dimmed">
                      {t("Only from")}
                    </Text>
                    <TextInput size="xs" w={80} placeholder="−∞" value={e.fn.from ?? ""} onChange={(ev) => setFn(e.fn.id, { from: ev.currentTarget.value })} />
                    <Text size="xs" c="dimmed">
                      {t("to")}
                    </Text>
                    <TextInput size="xs" w={80} placeholder="∞" value={e.fn.to ?? ""} onChange={(ev) => setFn(e.fn.id, { to: ev.currentTarget.value })} />
                    {!e.error && e.fn.expr.trim() && (
                      <Text size="xs" c="dimmed" ml="sm">
                        {e.pretty}
                      </Text>
                    )}
                  </Group>
                </Stack>
              ))}
              <Group gap="xs">
                <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => addFn()}>
                  {t("Add function")}
                </Button>
                <Menu withinPortal position="bottom-start">
                  <Menu.Target>
                    <Button size="xs" variant="default">
                      {t("Template")}
                    </Button>
                  </Menu.Target>
                  <Menu.Dropdown>
                    {PRESETS.map((p) => (
                      <Menu.Item key={p.expr} onClick={() => addFn(p.expr)}>
                        {t(p.label)}
                      </Menu.Item>
                    ))}
                  </Menu.Dropdown>
                </Menu>
              </Group>
              <Text size="xs" c="dimmed">
                {t(
                  "Examples: 2x + 1, x^2 or x², 0,5(x − 2)² + 1, sin(x), sqrt(x), |x|, e^x, ln(x). Other letters such as a, b, m become sliders. Refer to other functions with f(x) or derivatives with f'(x).",
                )}
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="params" pt="md">
            <Stack gap="sm">
              <Text fw={600} size="sm">
                {t("Sliders")}
              </Text>
              {synced.length === 0 && (
                <Text size="sm" c="dimmed">
                  {t("Use letters such as a or m in a function term and a slider appears here automatically.")}
                </Text>
              )}
              {synced.map((p) => (
                <SimpleGrid key={p.name} cols={{ base: 2, sm: 5 }} spacing="xs">
                  <Text size="sm" mt={26} fw={600}>
                    <i>{p.name}</i>
                  </Text>
                  <NumberInput size="xs" label={t("Value")} decimalSeparator="," value={p.value} onChange={(v) => setParam(p.name, { value: Number(v) || 0 })} />
                  <NumberInput size="xs" label={t("Minimum")} decimalSeparator="," value={p.min} onChange={(v) => setParam(p.name, { min: Number(v) || 0 })} />
                  <NumberInput size="xs" label={t("Maximum")} decimalSeparator="," value={p.max} onChange={(v) => setParam(p.name, { max: Number(v) || 0 })} />
                  <NumberInput size="xs" label={t("Step")} decimalSeparator="," min={0.001} value={p.step} onChange={(v) => setParam(p.name, { step: Math.abs(Number(v)) || 0.1 })} />
                </SimpleGrid>
              ))}

              <Text fw={600} size="sm" mt="md">
                {t("Points")}
              </Text>
              {points.map((p) => {
                const x = evaluatePlotValue(p.x, plot.scope);
                const y = evaluatePlotValue(p.y, plot.scope);
                const bad = (p.x.trim() && !Number.isFinite(x)) || (p.y.trim() && !Number.isFinite(y));
                return (
                  <Group key={p.id} gap="xs" wrap="nowrap" align="flex-start">
                    <TextInput size="xs" w={90} label={t("Name")} placeholder="A" value={p.label} onChange={(e) => setPoint(p.id, { label: e.currentTarget.value })} />
                    <TextInput size="xs" style={{ flex: 1 }} label="x" placeholder="2" value={p.x} onChange={(e) => setPoint(p.id, { x: e.currentTarget.value })} />
                    <TextInput
                      size="xs"
                      style={{ flex: 1 }}
                      label="y"
                      placeholder="f(2)"
                      value={p.y}
                      error={bad ? t("Cannot be calculated") : undefined}
                      onChange={(e) => setPoint(p.id, { y: e.currentTarget.value })}
                    />
                    <ActionIcon mt={24} variant="subtle" color="red" onClick={() => setPoints((l) => l.filter((q) => q.id !== p.id))} aria-label={t("Delete")}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Group>
                );
              })}
              <Group>
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconPlus size={14} />}
                  onClick={() =>
                    setPoints((l) => [...l, { id: createPlotId(), x: "", y: "", label: String.fromCharCode(65 + (l.length % 26)) }])
                  }
                >
                  {t("Add point")}
                </Button>
              </Group>
              <Text size="xs" c="dimmed">
                {t("Coordinates may be terms, e.g. x = 2 and y = f(2), so the point moves with the graph.")}
              </Text>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="view" pt="md">
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
                <NumberInput size="xs" label={t("x from")} decimalSeparator="," value={view.xMin} onChange={(v) => setView((s) => ({ ...s, xMin: Number(v) }))} />
                <NumberInput size="xs" label={t("x to")} decimalSeparator="," value={view.xMax} onChange={(v) => setView((s) => ({ ...s, xMax: Number(v) }))} />
                <NumberInput size="xs" label={t("y from")} decimalSeparator="," value={view.yMin} onChange={(v) => setView((s) => ({ ...s, yMin: Number(v) }))} />
                <NumberInput size="xs" label={t("y to")} decimalSeparator="," value={view.yMax} onChange={(v) => setView((s) => ({ ...s, yMax: Number(v) }))} />
              </SimpleGrid>
              {!viewOk && (
                <Text size="xs" c="red">
                  {t("The end of each axis must be larger than its start.")}
                </Text>
              )}
              <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="xs">
                <TextInput size="xs" label={t("x-axis label")} value={settings.xLabel} onChange={(e) => set("xLabel", e.currentTarget.value)} />
                <TextInput size="xs" label={t("y-axis label")} value={settings.yLabel} onChange={(e) => set("yLabel", e.currentTarget.value)} />
                <NumberInput size="xs" label={t("Height in pixels")} min={200} max={900} step={20} value={settings.height} onChange={(v) => set("height", Number(v) || 420)} />
              </SimpleGrid>
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                <Switch label={t("Grid")} checked={settings.grid} onChange={(e) => set("grid", e.currentTarget.checked)} />
                <Switch label={t("Same unit on both axes")} checked={settings.equalAxes} onChange={(e) => set("equalAxes", e.currentTarget.checked)} />
                <Switch
                  label={t("Readers may move sliders and the view (only for themselves)")}
                  checked={settings.explore}
                  onChange={(e) => set("explore", e.currentTarget.checked)}
                />
              </SimpleGrid>

              <Text fw={600} size="sm" mt="sm">
                {t("Mark special points")}
              </Text>
              <SimpleGrid cols={{ base: 2, sm: 3 }} spacing="xs">
                <Switch label={t("Roots")} checked={settings.roots} onChange={(e) => set("roots", e.currentTarget.checked)} />
                <Switch label={t("Maxima and minima")} checked={settings.extrema} onChange={(e) => set("extrema", e.currentTarget.checked)} />
                <Switch label={t("Inflection points")} checked={settings.inflection} onChange={(e) => set("inflection", e.currentTarget.checked)} />
                <Switch label={t("Intersections")} checked={settings.intersections} onChange={(e) => set("intersections", e.currentTarget.checked)} />
                <Switch label={t("y-intercept")} checked={settings.yIntercept} onChange={(e) => set("yIntercept", e.currentTarget.checked)} />
              </SimpleGrid>

              <Text fw={600} size="sm" mt="sm">
                {t("Value table")}
              </Text>
              <Group gap="xs" align="flex-end">
                <Switch label={t("Show by default")} checked={settings.table} onChange={(e) => set("table", e.currentTarget.checked)} mb={6} />
                <NumberInput size="xs" w={90} label={t("From")} decimalSeparator="," value={settings.tableFrom} onChange={(v) => set("tableFrom", Number(v) || 0)} />
                <NumberInput size="xs" w={90} label={t("To")} decimalSeparator="," value={settings.tableTo} onChange={(v) => set("tableTo", Number(v) || 0)} />
                <NumberInput size="xs" w={90} label={t("Step")} decimalSeparator="," min={0.01} value={settings.tableStep} onChange={(v) => set("tableStep", Math.abs(Number(v)) || 1)} />
              </Group>
            </Stack>
          </Tabs.Panel>

          <Tabs.Panel value="task" pt="md">
            <Stack gap="md">
              <Text size="sm" c="dimmed">
                {t("Readers only see the graph of a sought function and type in its term. Equivalent terms count as correct.")}
              </Text>

              <Fieldset legend={t("1. Which terms are sought?")}>
                <Stack gap={6}>
                  {plot.entries.filter((e) => e.fn.expr.trim()).length === 0 && (
                    <Text size="sm" c="dimmed">
                      {t("Add a function on the Functions tab first.")}
                    </Text>
                  )}
                  {plot.entries
                    .filter((e) => e.fn.expr.trim())
                    .map((e) => (
                      <Checkbox
                        key={e.fn.id}
                        color="grape"
                        checked={!!e.fn.task}
                        onChange={(ev) => setFn(e.fn.id, { task: ev.currentTarget.checked })}
                        label={
                          <Group gap={8} wrap="nowrap">
                            <ColorSwatch color={e.fn.color} size={12} />
                            <Text size="sm" style={{ fontFamily: "Cambria Math, Cambria, Georgia, serif" }}>
                              {e.pretty}
                            </Text>
                          </Group>
                        }
                      />
                    ))}
                  {taskCount === 0 && plot.entries.length > 0 && (
                    <Text size="xs" c="orange">
                      {t("Tick at least one function, otherwise the block is not a task.")}
                    </Text>
                  )}
                </Stack>
              </Fieldset>

              <Fieldset legend={t("2. Instructions")}>
                <Textarea
                  placeholder={t("e.g. Read off the slope and y-intercept and enter the function term.")}
                  autosize
                  minRows={2}
                  value={task.prompt}
                  onChange={(e) => setT("prompt", e.currentTarget.value)}
                />
              </Fieldset>

              <Fieldset legend={t("3. Saving answers")}>
                <Stack gap="sm">
              <Select
                  value={task.saveMode}
                  onChange={(v) => v && setT("saveMode", v as PlotSaveMode)}
                  allowDeselect={false}
                  comboboxProps={{ withinPortal: true }}
                  data={[
                    { value: "person", label: t("Per person (e.g. exercises, tests)") },
                    { value: "allEdit", label: t("For everyone: editing (everyone fills in together)") },
                    { value: "group", label: t("Per group (e.g. group work)") },
                    { value: "none", label: t("Do not save (e.g. repeated practice)") },
                    { value: "all", label: t("Do not save – solutions only") },
                  ]}
                  description={
                    !loadGroups && task.saveMode !== "none" && task.saveMode !== "all"
                      ? t("In the app, answers stay on this device. On the server this setting applies.")
                      : task.saveMode === "all"
                        ? t("Nothing is saved. Everyone sees the solution right away, nobody fills anything in.")
                        : task.saveMode === "allEdit"
                          ? t("Everyone sees and fills in the same answers together, also with read access.")
                          : task.saveMode === "group"
                            ? t("Members of a group share their answers. People in several groups choose one.")
                            : task.saveMode === "none"
                              ? t("Nothing is stored, the answers are empty again after reloading.")
                              : t("Everyone fills in their own answers. You see all results via the chart icon.")
                  }
                />
                {task.saveMode === "group" && loadGroups && (
                  <MultiSelect
                    label={t("Groups")}
                    placeholder={task.groupIds.length ? undefined : t("All groups")}
                    description={t("Leave empty to allow all groups.")}
                    data={(groups.data ?? []).map((g) => ({ value: g.id, label: g.name }))}
                    value={task.groupIds}
                    onChange={(v) => setT("groupIds", v)}
                    searchable
                    clearable
                    comboboxProps={{ withinPortal: true }}
                  />
                )}
                </Stack>
              </Fieldset>

              <Fieldset legend={t("4. Help for readers")}>
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                  <Switch label={t("May check their answers")} checked={task.allowCheck} onChange={(e) => setT("allowCheck", e.currentTarget.checked)} />
                  <Switch label={t("May show the solution")} checked={task.allowSolution} onChange={(e) => setT("allowSolution", e.currentTarget.checked)} />
                  <Switch
                    label={t("Draw entered term as dashed graph")}
                    checked={task.showGraph}
                    onChange={(e) => setT("showGraph", e.currentTarget.checked)}
                  />
                  <NumberInput
                    size="xs"
                    label={t("Allowed deviation")}
                    description={t("0 = exact. E.g. 0,1 if values only have to be read off roughly.")}
                    decimalSeparator=","
                    min={0}
                    step={0.05}
                    value={task.tolerance}
                    onChange={(v) => setT("tolerance", Math.max(0, Number(v) || 0))}
                  />
                </SimpleGrid>
              </Fieldset>
            </Stack>
          </Tabs.Panel>
        </Tabs>

        <Group justify="flex-end" mt="sm">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button onClick={save} disabled={!viewOk}>
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
