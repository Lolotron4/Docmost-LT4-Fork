// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Einstellungen des Physik-Blocks (Web + App, nur relative Importe). */
import { useMemo, useState } from "react";
import {
  Autocomplete,
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  PHYS_PRESETS,
  UNIT_SUGGESTIONS,
  type PhysCalcAttributes,
  type PhysKind,
  type PhysVar,
  compileFormula,
  normalizePhysKind,
  normalizePhysVars,
  normalizeSciSaveMode,
  normalizeTolerance,
  parseConversions,
  parsePhysTasks,
  parseUnit,
  physItems,
  physPreset,
  syncPhysVars,
} from "@docmost/editor-ext";
import { PhysName, prettyPhys } from "./phys-text";
import type { LoadGroups } from "./sci-task";
import SciTaskSettings, { type SciTaskSettingsValue } from "./sci-task-settings";
import classes from "./science.module.css";

const ALL_UNITS = [...new Set(UNIT_SUGGESTIONS.flatMap((g) => g.units))];

export default function PhysCalcEditModal(props: {
  opened: boolean;
  attrs: PhysCalcAttributes;
  loadGroups?: LoadGroups;
  onClose: () => void;
  onSave: (next: Partial<PhysCalcAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs } = props;
  const [kind, setKind] = useState<PhysKind>(normalizePhysKind(attrs.kind));
  const [title, setTitle] = useState(attrs.title ?? "");
  const [prompt, setPrompt] = useState(attrs.prompt ?? "");
  const [formula, setFormula] = useState(attrs.formula ?? "");
  const [vars, setVars] = useState<PhysVar[]>(() => normalizePhysVars(attrs.variables));
  const [unknown, setUnknown] = useState(attrs.unknown ?? "");
  const [allowChooseUnknown, setAllowChooseUnknown] = useState(attrs.allowChooseUnknown !== false);
  const [tasks, setTasks] = useState(attrs.tasks ?? "");
  const [conversions, setConversions] = useState(attrs.conversions ?? "");
  const [taskMode, setTaskMode] = useState(!!attrs.taskMode);
  const [tolerance, setTolerance] = useState(normalizeTolerance(attrs.tolerance));
  const [sigDigits, setSigDigits] = useState(Number(attrs.sigDigits) || 4);
  const [settings, setSettings] = useState<SciTaskSettingsValue>({
    saveMode: normalizeSciSaveMode(attrs.saveMode),
    groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
    allowCheck: attrs.allowCheck !== false,
    allowSolution: !!attrs.allowSolution,
  });

  const comp = useMemo(() => compileFormula(formula), [formula]);
  const changeFormula = (f: string) => {
    setFormula(f);
    const next = syncPhysVars(f, vars);
    if (next !== vars) setVars(next);
  };
  const applyPreset = (id: string | null) => {
    const p = id ? physPreset(id) : null;
    if (!p) return;
    setFormula(p.formula ?? "");
    setVars(normalizePhysVars(p.variables));
    setUnknown(p.unknown ?? "");
    if (!title.trim()) setTitle(p.title ?? "");
  };
  const updateVar = (name: string, patch: Partial<PhysVar>) => setVars((l) => l.map((v) => (v.name === name ? { ...v, ...patch } : v)));

  const preview = useMemo(
    () =>
      taskMode
        ? physItems({ kind, formula, variables: vars, tasks, conversions })
        : [],
    [taskMode, kind, formula, vars, tasks, conversions],
  );
  const taskErrors = preview.map((p, i) => (p.error ? `${i + 1}. ${p.error}` : null)).filter(Boolean);
  const convErrors = kind === "convert" ? parseConversions(conversions).map((c, i) => (c.error ? `${i + 1}. ${c.error}` : null)).filter(Boolean) : [];

  const addTaskFromValues = () => {
    const uk = vars.some((v) => v.name === unknown) ? unknown : vars.find((v) => !v.fixed)?.name;
    if (!uk) return;
    const uv = vars.find((v) => v.name === uk)!;
    const given = vars
      .filter((v) => v.name !== uk && !v.fixed)
      .map((v) => `${v.name} = ${v.value || "?"}${v.value && !/[a-zA-Zµ°Ω%]/.test(v.value) && v.unit ? ` ${v.unit}` : ""}`);
    const line = `${given.join("; ")}; ? ${uk}${uv.unit ? ` in ${uv.unit}` : ""}`;
    setTasks((s) => (s.trim() ? `${s.trim()}\n${line}` : line));
  };

  const presetData = useMemo(() => {
    const groups = [...new Set(PHYS_PRESETS.map((p) => p.group))];
    return groups.map((g) => ({ group: g, items: PHYS_PRESETS.filter((p) => p.group === g).map((p) => ({ value: p.id, label: p.name })) }));
  }, []);

  return (
    <Modal opened={props.opened} onClose={props.onClose} size="xl" title={t("Physics formula")} centered>
      <Stack gap="sm">
        <SegmentedControl
          value={kind}
          onChange={(v) => setKind(v as PhysKind)}
          data={[
            { value: "formula", label: t("Formula calculator") },
            { value: "convert", label: t("Unit converter") },
          ]}
        />
        <Group grow align="start">
          <TextInput label={t("Title")} value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
          {kind === "formula" && (
            <Select
              label={t("Template")}
              placeholder={t("Choose a formula")}
              data={presetData}
              onChange={applyPreset}
              value={null}
              searchable
              comboboxProps={{ withinPortal: true }}
            />
          )}
        </Group>
        <Textarea label={t("Instructions")} autosize minRows={1} value={prompt} onChange={(e) => setPrompt(e.currentTarget.value)} />

        {kind === "formula" ? (
          <>
            <TextInput
              label={t("Formula")}
              description={t("e.g. E_kin = 1/2 · m · v² – indices with _, Greek letters allowed (ρ, λ, Δt), functions sqrt, sin, cos, ln.")}
              value={formula}
              onChange={(e) => changeFormula(e.currentTarget.value)}
              error={formula.trim() && comp.error ? comp.error : undefined}
              spellCheck={false}
              inputWrapperOrder={["label", "input", "description", "error"]}
            />
            {!comp.error && <div className={classes.physFormula}>{prettyPhys(formula)}</div>}
            {vars.length > 0 && (
              <Table.ScrollContainer minWidth={560}>
                <Table verticalSpacing={4} withTableBorder>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>{t("Quantity")}</Table.Th>
                      <Table.Th>{t("Label")}</Table.Th>
                      <Table.Th>{t("Unit")}</Table.Th>
                      <Table.Th>{t("Start value")}</Table.Th>
                      <Table.Th>{t("Constant")}</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {vars.map((v) => (
                      <Table.Tr key={v.name}>
                        <Table.Td className={classes.varName}>
                          <PhysName name={v.name} />
                        </Table.Td>
                        <Table.Td>
                          <TextInput size="xs" value={v.label} onChange={(e) => updateVar(v.name, { label: e.currentTarget.value })} />
                        </Table.Td>
                        <Table.Td>
                          <Autocomplete
                            size="xs"
                            w={110}
                            value={v.unit}
                            onChange={(u) => updateVar(v.name, { unit: u })}
                            data={ALL_UNITS}
                            error={v.unit && !parseUnit(v.unit) ? true : undefined}
                            comboboxProps={{ withinPortal: true }}
                          />
                        </Table.Td>
                        <Table.Td>
                          <TextInput size="xs" w={130} value={v.value} onChange={(e) => updateVar(v.name, { value: e.currentTarget.value })} />
                        </Table.Td>
                        <Table.Td>
                          <Switch size="xs" checked={v.fixed} onChange={(e) => updateVar(v.name, { fixed: e.currentTarget.checked })} />
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
            {vars.some((v) => v.unit && !parseUnit(v.unit)) && (
              <Text size="xs" c="red">
                {t("Unknown unit. Examples: m, km/h, m/s², kWh, g/cm³, °C, J/(kg·K).")}
              </Text>
            )}
            {!taskMode && (
              <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                <Select
                  label={t("Quantity sought at the start")}
                  value={unknown || null}
                  onChange={(v) => setUnknown(v ?? "")}
                  data={vars.filter((v) => !v.fixed).map((v) => ({ value: v.name, label: `${v.name}${v.label ? ` (${v.label})` : ""}` }))}
                  comboboxProps={{ withinPortal: true }}
                />
                <Switch
                  mt={28}
                  label={t("Readers may choose the quantity sought")}
                  checked={allowChooseUnknown}
                  onChange={(e) => setAllowChooseUnknown(e.currentTarget.checked)}
                />
              </SimpleGrid>
            )}
          </>
        ) : (
          <Textarea
            label={t("Conversions")}
            description={t("One per line, e.g. 72 km/h -> m/s")}
            autosize
            minRows={3}
            value={conversions}
            onChange={(e) => setConversions(e.currentTarget.value)}
            error={convErrors.length ? convErrors.join(" · ") : undefined}
            inputWrapperOrder={["label", "input", "description", "error"]}
            spellCheck={false}
          />
        )}

        <Group gap="lg" align="end">
          <Switch
            label={t("Task mode: readers enter the results")}
            checked={taskMode}
            onChange={(e) => setTaskMode(e.currentTarget.checked)}
          />
          <NumberInput size="xs" w={150} label={t("Significant digits")} min={2} max={8} value={sigDigits} onChange={(v) => setSigDigits(Number(v) || 4)} />
          {taskMode && (
            <NumberInput
              size="xs"
              w={170}
              label={t("Allowed deviation (%)")}
              min={0}
              max={50}
              step={0.5}
              decimalScale={2}
              value={tolerance}
              onChange={(v) => setTolerance(normalizeTolerance(v))}
            />
          )}
        </Group>

        {taskMode && kind === "formula" && (
          <Stack gap={4}>
            <Textarea
              label={t("Tasks")}
              description={t("One task per line: optional text | given values; ? sought in unit. Example: A car | m = 1,2 t; a = 2,5 m/s²; ? F in kN")}
              autosize
              minRows={3}
              value={tasks}
              onChange={(e) => setTasks(e.currentTarget.value)}
              spellCheck={false}
              inputWrapperOrder={["label", "input", "description", "error"]}
              error={taskErrors.length ? taskErrors.join(" · ") : undefined}
            />
            <Group>
              <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={addTaskFromValues} disabled={!!comp.error}>
                {t("Add task from the start values")}
              </Button>
              <Text size="xs" c="dimmed">
                {t("{{count}} tasks", { count: parsePhysTasks(tasks, vars).length })}
              </Text>
            </Group>
          </Stack>
        )}
        {taskMode && <SciTaskSettings value={settings} onChange={setSettings} loadGroups={props.loadGroups} opened={props.opened} />}

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button
            disabled={kind === "formula" && !!comp.error}
            onClick={() =>
              props.onSave({
                kind,
                title: title.trim(),
                prompt,
                formula,
                variables: vars,
                unknown,
                allowChooseUnknown,
                tasks,
                conversions,
                taskMode,
                tolerance,
                sigDigits,
                ...settings,
              })
            }
          >
            {t("Save")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
