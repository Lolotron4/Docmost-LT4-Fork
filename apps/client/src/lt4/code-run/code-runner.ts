// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Steuert den Worker des Code-Blocks: ein gemeinsamer Worker für die ganze
 * Seite (Python wird nur einmal geladen), immer ein Lauf zur Zeit. "Stopp",
 * Zeitlimit und zu lange Ausgaben beenden den Worker; der nächste Lauf
 * startet einen neuen. Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import type { CodeRunLanguage } from "@docmost/editor-ext";
import { runHtmlHidden } from "./html-runner";

declare const __LT4_PYODIDE__: { path: string; cdn: string; version: string } | undefined;
declare const __LT4_COMPILERS__: any;

/** Wo Clang (C/C++) und Miri (Rust) liegen – siehe lt4-compilers-plugin.ts */
export const COMPILERS_CONFIG: any = typeof __LT4_COMPILERS__ !== "undefined" ? __LT4_COMPILERS__ : null;

export const PYODIDE_CONFIG: { path: string; cdn: string; version: string } =
  typeof __LT4_PYODIDE__ !== "undefined"
    ? __LT4_PYODIDE__
    : { path: "/lt4/pyodide/", cdn: "https://cdn.jsdelivr.net/pyodide/", version: "" };

/** Höchstens so viele Zeichen Ausgabe, danach Abbruch (z. B. while True: print). */
export const CODE_RUN_MAX_OUTPUT = 200_000;

export type RunEvent =
  | { type: "status"; text: string }
  | { type: "out"; stream: "stdout" | "stderr"; text: string }
  | { type: "image"; src: string }
  /** Blockprogramme: Befehle für die Bühne */
  | { type: "stage"; ops: [string, ...any[]][] }
  | {
      type: "done";
      ok: boolean;
      /** error = Programmfehler, input = wartet auf Eingabe, load = Python lädt nicht,
       *  packages = Paket fehlt, timeout/stopped/overflow = abgebrochen */
      kind?: "error" | "input" | "load" | "packages" | "timeout" | "stopped" | "overflow";
      error?: string;
      errorType?: string;
      line?: number | null;
      /** Fehler im Prüfcode eines Tests (nicht im Programm) */
      inTest?: boolean;
      ms?: number;
    };

export type RunOptions = {
  language: CodeRunLanguage;
  code: string;
  stdin: string[];
  seed: number;
  timeLimitSec: number;
  /** Prüfcode eines Tests (Programmieraufgaben) */
  check?: string;
  /** Tests: nach der letzten Eingabe Dateiende statt "wartet auf Eingabe" (C/C++/Rust) */
  eofAtEnd?: boolean;
};

let worker: Worker | null = null;
let pythonReady = false;
let nextId = 1;
let active: { id: number; finish: (e: RunEvent) => void } | null = null;
const readyListeners = new Set<() => void>();

function createWorker() {
  const w = new Worker(new URL("./code-run.worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (ev: MessageEvent<any>) => {
    const msg = ev.data;
    if (msg?.type === "ready") {
      pythonReady = true;
      readyListeners.forEach((l) => l());
      return;
    }
    if (!active || msg?.id !== active.id) return;
    active.finish(msg);
  };
  w.onerror = (ev) => {
    ev.preventDefault?.();
    if (active) active.finish({ type: "done", ok: false, kind: "load", error: ev.message || "Worker-Fehler" });
  };
  return w;
}

function getWorker() {
  if (!worker) {
    worker = createWorker();
    pythonReady = false;
  }
  return worker;
}

function killWorker() {
  if (worker) worker.terminate();
  worker = null;
  pythonReady = false;
}

/** Ist Python schon geladen (der nächste Lauf startet sofort)? */
export function isPythonReady() {
  return pythonReady;
}

export function onPythonReady(fn: () => void) {
  readyListeners.add(fn);
  return () => {
    readyListeners.delete(fn);
  };
}

/** Python schon im Hintergrund laden (z. B. wenn die Maus über "Ausführen" fährt). */
export function preloadPython() {
  if (pythonReady || active) return;
  getWorker().postMessage({ type: "preload", pyodide: PYODIDE_CONFIG });
}

export function stopActiveRun() {
  if (active) active.finish({ type: "done", ok: false, kind: "stopped" });
}

/**
 * Startet einen Lauf. `onEvent` bekommt Ausgaben live und zum Schluss genau ein
 * "done". Ein laufendes Programm (auch aus einem anderen Block) wird beendet.
 */
export function runCode(opts: RunOptions, onEvent: (e: RunEvent) => void): { stop: () => void } {
  stopActiveRun();
  if (opts.language === "html") return runHtml(opts, onEvent);
  const id = nextId++;
  const w = getWorker();
  let outputLen = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let started = false;

  const startTimer = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (active?.id === id) active.finish({ type: "done", ok: false, kind: "timeout" });
    }, Math.max(1, opts.timeLimitSec) * 1000);
  };

  const finish = (e: RunEvent) => {
    if (active?.id !== id) return;
    if (e.type === "status" && e.text === "running" && !started) {
      // Zeitlimit erst ab dem eigentlichen Lauf (Laden von Python zählt nicht)
      started = true;
      startTimer();
    }
    if (e.type === "out") {
      outputLen += e.text.length;
      if (outputLen > CODE_RUN_MAX_OUTPUT) {
        onEvent({ ...e, text: e.text.slice(0, Math.max(0, e.text.length - (outputLen - CODE_RUN_MAX_OUTPUT))) });
        e = { type: "done", ok: false, kind: "overflow" };
      }
    }
    if (e.type === "done") {
      if (timer) clearTimeout(timer);
      active = null;
      if (e.kind === "stopped" || e.kind === "timeout" || e.kind === "overflow" || e.kind === "load") {
        killWorker();
      }
    }
    onEvent(e);
  };

  active = { id, finish };
  // Sicherheitsnetz, falls Python bzw. der Compiler gar nicht lädt (z. B. Datei fehlt)
  const compiled = opts.language === "c" || opts.language === "cpp" || opts.language === "rust";
  timer = setTimeout(() => {
    if (active?.id === id && !started) active.finish({ type: "done", ok: false, kind: "load", error: "Zeitüberschreitung beim Laden" });
  }, compiled ? 900_000 : 120_000);
  if (opts.language === "blocks") {
    // Blöcke werden hier zu JavaScript, die Figur auf der Bühne zeichnet mit
    import("./blocks/blocks-codegen")
      .then((m) => m.blocksToJavaScript(opts.code))
      .then(
        (js) => {
          if (active?.id !== id) return;
          w.postMessage({ type: "run", id, ...opts, language: "javascript", code: js, stage: true, pyodide: PYODIDE_CONFIG });
        },
        (e) => {
          if (active?.id === id) active.finish({ type: "done", ok: false, kind: "load", error: String(e?.message ?? e) });
        },
      );
  } else {
    w.postMessage({ type: "run", id, ...opts, pyodide: PYODIDE_CONFIG, compilers: COMPILERS_CONFIG });
  }
  return {
    stop: () => {
      if (active?.id === id) active.finish({ type: "done", ok: false, kind: "stopped" });
    },
  };
}

/** HTML: unsichtbarer Rahmen statt Worker (für Tests). */
function runHtml(opts: RunOptions, onEvent: (e: RunEvent) => void): { stop: () => void } {
  const id = nextId++;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let frame: { stop: () => void } | null = null;
  const started = performance.now();
  const finish = (e: RunEvent) => {
    if (active?.id !== id) return;
    if (e.type === "done") {
      if (timer) clearTimeout(timer);
      active = null;
      frame?.stop();
    }
    onEvent(e);
  };
  active = { id, finish };
  onEvent({ type: "status", text: "running" });
  timer = setTimeout(() => finish({ type: "done", ok: false, kind: "timeout" }), Math.max(1, opts.timeLimitSec) * 1000);
  frame = runHtmlHidden({ code: opts.code, stdin: opts.stdin, check: opts.check }, (e) => {
    if (e.type === "out") finish(e);
    else if (e.type === "done") {
      const ms = performance.now() - started;
      finish(e.ok ? { type: "done", ok: true, ms } : { ...e, type: "done", ok: false, ms });
    }
  });
  return {
    stop: () => {
      if (active?.id === id) active.finish({ type: "done", ok: false, kind: "stopped" });
    },
  };
}
