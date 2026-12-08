// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Liste der Testergebnisse einer Programmieraufgabe: bestanden/nicht
 * bestanden, auf Klick Eingaben, erwartete und eigene Ausgabe und die
 * Fehlermeldung. Bei versteckten Tests sehen Lernende nur das Ergebnis.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import { useState } from "react";
import { Badge, Group, Progress, Text, UnstyledButton } from "@mantine/core";
import { IconCheck, IconChevronDown, IconChevronRight, IconEyeOff, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { formatCodePoints, type CodeTest } from "@docmost/editor-ext";
import type { CodeTestRun } from "./code-tests";
import classes from "./code-run.module.css";

type Props = {
  tests: CodeTest[];
  /** Versteckte Tests mit Inhalt (nur Lehrkraft); sonst nur Anzahl */
  hiddenTests?: CodeTest[] | null;
  hiddenCount?: number;
  results: CodeTestRun[] | null;
  progress?: { done: number; total: number } | null;
  /** Erwartete Ausgabe bei sichtbaren Tests zeigen */
  showDetails: boolean;
  /** Punkte anzeigen */
  withPoints?: boolean;
  title?: string;
};

export function testLabel(t: (k: string, o?: any) => string, test: CodeTest | undefined, index: number, hidden: boolean) {
  if (test?.name?.trim()) return test.name.trim();
  return hidden ? t("Hidden test {{n}}", { n: index + 1 }) : t("Test {{n}}", { n: index + 1 });
}

export function reasonText(t: (k: string, o?: any) => string, r: CodeTestRun): string {
  switch (r.reason) {
    case "ok":
      return t("Passed");
    case "output":
      return r.diffLine ? t("The output differs from line {{n}} on.", { n: r.diffLine }) : t("The output does not match.");
    case "error":
      return t("The program stopped with an error.");
    case "check":
      return t("The check failed.");
    case "input":
      return t("The program waits for more input than the test provides.");
    case "timeout":
      return t("Time limit exceeded. Is there an endless loop?");
    case "overflow":
      return t("Too much output.");
    case "load":
      return t("Could not start");
    default:
      return r.passed ? t("Passed") : t("Not passed");
  }
}

export default function CodeTestResults({ tests, hiddenTests, hiddenCount = 0, results, progress, showDetails, withPoints, title }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const hiddenList = hiddenTests ?? [];
  const nHidden = hiddenTests ? hiddenTests.length : hiddenCount;
  const rows: { key: string; test?: CodeTest; index: number; hidden: boolean; result?: CodeTestRun }[] = [
    ...tests.map((test, index) => ({
      key: `v:${test.id}`,
      test,
      index,
      hidden: false,
      result: results?.find((r) => r.id === test.id && !r.hidden),
    })),
  ];
  // Versteckte Tests: mit Inhalt (Lehrkraft) oder nur aus den Ergebnissen (Lernende)
  if (hiddenTests) {
    hiddenList.forEach((test, index) =>
      rows.push({ key: `h:${test.id}`, test, index, hidden: true, result: results?.find((r) => r.id === test.id && r.hidden) }),
    );
  } else {
    const hiddenResults = (results ?? []).filter((r) => r.hidden);
    hiddenResults.forEach((r, index) => rows.push({ key: `h:${r.id}`, index, hidden: true, result: r }));
  }
  const counted = rows.filter((r) => r.result);
  const passed = counted.filter((r) => r.result?.passed).length;
  const points = rows.reduce((s, r) => s + (r.result?.passed ? r.test?.points ?? 0 : 0), 0);
  const maxPoints = rows.reduce((s, r) => s + (r.test?.points ?? 0), 0);
  const notRunHidden = !hiddenTests && nHidden > 0 && !(results ?? []).some((r) => r.hidden);

  return (
    <div className={classes.tests} data-code-run-interactive>
      <Group justify="space-between" gap="xs" className={classes.testsHead}>
        <Text size="sm" fw={600}>
          {title ?? t("Tests")}
        </Text>
        {progress && progress.done < progress.total ? (
          <Text size="xs" c="dimmed">
            {t("Test {{n}} of {{total}} running…", { n: progress.done + 1, total: progress.total })}
          </Text>
        ) : counted.length ? (
          <Group gap={6}>
            <Badge color={passed === counted.length ? "green" : "red"} variant="light">
              {t("{{passed}} of {{total}} passed", { passed, total: counted.length })}
            </Badge>
            {withPoints && maxPoints > 0 && !rows.some((r) => r.hidden && !r.test) && (
              <Badge color="gray" variant="light">
                {t("{{points}} of {{max}} points", { points: formatCodePoints(points), max: formatCodePoints(maxPoints) })}
              </Badge>
            )}
          </Group>
        ) : null}
      </Group>
      {progress && progress.total > 0 && progress.done < progress.total && (
        <Progress value={(progress.done / progress.total) * 100} size="xs" mb={6} animated />
      )}
      <div className={classes.testList}>
        {rows.map((row) => {
          const r = row.result;
          const isOpen = open === row.key;
          const canOpen = !!r && !r.passed && (!row.hidden || !!row.test);
          return (
            <div key={row.key} className={classes.testRow}>
              <UnstyledButton
                className={classes.testRowHead}
                onClick={() => canOpen && setOpen(isOpen ? null : row.key)}
                style={{ cursor: canOpen ? "pointer" : "default" }}
              >
                <span className={r ? (r.passed ? classes.testOk : classes.testFail) : classes.testPending}>
                  {r ? r.passed ? <IconCheck size={16} /> : <IconX size={16} /> : <span className={classes.testDot} />}
                </span>
                <Text size="sm" style={{ flex: 1, minWidth: 0 }} truncate>
                  {testLabel(t, row.test, row.index, row.hidden)}
                </Text>
                {row.hidden && <IconEyeOff size={14} className={classes.testHiddenIcon} aria-label={t("Hidden")} />}
                {r && !r.passed && (
                  <Text size="xs" c="dimmed" truncate maw={280}>
                    {reasonText(t, r)}
                  </Text>
                )}
                {withPoints && row.test && (
                  <Text size="xs" c="dimmed" miw={50} ta="right">
                    {t("{{n}} P.", { n: formatCodePoints(row.test.points) })}
                  </Text>
                )}
                {canOpen && (isOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />)}
              </UnstyledButton>
              {isOpen && canOpen && r && <TestDetails test={row.test} result={r} showExpected={showDetails || row.hidden} />}
            </div>
          );
        })}
        {notRunHidden && (
          <div className={classes.testRow}>
            <div className={classes.testRowHead}>
              <span className={classes.testPending}>
                <IconEyeOff size={14} />
              </span>
              <Text size="sm" c="dimmed">
                {t("+ {{count}} hidden tests (checked when your teacher reviews the submission)", { count: nHidden })}
              </Text>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TestDetails({ test, result, showExpected }: { test?: CodeTest; result: CodeTestRun; showExpected: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={classes.testDetails}>
      <Text size="xs" fw={500} mb={4}>
        {reasonText(t, result)}
      </Text>
      {test?.stdin ? (
        <>
          <Text size="xs" c="dimmed">
            {t("Inputs")}
          </Text>
          <pre className={classes.testPre}>{test.stdin}</pre>
        </>
      ) : null}
      {showExpected && test?.expectedOutput ? (
        <>
          <Text size="xs" c="dimmed">
            {t("Expected output")}
          </Text>
          <pre className={classes.testPre}>{test.expectedOutput}</pre>
        </>
      ) : null}
      {result.reason === "output" || (result.output && result.reason !== "ok") ? (
        <>
          <Text size="xs" c="dimmed">
            {t("Output of the program")}
          </Text>
          <pre className={classes.testPre}>{result.output || t("(no output)")}</pre>
        </>
      ) : null}
      {showExpected && test?.check && result.reason === "check" ? (
        <>
          <Text size="xs" c="dimmed">
            {t("Check code")}
          </Text>
          <pre className={classes.testPre}>{test.check}</pre>
        </>
      ) : null}
      {result.message ? (
        <>
          <Text size="xs" c="dimmed">
            {t("Test message")}
          </Text>
          <pre className={`${classes.testPre} ${classes.testPreError}`}>{result.message}</pre>
        </>
      ) : null}
    </div>
  );
}
