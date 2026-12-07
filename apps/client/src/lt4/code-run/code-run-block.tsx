// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Darstellung des ausführbaren Code-Blocks. Wer die Seite bearbeitet, ändert
 * den Code direkt im Dokument; Lesende bekommen (wenn erlaubt) eine eigene
 * Kopie, die nur in ihrem Browser gespeichert wird. Ausgeführt wird immer
 * lokal im Browser. Wird von der Web-Version und der LT4-Docs-App genutzt,
 * darum nur relative Importe.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { ActionIcon, Alert, Badge, Button, Group, Loader, SegmentedControl, Text, Tooltip } from "@mantine/core";
import {
  IconAlertTriangle,
  IconBulb,
  IconCheck,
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
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  CODE_RUN_LANGUAGE_LABEL,
  CODE_RUN_STARTER,
  codeRunFirstDiffLine,
  codeRunOutputMatches,
  normalizeCodeRunLanguage,
  normalizeCodeRunSettings,
  normalizeCodeRunTask,
  splitCodeRunInput,
  type CodeRunAttributes,
  type CodeRunLanguage,
} from "@docmost/editor-ext";
import CodeEditor from "./code-editor";
import CodeRunEditModal from "./code-run-edit-modal";
import { isPythonReady, onPythonReady, preloadPython } from "./code-runner";
import {
  answerInput,
  clearSession,
  isBusy,
  sessionStdout,
  startRun,
  stopRun,
  useRunSession,
} from "./code-run-session";
import { errorHint } from "./code-run-hints";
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

export type CodeRunBlockProps = NodeViewProps & {
  /** Darf den Code im Dokument ändern (Bearbeitungsmodus) */
  canEdit: boolean;
};

export default function CodeRunBlock(props: CodeRunBlockProps) {
  const { node, updateAttributes, selected, editor, canEdit, deleteNode } = props;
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

  const code = canEdit ? localCode : draft?.code ?? docCode;
  const changeReaderCode = (v: string) => {
    const d = { code: v, base: draft?.base ?? docCode };
    setDraft(d);
    writeDraft(codeId, d);
  };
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
    // Unveränderter Beispielcode: Beispiel der anderen Sprache nehmen
    if (!localCode.trim() || localCode === CODE_RUN_STARTER[language]) {
      next.code = CODE_RUN_STARTER[lang];
      setLocalCode(next.code);
      lastSent.current = next.code;
    } else flushDoc(localCode);
    updateAttributes(next);
    clearSession(codeId);
  };

  const stdout = sessionStdout(session);
  const finished = sessionMatches && (session.status === "done" || session.status === "error");
  const hasTask = !!task.expectedOutput.trim();
  const correct = hasTask && finished && session.status === "done" && codeRunOutputMatches(stdout, task);
  const diffLine = hasTask && finished && !correct ? codeRunFirstDiffLine(stdout, task.expectedOutput) : null;

  const codeVisible = canEdit || showCode;
  const editable = canEdit || readerCanEdit;
  const title = attrs.title || CODE_RUN_LANGUAGE_LABEL[language];

  const statusText = (() => {
    switch (session.status) {
      case "loading":
        return t("Loading Python… (only the first time takes a few seconds)");
      case "packages":
        return t("Loading packages: {{names}}", { names: session.packages });
      case "running":
        return t("Running…");
      case "input":
        return t("Waiting for input");
      case "done":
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

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      className={clsx(classes.wrapper, selected && canEdit && classes.selected)}
      data-drag-handle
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
          {ownCopy && (
            <Tooltip label={t("You changed the code. Only you see your version (saved in this browser).")} multiline w={260} withinPortal>
              <Badge variant="light" color="orange" size="sm">
                {t("Your version")}
              </Badge>
            </Tooltip>
          )}
        </Group>
        <Group gap={4} wrap="nowrap">
          {canEdit && (
            <SegmentedControl
              size="xs"
              value={language}
              onChange={(v) => switchLanguage(v as CodeRunLanguage)}
              data={[
                { value: "python", label: "Python" },
                { value: "javascript", label: "JavaScript" },
              ]}
            />
          )}
          {!canEdit && settings.hideCode && (
            <Tooltip label={showCode ? t("Hide code") : t("Show code")} withinPortal>
              <ActionIcon variant="subtle" color="gray" onClick={() => setShowCode((v) => !v)} aria-label={showCode ? t("Hide code") : t("Show code")}>
                {showCode ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
          {ownCopy && (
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

      {codeVisible && (
        <CodeEditor
          value={code}
          language={language}
          readOnly={!editable}
          lineNumbers={settings.lineNumbers}
          errorLine={highlightLine}
          onChange={(v) => {
            setHighlightLine(null);
            if (canEdit) changeDocCode(v);
            else if (readerCanEdit) changeReaderCode(v);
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
        {busy && <Loader size="xs" />}
        <Text size="xs" c="dimmed">
          {statusText ||
            (language === "python" && !pyReady
              ? t("Python runs in your browser. The first start loads it once (about 13 MB).")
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

      {sessionMatches && session.status !== "idle" && (
        <div className={classes.console} data-code-run-interactive>
          <div className={classes.consoleHead}>
            <span>{t("Output")}</span>
          </div>
          <div className={classes.consoleBody} aria-live="polite">
            {session.parts.length === 0 && session.status !== "input" && !session.error && (
              <span className={classes.placeholder}>
                {busy ? t("Waiting for output…") : session.status === "done" ? t("(no output)") : ""}
              </span>
            )}
            {session.parts.map((p, i) =>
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
            {session.status === "error" && session.error && <span className={classes.stderr}>{session.error.text}</span>}
            {session.status === "load" && (
              <span className={classes.stderr}>
                {language === "python"
                  ? t("Python could not be loaded. Check the internet connection (extra packages such as numpy come from the internet).")
                  : t("The program could not be started.")}
                {session.loadError ? `\n${session.loadError}` : ""}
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

      {canEdit && editOpen && (
        <CodeRunEditModal
          opened
          attrs={{ ...attrs, code: localCode }}
          lastOutput={sessionMatches && session.status === "done" ? stdout : null}
          onClose={() => setEditOpen(false)}
          onSave={(next) => {
            if (next.language && next.language !== language) clearSession(codeId);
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
