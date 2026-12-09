// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Aufgaben unter der Schaltung: Werte, Pegel, Wahrheitstabelle. Web + App. */
import { useMemo } from "react";
import { Group, Text, TextInput } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type CircuitAttributes,
  type CircuitChipDef,
  type CircuitElement,
  type CircuitTaskItem,
  CIRCUIT_QUANTITY_UNIT,
  checkCircuitAnswer,
  circuitTruthTable,
  formatSI,
  normalizeCircuitQuestions,
} from "@docmost/editor-ext";
import { clsx } from "../science/sci-task";
import sciClasses from "../science/science.module.css";
import { TYPE_LABEL } from "./circuit-texts";
import classes from "./circuit.module.css";

const Q_LABEL: Record<string, string> = {
  U: "Voltage",
  I: "Electric current",
  P: "Power",
  R: "Resistance",
};

export default function CircuitTaskList(props: {
  attrs: CircuitAttributes;
  elements: CircuitElement[];
  chips: Record<string, CircuitChipDef>;
  labels: Record<string, string>;
  items: CircuitTaskItem[];
  values: Record<string, string>;
  onValue: (k: string, v: string) => void;
  checked: boolean;
  seeSolutions: boolean;
  hideInput: boolean;
  disabled: boolean;
  onEnter: () => void;
  tolerance: number;
}) {
  const { t } = useTranslation();
  const questions = useMemo(
    () => normalizeCircuitQuestions(props.attrs.questions),
    [props.attrs.questions],
  );
  const truth = useMemo(
    () =>
      questions.some((q) => q.kind === "truth")
        ? circuitTruthTable(props.elements, props.chips)
        : null,
    [questions, props.elements, props.chips],
  );
  const byKey = useMemo(
    () => new Map(props.items.map((i) => [i.key, i])),
    [props.items],
  );
  const resultOf = (it: CircuitTaskItem | undefined) => {
    if (!it || !props.checked || props.seeSolutions) return null;
    const c = checkCircuitAnswer(
      it,
      props.values[it.key] ?? "",
      props.tolerance,
    );
    return c.empty ? null : c.ok;
  };

  return (
    <div className={sciClasses.taskList}>
      {questions.map((q, n) => {
        if (q.kind === "truth") {
          if (!truth || !truth.inputs.length || !truth.outputs.length) {
            return (
              <div key={q.id} className={sciClasses.taskItem}>
                <Text size="sm" c="red">
                  {t(
                    "For a truth table the circuit needs logic inputs and logic probes.",
                  )}
                </Text>
              </div>
            );
          }
          return (
            <div
              key={q.id}
              className={sciClasses.taskItem}
              style={{ display: "block" }}
            >
              <Text size="sm" mb={6}>
                <b>{n + 1}.</b> {q.text || t("Complete the truth table.")}
              </Text>
              <table className={classes.truth}>
                <thead>
                  <tr>
                    {truth.inputs.map((i) => (
                      <th key={i.id}>{i.label}</th>
                    ))}
                    {truth.outputs.map((o) => (
                      <th key={o.id} className={classes.truthOut}>
                        {o.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {truth.rows.map((row, r) => (
                    <tr key={r}>
                      {row.bits.map((b, k) => (
                        <td key={k}>{b}</td>
                      ))}
                      {row.out.map((exp, o) => {
                        const key = `${q.id}.${r}.${o}`;
                        const it = byKey.get(key);
                        const res = resultOf(it);
                        const val = props.values[key] ?? "";
                        return (
                          <td
                            key={o}
                            className={clsx(
                              classes.truthOut,
                              res === true && classes.cellOk,
                              res === false && classes.cellWrong,
                            )}
                          >
                            {props.hideInput ? (
                              <b>
                                {props.seeSolutions && exp !== null ? exp : ""}
                              </b>
                            ) : (
                              <Group gap={4} wrap="nowrap" justify="center">
                                <button
                                  type="button"
                                  className={classes.bitBtn}
                                  disabled={props.disabled}
                                  aria-label={t(
                                    "Output {{name}} in row {{row}}",
                                    {
                                      name: truth.outputs[o].label,
                                      row: r + 1,
                                    },
                                  )}
                                  onClick={() =>
                                    props.onValue(
                                      key,
                                      val === "" ? "0" : val === "0" ? "1" : "",
                                    )
                                  }
                                >
                                  {val || "·"}
                                </button>
                                {props.seeSolutions && exp !== null && (
                                  <span className={sciClasses.solution}>
                                    {exp}
                                  </span>
                                )}
                              </Group>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        const it = byKey.get(q.id);
        const el = props.elements.find((e) => e.id === q.el);
        const name = el
          ? `${props.labels[el.id] ?? ""}${el ? ` (${t(TYPE_LABEL[el.type])})` : ""}`
          : t("deleted component");
        const res = resultOf(it);
        const c = it
          ? checkCircuitAnswer(it, props.values[it.key] ?? "", props.tolerance)
          : null;
        const sym =
          q.kind === "logic"
            ? t("Level")
            : q.q === "R" &&
                el &&
                (el.type === "battery" || el.type === "acsource")
              ? "R"
              : q.q;
        const unit =
          q.kind === "logic"
            ? ""
            : (q.unit ?? CIRCUIT_QUANTITY_UNIT[q.q ?? "U"]);
        return (
          <div
            key={q.id}
            className={clsx(
              sciClasses.taskItem,
              res === true && sciClasses.taskOk,
              res === false && sciClasses.taskWrong,
            )}
          >
            <Text size="sm" fw={600} c="dimmed" w={22}>
              {n + 1}.
            </Text>
            <div style={{ flex: "1 1 220px", minWidth: 0 }}>
              {q.text && <Text size="sm">{q.text}</Text>}
              <Text size="sm" c="dimmed">
                {q.kind === "logic"
                  ? t("Logic level (0 or 1) at {{name}}", { name })
                  : q.q === "R" &&
                      el &&
                      (el.type === "battery" || el.type === "acsource")
                    ? t("Total resistance seen by {{name}}", { name })
                    : t("{{quantity}} at {{name}}", {
                        quantity: t(Q_LABEL[q.q ?? "U"]),
                        name,
                      })}
              </Text>
            </div>
            {it?.error ? (
              <Text size="sm" c="red">
                {t("This task refers to a missing component.")}
              </Text>
            ) : (
              <Group gap={6} wrap="nowrap">
                <Text size="sm" className={sciClasses.varName}>
                  {sym} =
                </Text>
                {!props.hideInput && (
                  <TextInput
                    size="xs"
                    w={q.kind === "logic" ? 60 : 120}
                    value={props.values[q.id] ?? ""}
                    disabled={props.disabled}
                    error={c?.error ? true : undefined}
                    title={c?.error || undefined}
                    inputMode={q.kind === "logic" ? "numeric" : "decimal"}
                    autoComplete="off"
                    aria-label={t("Answer {{n}}", { n: n + 1 })}
                    onChange={(e) => props.onValue(q.id, e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        props.onEnter();
                      }
                    }}
                  />
                )}
                <Text size="sm">{unit}</Text>
                {props.seeSolutions && it && it.expected !== null && (
                  <Text size="sm" className={sciClasses.solution}>
                    {props.hideInput ? "" : "→ "}
                    {q.kind === "logic"
                      ? it.expected
                      : formatSI(
                          it.expected,
                          CIRCUIT_QUANTITY_UNIT[q.q ?? "U"],
                          4,
                        )}
                  </Text>
                )}
                {res === true && (
                  <IconCheck
                    size={20}
                    color="var(--mantine-color-green-filled)"
                    aria-label={t("Correct")}
                  />
                )}
                {res === false && (
                  <IconX
                    size={20}
                    color="var(--mantine-color-red-filled)"
                    aria-label={t("Wrong")}
                  />
                )}
              </Group>
            )}
          </div>
        );
      })}
    </div>
  );
}
