// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/** Netzwerk-Simulator: Aufgaben unter dem Netz (Subnetting, VLSM, Erreichbarkeit, Vorhersage). Web + App. */
import { Fragment } from "react";
import { Button, Group, SegmentedControl, Text, TextInput } from "@mantine/core";
import { IconCheck, IconDice5, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { type NetDevice, type NetQuestion, type NetTaskItem, checkNetAnswer } from "@docmost/editor-ext";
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
  /** Neue Zufallszahlen (nur wenn es Zufallsaufgaben gibt) */
  onNewNumbers?: () => void;
}) {
  const { t } = useTranslation();
  const evalOf = (key: string) => props.evals.find((e) => e.item.key === key);
  const resOf = (q: NetQuestion, key: string) => {
    const ev = evalOf(key);
    return props.checked && !props.seeSolutions && ev && (q.kind === "reach" || !ev.empty) ? ev.ok : null;
  };
  const marks = (res: boolean | null) => (
    <>
      {res === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
      {res === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
    </>
  );
  const input = (key: string, n: string, width: number, placeholder: string, error?: string | null) => (
    <TextInput
      size="xs"
      w={width}
      value={props.values[key] ?? ""}
      disabled={props.disabled}
      error={error ? true : undefined}
      title={error || undefined}
      styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
      autoComplete="off"
      spellCheck={false}
      placeholder={placeholder}
      aria-label={t("Answer {{n}}", { n })}
      onChange={(e) => props.onValue(key, e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          props.onEnter();
        }
      }}
    />
  );

  return (
    <div className={sciClasses.taskList}>
      {props.onNewNumbers && !props.hideInput && !props.disabled && (
        <Group justify="flex-end">
          <Button size="compact-xs" variant="subtle" leftSection={<IconDice5 size={14} />} onClick={props.onNewNumbers}>
            {t("New numbers")}
          </Button>
        </Group>
      )}
      {props.questions.map((q, n) => {
        const its = props.items.filter((i) => i.questionId === q.id);
        const it = its[0];
        if (q.kind === "vlsm") {
          return (
            <Fragment key={q.id}>
              <div className={sciClasses.taskItem}>
                <Text size="sm" fw={600} c="dimmed" w={22}>
                  {n + 1}.
                </Text>
                <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                  {q.text && <Text size="sm">{q.text}</Text>}
                  <Text size="sm" c={q.text ? "dimmed" : undefined}>
                    {describeQuestion(t, q, props.devices, it)}
                  </Text>
                  {!props.hideInput && !props.seeSolutions && (
                    <Text size="xs" c="dimmed">
                      {t("Enter each subnet as network address with prefix, e.g. 192.168.1.64/26.")}
                    </Text>
                  )}
                </div>
                {(!it || it.expected === null) && (
                  <Text size="sm" c="red">
                    {it?.error ? `${t("Task incomplete")}: ${it.error}` : t("Task incomplete")}
                  </Text>
                )}
              </div>
              {it?.expected !== null &&
                its.map((sub) => {
                  const res = resOf(q, sub.key);
                  const raw = props.values[sub.key] ?? "";
                  const err = raw.trim() && !/^\s*\d{1,3}(\.\d{1,3}){3}\s*\/\s*\d{1,2}\s*$/.test(raw) ? t("e.g. 192.168.1.64/26") : null;
                  return (
                    <div key={sub.key} className={clsx(sciClasses.taskItem, res === true && sciClasses.taskOk, res === false && sciClasses.taskWrong)} style={{ paddingLeft: 30 }}>
                      <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                        <Text size="sm">{t("Subnet {{n}}: {{hosts}} hosts", { n: sub.part, hosts: sub.hosts })}</Text>
                      </div>
                      <Group gap={6} wrap="nowrap">
                        {!props.hideInput && input(sub.key, `${n + 1}.${sub.part}`, 170, "192.168.1.0/26", err)}
                        {props.seeSolutions && (
                          <Text size="sm" className={sciClasses.solution}>
                            {sub.expected}
                          </Text>
                        )}
                        {marks(res)}
                      </Group>
                    </div>
                  );
                })}
            </Fragment>
          );
        }
        const res = it ? resOf(q, it.key) : null;
        const c = it && q.kind !== "reach" ? checkNetAnswer(it, q.field, props.values[q.id] ?? "") : null;
        const ev = it ? evalOf(it.key) : undefined;
        return (
          <div key={q.id} className={clsx(sciClasses.taskItem, res === true && sciClasses.taskOk, res === false && sciClasses.taskWrong)}>
            <Text size="sm" fw={600} c="dimmed" w={22}>
              {n + 1}.
            </Text>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              {q.text && <Text size="sm">{q.text}</Text>}
              <Text size="sm" c={q.text ? "dimmed" : undefined}>
                {describeQuestion(t, q, props.devices, it)}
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
                {q.kind === "subnet" &&
                  !props.hideInput &&
                  input(q.id, String(n + 1), q.field === "v6full" ? 300 : q.field?.startsWith("v6") ? 220 : 150, t(NET_FIELD_LABEL[q.field ?? "network"]), c?.error)}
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
                {marks(res)}
              </Group>
            )}
          </div>
        );
      })}
    </div>
  );
}
