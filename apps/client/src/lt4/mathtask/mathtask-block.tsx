// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Rechenaufgaben mit Zufallszahlen: Jede Person (bzw. Gruppe) sieht eigene,
 * aber stabile Zahlen, rechnet und lässt prüfen. Wird von der Web-Version und
 * der LT4-Docs-App genutzt, darum nur relative Importe. Speichern übernimmt
 * der Aufrufer (`task`).
 */
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, Text, TextInput, Tooltip } from "@mantine/core";
import {
  IconCalculator,
  IconCheck,
  IconDice5,
  IconEye,
  IconEyeOff,
  IconPencil,
  IconRefresh,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type MathAnswers,
  type MathItem,
  type MathTaskAttributes,
  checkMathAnswer,
  formatMathSolution,
  mathTaskConfig,
  mathTaskHasRandom,
  mathTaskItems,
} from "@docmost/editor-ext";
import MathTaskEditModal from "./mathtask-edit-modal";
import { MathText } from "./mathtask-text";
import classes from "./mathtask.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

/** Offene Einstellungsdialoge samt Entwurf (siehe Funktionen-Block). */
const openDialogs = new Map<string, Partial<MathTaskAttributes>>();

/** Schnittstelle zum Speichern der Antworten (Web: Server, App: Gerät). */
export type MathTaskApi = {
  answers: MathAnswers;
  /** Schlüssel für die Zufallszahlen (u:<Person>, g:<Gruppe>, all) */
  seedScope: string;
  setAnswer: (key: string, value: string) => void;
  /** Neue Zahlen (Variante + 1), leert die Antworten */
  newNumbers: () => void;
  checked: boolean;
  check: () => void;
  clear: () => void;
  readOnly: boolean;
  /** Speicherart "Nicht speichern – nur Lösungen" */
  solutionOnly: boolean;
  headerExtras?: ReactNode;
  status?: ReactNode;
  notice?: ReactNode;
};

type Props = NodeViewProps & {
  /** Schreibrecht (auch im Lesemodus): darf Lösungen sehen */
  canControl: boolean;
  task: MathTaskApi;
  loadGroups?: () => Promise<{ id: string; name: string }[]>;
};

export default function MathTaskBlock(props: Props) {
  const { node, editor, updateAttributes, selected, canControl, task } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as MathTaskAttributes;
  const blockId = attrs.mathTaskId || "";
  const editing = useEditable(editor);
  const cfg = useMemo(
    () => mathTaskConfig(attrs),
    [attrs.mathTaskId, attrs.variables, attrs.conditions, attrs.questions, attrs.rounds],
  );

  // Bearbeitungsmodus: Lehrkraft kann andere Zahlen ausprobieren (nur Ansicht)
  const [previewVariant, setPreviewVariant] = useState(0);
  const variant = editing ? task.answers.variant + previewVariant : task.answers.variant;
  const items = useMemo(() => mathTaskItems(cfg, task.seedScope, variant), [cfg, task.seedScope, variant]);
  const [showSolution, setShowSolution] = useState(false);
  // Lösungen auch im Bearbeitungsmodus erst auf Klick (z. B. beim Zeigen am Beamer)
  const seeSolutions = showSolution || task.solutionOnly;

  const [editOpen, setEditOpenState] = useState(() => !!blockId && openDialogs.has(blockId));
  const setEditOpen = (open: boolean) => {
    if (open) {
      if (!openDialogs.has(blockId)) openDialogs.set(blockId, {});
    } else openDialogs.delete(blockId);
    setEditOpenState(open);
  };

  useEffect(() => {
    const storage = (editor.storage as any)?.mathtask;
    if (storage?.autoOpenId && storage.autoOpenId === blockId && editing) {
      storage.autoOpenId = null;
      setEditOpen(true);
    }
  }, [blockId]);

  useEffect(() => setShowSolution(false), [task.answers.variant]);

  const checks = useMemo(() => {
    const out: Record<string, ReturnType<typeof checkMathAnswer>> = {};
    for (const it of items) out[it.key] = checkMathAnswer(it, task.answers.values[it.key] ?? "");
    return out;
  }, [items, task.answers.values]);
  const score = items.filter((it) => checks[it.key]?.ok).length;
  const anyAnswer = Object.values(task.answers.values).some((v) => v.trim());
  const failed = items.some((it) => it.conditionFailed);
  const multiRound = cfg.rounds > 1 && cfg.questions.length > 1;
  const hasRandom = mathTaskHasRandom(cfg);
  const wide = items.some((it) => it.text.length > 40);

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-mathtask-id={blockId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconCalculator size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.title || t("Calculation tasks")}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-mathtask-interactive>
          {task.headerExtras}
          {editing && (
            <>
              {hasRandom && (
              <Tooltip label={t("Try other numbers")} withArrow>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={() => setPreviewVariant((v) => v + 1)}
                  aria-label={t("Try other numbers")}
                >
                  <IconDice5 size={18} />
                </ActionIcon>
              </Tooltip>
              )}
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
      {editing && (
        <Text size="xs" c="dimmed" mb={6}>
          {!hasRandom
            ? t("Fixed tasks. Everyone sees the same tasks.")
            : previewVariant
              ? t("Preview with other numbers. Readers each get their own numbers.")
              : t("Your numbers. Readers each get their own numbers.")}{" "}
          {showSolution ? t("Readers do not see the solutions.") : t("Show the solutions with the eye.")}
        </Text>
      )}
      {task.notice}
      {failed && editing && (
        <Text size="xs" c="orange" mb={6}>
          {t("The conditions could not be met with the number ranges. Check variables and conditions.")}
        </Text>
      )}

      {items.length === 0 ? (
        <Text size="sm" c="dimmed" py="sm">
          {editing ? t("No tasks yet. Click the pencil to add some.") : t("No tasks yet.")}
        </Text>
      ) : (
        <div className={clsx(classes.list, wide && classes.listWide)} data-mathtask-interactive>
          {items.map((it, i) => {
            const value = task.answers.values[it.key] ?? "";
            const check = checks[it.key];
            const showResult = task.checked && !check.empty && !seeSolutions;
            return (
              <MathRow
                key={`${it.key}:${variant}`}
                index={i}
                item={it}
                roundHeader={multiRound && i % cfg.questions.length === 0 ? t("Round {{n}}", { n: it.round + 1 }) : null}
                value={value}
                disabled={task.readOnly || editing || task.solutionOnly}
                hideInput={editing || task.solutionOnly}
                error={check.error}
                result={showResult ? check.ok : null}
                solution={seeSolutions ? formatMathSolution(it.question, it.values) : null}
                onChange={(v) => task.setAnswer(it.key, v)}
                onEnter={task.check}
              />
            );
          })}
        </div>
      )}

      {!editing && items.length > 0 && (
        <Group justify="space-between" mt="sm" data-mathtask-interactive>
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
            {attrs.allowNewNumbers && hasRandom && !task.readOnly && !task.solutionOnly && (
              <Button size="xs" variant="default" leftSection={<IconRefresh size={14} />} onClick={task.newNumbers}>
                {t("New numbers")}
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
              <Badge variant="light" color={score === items.length ? "green" : score === 0 ? "red" : "yellow"} tt="none">
                {t("{{correct}} of {{total}} correct", { correct: score, total: items.length })}
              </Badge>
            )}
            <Text size="xs" c="dimmed">
              {task.status}
            </Text>
          </Group>
        </Group>
      )}

      {editOpen && (
        <MathTaskEditModal
          opened={editOpen}
          attrs={attrs}
          draft={openDialogs.get(blockId)}
          onDraft={(d) => {
            if (openDialogs.has(blockId)) openDialogs.set(blockId, d);
          }}
          loadGroups={props.loadGroups}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            updateAttributes(next);
            setPreviewVariant(0);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function MathRow(props: {
  index: number;
  item: MathItem;
  roundHeader: string | null;
  value: string;
  disabled: boolean;
  hideInput: boolean;
  error: string | null;
  result: boolean | null;
  solution: string | null;
  onChange: (v: string) => void;
  onEnter: () => void;
}) {
  const { t } = useTranslation();
  const { item } = props;
  return (
    <>
      {props.roundHeader && <div className={classes.round}>{props.roundHeader}</div>}
      <div className={clsx(classes.item, props.result === true && classes.itemOk, props.result === false && classes.itemWrong)}>
        <span className={classes.nr}>{props.index + 1}.</span>
        <div className={classes.textWrap}>
          <Text component="span" className={classes.text}>
            {item.question.text.trim() ? <MathText text={item.question.text} values={item.values} /> : "…"}
          </Text>
        </div>
        {!props.hideInput && (
          <>
            <TextInput
              className={classes.input}
              size="xs"
              value={props.value}
              disabled={props.disabled}
              error={props.error ? true : undefined}
              title={props.error || undefined}
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              aria-label={t("Answer {{n}}", { n: props.index + 1 })}
              onChange={(e) => props.onChange(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  props.onEnter();
                }
              }}
            />
            {item.question.unit && <span className={classes.unit}>{item.question.unit}</span>}
          </>
        )}
        {props.solution !== null && (
          <span className={classes.solution}>
            {!props.hideInput ? "→ " : /=\s*$/.test(item.text) ? "" : "= "}
            {props.solution}
          </span>
        )}
        {!props.hideInput && (
          <span className={classes.checkSlot}>
            {props.result === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
            {props.result === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
          </span>
        )}
      </div>
    </>
  );
}

/**
 * Bearbeiten/Lesen: setEditable(…, false) löst keine Transaktion aus, darum
 * das contenteditable-Attribut des Editors beobachten.
 */
function useEditable(editor: NodeViewProps["editor"]) {
  const [editable, setEditable] = useState(editor.isEditable);
  useEffect(() => {
    let dom: HTMLElement | null = null;
    try {
      dom = editor.view.dom as HTMLElement;
    } catch {
      return;
    }
    const sync = () => setEditable(editor.isEditable);
    const mo = new MutationObserver(sync);
    mo.observe(dom, { attributes: true, attributeFilter: ["contenteditable"] });
    editor.on("transaction", sync);
    sync();
    return () => {
      mo.disconnect();
      editor.off("transaction", sync);
    };
  }, [editor]);
  return editable;
}
