// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Einstellungen des Schaltungssimulators (Web + App, nur relative Importe). */
import { useMemo, useState } from "react";
import {
  ActionIcon,
  Autocomplete,
  Button,
  Fieldset,
  Group,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type CircuitAttributes,
  type CircuitElement,
  type CircuitQuestion,
  type CircuitQuantity,
  CIRCUIT_QUANTITY_UNIT,
  normalizeCircuitQuestions,
  normalizeCircuitTolerance,
  normalizeSciSaveMode,
} from "@docmost/editor-ext";
import type { LoadGroups } from "../science/sci-task";
import SciTaskSettings, {
  type SciTaskSettingsValue,
} from "../science/sci-task-settings";
import { TYPE_LABEL, UNIT_CHOICES } from "./circuit-texts";

const newId = () => "q" + Math.random().toString(36).slice(2, 8);

export default function CircuitEditModal(props: {
  opened: boolean;
  attrs: CircuitAttributes;
  elements: CircuitElement[];
  labels: Record<string, string>;
  loadGroups?: LoadGroups;
  onClose: () => void;
  onSave: (next: Partial<CircuitAttributes>) => void;
}) {
  const { t } = useTranslation();
  const { attrs, elements, labels } = props;
  const [title, setTitle] = useState(attrs.title ?? "");
  const [prompt, setPrompt] = useState(attrs.prompt ?? "");
  const [width, setWidth] = useState<number>(Number(attrs.width) || 40);
  const [height, setHeight] = useState<number>(Number(attrs.height) || 22);
  const [speed, setSpeed] = useState<string>(
    String(Number(attrs.speed) > 0 ? attrs.speed : 1),
  );
  const [showCurrent, setShowCurrent] = useState(attrs.showCurrent !== false);
  const [showVoltage, setShowVoltage] = useState(attrs.showVoltage !== false);
  const [showValues, setShowValues] = useState(attrs.showValues !== false);
  const [allowExplore, setAllowExplore] = useState(
    attrs.allowExplore !== false,
  );
  const [hideReadings, setHideReadings] = useState(!!attrs.hideReadings);
  const [taskMode, setTaskMode] = useState(!!attrs.taskMode);
  const [questions, setQuestions] = useState<CircuitQuestion[]>(() =>
    normalizeCircuitQuestions(attrs.questions),
  );
  const [tolerance, setTolerance] = useState(
    normalizeCircuitTolerance(attrs.tolerance),
  );
  const [settings, setSettings] = useState<SciTaskSettingsValue>({
    saveMode: normalizeSciSaveMode(attrs.saveMode),
    groupIds: Array.isArray(attrs.groupIds) ? attrs.groupIds : [],
    allowCheck: attrs.allowCheck !== false,
    allowSolution: !!attrs.allowSolution,
  });

  const valueEls = useMemo(
    () =>
      elements
        .filter(
          (e) =>
            labels[e.id] &&
            !["logicin", "logicout", "clock", "pin", "chip", "ground"].includes(
              e.type,
            ),
        )
        .map((e) => ({
          value: e.id,
          label: `${labels[e.id]} – ${t(TYPE_LABEL[e.type])}`,
        })),
    [elements, labels],
  );
  const probeEls = useMemo(
    () =>
      elements
        .filter((e) => e.type === "logicout")
        .map((e) => ({
          value: e.id,
          label: `${labels[e.id]} – ${t(TYPE_LABEL[e.type])}`,
        })),
    [elements, labels],
  );
  const setQ = (id: string, patch: Partial<CircuitQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  return (
    <Modal
      opened={props.opened}
      onClose={props.onClose}
      title={t("Circuit simulator")}
      size="xl"
    >
      <Stack gap="sm">
        <TextInput
          label={t("Title")}
          value={title}
          onChange={(e) => setTitle(e.currentTarget.value)}
          maxLength={120}
        />
        <Textarea
          label={t("Instructions for readers")}
          value={prompt}
          onChange={(e) => setPrompt(e.currentTarget.value)}
          autosize
          minRows={2}
          maxRows={6}
        />

        <Fieldset legend={t("Display")}>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <NumberInput
              label={t("Width (grid points)")}
              value={width}
              min={8}
              max={120}
              onChange={(v) => setWidth(Number(v) || 40)}
            />
            <NumberInput
              label={t("Height (grid points)")}
              value={height}
              min={8}
              max={120}
              onChange={(v) => setHeight(Number(v) || 22)}
            />
            <Select
              label={t("Simulation speed")}
              value={speed}
              onChange={(v) => v && setSpeed(v)}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
              data={[
                { value: "0.01", label: t("1 % (AC slow motion)") },
                { value: "0.1", label: "10 %" },
                { value: "0.25", label: "25 %" },
                { value: "1", label: t("100 % (real time)") },
                { value: "4", label: "400 %" },
              ]}
            />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm" mt="sm">
            <Switch
              label={t("Show current flow")}
              checked={showCurrent}
              onChange={(e) => setShowCurrent(e.currentTarget.checked)}
            />
            <Switch
              label={t("Colour voltages")}
              checked={showVoltage}
              onChange={(e) => setShowVoltage(e.currentTarget.checked)}
            />
            <Switch
              label={t("Show labels and values")}
              checked={showValues}
              onChange={(e) => setShowValues(e.currentTarget.checked)}
            />
          </SimpleGrid>
        </Fieldset>

        <Fieldset legend={t("Readers")}>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <Switch
              label={t("May try out changes (own copy, not saved)")}
              checked={allowExplore}
              onChange={(e) => setAllowExplore(e.currentTarget.checked)}
            />
            <Switch
              label={t("Hide measured values (meters, probes, info line)")}
              checked={hideReadings}
              onChange={(e) => setHideReadings(e.currentTarget.checked)}
            />
          </SimpleGrid>
          <Text size="xs" c="dimmed" mt={6}>
            {t(
              "Switches, push buttons and adjustable resistors can always be operated by readers.",
            )}
          </Text>
        </Fieldset>

        <Switch
          label={t("Task mode: readers calculate values")}
          checked={taskMode}
          onChange={(e) => setTaskMode(e.currentTarget.checked)}
        />
        {taskMode && (
          <Fieldset legend={t("Tasks")}>
            <Stack gap="xs">
              <Text size="xs" c="dimmed">
                {t(
                  "The solutions are calculated by the simulator from the saved circuit (switch positions as saved, capacitors charged).",
                )}
              </Text>
              {questions.map((q, i) => (
                <Group key={q.id} gap="xs" align="flex-end" wrap="wrap">
                  <Text size="sm" fw={600} w={20} mb={6}>
                    {i + 1}.
                  </Text>
                  <Select
                    size="xs"
                    w={150}
                    label={t("Kind")}
                    value={q.kind}
                    allowDeselect={false}
                    comboboxProps={{ withinPortal: true }}
                    data={[
                      { value: "value", label: t("Calculate a value") },
                      { value: "logic", label: t("Logic level") },
                      { value: "truth", label: t("Truth table") },
                    ]}
                    onChange={(v) =>
                      v &&
                      setQ(q.id, {
                        kind: v as CircuitQuestion["kind"],
                        ...(v === "value"
                          ? { q: q.q ?? "U", unit: q.unit ?? "V" }
                          : {}),
                      })
                    }
                  />
                  {q.kind !== "truth" && (
                    <Select
                      size="xs"
                      w={200}
                      label={t("Component")}
                      value={q.el ?? null}
                      data={q.kind === "logic" ? probeEls : valueEls}
                      placeholder={t("Choose")}
                      comboboxProps={{ withinPortal: true }}
                      onChange={(v) => setQ(q.id, { el: v ?? undefined })}
                    />
                  )}
                  {q.kind === "value" && (
                    <>
                      <Select
                        size="xs"
                        w={130}
                        label={t("Quantity")}
                        value={q.q ?? "U"}
                        allowDeselect={false}
                        comboboxProps={{ withinPortal: true }}
                        data={[
                          { value: "U", label: t("Voltage U") },
                          { value: "I", label: t("Current I") },
                          { value: "P", label: t("Power P") },
                          { value: "R", label: t("Resistance R") },
                        ]}
                        onChange={(v) =>
                          v &&
                          setQ(q.id, {
                            q: v as CircuitQuantity,
                            unit: CIRCUIT_QUANTITY_UNIT[v as CircuitQuantity],
                          })
                        }
                      />
                      <Autocomplete
                        size="xs"
                        w={80}
                        label={t("Unit")}
                        value={q.unit ?? ""}
                        data={UNIT_CHOICES[q.q ?? "U"]}
                        comboboxProps={{ withinPortal: true }}
                        onChange={(v) => setQ(q.id, { unit: v })}
                      />
                    </>
                  )}
                  <TextInput
                    size="xs"
                    style={{ flex: "1 1 180px" }}
                    label={t("Text (optional)")}
                    value={q.text ?? ""}
                    maxLength={300}
                    onChange={(e) =>
                      setQ(q.id, { text: e.currentTarget.value })
                    }
                  />
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    mb={4}
                    onClick={() =>
                      setQuestions((qs) => qs.filter((x) => x.id !== q.id))
                    }
                    aria-label={t("Delete")}
                  >
                    <IconTrash size={16} />
                  </ActionIcon>
                </Group>
              ))}
              <Group gap="xs">
                <Button
                  size="xs"
                  variant="light"
                  leftSection={<IconPlus size={14} />}
                  onClick={() =>
                    setQuestions((qs) => [
                      ...qs,
                      { id: newId(), kind: "value", q: "I", unit: "mA" },
                    ])
                  }
                >
                  {t("Add value")}
                </Button>
                {probeEls.length > 0 && (
                  <>
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<IconPlus size={14} />}
                      onClick={() =>
                        setQuestions((qs) => [
                          ...qs,
                          { id: newId(), kind: "logic" },
                        ])
                      }
                    >
                      {t("Add logic level")}
                    </Button>
                    <Button
                      size="xs"
                      variant="light"
                      leftSection={<IconPlus size={14} />}
                      onClick={() =>
                        setQuestions((qs) => [
                          ...qs,
                          { id: newId(), kind: "truth" },
                        ])
                      }
                    >
                      {t("Add truth table")}
                    </Button>
                  </>
                )}
              </Group>
              <NumberInput
                w={220}
                label={t("Allowed deviation (%)")}
                value={tolerance}
                min={0}
                max={50}
                step={0.5}
                decimalScale={2}
                onChange={(v) => setTolerance(normalizeCircuitTolerance(v))}
              />
            </Stack>
          </Fieldset>
        )}
        {taskMode && (
          <SciTaskSettings
            value={settings}
            onChange={setSettings}
            loadGroups={props.loadGroups}
            opened={props.opened}
          />
        )}

        <Group justify="flex-end" mt="xs">
          <Button variant="default" onClick={props.onClose}>
            {t("Cancel")}
          </Button>
          <Button
            onClick={() =>
              props.onSave({
                title: title.trim(),
                prompt,
                width: Math.max(8, Math.min(120, Math.round(width))),
                height: Math.max(8, Math.min(120, Math.round(height))),
                speed: Number(speed) || 1,
                showCurrent,
                showVoltage,
                showValues,
                allowExplore,
                hideReadings,
                taskMode,
                questions: normalizeCircuitQuestions(questions),
                tolerance,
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
