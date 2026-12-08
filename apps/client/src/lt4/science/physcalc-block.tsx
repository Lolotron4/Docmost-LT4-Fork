// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Physik-Block: Formelrechner mit Einheiten (gesuchte Größe frei wählbar)
 * oder Einheitenrechner, jeweils mit Aufgabenmodus. Web + App (nur relative
 * Importe), Speichern macht `task`.
 */
import { useEffect, useMemo, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { ActionIcon, Autocomplete, Badge, Button, Group, SegmentedControl, Text, TextInput, Tooltip } from "@mantine/core";
import { IconCheck, IconEye, IconEyeOff, IconPencil, IconRulerMeasure, IconTrash, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type PhysCalcAttributes,
  type PhysVar,
  checkPhysAnswer,
  compileFormula,
  formatNumber,
  formatQuantity,
  fromSI,
  normalizePhysVars,
  normalizeTolerance,
  parseConversions,
  parsePhysTasks,
  parseQuantityFor,
  parseUnit,
  physItems,
  sameDim,
  solvePhys,
  splitQuantity,
  unitsForDim,
  varUnit,
} from "@docmost/editor-ext";
import PhysCalcEditModal from "./physcalc-edit-modal";
import { PhysName, prettyPhys } from "./phys-text";
import { type SciBlockProps, clsx, useEditDialog, useEditable } from "./sci-task";
import classes from "./science.module.css";

export default function PhysCalcBlock(props: SciBlockProps) {
  const { node, editor, updateAttributes, selected, canControl, task } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as PhysCalcAttributes;
  const blockId = attrs.physId || "";
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useEditDialog(editor, "physcalc", blockId, editing);
  const [showSolution, setShowSolution] = useState(false);
  const seeSolutions = showSolution || task.solutionOnly;
  const sig = Math.max(2, Math.min(8, Number(attrs.sigDigits) || 4));
  const isConvert = attrs.kind === "convert";
  const taskMode = !!attrs.taskMode;
  const vars = useMemo(() => normalizePhysVars(attrs.variables), [attrs.variables]);

  const items = useMemo(() => (taskMode ? physItems(attrs) : []), [taskMode, attrs]);
  const tol = normalizeTolerance(attrs.tolerance);
  const checks = useMemo(() => {
    const out: Record<string, ReturnType<typeof checkPhysAnswer>> = {};
    for (const it of items) out[it.key] = checkPhysAnswer(it, task.values[it.key] ?? "", tol);
    return out;
  }, [items, task.values, tol]);
  const scorable = items.filter((i) => i.si !== null);
  const score = scorable.filter((i) => checks[i.key]?.ok).length;
  const anyAnswer = Object.values(task.values).some((v) => v.trim());

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-phys-id={blockId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconRulerMeasure size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || (isConvert ? t("Unit converter") : t("Physics formula"))}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-sci-interactive>
          {taskMode && task.headerExtras}
          {editing && (
            <>
              {taskMode && (
                <Tooltip label={showSolution ? t("Hide solutions") : t("Show solutions")} withArrow>
                  <ActionIcon
                    variant={showSolution ? "light" : "subtle"}
                    color={showSolution ? "green" : "gray"}
                    onClick={() => setShowSolution((v) => !v)}
                    aria-label={showSolution ? t("Hide solutions") : t("Show solutions")}
                  >
                    {showSolution ? <IconEyeOff size={18} /> : <IconEye size={18} />}
                  </ActionIcon>
                </Tooltip>
              )}
              <Tooltip label={t("Edit")} withArrow>
                <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit")}>
                  <IconPencil size={18} />
                </ActionIcon>
              </Tooltip>
            </>
          )}
        </Group>
      </Group>

      {attrs.prompt?.trim() && (
        <Text size="sm" className={classes.prompt}>
          {attrs.prompt}
        </Text>
      )}

      {!isConvert && attrs.formula && <div className={classes.physFormula}>{prettyPhys(attrs.formula)}</div>}
      {!isConvert && taskMode && vars.some((v) => v.fixed) && (
        <Text size="xs" c="dimmed" ta="center" mb={6}>
          {vars
            .filter((v) => v.fixed)
            .map((v) => `${v.label || v.name} = ${v.value} ${/[a-zA-Zµ°Ω%]/.test(v.value) ? "" : v.unit}`.trim())
            .join(" · ")}
        </Text>
      )}

      <div data-sci-interactive>
        {taskMode && task.notice}
        {!taskMode && !isConvert && <FormulaCalculator attrs={attrs} vars={vars} sig={sig} />}
        {!taskMode && isConvert && <Converter attrs={attrs} sig={sig} />}
        {taskMode && (
          <TaskList
            attrs={attrs}
            vars={vars}
            sig={sig}
            values={task.values}
            onValue={task.setValue}
            checks={checks}
            checked={task.checked}
            seeSolutions={seeSolutions}
            hideInput={editing || task.solutionOnly}
            disabled={task.readOnly}
            onEnter={task.check}
          />
        )}
      </div>

      {taskMode && editing && (
        <Text size="xs" c="dimmed" mt={6}>
          {t("Readers enter the results. Deviation allowed: {{tol}} %.", { tol: formatNumber(tol, 3) })}{" "}
          {showSolution ? t("Readers do not see the solutions.") : t("Show the solutions with the eye.")}
        </Text>
      )}

      {!editing && taskMode && scorable.length > 0 && (
        <Group justify="space-between" mt="sm" data-sci-interactive>
          <Group gap="xs">
            {attrs.allowCheck && !task.solutionOnly && !task.readOnly && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={task.check}>
                {t("Check")}
              </Button>
            )}
            {(attrs.allowSolution || canControl) && !task.solutionOnly && (
              <Button
                size="xs"
                variant="default"
                leftSection={showSolution ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                onClick={() => setShowSolution((v) => !v)}
              >
                {showSolution ? t("Hide solution") : t("Show solution")}
              </Button>
            )}
            {!task.readOnly && !task.solutionOnly && anyAnswer && (
              <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={task.clear}>
                {t("Start over")}
              </Button>
            )}
          </Group>
          <Group gap="xs">
            {task.checked && !seeSolutions && (
              <Badge variant="light" color={score === scorable.length ? "green" : score === 0 ? "red" : "yellow"} tt="none">
                {t("{{correct}} of {{total}} correct", { correct: score, total: scorable.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {task.status}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <PhysCalcEditModal
          opened={editOpen}
          attrs={attrs}
          loadGroups={props.loadGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

/** Einheitenfeld mit Vorschlägen passend zur Größe (freie Eingabe erlaubt). */
function UnitField(props: { value: string; onChange: (v: string) => void; suggestions: string[]; width?: number; label: string }) {
  return (
    <Autocomplete
      size="xs"
      w={props.width ?? 100}
      value={props.value}
      onChange={props.onChange}
      data={props.suggestions}
      aria-label={props.label}
      comboboxProps={{ withinPortal: true }}
      spellCheck={false}
    />
  );
}

function FormulaCalculator({ attrs, vars, sig }: { attrs: PhysCalcAttributes; vars: PhysVar[]; sig: number }) {
  const { t } = useTranslation();
  const comp = useMemo(() => compileFormula(attrs.formula), [attrs.formula]);
  const initialUnknown = vars.some((v) => v.name === attrs.unknown) ? attrs.unknown : vars.find((v) => !v.fixed)?.name ?? "";
  const [unknown, setUnknown] = useState(initialUnknown);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<Record<string, string>>({});
  useEffect(() => {
    setUnknown(initialUnknown);
  }, [initialUnknown]);

  if (comp.error) {
    return (
      <Text size="sm" c="red">
        {comp.error}
      </Text>
    );
  }
  const unitOf = (v: PhysVar) => units[v.name] ?? v.unit;
  const known: Record<string, number> = {};
  const errors: Record<string, string | null> = {};
  for (const v of vars) {
    if (v.name === unknown) continue;
    const raw = v.fixed ? v.value : inputs[v.name] ?? splitValue(v.value, v.unit);
    const q = parseQuantityFor(raw, v.fixed ? v.unit : unitOf(v), varUnit(v).dim);
    if (q.si !== null) known[v.name] = q.si;
    else errors[v.name] = q.empty ? null : q.error;
  }
  const uv = vars.find((v) => v.name === unknown);
  const res = uv ? solvePhys(comp, known, unknown) : { si: null, error: null };
  const outUnit = uv ? unitOf(uv) : "";
  const outParsed = parseUnit(outUnit);
  const outOk = uv && outParsed && sameDim(outParsed.dim, varUnit(uv).dim);

  return (
    <div>
      {attrs.allowChooseUnknown !== false && vars.filter((v) => !v.fixed).length > 1 && (
        <Group gap="xs" mb="sm" justify="center">
          <Text size="sm">{t("Sought")}:</Text>
          <SegmentedControl
            size="xs"
            value={unknown}
            onChange={(v) => setUnknown(String(v))}
            data={vars.filter((v) => !v.fixed).map((v) => ({ value: v.name, label: <PhysName name={v.name} /> as any }))}
          />
        </Group>
      )}
      <div className={classes.varGrid}>
        {vars
          .filter((v) => v.name !== unknown)
          .map((v) => (
            <VarRow key={v.name} v={v}>
              {v.fixed ? (
                <Text size="sm">
                  {v.value} {/[a-zA-Zµ°Ω%]/.test(v.value) ? "" : v.unit}
                </Text>
              ) : (
                <Group gap={6} wrap="nowrap">
                  <TextInput
                    size="xs"
                    w={130}
                    value={inputs[v.name] ?? splitValue(v.value, v.unit)}
                    onChange={(e) => setInputs((s) => ({ ...s, [v.name]: e.currentTarget.value }))}
                    error={errors[v.name] ? true : undefined}
                    title={errors[v.name] || undefined}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={v.label || v.name}
                  />
                  <UnitField
                    label={t("Unit")}
                    value={unitOf(v)}
                    onChange={(u) => setUnits((s) => ({ ...s, [v.name]: u }))}
                    suggestions={unitsForDim(varUnit(v).dim)}
                  />
                  {errors[v.name] && (
                    <Text size="xs" c="red">
                      {errors[v.name]}
                    </Text>
                  )}
                </Group>
              )}
            </VarRow>
          ))}
      </div>
      {uv && (
        <div className={classes.result}>
          <Group gap={8} wrap="wrap" align="center">
            <span className={classes.varName}>
              <PhysName name={uv.name} /> =
            </span>
            <b>
              {res.si !== null && outOk && outParsed ? formatNumber(fromSI(res.si, outParsed), sig) : res.si !== null ? "?" : "…"}
            </b>
            <UnitField
              label={t("Unit")}
              value={outUnit}
              onChange={(u) => setUnits((s) => ({ ...s, [uv.name]: u }))}
              suggestions={unitsForDim(varUnit(uv).dim)}
            />
            {uv.label && (
              <Text size="xs" c="dimmed">
                ({uv.label})
              </Text>
            )}
          </Group>
          {res.error && Object.keys(errors).length === 0 && (
            <Text size="xs" c="dimmed" mt={4}>
              {res.error}
            </Text>
          )}
          {!outOk && outUnit && (
            <Text size="xs" c="red" mt={4}>
              {t("This unit does not fit.")}
            </Text>
          )}
        </div>
      )}
    </div>
  );
}

/** Startwert ohne Einheit, wenn sie der Anzeigeeinheit entspricht ("120 km" → "120"). */
function splitValue(value: string, unit: string): string {
  const q = splitQuantity(value);
  if (q.value !== null && (!q.unit || q.unit === unit)) return value.slice(0, value.length - q.unit.length).trim();
  return value;
}

function VarRow({ v, children }: { v: PhysVar; children: React.ReactNode }) {
  return (
    <>
      <div className={classes.varName}>
        <PhysName name={v.name} />
        {v.label && (
          <Text span size="xs" c="dimmed" ml={6} style={{ fontFamily: "var(--mantine-font-family)" }}>
            {v.label}
          </Text>
        )}
      </div>
      <div>{children}</div>
    </>
  );
}

function Converter({ attrs, sig }: { attrs: PhysCalcAttributes; sig: number }) {
  const { t } = useTranslation();
  const lines = useMemo(() => parseConversions(attrs.conversions), [attrs.conversions]);
  const first = lines.find((l) => !l.error);
  const [value, setValue] = useState(first && first.value !== null ? formatNumber(first.value, 10) : "1");
  const [from, setFrom] = useState(first?.fromUnit ?? "km/h");
  const [to, setTo] = useState(first?.toUnit ?? "m/s");
  const fromU = parseUnit(from);
  const toU = parseUnit(to);
  const q = parseQuantityFor(value, from, fromU?.dim);
  const ok = fromU && toU && sameDim(fromU.dim, toU.dim);
  const suggestions = fromU ? unitsForDim(fromU.dim) : [];
  return (
    <div>
      <Group gap="xs" align="center" wrap="wrap" justify="center">
        <TextInput size="xs" w={130} value={value} onChange={(e) => setValue(e.currentTarget.value)} inputMode="decimal" aria-label={t("Value")} />
        <UnitField label={t("From unit")} value={from} onChange={setFrom} suggestions={suggestions} />
        <Text>=</Text>
        <Text fw={700} miw={90} ta="right">
          {q.si !== null && ok && toU ? formatNumber(fromSI(q.si, toU), sig) : "…"}
        </Text>
        <UnitField label={t("To unit")} value={to} onChange={setTo} suggestions={suggestions} />
      </Group>
      {(!fromU || !toU || !ok) && (
        <Text size="xs" c="red" ta="center" mt={4}>
          {!fromU ? t("Unknown unit: {{u}}", { u: from }) : !toU ? t("Unknown unit: {{u}}", { u: to }) : t("These units do not fit together.")}
        </Text>
      )}
      {lines.length > 0 && (
        <div className={classes.taskList} style={{ marginTop: 10 }}>
          {lines.map((l) => (
            <div key={l.key} className={classes.taskItem}>
              {l.error ? (
                <Text size="sm" c="red">
                  {l.error}
                </Text>
              ) : (
                <Text size="sm">
                  {formatNumber(l.value ?? 0, 10)} {l.fromUnit} = <b>{l.si !== null ? formatQuantity(l.si, l.toUnit, sig) : "?"}</b>
                </Text>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TaskList(props: {
  attrs: PhysCalcAttributes;
  vars: PhysVar[];
  sig: number;
  values: Record<string, string>;
  onValue: (k: string, v: string) => void;
  checks: Record<string, ReturnType<typeof checkPhysAnswer>>;
  checked: boolean;
  seeSolutions: boolean;
  hideInput: boolean;
  disabled: boolean;
  onEnter: () => void;
}) {
  const { t } = useTranslation();
  const { attrs, vars, sig } = props;
  const isConvert = attrs.kind === "convert";
  const items = physItems(attrs);
  const conv = isConvert ? parseConversions(attrs.conversions) : [];
  const ftasks = !isConvert ? parsePhysTasks(attrs.tasks, vars) : [];
  if (!items.length) {
    return (
      <Text size="sm" c="dimmed" py="sm">
        {t("No tasks yet.")}
      </Text>
    );
  }
  return (
    <div className={classes.taskList}>
      {items.map((it, i) => {
        const c = props.checks[it.key];
        const result = props.checked && c && !c.empty && !props.seeSolutions ? c.ok : null;
        const ft = ftasks[i];
        const cv = conv[i];
        const uv = ft ? vars.find((v) => v.name === ft.unknown) : null;
        return (
          <div key={it.key} className={clsx(classes.taskItem, result === true && classes.taskOk, result === false && classes.taskWrong)}>
            <Text size="sm" fw={600} c="dimmed" w={22}>
              {i + 1}.
            </Text>
            {it.error ? (
              <Text size="sm" c="red">
                {it.error}
              </Text>
            ) : isConvert && cv ? (
              <Text size="sm">
                {formatNumber(cv.value ?? 0, 10)} {cv.fromUnit} =
              </Text>
            ) : ft ? (
              <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                {ft.text && <Text size="sm">{ft.text}</Text>}
                <Text size="sm" c="dimmed">
                  {t("Given")}:{" "}
                  {vars
                    .filter((v) => v.name !== ft.unknown && !v.fixed)
                    .map((v, k) => (
                      <span key={v.name}>
                        {k > 0 && ", "}
                        <PhysName name={v.name} /> = {ft.given[v.name] ?? v.value}
                      </span>
                    ))}
                  {"  "}· {t("Sought")}: <PhysName name={ft.unknown} />
                  {uv?.label ? ` (${uv.label})` : ""}
                </Text>
              </div>
            ) : null}
            {!it.error && (
              <Group gap={6} wrap="nowrap">
                {ft && (
                  <Text size="sm" className={classes.varName}>
                    <PhysName name={ft.unknown} /> =
                  </Text>
                )}
                {!props.hideInput && (
                  <TextInput
                    size="xs"
                    w={130}
                    value={props.values[it.key] ?? ""}
                    disabled={props.disabled}
                    error={c?.error ? true : undefined}
                    title={c?.error || undefined}
                    inputMode="decimal"
                    autoComplete="off"
                    aria-label={t("Answer {{n}}", { n: i + 1 })}
                    onChange={(e) => props.onValue(it.key, e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        props.onEnter();
                      }
                    }}
                  />
                )}
                <Text size="sm">{it.unit}</Text>
                {props.seeSolutions && it.si !== null && (
                  <Text size="sm" className={classes.solution}>
                    {props.hideInput ? "" : "→ "}
                    {formatQuantity(it.si, it.unit, sig)}
                  </Text>
                )}
                {result === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
                {result === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
              </Group>
            )}
          </div>
        );
      })}
    </div>
  );
}
