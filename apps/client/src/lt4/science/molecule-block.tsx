// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Molekül: Strukturformel, Summenformel, molare Masse, optional Aufgabe
 * (Name oder Summenformel angeben). Web + App (nur relative Importe).
 */
import { useMemo, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import { ActionIcon, Badge, Button, Group, Text, TextInput, Tooltip } from "@mantine/core";
import { IconAtom2, IconCheck, IconEye, IconEyeOff, IconPencil, IconTrash, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type MoleculeAttributes,
  checkMoleculeAnswer,
  formatNumber,
  moleculeInfo,
  normalizeMoleculeTask,
} from "@docmost/editor-ext";
import { ChemFormula } from "./chem-formula";
import MoleculeDrawing from "./molecule-drawing";
import MoleculeEditModal from "./molecule-edit-modal";
import { type SciBlockProps, clsx, useEditDialog, useEditable } from "./sci-task";
import classes from "./science.module.css";

export default function MoleculeBlock(props: SciBlockProps) {
  const { node, editor, updateAttributes, selected, canControl, task } = props;
  const { t } = useTranslation();
  const attrs = node.attrs as MoleculeAttributes;
  const blockId = attrs.moleculeId || "";
  const editing = useEditable(editor);
  const [editOpen, setEditOpen] = useEditDialog(editor, "molecule", blockId, editing);
  const [showSolution, setShowSolution] = useState(false);
  const info = useMemo(() => moleculeInfo(attrs.smiles), [attrs.smiles]);
  const kind = normalizeMoleculeTask(attrs.task);
  const isTask = kind !== "none";
  const seeSolutions = showSolution || task.solutionOnly || (editing && isTask);
  const answer = task.values.answer ?? "";
  const check = checkMoleculeAnswer(attrs, answer);
  const result = isTask && task.checked && !check.empty && !seeSolutions ? check.ok : null;

  const hideName = kind === "name" && !seeSolutions;
  const hideFormula = kind === "formula" && !seeSolutions;

  return (
    <NodeViewWrapper
      className={clsx(classes.wrapper, selected && editing && classes.selected)}
      contentEditable={false}
      data-molecule-id={blockId}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header}>
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconAtom2 size={18} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {attrs.showName && attrs.name && !hideName ? attrs.name : isTask ? t("Which substance is this?") : t("Molecule")}
          </Text>
        </Group>
        <Group gap={2} wrap="nowrap" data-sci-interactive>
          {isTask && task.headerExtras}
          {editing && (
            <Tooltip label={t("Edit")} withArrow>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Edit")}>
                <IconPencil size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      <MoleculeDrawing smiles={attrs.smiles} explicitAtoms={!!attrs.explicitAtoms} height={attrs.height} />

      <div className={classes.moleculeFacts}>
        {attrs.showName && attrs.name && !hideName && kind === "name" && (
          <Text size="sm">
            <b>{t("Name")}:</b> <span className={classes.solution}>{attrs.name}</span>
          </Text>
        )}
        {attrs.showFormula && info.formula && !hideFormula && (
          <Text size="sm">
            <b>{t("Molecular formula")}:</b>{" "}
            <ChemFormula formula={info.charge ? `${info.formula}^${Math.abs(info.charge) > 1 ? Math.abs(info.charge) : ""}${info.charge > 0 ? "+" : "-"}` : info.formula} />
          </Text>
        )}
        {attrs.showMass && info.mass !== null && (
          <Text size="sm">
            <b>M</b> = {formatNumber(info.mass, 5)} g/mol
          </Text>
        )}
      </div>
      {attrs.caption?.trim() && (
        <Text size="sm" c="dimmed" ta="center" mt={4} style={{ whiteSpace: "pre-wrap" }}>
          {attrs.caption}
        </Text>
      )}

      {isTask && (
        <div data-sci-interactive>
          {task.notice}
          {!editing && !task.solutionOnly && (
            <Group gap="xs" mt="sm" align="center" className={clsx(classes.taskItem, result === true && classes.taskOk, result === false && classes.taskWrong)}>
              <Text size="sm" fw={500}>
                {kind === "name" ? t("Name of the substance") : t("Molecular formula")}:
              </Text>
              <TextInput
                size="xs"
                style={{ flex: 1, minWidth: 160, maxWidth: 320 }}
                value={answer}
                disabled={task.readOnly}
                placeholder={kind === "name" ? t("e.g. Ethanol") : t("e.g. C2H6O")}
                autoComplete="off"
                spellCheck={false}
                aria-label={kind === "name" ? t("Name of the substance") : t("Molecular formula")}
                onChange={(e) => task.setValue("answer", e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    task.check();
                  }
                }}
              />
              {kind === "formula" && answer.trim() && (
                <Text size="sm">
                  <ChemFormula formula={answer} />
                </Text>
              )}
              {result === true && <IconCheck size={20} color="var(--mantine-color-green-filled)" aria-label={t("Correct")} />}
              {result === false && <IconX size={20} color="var(--mantine-color-red-filled)" aria-label={t("Wrong")} />}
            </Group>
          )}
          {!editing && (
            <Group justify="space-between" mt="sm">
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
                {!task.readOnly && !task.solutionOnly && answer.trim() && (
                  <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />} onClick={task.clear}>
                    {t("Start over")}
                  </Button>
                )}
              </Group>
              <Group gap="xs">
                {result !== null && (
                  <Badge variant="light" color={result ? "green" : "red"} tt="none">
                    {result ? t("Correct") : t("Not quite")}
                  </Badge>
                )}
                <Text size="xs" c="dimmed">
                  {task.status}
                </Text>
              </Group>
            </Group>
          )}
          {editing && (
            <Text size="xs" c="dimmed" mt={6}>
              {kind === "name"
                ? t("Readers enter the name. You see the solution here; readers do not.")
                : t("Readers enter the molecular formula. You see the solution here; readers do not.")}
            </Text>
          )}
        </div>
      )}

      {editOpen && (
        <MoleculeEditModal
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
