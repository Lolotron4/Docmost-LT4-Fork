// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Web Worker für den ausführbaren Code-Block. Führt Python (Pyodide) oder
 * JavaScript aus, getrennt von der Seite: Endlosschleifen frieren die Seite
 * nicht ein, und "Stopp" beendet einfach den Worker. Ausgaben werden in
 * kleinen Paketen an die Seite geschickt, damit sie live erscheinen.
 * Bewusst ohne feste Importe (der Worker soll klein bleiben); C/C++/Rust
 * kommen als eigener Chunk erst bei Bedarf (code-run-native.ts).
 */

export {};

type RunMsg = {
  type: "run";
  id: number;
  /** "blocks" kommt hier schon als JavaScript an (mit Bühne) */
  language: "python" | "javascript" | "c" | "cpp" | "rust";
  code: string;
  stdin: string[];
  seed: number;
  /** Prüfcode eines Tests: läuft nach dem Programm im selben Namensraum */
  check?: string;
  pyodide: { path: string; cdn: string };
  /** Blockprogramme: Figur auf der Bühne mitschreiben */
  stage?: boolean;
  /** Tests: nach der letzten Eingabe Dateiende (C/C++/Rust) */
  eofAtEnd?: boolean;
  compilers?: any;
};
type PreloadMsg = { type: "preload"; pyodide: { path: string; cdn: string } };

const ctx = self as any;
let currentId = 0;
let buffer: { stream: "stdout" | "stderr"; text: string } | null = null;
let lastFlush = 0;

function post(msg: any) {
  ctx.postMessage(msg);
}

function flush() {
  if (buffer && buffer.text) post({ type: "out", id: currentId, stream: buffer.stream, text: buffer.text });
  buffer = null;
  lastFlush = Date.now();
}

function out(stream: "stdout" | "stderr", text: string) {
  if (!text) return;
  if (buffer && buffer.stream !== stream) flush();
  if (!buffer) buffer = { stream, text: "" };
  buffer.text += text;
  if (buffer.text.length > 4096 || Date.now() - lastFlush > 40) flush();
}

function status(text: string) {
  flush();
  post({ type: "status", id: currentId, text });
}

/* ---------------------------------------------------------------- Python */

let pyPromise: Promise<any> | null = null;
let decoder = new TextDecoder();
let errDecoder = new TextDecoder();
let pyInput: { lines: string[]; idx: number; need: boolean } = { lines: [], idx: 0, need: false };

function absolute(url: string) {
  return new URL(url, ctx.location.href).href;
}

function loadPy(cfg: { path: string; cdn: string }) {
  if (!pyPromise) {
    pyPromise = (async () => {
      const indexURL = absolute(cfg.path);
      const mod = await import(/* @vite-ignore */ `${indexURL}pyodide.mjs`);
      const py = await mod.loadPyodide({ indexURL, packageBaseUrl: cfg.cdn });
      py.setStdout({
        write: (buf: Uint8Array) => {
          out("stdout", decoder.decode(buf, { stream: true }));
          return buf.length;
        },
      });
      py.setStderr({
        write: (buf: Uint8Array) => {
          out("stderr", errDecoder.decode(buf, { stream: true }));
          return buf.length;
        },
      });
      py.setStdin({
        stdin: () => {
          if (pyInput.idx < pyInput.lines.length) {
            const v = pyInput.lines[pyInput.idx++];
            out("stdout", `${v}\n`);
            return v;
          }
          pyInput.need = true;
          return null;
        },
      });
      ctx.lt4EmitImage = (b64: string) => {
        flush();
        post({ type: "image", id: currentId, src: `data:image/png;base64,${b64}` });
      };
      return py;
    })();
    pyPromise.catch(() => {
      pyPromise = null;
    });
  }
  return pyPromise;
}

const STD_LIB_HINT = new Set([
  "math", "random", "time", "datetime", "string", "re", "json", "sys", "os", "collections",
  "itertools", "functools", "statistics", "fractions", "decimal", "turtle", "typing",
  "dataclasses", "copy", "heapq", "bisect", "textwrap", "calendar", "operator", "abc", "enum",
]);

const MPL_SETUP = `
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as _lt4_plt

def _lt4_emit_figures():
    import io, base64
    from js import lt4EmitImage
    for n in _lt4_plt.get_fignums():
        fig = _lt4_plt.figure(n)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", dpi=100, bbox_inches="tight")
        lt4EmitImage(base64.b64encode(buf.getvalue()).decode())
    _lt4_plt.close("all")

def _lt4_show(*args, **kwargs):
    _lt4_emit_figures()

_lt4_plt.show = _lt4_show
`;

/** Hilfen für Prüfcode (Programmieraufgaben): assert_equal(ist, soll) */
const PY_TEST_HELPERS = `
def assert_equal(actual, expected, message=None):
    if actual != expected:
        raise AssertionError(message or f"Erwartet {expected!r}, erhalten {actual!r}")

def assert_close(actual, expected, tolerance=1e-6, message=None):
    if abs(actual - expected) > tolerance:
        raise AssertionError(message or f"Erwartet etwa {expected!r}, erhalten {actual!r}")
`;

async function runPython(msg: RunMsg) {
  if (!pyPromise) status("loading-python");
  const py = await loadPy(msg.pyodide);
  decoder = new TextDecoder();
  errDecoder = new TextDecoder();
  pyInput = { lines: msg.stdin, idx: 0, need: false };

  // Zusatzpakete (numpy, matplotlib, …) vom CDN nachladen
  let imports: string[] = [];
  try {
    const found = py.pyodide_py.code.find_imports(msg.code);
    imports = Array.from(found.toJs?.() ?? []);
    found.destroy?.();
  } catch {
    /* Syntaxfehler: meldet gleich der eigentliche Lauf */
  }
  const extra = imports.filter((m) => !STD_LIB_HINT.has(m));
  if (extra.length) {
    status(`loading-packages:${extra.join(", ")}`);
    try {
      await py.loadPackagesFromImports(msg.code, { messageCallback: () => undefined, errorCallback: () => undefined });
    } catch (e: any) {
      post({ type: "done", id: msg.id, ok: false, kind: "packages", error: String(e?.message ?? e) });
      return;
    }
  }
  const usesMpl = imports.includes("matplotlib");
  if (usesMpl && py.loadedPackages?.matplotlib) {
    await py.runPythonAsync(MPL_SETUP, { globals: py.globals });
  }
  status("running");

  const globals = py.globals.get("dict")();
  globals.set("__name__", "__main__");
  const started = performance.now();
  let error: any = null;
  let inTest = false;
  try {
    await py.runPythonAsync(`import random as _r\n_r.seed(${msg.seed})\ndel _r`, { globals });
    await py.runPythonAsync(msg.code, { globals, filename: "main.py" });
    if (msg.check && msg.check.trim()) {
      inTest = true;
      await py.runPythonAsync(PY_TEST_HELPERS, { globals });
      await py.runPythonAsync(msg.check, { globals, filename: "test.py" });
    }
  } catch (e) {
    error = e;
  }
  try {
    await py.runPythonAsync("import sys\nsys.stdout.flush()\nsys.stderr.flush()", { globals: py.globals });
    if (usesMpl && py.loadedPackages?.matplotlib) await py.runPythonAsync("_lt4_emit_figures()", { globals: py.globals });
  } catch {
    /* egal */
  }
  out("stdout", decoder.decode());
  flush();
  globals.destroy?.();
  const ms = performance.now() - started;
  if (error) {
    if (pyInput.need && error.type === "EOFError") {
      post({ type: "done", id: msg.id, ok: false, kind: "input", ms });
    } else {
      post({ type: "done", id: msg.id, ok: false, kind: "error", error: String(error.message ?? error), errorType: error.type, inTest, ms });
    }
    return;
  }
  post({ type: "done", id: msg.id, ok: true, ms });
}

/* ------------------------------------------------------------ JavaScript */

class NeedInput extends Error {}

class AssertionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AssertionError";
  }
}

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function inspect(v: any, depth = 0, seen = new WeakSet()): string {
  if (typeof v === "string") return depth ? JSON.stringify(v) : v;
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  if (typeof v === "function") return `[Function ${v.name || "anonym"}]`;
  if (typeof v === "bigint") return `${v}n`;
  if (typeof v !== "object") return String(v);
  if (v instanceof Error) return `${v.name}: ${v.message}`;
  if (seen.has(v)) return "[Zirkulär]";
  if (depth > 3) return Array.isArray(v) ? "[…]" : "{…}";
  seen.add(v);
  if (Array.isArray(v)) return `[ ${v.map((x) => inspect(x, depth + 1, seen)).join(", ")} ]`;
  if (v instanceof Map) return `Map(${v.size}) { ${[...v].map(([k, x]) => `${inspect(k, depth + 1, seen)} => ${inspect(x, depth + 1, seen)}`).join(", ")} }`;
  if (v instanceof Set) return `Set(${v.size}) { ${[...v].map((x) => inspect(x, depth + 1, seen)).join(", ")} }`;
  if (v instanceof Date) return v.toISOString();
  const entries = Object.keys(v).map((k) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${inspect(v[k], depth + 1, seen)}`);
  return entries.length ? `{ ${entries.join(", ")} }` : "{}";
}

const fmt = (args: any[]) => args.map((a) => inspect(a)).join(" ");

/** Bühne der Blockprogramme: Befehle werden gesammelt und danach abgespielt. */
type StageOp = [string, ...any[]];
/** Kostüme der Figur (Reihenfolge = Kostüm-Nummer 1, 2, …) – muss zu stage-view.tsx passen */
const STAGE_COSTUMES = ["arrow", "cat", "fish", "rocket", "ball", "star", "bug", "heart", "robot"];
const STAGE_W = 240;
const STAGE_H = 180;

function createStage() {
  const ops: StageOp[] = [];
  const st = { x: 0, y: 0, dir: 90, costume: 0, size: 100, visible: true, tempo: 60, volume: 100 };
  const num = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const push = (op: StageOp) => {
    if (ops.length < 20000) ops.push(op);
  };
  const text = (t: any) => (t === undefined || t === null ? "" : inspect(t));
  const norm = (d: number) => {
    let r = d % 360;
    if (r < 0) r += 360;
    return r;
  };
  const beats = (b: any) => Math.max(0, Math.min(10, (num(b) * 60) / st.tempo));
  const api = {
    move(n: any) {
      const r = ((90 - st.dir) * Math.PI) / 180;
      st.x += Math.cos(r) * num(n);
      st.y += Math.sin(r) * num(n);
      push(["to", st.x, st.y]);
    },
    turn(deg: any) {
      st.dir = norm(st.dir + num(deg));
      push(["dir", st.dir]);
    },
    pointTo(deg: any) {
      st.dir = norm(num(deg));
      push(["dir", st.dir]);
    },
    goTo(x: any, y: any) {
      st.x = num(x);
      st.y = num(y);
      push(["jump", st.x, st.y]);
    },
    glideTo(x: any, y: any, sec: any) {
      st.x = num(x);
      st.y = num(y);
      push(["glide", st.x, st.y, Math.max(0, Math.min(10, num(sec)))]);
    },
    setX(x: any) {
      st.x = num(x);
      push(["jump", st.x, st.y]);
    },
    setY(y: any) {
      st.y = num(y);
      push(["jump", st.x, st.y]);
    },
    changeX(d: any) {
      st.x += num(d);
      push(["to", st.x, st.y]);
    },
    changeY(d: any) {
      st.y += num(d);
      push(["to", st.x, st.y]);
    },
    randomPos() {
      st.x = Math.round(Math.random() * 2 * STAGE_W - STAGE_W);
      st.y = Math.round(Math.random() * 2 * STAGE_H - STAGE_H);
      push(["jump", st.x, st.y]);
    },
    touchingEdge: () => Math.abs(st.x) >= STAGE_W - 10 || Math.abs(st.y) >= STAGE_H - 10,
    bounce() {
      let hit = false;
      if (Math.abs(st.x) >= STAGE_W - 10) {
        st.dir = norm(-st.dir);
        st.x = Math.sign(st.x) * (STAGE_W - 10);
        hit = true;
      }
      if (Math.abs(st.y) >= STAGE_H - 10) {
        st.dir = norm(180 - st.dir);
        st.y = Math.sign(st.y) * (STAGE_H - 10);
        hit = true;
      }
      if (hit) {
        push(["jump", st.x, st.y]);
        push(["dir", st.dir]);
      }
    },
    penDown: () => push(["pen", 1]),
    penUp: () => push(["pen", 0]),
    color: (c: any) => push(["color", String(c)]),
    width: (w: any) => push(["width", Math.max(1, Math.min(50, num(w)))]),
    clear: () => push(["clear"]),
    stamp: () => push(["stamp"]),
    say: (t: any) => push(["say", text(t)]),
    sayFor(t: any, sec: any) {
      push(["say", text(t)]);
      push(["wait", Math.max(0, Math.min(10, num(sec)))]);
      push(["say", ""]);
    },
    think: (t: any) => push(["think", text(t)]),
    wait: (s: any) => push(["wait", Math.max(0, Math.min(10, num(s)))]),
    // Aussehen
    costume(c: any) {
      const i = typeof c === "number" || /^\d+$/.test(String(c)) ? num(c) - 1 : STAGE_COSTUMES.indexOf(String(c));
      if (i >= 0) st.costume = i % STAGE_COSTUMES.length;
      push(["costume", STAGE_COSTUMES[st.costume]]);
    },
    nextCostume() {
      st.costume = (st.costume + 1) % STAGE_COSTUMES.length;
      push(["costume", STAGE_COSTUMES[st.costume]]);
    },
    setSize(p: any) {
      st.size = Math.max(5, Math.min(500, num(p)));
      push(["size", st.size]);
    },
    changeSize(d: any) {
      st.size = Math.max(5, Math.min(500, st.size + num(d)));
      push(["size", st.size]);
    },
    show() {
      st.visible = true;
      push(["visible", 1]);
    },
    hide() {
      st.visible = false;
      push(["visible", 0]);
    },
    backdrop: (b: any) => push(["backdrop", String(b)]),
    // Klang (wird beim Abspielen im Browser erzeugt)
    note(n: any, b: any) {
      const sec = beats(b);
      push(["note", Math.max(24, Math.min(108, Math.round(num(n)))), sec]);
      push(["wait", sec]);
    },
    rest: (b: any) => push(["wait", beats(b)]),
    sound: (name: any) => push(["sound", String(name)]),
    soundWait(name: any) {
      push(["sound", String(name)]);
      push(["wait", 0.5]);
    },
    instrument: (i: any) => push(["instrument", String(i)]),
    setTempo(bpm: any) {
      st.tempo = Math.max(20, Math.min(300, num(bpm) || 60));
    },
    setVolume(v: any) {
      st.volume = Math.max(0, Math.min(100, num(v)));
      push(["volume", st.volume]);
    },
    x: () => Math.round(st.x * 100) / 100,
    y: () => Math.round(st.y * 100) / 100,
    direction: () => st.dir,
    costumeNumber: () => st.costume + 1,
    size: () => st.size,
    tempo: () => st.tempo,
  };
  return { api, ops };
}

/** Wie viele Zeilen setzt der Browser vor den Funktionsrumpf? */
const JS_LINE_OFFSET = (() => {
  try {
    new Function("console", "prompt", "alert", "throw new Error('x')\n//# sourceURL=main.js")();
  } catch (e: any) {
    const m = /main\.js:(\d+)/.exec(String(e?.stack ?? ""));
    if (m) return Number(m[1]) - 1;
  }
  return 2;
})();

async function runJs(msg: RunMsg) {
  status("running");
  const lines = msg.stdin;
  let idx = 0;
  let need = false;
  const realRandom = Math.random;
  Math.random = seeded(msg.seed);
  const consoleObj = {
    log: (...a: any[]) => out("stdout", `${fmt(a)}\n`),
    info: (...a: any[]) => out("stdout", `${fmt(a)}\n`),
    debug: (...a: any[]) => out("stdout", `${fmt(a)}\n`),
    warn: (...a: any[]) => out("stderr", `${fmt(a)}\n`),
    error: (...a: any[]) => out("stderr", `${fmt(a)}\n`),
    table: (d: any) => out("stdout", `${inspect(d)}\n`),
    clear: () => undefined,
  };
  const prompt = (q?: any) => {
    if (q !== undefined && q !== null && String(q)) out("stdout", `${String(q)} `);
    if (idx < lines.length) {
      const v = lines[idx++];
      out("stdout", `${v}\n`);
      return v;
    }
    need = true;
    throw new NeedInput("input");
  };
  const alert = (m?: any) => out("stdout", `${m === undefined ? "" : inspect(m)}\n`);
  // Hilfen für Prüfcode (Programmieraufgaben)
  const same = (a: any, b: any) => {
    if (Object.is(a, b)) return true;
    try {
      return JSON.stringify(a) === JSON.stringify(b) && typeof a === typeof b;
    } catch {
      return false;
    }
  };
  const assert = (cond: any, message?: string) => {
    if (!cond) throw new AssertionError(message || "Bedingung nicht erfüllt");
  };
  const assertEqual = (actual: any, expected: any, message?: string) => {
    if (!same(actual, expected)) {
      throw new AssertionError(message || `Erwartet ${inspect(expected, 1)}, erhalten ${inspect(actual, 1)}`);
    }
  };
  const assertClose = (actual: any, expected: number, tolerance = 1e-6, message?: string) => {
    if (typeof actual !== "number" || Math.abs(actual - expected) > tolerance) {
      throw new AssertionError(message || `Erwartet etwa ${inspect(expected, 1)}, erhalten ${inspect(actual, 1)}`);
    }
  };
  const stage = msg.stage ? createStage() : null;
  const sendStage = () => {
    if (stage && stage.ops.length) {
      flush();
      post({ type: "stage", id: msg.id, ops: stage.ops });
    }
  };
  const codeLines = msg.code.split("\n").length;
  const hasCheck = !!(msg.check && msg.check.trim());
  const body = hasCheck ? `${msg.code}\n;\n${msg.check}` : msg.code;
  const started = performance.now();
  try {
    // Fester Funktionsrumpf statt eval: console/prompt/alert sind Parameter
    const fn = new Function(
      "console",
      "prompt",
      "alert",
      "assert",
      "assertEqual",
      "assertClose",
      "lt4Stage",
      `return (async () => {\n${body}\n})();\n//# sourceURL=main.js`,
    );
    await fn(consoleObj, prompt, alert, assert, assertEqual, assertClose, stage?.api);
    flush();
    sendStage();
    post({ type: "done", id: msg.id, ok: true, ms: performance.now() - started });
  } catch (e: any) {
    flush();
    sendStage();
    const ms = performance.now() - started;
    if (need || e instanceof NeedInput) {
      post({ type: "done", id: msg.id, ok: false, kind: "input", ms });
    } else {
      const m = /main\.js:(\d+)/.exec(String(e?.stack ?? ""));
      // +1: Zeile "return (async () => {" vor dem Code
      let line = m ? Number(m[1]) - JS_LINE_OFFSET - 1 : null;
      // Fehler im Prüfcode (nach dem Programm): Zeile relativ zum Prüfcode
      const inTest = e instanceof AssertionError || (hasCheck && line !== null && line > codeLines + 1);
      if (inTest && line !== null) line = line > codeLines + 1 ? line - codeLines - 1 : null;
      post({
        type: "done",
        id: msg.id,
        ok: false,
        kind: "error",
        error: e instanceof Error ? `${e.name}: ${e.message}` : `Uncaught ${inspect(e)}`,
        errorType: e instanceof Error ? e.name : "Error",
        line: line && line >= 1 ? line : null,
        inTest,
        ms,
      });
    }
  } finally {
    Math.random = realRandom;
  }
}

/* ------------------------------------------------------ C, C++ und Rust */

async function runCompiled(msg: RunMsg) {
  const native = await import("./code-run-native");
  const started = performance.now();
  let runStart = 0;
  const res = await native.runNative(
    { language: msg.language as "c" | "cpp" | "rust", code: msg.code, stdin: msg.stdin, eofAtEnd: msg.eofAtEnd, compilers: msg.compilers },
    {
      out,
      flush,
      status: (text) => {
        if (text === "running") runStart = performance.now();
        status(text);
      },
    },
  );
  flush();
  const ms = performance.now() - (runStart || started);
  const r = res as any;
  if (res.ok) post({ type: "done", id: msg.id, ok: true, ms });
  else if (r.kind === "error") post({ type: "done", id: msg.id, ok: false, kind: "error", error: r.error, errorType: r.errorType, line: r.line, ms });
  else post({ type: "done", id: msg.id, ok: false, kind: r.kind, error: r.error, ms });
}

ctx.onmessage = async (ev: MessageEvent<RunMsg | PreloadMsg>) => {
  const msg = ev.data;
  if (msg.type === "preload") {
    loadPy(msg.pyodide).then(
      () => post({ type: "ready" }),
      () => undefined,
    );
    return;
  }
  if (msg.type !== "run") return;
  currentId = msg.id;
  buffer = null;
  lastFlush = Date.now();
  try {
    if (msg.language === "python") await runPython(msg);
    else if (msg.language === "c" || msg.language === "cpp" || msg.language === "rust") await runCompiled(msg);
    else await runJs(msg);
  } catch (e: any) {
    flush();
    post({ type: "done", id: msg.id, ok: false, kind: "load", error: String(e?.message ?? e) });
  }
};
