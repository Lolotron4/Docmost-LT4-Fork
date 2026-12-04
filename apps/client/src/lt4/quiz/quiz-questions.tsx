// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Fragen und Antworten eines Auswahlfragen-Blocks zum Ankreuzen. Reine
 * Anzeige ohne Server-Zugriff, damit Web-Version und LT4-Docs-App dieselbe
 * Darstellung nutzen (nur relative Importe!).
 */
import { useMemo } from "react";
import { Badge, Text } from "@mantine/core";
import { IconCheck, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  type QuizQuestion,
  type QuizSelection,
  quizLetter,
  quizVisibleOptions,
  shuffleQuizOptions,
} from "@docmost/editor-ext";
import classes from "./quiz.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

type Props = {
  quizId: string;
  questions: QuizQuestion[];
  selection: QuizSelection;
  /** Ergebnis nach "Prüfen" (pro Frage-ID), sonst null */
  checked: Record<string, boolean> | null;
  showSolution: boolean;
  shuffle: boolean;
  readOnly: boolean;
  onToggle: (question: QuizQuestion, optionId: string) => void;
};

export default function QuizQuestions({
  quizId,
  questions,
  selection,
  checked,
  showSolution,
  shuffle,
  readOnly,
  onToggle,
}: Props) {
  const { t } = useTranslation();

  // Reihenfolge pro Block fest (sonst springen die Antworten beim Neuladen)
  const ordered = useMemo(
    () =>
      questions.map((q) => {
        const opts = quizVisibleOptions(q);
        return { q, options: shuffle ? shuffleQuizOptions(opts, `${quizId}:${q.id}`) : opts };
      }),
    [questions, shuffle, quizId],
  );

  return (
    <div>
      {ordered.map(({ q, options }, qi) => {
        const chosen = new Set(selection[q.id] ?? []);
        const state = checked ? checked[q.id] : undefined;
        const name = `quiz-${quizId}-${q.id}`;
        return (
          <div key={q.id} className={classes.question} role="group" aria-label={q.text || t("Question {{n}}", { n: qi + 1 })}>
            <div className={classes.questionHead}>
              <span className={classes.questionNumber}>{qi + 1}.</span>
              <span className={classes.questionText}>{q.text || t("Question {{n}}", { n: qi + 1 })}</span>
              <Badge size="sm" variant="light" color={q.multiple ? "grape" : "blue"} tt="none" radius="sm">
                {q.multiple ? t("Several answers") : t("One answer")}
              </Badge>
              {state === true && <IconCheck size={18} className={classes.markOk} aria-label={t("Correct")} />}
              {state === false && <IconX size={18} className={classes.markBad} aria-label={t("Wrong")} />}
            </div>
            <div className={classes.options}>
              {options.map((o, oi) => {
                const isChosen = chosen.has(o.id);
                // Nach dem Prüfen: gewählte Antworten grün/rot färben.
                // Mit "Lösung zeigen": jede Antwort als richtig/falsch markieren.
                const verdict =
                  (checked || showSolution) && isChosen ? (o.correct ? "ok" : "bad") : null;
                return (
                  <label
                    key={o.id}
                    className={clsx(
                      classes.option,
                      readOnly && classes.optionDisabled,
                      isChosen && !verdict && classes.optionChosen,
                      verdict === "ok" && classes.optionCorrect,
                      verdict === "bad" && classes.optionWrong,
                      showSolution && !verdict && (o.correct ? classes.optionSolution : classes.optionSolutionWrong),
                    )}
                    data-quiz-interactive
                  >
                    <input
                      type={q.multiple ? "checkbox" : "radio"}
                      name={name}
                      className={classes.native}
                      checked={isChosen}
                      disabled={readOnly}
                      onChange={() => onToggle(q, o.id)}
                    />
                    <span className={classes.letter}>{quizLetter(oi)}</span>
                    <span className={classes.optionText}>{o.text}</span>
                    {showSolution ? (
                      <Text size="xs" fw={700} c={o.correct ? "green.7" : "red.7"} className={classes.solutionLabel}>
                        {o.correct ? <IconCheck size={14} /> : <IconX size={14} />}
                        {o.correct ? t("correct") : t("wrong")}
                      </Text>
                    ) : (
                      <>
                        {verdict === "ok" && <IconCheck size={16} className={classes.markOk} />}
                        {verdict === "bad" && <IconX size={16} className={classes.markBad} />}
                      </>
                    )}
                  </label>
                );
              })}
            </div>
            {showSolution && q.explanation?.trim() && (
              <Text size="sm" className={classes.explanation}>
                {q.explanation}
              </Text>
            )}
          </div>
        );
      })}
    </div>
  );
}
