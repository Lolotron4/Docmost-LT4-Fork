// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Darstellung des ausführbaren Code-Blocks. Wer die Seite bearbeitet, ändert
 * den Code direkt im Dokument; Lesende bekommen (wenn erlaubt) eine eigene
 * Kopie, die nur in ihrem Browser gespeichert wird. Ausgeführt wird immer
 * lokal im Browser. Wird von der Web-Version und der LT4-Docs-App genutzt,
 * darum nur relative Importe.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Alert, Badge, Button, Group, Loader, Select, Text, Tooltip } from "@mantine/core";
import {
  IconAlertTriangle,
  IconBulb,
  IconCheck,
  IconChecklist,
  IconCode,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconMaximize,
  IconMinimize,
  IconPlayerPlay,
  IconPlayerStop,
  IconRotate,
  IconSettings,
  IconLock,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  CODE_RUN_LANGUAGE_LABEL,
  CODE_RUN_STARTER,
  codeRunFirstDiffLine,
  codeRunOutputMatches,
  codeTaskHasTests,
  normalizeCodeRunLanguage,
  normalizeCodeRunSettings,
  normalizeCodeRunTask,
  splitCodeRunInput,
  stopFieldDragStart,
  type CodeRunAttributes,
  type CodeRunLanguage,
  type CodeTest,
} from "@docmost/editor-ext";
import CodeEditor from "./code-editor";
import BlocksEditor from "./blocks/blocks-editor";
import StageView from "./blocks/stage-view";
import HtmlPreview from "./html-preview";
import { CODE_RUN_LANGUAGE_OPTIONS } from "./code-run-languages";
import CodeRunEditModal from "./code-run-edit-modal";
import { isPythonReady, onPythonReady, preloadPython } from "./code-runner";
import {
  answerInput,
  clearSession,
  getSession,
  htmlPreviewEvent,
  isBusy,
  sessionStdout,
  startRun,
  stopRun,
  useRunSession,
} from "./code-run-session";
import { errorHint } from "./code-run-hints";
import { CodeTestsAborted, runCodeTests, type CodeTestRun } from "./code-tests";
import CodeTestResults from "./code-test-results";
import {
  loadSecret,
  NO_SUBMISSION,
  type CodeTaskServerApi,
  type UseCodeSubmission,
} from "./code-task-types";
import classes from "./code-run.module.css";

const clsx = (...c: unknown[]) => c.filter(Boolean).join(" ");

/** Einstellungsdialog überlebt das Neuaufbauen der Ansicht */
const openDialogs = new Set<string>();

type Draft = { code: string; base: string };
const draftKey = (id: string) => `lt4-code-run:${id}`;

function readDraft(id: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(id));
    if (!raw) return null;
    const d = JSON.parse(raw);
    return typeof d?.code === "string" ? { code: d.code, base: String(d.base ?? "") } : null;
  } catch {
    return null;
  }
}

function writeDraft(id: string, d: Draft | null) {
  try {
    if (d) localStorage.setItem(draftKey(id), JSON.stringify(d));
    else localStorage.removeItem(draftKey(id));
  } catch {
    /* Speicher voll oder gesperrt: dann eben nicht */
  }
}

/* ------------------------------------------- Testläufe je Block (überleben Neuaufbau) */

type TestState = {
  running: boolean;
  progress: { done: number; total: number } | null;
  results: CodeTestRun[] | null;
  /** Versteckte Tests mit Inhalt (nur Lehrkraft) */
  hiddenTests: CodeTest[] | null;
  error: "load" | "hidden" | null;
};
const EMPTY_TESTS: TestState = { running: false, progress: null, results: null, hiddenTests: null, error: null };
const testStates = new Map<string, TestState>();
const testStops = new Map<string, () => void>();
const testListeners = new Map<string, Set<() => void>>();
function setTests(id: string, patch: Partial<TestState>) {
  testStates.set(id, { ...(testStates.get(id) ?? EMPTY_TESTS), ...patch });
  testListeners.get(id)?.forEach((l) => l());
}
function useTests(id: string): TestState {
  return useSyncExternalStore(
    (cb) => {
      let set = testListeners.get(id);
      if (!set) testListeners.set(id, (set = new Set()));
      set.add(cb);
      return () => {
        set!.delete(cb);
      };
    },
    () => testStates.get(id) ?? EMPTY_TESTS,
  );
}
const noSubmission: UseCodeSubmission = () => NO_SUBMISSION;

export type CodeRunBlockProps = NodeViewProps & {
  /** Darf den Code im Dokument ändern (Bearbeitungsmodus) */
  canEdit: boolean;
  /** Nur Web: versteckte Tests verschlüsseln/lesen, Gruppen laden */
  server?: CodeTaskServerApi | null;
  /** Nur Web: Abgabe (Hook, muss für die Lebensdauer des Blocks gleich bleiben) */
  useSubmission?: UseCodeSubmission;
};

export default function CodeRunBlock(props: CodeRunBlockProps) {
  const { node, updateAttributes, selected, editor, canEdit, deleteNode, server } = props;
  const useSubmission = props.useSubmission ?? noSubmission;
  const { t } = useTranslation();
  const attrs = node.attrs as CodeRunAttributes;
  const codeId = attrs.codeId || "";
  const language = normalizeCodeRunLanguage(attrs.language);
  const settings = normalizeCodeRunSettings(attrs.settings);
  const task = normalizeCodeRunTask(attrs.task);
  const docCode = String(attrs.code ?? "");
  const session = useRunSession(codeId);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [editOpen, setEditOpenState] = useState(() => openDialogs.has(codeId));
  const setEditOpen = (v: boolean) => {
    if (v) openDialogs.add(codeId);
    else openDialogs.delete(codeId);
    setEditOpenState(v);
  };
  const [showCode, setShowCode] = useState(!settings.hideCode);
  const [showExpected, setShowExpected] = useState(false);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);
  const [pyReady, setPyReady] = useState(isPythonReady());
  useEffect(() => onPythonReady(() => setPyReady(true)), []);

  /* ------------------------------------------------ Code: Dokument oder Kopie */

  // Bearbeitende: lokaler Stand, gebündelt ins Dokument geschrieben
  const [localCode, setLocalCode] = useState(docCode);
  const focused = useRef(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef(docCode);
  useEffect(() => {
    if (!focused.current && docCode !== lastSent.current) {
      setLocalCode(docCode);
      lastSent.current = docCode;
    }
  }, [docCode]);
  useEffect(
    () => () => {
      if (pending.current) {
        clearTimeout(pending.current);
        pending.current = null;
        if (lastSent.current !== localCodeRef.current) updateAttributes({ code: localCodeRef.current });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const localCodeRef = useRef(localCode);
  localCodeRef.current = localCode;

  const flushDoc = (v: string) => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    if (v !== lastSent.current) {
      lastSent.current = v;
      updateAttributes({ code: v });
    }
  };
  const changeDocCode = (v: string) => {
    setLocalCode(v);
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => flushDoc(v), 400);
  };

  // Lesende: eigene Kopie im Browser
  const [draft, setDraft] = useState<Draft | null>(() => (codeId ? readDraft(codeId) : null));
  useEffect(() => {
    // Hat die Lehrkraft den Code geändert und die Kopie war unverändert: Kopie verwerfen
    if (draft && draft.code === draft.base && draft.base !== docCode) {
      writeDraft(codeId, null);
      setDraft(null);
    }
  }, [docCode, draft, codeId]);
  const readerCanEdit = !canEdit && settings.readerEdit;
  const ownCopy = !canEdit && !!draft && draft.code !== docCode;

  const workingCode = canEdit ? localCode : draft?.code ?? docCode;
  const changeReaderCode = (v: string) => {
    const d = { code: v, base: draft?.base ?? docCode };
    setDraft(d);
    writeDraft(codeId, d);
  };

  /* ------------------------------------------------ Programmieraufgabe */

  const tests = useTests(codeId);
  const hasTests = codeTaskHasTests(task);
  const runTests = async (codeToTest: string, includeHidden: boolean): Promise<CodeTestRun[] | null> => {
    if (!codeId) return null;
    testStops.get(codeId)?.();
    let hiddenTests: CodeTest[] = [];
    let hiddenError = false;
    if (includeHidden && server && task.hidden.sealed) {
      try {
        hiddenTests = (await loadSecret(server, codeId, task.hidden.sealed)).tests;
      } catch {
        hiddenError = true;
      }
    }
    const total = task.tests.length + hiddenTests.length;
    setTests(codeId, {
      running: true,
      progress: { done: 0, total },
      results: [],
      hiddenTests: includeHidden && !hiddenError && task.hidden.sealed ? hiddenTests : null,
      error: hiddenError ? "hidden" : null,
    });
    const handle = runCodeTests({
      language,
      code: codeToTest,
      tests: task.tests,
      hiddenTests,
      timeLimitSec: task.testTimeLimitSec,
      onProgress: (done, all, results) => setTests(codeId, { progress: { done, total: all }, results }),
    });
    testStops.set(codeId, handle.stop);
    try {
      const results = await handle.promise;
      setTests(codeId, { running: false, results, progress: null });
      return results;
    } catch (e) {
      setTests(codeId, {
        running: false,
        progress: null,
        error: e instanceof CodeTestsAborted && e.reason === "load" ? "load" : hiddenError ? "hidden" : null,
      });
      return null;
    } finally {
      if (testStops.get(codeId) === handle.stop) testStops.delete(codeId);
    }
  };

  const submission = useSubmission({
    pageId: ((editor.storage as any)?.pageId as string | undefined) ?? null,
    codeId,
    title: attrs.title || "",
    language,
    task,
    canEdit,
    code: workingCode,
    setCode: (v) => {
      if (!canEdit) changeReaderCode(v);
    },
    runVisibleTests: () => runTests(workingCode, false),
  });
  const locked = !canEdit && submission.locked;
  const code = locked && submission.lockedCode !== null ? submission.lockedCode : workingCode;
  const resetOwnCopy = () => {
    writeDraft(codeId, null);
    setDraft(null);
    clearSession(codeId);
  };

  /* ------------------------------------------------------------ Ausführen */

  const runOpts = () => ({
    language,
    code,
    presetInputs: splitCodeRunInput(attrs.stdin),
    timeLimitSec: settings.timeLimitSec,
  });
  const run = () => {
    if (!codeId) return;
    if (canEdit) flushDoc(localCode);
    setHighlightLine(null);
    setShowExpected(false);
    startRun(codeId, runOpts());
  };
  const busy = isBusy(session);
  const sessionMatches = session.language === language;

  useEffect(() => {
    if (session.status === "error" && session.error?.line) setHighlightLine(session.error.line);
  }, [session.status, session.error, session.runNo]);

  // Nach dem Einfügen gleich ins Code-Feld
  const autoFocus = useMemo(() => {
    const storage = (editor.storage as any)?.codeRun;
    if (storage?.autoFocusId && storage.autoFocusId === codeId && canEdit) {
      storage.autoFocusId = null;
      return true;
    }
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------------------------------------ Sonstiges */

  useEffect(() => {
    const onFs = () => setFullscreen(document.fullscreenElement === wrapperRef.current);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  const toggleFullscreen = () => {
    const el = wrapperRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => undefined);
    else el.requestFullscreen?.().catch(() => undefined);
  };

  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      },
      () => undefined,
    );
  };

  const switchLanguage = (lang: CodeRunLanguage) => {
    if (lang === language) return;
    const next: Partial<CodeRunAttributes> = { language: lang };
    // Unveränderter Beispielcode: Beispiel der anderen Sprache nehmen.
    // Blöcke und Text lassen sich nicht ineinander umwandeln.
    const crossesBlocks = lang === "blocks" || language === "blocks";
    const changed = !!localCode.trim() && localCode !== CODE_RUN_STARTER[language];
    if (crossesBlocks && changed && !window.confirm(t("Text code and block programs cannot be converted into each other. Replace the program with the example of the new language?"))) {
      return;
    }
    if (!changed || crossesBlocks) {
      next.code = CODE_RUN_STARTER[lang];
      setLocalCode(next.code);
      lastSent.current = next.code;
    } else flushDoc(localCode);
    updateAttributes(next);
    clearSession(codeId);
  };

  const stdout = sessionStdout(session);
  const finished = sessionMatches && (session.status === "done" || session.status === "error");
  const hasTask = !hasTests && !!task.expectedOutput.trim();
  const correct = hasTask && finished && session.status === "done" && codeRunOutputMatches(stdout, task);
  const diffLine = hasTask && finished && !correct ? codeRunFirstDiffLine(stdout, task.expectedOutput) : null;

  const codeVisible = canEdit || showCode || submission.active;
  const editable = canEdit || (readerCanEdit && !locked) || (submission.active && !locked);
  const title = attrs.title || CODE_RUN_LANGUAGE_LABEL[language];

  const statusText = (() => {
    switch (session.status) {
      case "loading":
        if (language === "c" || language === "cpp")
          return session.loadPct !== null
            ? t("Loading the C/C++ compiler… {{pct}} % (only the first time, about 27 MB)", { pct: session.loadPct })
            : t("Loading the C/C++ compiler…");
        if (language === "rust")
          return session.loadPct !== null
            ? t("Loading Rust… {{pct}} % (only the first time, about 55 MB)", { pct: session.loadPct })
            : t("Loading Rust…");
        return t("Loading Python… (only the first time takes a few seconds)");
      case "compiling":
        return language === "rust" ? t("Preparing Rust…") : t("Compiling…");
      case "packages":
        return t("Loading packages: {{names}}", { names: session.packages });
      case "running":
        return language === "html" ? t("Loading the page…") : language === "rust" ? t("Running… (Rust is interpreted and therefore slower)") : t("Running…");
      case "input":
        return t("Waiting for input");
      case "done":
        if (language === "html") return t("Page loaded");
        return session.ms !== null ? t("Finished in {{s}} s", { s: (session.ms / 1000).toFixed(2).replace(".", ",") }) : t("Finished");
      case "error":
        return t("Finished with an error");
      case "stopped":
        return t("Stopped");
      case "timeout":
        return t("Stopped after {{n}} seconds (time limit). Is there an endless loop?", { n: settings.timeLimitSec });
      case "overflow":
        return t("Stopped: too much output");
      case "load":
        return t("Could not start");
      default:
        return "";
    }
  })();

  const hint = session.status === "error" && session.error ? errorHint(session.error.type, language, session.error.text) : null;

  const loadErrorText = (detail: string) =>
    language === "python"
      ? t("Python could not be loaded. Check the internet connection (extra packages such as numpy come from the internet).")
      : language === "c" || language === "cpp"
        ? t("The C/C++ compiler could not be loaded. Check the internet connection and try again.")
        : language === "rust"
          ? /rust-missing/.test(detail)
            ? t("Rust is not installed on this server (see the documentation “Code-Block”).")
            : t("Rust could not be loaded. Check the internet connection and try again.")
          : language === "blocks"
            ? t("The block program could not be started.")
            : t("The program could not be started.");

  // HTML: Vorschau gleich zeigen und beim Tippen auffrischen
  const htmlLive = language === "html";
  useEffect(() => {
    if (!htmlLive || !codeId) return;
    if (getSession(codeId).status === "idle" || getSession(codeId).language !== "html") startRun(codeId, runOpts());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [htmlLive, codeId]);
  const firstCode = useRef(true);
  useEffect(() => {
    if (!htmlLive || !codeId) return;
    if (firstCode.current) {
      firstCode.current = false;
      return;
    }
    const tm = setTimeout(() => startRun(codeId, runOpts()), 800);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const stagePart = session.parts.find((p) => p.kind === "stage") as { kind: "stage"; ops: [string, ...any[]][] } | undefined;
  const textParts = session.parts.filter((p) => p.kind !== "stage");

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={clsx(classes.wrapper, selected && canEdit && classes.selected)}
      data-drag-handle
      // Text in Feldern ziehen ist Textauswahl, nicht "Block verschieben"
      onDragStartCapture={stopFieldDragStart}
      contentEditable={false}
    >
      <Group justify="space-between" wrap="nowrap" className={classes.header} gap="xs">
        <Group gap={8} wrap="nowrap" style={{ minWidth: 0 }}>
          <IconCode size={20} className={classes.headerIcon} />
          <Text fw={600} truncate>
            {title}
          </Text>
          {attrs.title ? (
            <Badge variant="light" size="sm">
              {CODE_RUN_LANGUAGE_LABEL[language]}
            </Badge>
          ) : null}
          {locked && (
            <Badge variant="light" color="blue" size="sm" leftSection={<IconLock size={12} />}>
              {submission.lockedLabel ?? t("Submitted")}
            </Badge>
          )}
          {ownCopy && !locked && !submission.active && (
            <Tooltip label={t("You changed the code. Only you see your version (saved in this browser).")} multiline w={260} withinPortal>
              <Badge variant="light" color="orange" size="sm">
                {t("Your version")}
              </Badge>
            </Tooltip>
          )}
        </Group>
        <Group gap={4} wrap="nowrap">
          {submission.headerActions}
          {canEdit && (
            <Select
              size="xs"
              w={150}
              value={language}
              onChange={(v) => v && switchLanguage(v as CodeRunLanguage)}
              data={CODE_RUN_LANGUAGE_OPTIONS(t)}
              allowDeselect={false}
              comboboxProps={{ withinPortal: true }}
              aria-label={t("Language")}
              data-code-run-interactive
            />
          )}
          {!canEdit && settings.hideCode && (
            <Tooltip label={showCode ? t("Hide code") : t("Show code")} withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={() => setShowCode((v) => !v)} aria-label={showCode ? t("Hide code") : t("Show code")}>
                {showCode ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
          {ownCopy && !locked && (
            <Tooltip label={t("Reset to the original code")} withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={resetOwnCopy} aria-label={t("Reset to the original code")}>
                <IconRotate size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={copied ? t("Copied") : t("Copy code")} withinPortal>
            <ActionIcon variant="subtle" color={copied ? "teal" : "gray"} onClick={copy} aria-label={t("Copy code")}>
              {copied ? <IconCheck size={18} /> : <IconCopy size={18} />}
            </ActionIcon>
          </Tooltip>
          <Tooltip label={fullscreen ? t("Exit full screen") : t("Full screen")} withinPortal>
            <ActionIcon variant="subtle" color="gray" onClick={toggleFullscreen} aria-label={t("Full screen")}>
              {fullscreen ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </ActionIcon>
          </Tooltip>
          {canEdit && (
            <Tooltip label={t("Settings")} withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={() => setEditOpen(true)} aria-label={t("Settings")}>
                <IconSettings size={18} />
              </ActionIcon>
            </Tooltip>
          )}
          {canEdit && deleteNode && (
            <Tooltip label={t("Delete")} withinPortal>
              <ActionIcon variant="subtle" color="red" onClick={() => deleteNode()} aria-label={t("Delete")}>
                <IconTrash size={18} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>

      {task.instruction.trim() ? <div className={classes.instruction}>{task.instruction}</div> : null}

      {codeVisible && language === "blocks" && (
        <BlocksEditor
          value={code}
          readOnly={!editable}
          height={fullscreen ? "calc(100vh - 260px)" : 440}
          onChange={(v) => {
            if (canEdit) changeDocCode(v);
            else if (editable) changeReaderCode(v);
          }}
          onFocusChange={(f) => {
            focused.current = f;
            if (!f && canEdit) flushDoc(localCodeRef.current);
          }}
          ariaLabel={t("Block program")}
        />
      )}
      {codeVisible && language !== "blocks" && (
        <CodeEditor
          value={code}
          language={language}
          readOnly={!editable}
          lineNumbers={settings.lineNumbers}
          errorLine={highlightLine}
          onChange={(v) => {
            setHighlightLine(null);
            if (canEdit) changeDocCode(v);
            else if (editable) changeReaderCode(v);
          }}
          onFocusChange={(f) => {
            focused.current = f;
            if (!f && canEdit) flushDoc(localCodeRef.current);
          }}
          onRun={run}
          autoFocus={autoFocus}
          ariaLabel={t("Code")}
        />
      )}

      <Group gap="xs" mt="xs" wrap="wrap">
        {busy ? (
          <Button size="xs" color="red" leftSection={<IconPlayerStop size={16} />} onClick={() => stopRun(codeId)}>
            {t("Stop")}
          </Button>
        ) : (
          <Tooltip label={t("Run (Ctrl+Enter)")} withinPortal>
            <Button
              size="xs"
              color="green"
              leftSection={<IconPlayerPlay size={16} />}
              onClick={run}
              onPointerEnter={() => language === "python" && preloadPython()}
              disabled={!codeId}
            >
              {t("Run")}
            </Button>
          </Tooltip>
        )}
        {hasTests && (canEdit || task.tests.length > 0) && (
          tests.running ? (
            <Button size="xs" color="red" variant="light" leftSection={<IconPlayerStop size={16} />} onClick={() => testStops.get(codeId)?.()}>
              {t("Stop tests")}
            </Button>
          ) : (
            <Tooltip
              label={
                canEdit && task.hidden.count
                  ? t("Runs all tests, including the hidden ones")
                  : t("Checks your program with the tests of the task")
              }
              withinPortal
            >
              <Button
                size="xs"
                variant="light"
                leftSection={<IconChecklist size={16} />}
                onClick={() => {
                  if (canEdit) flushDoc(localCode);
                  runTests(code, canEdit);
                }}
                onPointerEnter={() => language === "python" && preloadPython()}
                disabled={!codeId || busy}
              >
                {t("Run tests")}
              </Button>
            </Tooltip>
          )
        )}
        {(busy || tests.running) && <Loader size="xs" />}
        <Text size="xs" c="dimmed">
          {statusText ||
            (language === "python" && !pyReady
              ? t("Python runs in your browser. The first start loads it once (about 13 MB).")
              : (language === "c" || language === "cpp") && editable && !submission.active
                ? t("Runs in your browser. The first start loads the compiler once (about 27 MB).")
              : language === "rust" && editable && !submission.active
                ? t("Rust (experimental) runs in your browser. The first start loads about 55 MB; programs run slower than usual.")
              : language === "blocks" && editable && !submission.active
                ? t("Drag blocks from the categories on the left and start with “Run”.")
              : submission.active
                ? locked
                  ? t("Runs in your browser.")
                  : t("Change the code and check it with “Run tests”. It is saved automatically.")
              : editable
                ? readerCanEdit
                  ? t("You can change the code and try it out. Your changes stay in this browser.")
                  : t("Runs in your browser.")
                : t("Runs in your browser."))}
        </Text>
        {sessionMatches && session.status !== "idle" && !busy && (
          <Button size="compact-xs" variant="subtle" color="gray" leftSection={<IconX size={14} />} onClick={() => clearSession(codeId)}>
            {t("Clear output")}
          </Button>
        )}
      </Group>

      {sessionMatches && language === "html" && session.preview && (
        <HtmlPreview
          code={session.preview.code}
          stdin={session.preview.stdin}
          nonce={session.preview.nonce}
          height={fullscreen ? 520 : 340}
          onEvent={(e, startedAt) => htmlPreviewEvent(codeId, e, startedAt)}
        />
      )}
      {sessionMatches && stagePart && <StageView ops={stagePart.ops} />}

      {sessionMatches && session.status !== "idle" && (language !== "html" || textParts.length > 0 || session.status === "error") && (
        <div className={classes.console} data-code-run-interactive>
          <div className={classes.consoleHead}>
            <span>{language === "html" ? t("Console") : t("Output")}</span>
          </div>
          <div className={classes.consoleBody} aria-live="polite">
            {textParts.length === 0 && session.status !== "input" && !session.error && (
              <span className={classes.placeholder}>
                {busy ? t("Waiting for output…") : session.status === "done" ? t("(no output)") : ""}
              </span>
            )}
            {textParts.map((p, i) =>
              p.kind === "image" ? (
                <img key={i} src={p.src} alt={t("Diagram")} className={classes.image} />
              ) : (
                <span key={i} className={p.stream === "stderr" ? classes.stderr : undefined}>
                  {p.text}
                </span>
              ),
            )}
            {session.status === "input" && (
              <InlineInput
                onSubmit={(v) => answerInput(codeId, v, runOpts())}
                placeholder={t("Type and press Enter")}
                onStop={() => clearSession(codeId)}
              />
            )}
            {session.status === "error" && session.error && session.error.text && <span className={classes.stderr}>{session.error.text}</span>}
            {session.status === "load" && (
              <span className={classes.stderr}>
                {loadErrorText(session.loadError)}
                {session.loadError && !/rust-missing/.test(session.loadError) ? `\n${session.loadError}` : ""}
              </span>
            )}
          </div>
        </div>
      )}

      {hint && (
        <Alert className={classes.hint} color="yellow" variant="light" icon={<IconBulb size={18} />} p="xs">
          <Text size="sm">
            {session.error?.line ? (
              <Text span fw={600} size="sm">
                {t("Line {{n}}", { n: session.error.line })}:{" "}
              </Text>
            ) : null}
            {t(hint)}
          </Text>
        </Alert>
      )}

      {hasTask && finished && (
        <Alert
          className={classes.check}
          color={correct ? "green" : "red"}
          variant="light"
          icon={correct ? <IconCheck size={18} /> : <IconAlertTriangle size={18} />}
          p="xs"
        >
          <Group justify="space-between" gap="xs">
            <Text size="sm" fw={500}>
              {correct
                ? t("Correct! The output matches.")
                : session.status === "error"
                  ? t("Not yet: the program stopped with an error.")
                  : diffLine
                    ? t("Not yet: the output differs from line {{n}} on.", { n: diffLine })
                    : t("Not yet: the output does not match.")}
            </Text>
            {!correct && (canEdit || task.compare !== "contains") && (
              <Button size="compact-xs" variant="subtle" onClick={() => setShowExpected((v) => !v)}>
                {showExpected ? t("Hide expected output") : t("Show expected output")}
              </Button>
            )}
          </Group>
          {showExpected && !correct && <div className={classes.expected}>{task.expectedOutput}</div>}
        </Alert>
      )}

      {hasTests && (tests.results !== null || tests.error) && !submission.checkedResults && (
        <>
          {tests.error === "hidden" && (
            <Alert color="yellow" variant="light" p="xs" mt="xs">
              <Text size="sm">{t("The hidden tests could not be loaded (is the page saved?). Only the visible tests ran.")}</Text>
            </Alert>
          )}
          {tests.error === "load" && (
            <Alert color="red" variant="light" p="xs" mt="xs">
              <Text size="sm">{loadErrorText("")}</Text>
            </Alert>
          )}
          {tests.results !== null && (
            <CodeTestResults
              tests={task.tests}
              hiddenTests={tests.hiddenTests}
              hiddenCount={task.hidden.count}
              results={tests.results}
              progress={tests.progress}
              showDetails={canEdit || task.showDetails}
              withPoints={task.submit}
            />
          )}
        </>
      )}
      {submission.checkedResults && (
        <CodeTestResults
          title={t("Result of the check")}
          tests={task.tests}
          hiddenCount={task.hidden.count}
          results={submission.checkedResults}
          showDetails={task.showDetails}
          withPoints={task.submit}
        />
      )}
      {hasTests && !canEdit && tests.results === null && !submission.checkedResults && (
        <Text size="xs" c="dimmed" mt={6}>
          {task.tests.length
            ? t("This task has {{count}} tests. Click “Run tests” to check your program.", { count: task.tests.length + task.hidden.count })
            : t("This task has {{count}} hidden tests. They run when your teacher checks the submission.", { count: task.hidden.count })}
        </Text>
      )}
      {submission.footer}

      {canEdit && editOpen && (
        <CodeRunEditModal
          opened
          attrs={{ ...attrs, code: localCode }}
          lastOutput={sessionMatches && session.status === "done" ? stdout : null}
          server={server ?? null}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            if (next.language && next.language !== language) clearSession(codeId);
            setTests(codeId, EMPTY_TESTS);
            updateAttributes(next);
            setEditOpen(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function InlineInput({ onSubmit, placeholder, onStop }: { onSubmit: (v: string) => void; placeholder: string; onStop: () => void }) {
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <span className={classes.inlineInput}>
      <input
        ref={ref}
        value={v}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onSubmit(v);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onStop();
          }
        }}
        size={Math.max(12, v.length + 2)}
      />
      <span className={classes.cursorBlink} />
    </span>
  );
}
