// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Auswahlfragen (Knoten "quiz") wie in der Web-Version. In der App bleiben die
// Antworten auf diesem Gerät; Fragen und Einstellungen wandern mit der Seite
// (.lt4docs / Server-Import) und gelten dort wieder.
import { useMemo, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Badge, Box, Button, Group, Text, Tooltip } from "@mantine/core";
import { IconCheck, IconEye, IconEyeOff, IconListCheck, IconPencil, IconTrash } from "@tabler/icons-react";
import {
  type QuizAttributes,
  type QuizQuestion,
  type QuizSelection,
  decodeQuizSelection,
  encodeQuizSelection,
  isQuizQuestionCorrect,
  normalizeQuizQuestions,
  quizAnswerableQuestions,
} from "@docmost/editor-ext";
import clozeClasses from "../../../client/src/lt4/cloze/cloze.module.css";
import QuizQuestions from "../../../client/src/lt4/quiz/quiz-questions";
import QuizEditModal from "../../../client/src/lt4/quiz/quiz-edit-modal";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");
const key = (id: string) => `lt4-app-quiz:${id}`;

function readAnswers(id: string): QuizSelection {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || "[]");
    return decodeQuizSelection(Array.isArray(v) ? v : []);
  } catch {
    return {};
  }
}
function writeAnswers(id: string, v: QuizSelection | null) {
  try {
    if (v) localStorage.setItem(key(id), JSON.stringify(encodeQuizSelection(v)));
    else localStorage.removeItem(key(id));
  } catch {
    /* egal */
  }
}

export default function QuizView({ node, editor, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as QuizAttributes;
  const id = attrs.quizId || "";
  const solutionOnly = attrs.saveMode === "all";
  const persist = attrs.saveMode !== "none" && !solutionOnly;
  const questions = useMemo(() => quizAnswerableQuestions(normalizeQuizQuestions(attrs.questions)), [attrs.questions]);

  const [selection, setSelection] = useState<QuizSelection>(() => (persist ? readAnswers(id) : {}));
  const [checked, setChecked] = useState<Record<string, boolean> | null>(null);
  const [solution, setSolution] = useState(false);
  const [editOpen, setEditOpen] = useState(() => {
    const s = (editor.storage as any)?.quiz;
    if (s?.autoOpenId && s.autoOpenId === id) {
      s.autoOpenId = null;
      return true;
    }
    return false;
  });

  const toggle = (q: QuizQuestion, optionId: string) => {
    const cur = selection[q.id] ?? [];
    const ids = q.multiple ? (cur.includes(optionId) ? cur.filter((x) => x !== optionId) : [...cur, optionId]) : [optionId];
    const next = { ...selection, [q.id]: ids };
    if (!ids.length) delete next[q.id];
    setSelection(next);
    if (persist) writeAnswers(id, next);
    if (checked && q.id in checked) {
      const c = { ...checked };
      delete c[q.id];
      setChecked(c);
    }
  };
  const check = () => {
    const r: Record<string, boolean> = {};
    for (const q of questions) r[q.id] = isQuizQuestionCorrect(q, selection[q.id]);
    setChecked(r);
  };
  const correct = checked ? Object.values(checked).filter(Boolean).length : 0;

  return (
    <NodeViewWrapper className={clsx(clozeClasses.wrapper, selected && editor.isEditable && clozeClasses.selected)} contentEditable={false}>
      <Group justify="space-between" wrap="nowrap" className={clozeClasses.header}>
        <Group gap={8} wrap="nowrap">
          <IconListCheck size={18} className={clozeClasses.headerIcon} />
          <Text fw={600}>{attrs.title || "Auswahlfragen"}</Text>
          {questions.length > 0 && <Text size="sm" c="dimmed">{questions.length === 1 ? "1 Frage" : `${questions.length} Fragen`}</Text>}
        </Group>
        {editor.isEditable && (
          <Tooltip label="Auswahlfragen bearbeiten" withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} data-quiz-interactive>
              <IconPencil size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>

      {attrs.instruction && (
        <Box className={clozeClasses.instruction}>
          <Text size="sm" className={clozeClasses.preWrap}>{attrs.instruction}</Text>
        </Box>
      )}

      {questions.length === 0 ? (
        <Text size="sm" c="dimmed" mt="sm">Noch keine Fragen. Klicke auf den Stift, um Fragen und Antworten anzulegen.</Text>
      ) : (
        <QuizQuestions quizId={id} questions={questions} selection={selection} checked={checked}
          showSolution={solution || solutionOnly} shuffle={!!attrs.shuffle} readOnly={solutionOnly} onToggle={toggle} />
      )}

      {questions.length > 0 && !solutionOnly && (
        <Group justify="space-between" mt="md" pt="sm" className={clozeClasses.footer} data-quiz-interactive>
          <Group gap="xs">
            {attrs.allowCheck && (
              <Button size="xs" leftSection={<IconCheck size={14} />} onClick={check}>Prüfen</Button>
            )}
            {attrs.allowSolution && (
              <Button size="xs" variant="default" leftSection={solution ? <IconEyeOff size={14} /> : <IconEye size={14} />} onClick={() => setSolution(!solution)}>
                {solution ? "Lösung ausblenden" : "Lösung zeigen"}
              </Button>
            )}
            <Button size="xs" variant="subtle" color="gray" leftSection={<IconTrash size={14} />}
              onClick={() => { setSelection({}); setChecked(null); setSolution(false); writeAnswers(id, null); }}>
              Antwort löschen
            </Button>
          </Group>
          {checked && (
            <Badge variant="light" tt="none" color={correct === questions.length ? "green" : correct === 0 ? "red" : "yellow"}>
              {correct} von {questions.length} richtig
            </Badge>
          )}
        </Group>
      )}

      {editOpen && (
        <QuizEditModal opened attrs={attrs} onClose={() => setEditOpen(false)}
          saveModeHint="Gilt auf dem Server. In der App bleiben Antworten immer nur auf diesem Gerät."
          onSave={(a) => { updateAttributes(a); setChecked(null); setEditOpen(false); }} />
      )}
    </NodeViewWrapper>
  );
}
