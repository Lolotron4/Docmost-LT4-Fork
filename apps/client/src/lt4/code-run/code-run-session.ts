// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Laufzustand je Code-Block (Ausgabe, Status, Fehler) außerhalb der
 * Block-Ansicht: Die gemeinsame Bearbeitung baut Ansichten gelegentlich neu
 * auf; Ausgabe und laufende Programme sollen das überleben.
 * Interaktive Eingaben: Fragt das Programm nach einer Eingabe, die es nicht
 * gibt, endet der Lauf; nach der Eingabe läuft das Programm mit denselben
 * Zufallszahlen von vorn, bis zur nächsten Frage (wirkt wie ein Terminal).
 */
import { useSyncExternalStore } from "react";
import { cleanPythonTraceback, type CodeRunErrorInfo, type CodeRunLanguage } from "@docmost/editor-ext";
import { runCode, type RunEvent } from "./code-runner";

export type OutputPart =
  | { kind: "text"; stream: "stdout" | "stderr"; text: string }
  | { kind: "image"; src: string };

export type SessionStatus =
  | "idle"
  | "loading"
  | "packages"
  | "running"
  | "input"
  | "done"
  | "error"
  | "stopped"
  | "timeout"
  | "overflow"
  | "load";

export interface RunSession {
  status: SessionStatus;
  /** Paketnamen beim Laden */
  packages: string;
  parts: OutputPart[];
  error: CodeRunErrorInfo | null;
  loadError: string;
  ms: number | null;
  /** Interaktiv eingegebene Werte (für das erneute Abspielen) */
  inputs: string[];
  seed: number;
  /** Zähler, damit Prüfen/Anzeigen weiß, dass ein neuer Lauf fertig ist */
  runNo: number;
  language: CodeRunLanguage;
}

const EMPTY: RunSession = {
  status: "idle",
  packages: "",
  parts: [],
  error: null,
  loadError: "",
  ms: null,
  inputs: [],
  seed: 0,
  runNo: 0,
  language: "python",
};

const sessions = new Map<string, RunSession>();
const stops = new Map<string, () => void>();
const listeners = new Map<string, Set<() => void>>();

function emit(id: string) {
  listeners.get(id)?.forEach((l) => l());
}

function set(id: string, patch: Partial<RunSession> | ((s: RunSession) => Partial<RunSession>)) {
  const cur = sessions.get(id) ?? EMPTY;
  const p = typeof patch === "function" ? patch(cur) : patch;
  sessions.set(id, { ...cur, ...p });
  emit(id);
}

export function getSession(id: string): RunSession {
  return sessions.get(id) ?? EMPTY;
}

export function useRunSession(id: string): RunSession {
  return useSyncExternalStore(
    (cb) => {
      let set = listeners.get(id);
      if (!set) listeners.set(id, (set = new Set()));
      set.add(cb);
      return () => {
        set!.delete(cb);
      };
    },
    () => getSession(id),
  );
}

/** Nur die normale Ausgabe als Text (für "Ausgabe prüfen"). */
export function sessionStdout(s: RunSession): string {
  return s.parts.map((p) => (p.kind === "text" && p.stream === "stdout" ? p.text : "")).join("");
}

export function isBusy(s: RunSession) {
  return s.status === "loading" || s.status === "packages" || s.status === "running";
}

type StartOpts = {
  language: CodeRunLanguage;
  code: string;
  presetInputs: string[];
  timeLimitSec: number;
  /** true = nach einer Eingabe weiterlaufen (gleiche Zufallszahlen) */
  resume?: boolean;
};

export function startRun(id: string, opts: StartOpts) {
  stops.get(id)?.();
  const prev = getSession(id);
  const seed = opts.resume ? prev.seed : Math.floor(Math.random() * 2 ** 31);
  const inputs = opts.resume ? prev.inputs : [];
  set(id, {
    status: opts.language === "python" ? "loading" : "running",
    packages: "",
    parts: [],
    error: null,
    loadError: "",
    ms: null,
    inputs,
    seed,
    language: opts.language,
  });

  const append = (part: OutputPart) =>
    set(id, (s) => {
      const parts = s.parts.slice();
      const last = parts[parts.length - 1];
      if (part.kind === "text" && last?.kind === "text" && last.stream === part.stream) {
        parts[parts.length - 1] = { ...last, text: last.text + part.text };
      } else parts.push(part);
      return { parts };
    });

  const onEvent = (e: RunEvent) => {
    if (e.type === "status") {
      if (e.text === "loading-python") set(id, { status: "loading" });
      else if (e.text.startsWith("loading-packages:")) set(id, { status: "packages", packages: e.text.slice(17) });
      else if (e.text === "running") set(id, { status: "running" });
      return;
    }
    if (e.type === "out") {
      append({ kind: "text", stream: e.stream, text: e.text });
      return;
    }
    if (e.type === "image") {
      append({ kind: "image", src: e.src });
      return;
    }
    stops.delete(id);
    const ms = e.ms ?? null;
    if (e.ok) {
      set(id, (s) => ({ status: "done", ms, runNo: s.runNo + 1 }));
      return;
    }
    switch (e.kind) {
      case "input":
        set(id, { status: "input", ms });
        return;
      case "error": {
        const info =
          opts.language === "python"
            ? cleanPythonTraceback(e.error ?? "", "main.py")
            : { text: e.error ?? "", type: e.errorType ?? "Error", line: e.line ?? null };
        set(id, (s) => ({ status: "error", error: info, ms, runNo: s.runNo + 1 }));
        return;
      }
      case "packages":
      case "load":
        set(id, { status: "load", loadError: e.error ?? "" });
        return;
      default:
        set(id, { status: e.kind ?? "stopped", ms });
    }
  };

  const handle = runCode(
    {
      language: opts.language,
      code: opts.code,
      stdin: [...opts.presetInputs, ...inputs],
      seed,
      timeLimitSec: opts.timeLimitSec,
    },
    onEvent,
  );
  stops.set(id, handle.stop);
}

/** Antwort auf eine input()-Frage: Programm läuft mit dieser Eingabe weiter. */
export function answerInput(id: string, value: string, opts: Omit<StartOpts, "resume">) {
  set(id, (s) => ({ inputs: [...s.inputs, value] }));
  startRun(id, { ...opts, resume: true });
}

export function stopRun(id: string) {
  stops.get(id)?.();
}

export function clearSession(id: string) {
  stops.get(id)?.();
  sessions.delete(id);
  emit(id);
}
