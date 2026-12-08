// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Reaktionsgleichungen: gesetzte Gleichungen mit Atombilanz, molaren Massen,
 * Stoffmengen-Rechner und Aufgaben (Koeffizienten eintragen). Wird von Web
 * und LT4-Docs-App genutzt (nur relative Importe), Speichern macht `task`.
 */
import { Fragment, useMemo, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, NativeSelect, Text, TextInput, Tooltip } from "@mantine/core";
import {
  IconCheck,
  IconEye,
  IconEyeOff,
  IconFlask,
  IconPencil,
  IconScale,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type ChemEqAttributes,
  type ChemEquation,
  balanceEquation,
  balanceReport,
  checkCoefficients,
  decodeCoefAnswer,
  encodeCoefAnswer,
  formatNumber,
  molarMass,
  normalizeChemEqItems,
  parseEquation,
} from "@docmost/editor-ext";
import { EquationView, FormulaSegments } from "./chem-formula";
import ChemEqEditModal from "./chemeq-edit-modal";
import { type SciBlockProps, clsx, useEditDialog, useEditable } from "./sci-task";
import classes from "./science.module.css";

export default function ChemEqBlock(props: SciBlockProps) {
  const { node, editor, updateAttributes, selected, canControl, task } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as ChemEqAttributes;
  const blockId = attrs.chemEqId || "";
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useEditDialog(editor, "chemeq", blockId, editing);
  const [showSolution, setShowSolution] = useState(false);
  const seeSolutions = showSolution || task.solutionOnly;

  const items = useMemo(
    () => normalizeChemEqItems(attrs.equations).map((item) => ({ item, eq: parseEquation(item.text) })),
    [attrs.equations],
  );
  const tasks = items.filter((x) => x.item.task && !x.eq.error);
  const requireMinimal = attrs.requireMinimal !== false;
  const checks = useMemo(() => {
    const out: Record<string, ReturnType<typeof checkCoefficients>> = {};
    for (const x of tasks) {
      const n = x.eq.left.length + x.eq.right.length;
      out[x.item.id] = checkCoefficients(x.eq, decodeCoefAnswer(task.values[x.item.id], n), requireMinimal);
    }
    return out;
  }, [tasks, task.values, requireMinimal]);
  const score = tasks.filter((x) => checks[x.item.id]?.ok).length;
  const anyAnswer = Object.values(task.values).some((v) => v.replace(/,/g, "").trim());

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-chemeq-id={blockId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconFlask size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Chemical equations")}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-sci-interactive>
          {tasks.length > 0 && task.headerExtras}
          {editing && (
            <>
              {tasks.length > 0 && (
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
      {editing && tasks.length > 0 && (
        <Text size="xs" c="dimmed" mb={6}>
          {t("Readers fill in the coefficients of the marked equations.")}{" "}
          {showSolution ? t("Readers do not see the solutions.") : t("Show the solutions with the eye.")}
        </Text>
      )}
      {tasks.length > 0 && task.notice}

      {items.length === 0 ? (
        <Text size="sm" c="dimmed" py="sm">
          {editing ? t("No equations yet. Click the pencil to add some.") : t("No equations yet.")}
        </Text>
      ) : (
        <div data-sci-interactive>
          {items.map(({ item, eq }, idx) => (
            <EquationRow
              key={item.id}
              index={idx}
              label={item.label}
              eq={eq}
              isTask={item.task && !eq.error}
              editing={editing}
              seeSolutions={seeSolutions}
              values={decodeCoefAnswer(task.values[item.id], eq.left.length + eq.right.length)}
              onValues={(vals) => task.setValue(item.id, encodeCoefAnswer(vals))}
              disabled={task.readOnly || editing || task.solutionOnly}
              check={task.checked ? checks[item.id] : undefined}
              showBalance={attrs.showBalance || editing || canControl}
              showMolarMass={!!attrs.showMolarMass}
              showStoich={!!attrs.showStoich}
              onEnter={task.check}
            />
          ))}
        </div>
      )}

      {!editing && tasks.length > 0 && (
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
              <Badge variant="light" color={score === tasks.length ? "green" : score === 0 ? "red" : "yellow"} tt="none">
                {t("{{correct}} of {{total}} correct", { correct: score, total: tasks.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {task.status}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <ChemEqEditModal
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

function EquationRow(props: {
  index: number;
  label: string;
  eq: ChemEquation;
  isTask: boolean;
  editing: boolean;
  seeSolutions: boolean;
  values: string[];
  onValues: (v: string[]) => void;
  disabled: boolean;
  check?: ReturnType<typeof checkCoefficients>;
  showBalance: boolean;
  showMolarMass: boolean;
  showStoich: boolean;
  onEnter: () => void;
}) {
  const { t } = useTranslation();
  const { eq, isTask, values } = props;
  const [balanceOpen, setBalanceOpen] = useState(false);
  const all = [...eq.left, ...eq.right];
  const solution = useMemo(() => (isTask ? all.map((s) => s.coef) : null), [eq, isTask]);
  // Lesende im Aufgabenmodus: Bilanz mit den eigenen Koeffizienten
  const inputMode = isTask && !props.editing && !props.seeSolutions;
  const ownCoefs = inputMode
    ? values.map((v) => (v.trim() ? (/^\d+$/.test(v.trim()) ? Number(v.trim()) : NaN) : 1))
    : undefined;
  const ownValid = !ownCoefs || ownCoefs.every((x) => Number.isFinite(x) && x > 0);
  const report = !eq.error && ownValid ? balanceReport(eq, ownCoefs) : null;
  const auto = useMemo(() => (!eq.error && !isTask ? balanceEquation(eq) : null), [eq, isTask]);
  const result = props.check && !props.check.empty && !props.seeSolutions ? props.check.ok : null;

  const renderCoef = (i: number) => {
    if (!isTask) return undefined;
    if (inputMode) {
      return (
        <TextInput
          className={classes.coefInput}
          size="xs"
          value={values[i] ?? ""}
          disabled={props.disabled}
          error={props.check?.invalid[i] ? true : undefined}
          inputMode="numeric"
          autoComplete="off"
          aria-label={t("Coefficient {{n}}", { n: i + 1 })}
          placeholder="1"
          onChange={(e) => {
            const next = [...values];
            next[i] = e.currentTarget.value.replace(/[^\d]/g, "").slice(0, 3);
            props.onValues(next);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              props.onEnter();
            }
          }}
        />
      );
    }
    const c = solution?.[i] ?? 1;
    if (props.editing && !props.seeSolutions) return <span className={classes.coefInput} style={{ display: "inline-block", textAlign: "center", border: "1px dashed var(--mantine-color-default-border)", borderRadius: 4, fontSize: "0.8em" }}>?</span>;
    return <span className={classes.coefSolution}>{c === 1 ? "1" : c}</span>;
  };

  return (
    <div className={clsx(classes.eqRow, result === true && classes.eqOk, result === false && classes.eqWrong)}>
      {props.label && <div className={classes.eqLabel}>{props.label}</div>}
      {eq.error ? (
        <Text size="sm" c="red">
          {eq.error}
        </Text>
      ) : (
        <Group justify="space-between" wrap="nowrap" align="center" gap="xs">
          <EquationView eq={eq} renderCoef={isTask ? (i) => renderCoef(i) : undefined} />
          <Group gap={4} wrap="nowrap">
            {result === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
            {result === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
            {!isTask && report && (
              <Badge variant="light" color={report.balanced ? "green" : "orange"} tt="none" size="sm">
                {report.balanced ? t("Balanced") : t("Not balanced")}
              </Badge>
            )}
            {props.showBalance && report && (
              <Tooltip label={t("Atom balance")} withArrow>
                <ActionIcon
                  variant={balanceOpen ? "light" : "subtle"}
                  color="gray"
                  size="sm"
                  onClick={() => setBalanceOpen((v) => !v)}
                  aria-label={t("Atom balance")}
                >
                  <IconScale size={16} />
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        </Group>
      )}
      {result === false && props.check?.balanced && !props.check.minimal && (
        <Text size="xs" c="orange" mt={4}>
          {t("Balanced, but not with the smallest whole numbers.")}
        </Text>
      )}
      {props.editing && !isTask && report && !report.balanced && auto?.coefs && (
        <Text size="xs" c="dimmed" mt={4}>
          {t("Tip: open the settings and use “Balance automatically”.")}
        </Text>
      )}
      {balanceOpen && report && (
        <table className={classes.balanceTable}>
          <thead>
            <tr>
              <th>{t("Element")}</th>
              <th>{t("Left")}</th>
              <th>{t("Right")}</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((r) => (
              <tr key={r.symbol}>
                <td>{r.symbol}</td>
                <td className={r.left === r.right ? classes.cellOk : classes.cellBad}>{formatNumber(r.left, 6)}</td>
                <td className={r.left === r.right ? classes.cellOk : classes.cellBad}>{formatNumber(r.right, 6)}</td>
              </tr>
            ))}
            {(report.chargeLeft !== 0 || report.chargeRight !== 0) && (
              <tr>
                <td>{t("Charge")}</td>
                <td className={report.chargeLeft === report.chargeRight ? classes.cellOk : classes.cellBad}>{signed(report.chargeLeft)}</td>
                <td className={report.chargeLeft === report.chargeRight ? classes.cellOk : classes.cellBad}>{signed(report.chargeRight)}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {props.showMolarMass && !eq.error && (
        <div className={classes.masses}>
          {all.map((sp, i) => {
            const m = sp.formula.isElectron ? null : molarMass(sp.formula.atoms);
            return (
              <span key={i}>
                <span className={classes.formula} style={{ fontSize: "1em" }}>
                  M(<FormulaSegments segments={sp.formula.segments} />)
                </span>{" "}
                = {m === null ? "–" : `${formatNumber(m, 5)} g/mol`}
              </span>
            );
          })}
        </div>
      )}
      {props.showStoich && !eq.error && !isTask && report?.balanced && <StoichCalc eq={eq} />}
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Stoffmengen-Rechner: Masse eines Stoffes eingeben → n und m aller Stoffe. */
function StoichCalc({ eq }: { eq: ChemEquation }) {
  const { t } = useTranslation();
  const all = [...eq.left, ...eq.right];
  const usable = all.map((sp, i) => ({ sp, i, M: sp.formula.isElectron ? null : molarMass(sp.formula.atoms) })).filter((x) => x.M);
  const [ref, setRef] = useState(String(usable[0]?.i ?? 0));
  const [mass, setMass] = useState("");
  const refIdx = Number(ref);
  const refSp = all[refIdx];
  const refM = refSp ? molarMass(refSp.formula.atoms) : null;
  const m = Number(mass.replace(",", "."));
  const n = refM && m > 0 ? m / refM / refSp.coef : null; // Formelumsätze
  if (!usable.length) return null;
  const text = (i: number) => all[i].formulaText;
  return (
    <div className={classes.stoich}>
      <Group gap="xs" align="end" wrap="wrap">
        <Text size="sm" fw={600}>
          {t("Amount calculator")}
        </Text>
        <NativeSelect
          size="xs"
          value={ref}
          aria-label={t("Substance")}
          data={usable.map((x) => ({ value: String(x.i), label: text(x.i) }))}
          onChange={(e) => setRef(e.currentTarget.value)}
        />
        <TextInput
          size="xs"
          w={110}
          value={mass}
          placeholder={t("Mass")}
          rightSection={<Text size="xs">g</Text>}
          onChange={(e) => setMass(e.currentTarget.value)}
          inputMode="decimal"
          aria-label={t("Mass in g")}
        />
      </Group>
      {n !== null && (
        <table className={classes.balanceTable}>
          <thead>
            <tr>
              <th>{t("Substance")}</th>
              <th>n</th>
              <th>m</th>
            </tr>
          </thead>
          <tbody>
            {usable.map(({ sp, i, M }) => (
              <Fragment key={i}>
                <tr>
                  <td>
                    <span className={classes.formula} style={{ fontSize: "1em" }}>
                      <FormulaSegments segments={sp.formula.segments} />
                    </span>
                  </td>
                  <td>{formatNumber(n * sp.coef, 4)} mol</td>
                  <td>{formatNumber(n * sp.coef * (M as number), 4)} g</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
