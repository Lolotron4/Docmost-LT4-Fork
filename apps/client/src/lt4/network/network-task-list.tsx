// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator: Aufgaben unter dem Netz (Subnetting, Erreichbarkeit, Vorhersage). Web + App. */
import { useMemo } from "react";
import { Group, SegmentedControl, Text, TextInput } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type NetDevice,
  type NetQuestion,
  type NetTaskItem,
  checkNetAnswer,
} from "@docmost/editor-ext";
import { clsx } from "../science/sci-task";
import sciClasses from "../science/science.module.css";
import { NET_FIELD_LABEL, describeQuestion } from "./network-texts";

export type NetEval = { item: NetTaskItem; empty: boolean; ok: boolean; reason?: string; error: string | null };

export default function NetworkTaskList(props: {
  questions: NetQuestion[];
  devices: NetDevice[];
  items: NetTaskItem[];
  evals: NetEval[];
  values: Record<string, string>;
  onValue: (k: string, v: string) => void;
  checked: boolean;
  seeSolutions: boolean;
  hideInput: boolean;
  disabled: boolean;
  onEnter: () => void;
}) {
  const { t } = useTranslation();
  const byKey = useMemo(() => new Map(props.items.map((i) => [i.key, i])), [props.items]);
  const evalOf = (key: string) => props.evals.find((e) => e.item.key === key);

  return (
    <div className={sciClasses.taskList}>
      {props.questions.map((q, n) => {
        const it = byKey.get(q.id);
        const ev = evalOf(q.id);
        const res = props.checked && !props.seeSolutions && ev && (q.kind === "reach" || !ev.empty) ? ev.ok : null;
        const c = it && q.kind !== "reach" ? checkNetAnswer(it, q.field, props.values[q.id] ?? "") : null;
        return (
          <div key={q.id} className={clsx(sciClasses.taskItem, res === true && sciClasses.taskOk, res === false && sciClasses.taskWrong)}>
            <Text size="sm" fw={600} c="dimmed" w={22}>
              {n + 1}.
            </Text>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              {q.text && <Text size="sm">{q.text}</Text>}
              <Text size="sm" c={q.text ? "dimmed" : undefined}>
                {describeQuestion(t, q, props.devices)}
              </Text>
              {q.kind === "reach" && !props.hideInput && !props.seeSolutions && (
                <Text size="xs" c="dimmed">
                  {t("Set up the devices marked with ✎ (click a device), then check with ping.")}
                </Text>
              )}
              {res === false && q.kind === "reach" && ev?.reason && (
                <Text size="xs" c="red">
                  {ev.reason}
                </Text>
              )}
            </div>
            {!it || it.expected === null ? (
              <Text size="sm" c="red">
                {it?.error ? `${t("Task incomplete")}: ${it.error}` : t("Task incomplete")}
              </Text>
            ) : (
              <Group gap={6} wrap="nowrap">
                {q.kind === "subnet" && !props.hideInput && (
                  <TextInput
                    size="xs"
                    w={q.field === "v6full" ? 300 : q.field?.startsWith("v6") ? 220 : 150}
                    value={props.values[q.id] ?? ""}
                    disabled={props.disabled}
                    error={c?.error ? true : undefined}
                    title={c?.error || undefined}
                    styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t(NET_FIELD_LABEL[q.field ?? "network"])}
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
                {q.kind === "predict" && !props.hideInput && (
                  <SegmentedControl
                    size="xs"
                    disabled={props.disabled}
                    value={props.values[q.id] ?? ""}
                    onChange={(v) => props.onValue(q.id, v)}
                    data={[
                      { value: "1", label: t("Yes") },
                      { value: "0", label: t("No") },
                    ]}
                  />
                )}
                {props.seeSolutions && (
                  <Text size="sm" className={sciClasses.solution}>
                    {q.kind === "reach"
                      ? t("Sample solution shown in the devices")
                      : q.kind === "predict"
                        ? it.expected === "1"
                          ? t("Yes")
                          : t("No")
                        : it.expected}
                  </Text>
                )}
                {res === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
                {res === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
              </Group>
            )}
          </div>
        );
      })}
    </div>
  );
}
