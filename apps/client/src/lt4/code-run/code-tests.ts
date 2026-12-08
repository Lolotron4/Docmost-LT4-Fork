// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Programmieraufgaben: Tests nacheinander im Worker laufen lassen. Ein Test
 * ist bestanden, wenn das Programm mit den Eingaben ohne Fehler durchläuft,
 * die Ausgabe passt (falls angegeben) und der Prüfcode keinen Fehler wirft.
 * Läuft im Browser – bei Lernenden nur die sichtbaren Tests, beim Prüfen durch
 * die Lehrkraft alle. Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import {
  cleanPythonTraceback,
  codeRunFirstDiffLine,
  codeRunOutputMatches,
  splitCodeRunInput,
  type CodeRunLanguage,
  type CodeTest,
  type CodeTestResult,
} from "@docmost/editor-ext";
import { runCode, type RunEvent } from "./code-runner";

/** Ergebnis mit allem, was die Anzeige braucht (wird gekürzt gespeichert). */
export type CodeTestRun = CodeTestResult & {
  reason?: "ok" | "output" | "error" | "check" | "input" | "timeout" | "overflow" | "load";
  /** Erste abweichende Zeile der Ausgabe */
  diffLine?: number | null;
  /** Zeile des Fehlers (im Programm bzw. im Prüfcode) */
  line?: number | null;
  ms?: number;
};

/** Feste Zahl, damit Zufallszahlen bei jedem Prüfen gleich sind. */
const TEST_SEED = 20261208;
const MAX_KEEP_OUTPUT = 4000;

export class CodeTestsAborted extends Error {
  constructor(public readonly reason: "stopped" | "load", message = "") {
    super(message || reason);
  }
}

function runOne(
  language: CodeRunLanguage,
  code: string,
  test: CodeTest,
  timeLimitSec: number,
  onStop: (stop: () => void) => void,
): Promise<{ stdout: string; done: Extract<RunEvent, { type: "done" }> }> {
  return new Promise((resolve) => {
    let stdout = "";
    const handle = runCode(
      {
        language,
        code,
        stdin: splitCodeRunInput(test.stdin),
        seed: TEST_SEED,
        timeLimitSec,
        check: test.check,
        // C/C++/Rust: Programme, die bis zum Dateiende lesen, sollen enden
        eofAtEnd: language === "c" || language === "cpp" || language === "rust",
      },
      (e) => {
        if (e.type === "out" && e.stream === "stdout") stdout += e.text;
        if (e.type === "done") resolve({ stdout, done: e });
      },
    );
    onStop(handle.stop);
  });
}

function evaluate(test: CodeTest, hidden: boolean, language: CodeRunLanguage, stdout: string, done: Extract<RunEvent, { type: "done" }>): CodeTestRun {
  const base: CodeTestRun = {
    id: test.id,
    passed: false,
    ...(hidden ? { hidden: true } : {}),
    output: stdout.slice(0, MAX_KEEP_OUTPUT),
    ms: done.ms,
  };
  if (done.ok) {
    if (test.expectedOutput.trim() && !codeRunOutputMatches(stdout, test)) {
      return { ...base, reason: "output", diffLine: codeRunFirstDiffLine(stdout, test.expectedOutput) };
    }
    return { ...base, passed: true, reason: "ok" };
  }
  switch (done.kind) {
    case "error": {
      const info =
        language === "python"
          ? cleanPythonTraceback(done.error ?? "", done.inTest ? "test.py" : "main.py")
          : { text: done.error ?? "", type: done.errorType ?? "Error", line: done.line ?? null };
      // Bei Python reicht für die Anzeige die letzte Zeile plus ggf. die Prüfzeile
      const lines = info.text.split("\n").filter((l) => l.trim());
      const message = done.inTest
        ? lines.filter((l, i) => i === lines.length - 1 || /^ {4}\S/.test(l)).join("\n").trim()
        : info.text;
      const failedCheck = done.inTest && /AssertionError/.test(done.errorType ?? info.type);
      return { ...base, reason: failedCheck ? "check" : "error", message: message.slice(0, 2000), line: info.line };
    }
    case "input":
      return { ...base, reason: "input" };
    case "timeout":
      return { ...base, reason: "timeout" };
    case "overflow":
      return { ...base, reason: "overflow" };
    default:
      return { ...base, reason: "load", message: done.error ?? "" };
  }
}

export type RunTestsOptions = {
  language: CodeRunLanguage;
  code: string;
  tests: CodeTest[];
  /** Versteckte Tests (nur beim Prüfen durch die Lehrkraft) */
  hiddenTests?: CodeTest[];
  timeLimitSec: number;
  onProgress?: (done: number, total: number, results: CodeTestRun[]) => void;
};

export type TestsHandle = { promise: Promise<CodeTestRun[]>; stop: () => void };

/** Alle Tests nacheinander. stop() bricht ab (Promise wirft CodeTestsAborted). */
export function runCodeTests(opts: RunTestsOptions): TestsHandle {
  let stopped = false;
  let stopCurrent: (() => void) | null = null;
  const all = [
    ...opts.tests.map((t) => ({ test: t, hidden: false })),
    ...(opts.hiddenTests ?? []).map((t) => ({ test: t, hidden: true })),
  ];
  const promise = (async () => {
    const results: CodeTestRun[] = [];
    for (const { test, hidden } of all) {
      if (stopped) throw new CodeTestsAborted("stopped");
      const { stdout, done } = await runOne(opts.language, opts.code, test, opts.timeLimitSec, (s) => {
        stopCurrent = s;
      });
      stopCurrent = null;
      if (done.kind === "stopped") throw new CodeTestsAborted("stopped");
      if (done.kind === "load" || done.kind === "packages") throw new CodeTestsAborted("load", done.error ?? "");
      results.push(evaluate(test, hidden, opts.language, stdout, done));
      opts.onProgress?.(results.length, all.length, results.slice());
    }
    return results;
  })();
  return {
    promise,
    stop: () => {
      stopped = true;
      stopCurrent?.();
    },
  };
}

/** Für die Speicherung: nur was der Server braucht, Ausgaben gekürzt. */
export function compactResults(results: CodeTestRun[]): CodeTestResult[] {
  return results.map((r) => ({
    id: r.id,
    passed: r.passed,
    ...(r.hidden ? { hidden: true } : {}),
    ...(r.reason ? { reason: r.reason } : {}),
    ...(r.message ? { message: r.message } : {}),
    ...(r.output ? { output: r.output.slice(0, 2000) } : {}),
  }));
}
