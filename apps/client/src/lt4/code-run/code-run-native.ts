// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * C, C++ und Rust für den Code-Block – nur im Worker, nur im Browser.
 *
 * - C/C++: Clang/LLD als WebAssembly (YoWASP) übersetzt das Programm nach
 *   WebAssembly (WASI); das Ergebnis läuft dann im selben Worker. Übersetzte
 *   Programme werden zwischengespeichert (Tests laufen mehrfach).
 * - Rust: der Interpreter Miri (als WebAssembly) führt das Programm aus, ohne
 *   es zu übersetzen. Langsam, aber vollständig im Browser ("experimentell").
 *
 * Eingaben wie bei Python: Fehlt eine Eingabe, endet der Lauf mit "input";
 * nach der Eingabe läuft das Programm von vorn mit allen Eingaben.
 * Wird vom Worker per dynamischem Import geladen (eigener Chunk).
 */
import { ConsoleStdout, Directory, Fd, File, PreopenDirectory, WASI, wasi as wasiDefs } from "@bjorn3/browser_wasi_shim";

export type CompilersConfig = {
  clang: { base: string; version: string };
  rust: { wasmUrl: string; libBase: string; libs: string[]; manifestUrl: string; version: string; totalBytes: number };
};

export type NativeIo = {
  out: (stream: "stdout" | "stderr", text: string) => void;
  status: (text: string) => void;
  flush: () => void;
};

export type NativeRun = {
  language: "c" | "cpp" | "rust";
  code: string;
  stdin: string[];
  /** Tests: Nach der letzten Eingabe Dateiende statt "wartet auf Eingabe" */
  eofAtEnd?: boolean;
  compilers: CompilersConfig;
};

export type NativeResult =
  | { ok: true }
  | { ok: false; kind: "input" | "load"; error?: string }
  | { ok: false; kind: "error"; error: string; errorType: string; line: number | null };

class NeedInput extends Error {}

const enc = new TextEncoder();

function absolute(url: string) {
  return new URL(url, (self as any).location.href).href;
}

/** Standardeingabe: Zeilen der Reihe nach, fehlende Zeile = NeedInput. */
class StdinFd extends Fd {
  private buf = new Uint8Array(0);
  private idx = 0;
  constructor(
    private lines: string[],
    private echo: (s: string) => void,
    private eofAtEnd: boolean,
  ) {
    super();
  }
  fd_fdstat_get() {
    const st = new wasiDefs.Fdstat(wasiDefs.FILETYPE_CHARACTER_DEVICE, 0);
    st.fs_rights_base = BigInt(wasiDefs.RIGHTS_FD_READ);
    return { ret: 0, fdstat: st };
  }
  fd_read(size: number) {
    if (!this.buf.length) {
      if (this.idx < this.lines.length) {
        const line = this.lines[this.idx++];
        this.echo(`${line}\n`);
        this.buf = enc.encode(`${line}\n`);
      } else if (this.eofAtEnd) {
        return { ret: 0, data: new Uint8Array(0) };
      } else {
        throw new NeedInput("input");
      }
    }
    const data = this.buf.slice(0, size);
    this.buf = this.buf.slice(data.length);
    return { ret: 0, data };
  }
}

function textOut(io: NativeIo, stream: "stdout" | "stderr") {
  const dec = new TextDecoder();
  return new ConsoleStdout((b: Uint8Array) => io.out(stream, dec.decode(b, { stream: true })));
}

function trapMessage(e: any): { error: string; errorType: string } {
  const msg = String(e?.message ?? e);
  if (/unreachable/i.test(msg)) return { error: `Programm abgebrochen (${msg})`, errorType: "Abort" };
  if (/out of bounds/i.test(msg)) return { error: `Speicherzugriffsfehler: ${msg}`, errorType: "MemoryError" };
  if (/divide by zero/i.test(msg)) return { error: `Division durch null: ${msg}`, errorType: "ZeroDivision" };
  if (/call stack|stack overflow|too much recursion/i.test(msg)) return { error: `Zu tiefe Rekursion: ${msg}`, errorType: "StackOverflow" };
  return { error: msg, errorType: "RuntimeError" };
}

/* ------------------------------------------------------------------ C/C++ */

let clangMod: Promise<any> | null = null;
const compiled = new Map<string, WebAssembly.Module>();

/** Ungepuffert, damit Fragen vor scanf/cin sofort sichtbar sind */
const INIT_SRC = "#include <stdio.h>\n__attribute__((constructor)) static void lt4_init(void) { setvbuf(stdout, 0, _IONBF, 0); }\n";

async function loadClang(cfg: CompilersConfig, io: NativeIo) {
  if (!clangMod) {
    clangMod = import(/* @vite-ignore */ `${absolute(cfg.clang.base)}bundle.js`);
    clangMod.catch(() => {
      clangMod = null;
    });
  }
  return clangMod;
}

let clangFetched = false;

async function compileC(run: NativeRun, io: NativeIo): Promise<WebAssembly.Module | NativeResult> {
  const key = `${run.language}\u0000${run.code}`;
  const hit = compiled.get(key);
  if (hit) return hit;
  if (!clangFetched) io.status("loading-compiler");
  let clang: any;
  try {
    clang = await loadClang(run.compilers, io);
  } catch (e: any) {
    return { ok: false, kind: "load", error: String(e?.message ?? e) };
  }
  const cpp = run.language === "cpp";
  const src = cpp ? "main.cpp" : "main.c";
  const init = cpp ? "lt4init.cpp" : "lt4init.c";
  const diag: Uint8Array[] = [];
  const capture = (b: Uint8Array | null) => {
    if (b) diag.push(new Uint8Array(b));
  };
  let lastPct = -1;
  const args = [cpp ? "clang++" : "clang", ...(cpp ? ["-std=c++20", "-fno-exceptions"] : ["-std=c17"]), "-O1", "-fno-color-diagnostics", "-fno-caret-diagnostics", src, init, "-o", "main.wasm"];
  const files = { [src]: run.code, [init]: INIT_SRC };
  let tree: any;
  try {
    const p = clang.runClang(args, files, {
      stdout: capture,
      stderr: capture,
      decodeASCII: false,
      fetchProgress: ({ totalLength, doneLength }: { totalLength: number; doneLength: number }) => {
        const pct = totalLength ? Math.floor((100 * doneLength) / totalLength) : 0;
        if (pct !== lastPct) {
          lastPct = pct;
          io.status(`loading-compiler:${pct}`);
        }
      },
    });
    // Nach dem Laden der Dateien übersetzt Clang
    tree = await p;
  } catch (e: any) {
    clangFetched = true;
    const text = new TextDecoder().decode(concat(diag)).replace(/\r/g, "");
    if (!text.trim() && !(e && typeof e.code === "number")) {
      return { ok: false, kind: "load", error: String(e?.message ?? e) };
    }
    const lines = text
      .split("\n")
      .filter((l) => l.trim() && !/^clang(\+\+)?: error: linker command failed/.test(l) && !/^\d+ (errors?|warnings?)( and \d+ \w+)? generated\.$/.test(l));
    const m = new RegExp(`${src.replace(".", "\\.")}:(\\d+):\\d+: (?:fatal )?error`).exec(text);
    const linkErr = /undefined symbol: (\S+)/.exec(text);
    return {
      ok: false,
      kind: "error",
      error: lines.join("\n") || "Übersetzen fehlgeschlagen",
      errorType: linkErr ? "LinkError" : "CompileError",
      line: m ? Number(m[1]) : null,
    };
  }
  clangFetched = true;
  const wasm: Uint8Array | undefined = tree?.["main.wasm"];
  if (!wasm) return { ok: false, kind: "error", error: "Übersetzen fehlgeschlagen", errorType: "CompileError", line: null };
  const mod = await WebAssembly.compile(wasm as BufferSource);
  if (compiled.size > 30) compiled.delete(compiled.keys().next().value as string);
  compiled.set(key, mod);
  return mod;
}

function concat(parts: Uint8Array[]) {
  const all = new Uint8Array(parts.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return all;
}

async function runC(run: NativeRun, io: NativeIo): Promise<NativeResult> {
  io.status("compiling");
  const mod = await compileC(run, io);
  if (!(mod instanceof WebAssembly.Module)) return mod;
  io.status("running");
  const stdin = new StdinFd(run.stdin, (s) => io.out("stdout", s), !!run.eofAtEnd);
  const fds = [stdin, textOut(io, "stdout"), textOut(io, "stderr"), new PreopenDirectory("/", new Map())];
  const wasi = new WASI(["main"], [], fds);
  try {
    const inst = await WebAssembly.instantiate(mod, { wasi_snapshot_preview1: wasi.wasiImport as any });
    const code = wasi.start(inst as any);
    io.flush();
    if (code !== 0) {
      return { ok: false, kind: "error", error: `Das Programm endete mit dem Code ${code}.`, errorType: "ExitCode", line: null };
    }
    return { ok: true };
  } catch (e: any) {
    io.flush();
    if (e instanceof NeedInput) return { ok: false, kind: "input" };
    const t = trapMessage(e);
    return { ok: false, kind: "error", ...t, line: null };
  }
}

/* ------------------------------------------------------------------- Rust */

let rustAssets: Promise<{ miri: WebAssembly.Module; libs: [string, File][] }> | null = null;

async function cachedFetch(url: string, cacheName: string): Promise<Response> {
  const abs = absolute(url);
  try {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(abs);
    if (hit) return hit;
    const res = await fetch(abs);
    if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
    try {
      await cache.put(abs, res.clone());
    } catch {
      /* Speicher voll: dann eben ohne Cache */
    }
    return res;
  } catch (e) {
    if (typeof caches === "undefined") {
      const res = await fetch(abs, { cache: "force-cache" });
      if (!res.ok) throw new Error(`HTTP ${res.status} (${url})`);
      return res;
    }
    throw e;
  }
}

function loadRust(cfg: CompilersConfig, io: NativeIo) {
  if (!rustAssets) {
    rustAssets = (async () => {
      const r = cfg.rust;
      if (r.manifestUrl) {
        const m = await fetch(absolute(r.manifestUrl)).catch(() => null);
        if (!m || !m.ok) throw new Error("rust-missing");
      }
      const cacheName = `lt4-rust-${r.version}`;
      let done = 0;
      let lastPct = -1;
      const progress = (n: number) => {
        done += n;
        const pct = Math.min(100, Math.floor((100 * done) / r.totalBytes));
        if (pct !== lastPct) {
          lastPct = pct;
          io.status(`loading-compiler:${pct}`);
        }
      };
      const get = async (url: string) => {
        const buf = new Uint8Array(await (await cachedFetch(url, cacheName)).arrayBuffer());
        progress(buf.length);
        return buf;
      };
      const [miriBytes, libs] = await Promise.all([
        get(r.wasmUrl),
        Promise.all(r.libs.map(async (name) => [name, await get(r.libBase + name)] as [string, Uint8Array])),
      ]);
      io.status("compiling");
      const miri = await WebAssembly.compile(miriBytes as BufferSource);
      // File kopiert die Daten: einmal anlegen, bei jedem Lauf wiederverwenden
      return { miri, libs: libs.map(([n, d]) => [n, new File(d, { readonly: true })] as [string, File]) };
    })();
    rustAssets.catch(() => {
      rustAssets = null;
    });
  }
  return rustAssets;
}

const MIRI_ARGS = [
  "miri",
  "--sysroot",
  "/sysroot",
  "main.rs",
  "--target",
  "x86_64-unknown-linux-gnu",
  "--edition",
  "2021",
  "-Awarnings",
  "-Zmir-opt-level=3",
  "-Zmiri-ignore-leaks",
  "-Zmiri-permissive-provenance",
  "-Zmiri-preemption-rate=0",
  "-Zmiri-disable-alignment-check",
  "-Zmiri-disable-data-race-detector",
  "-Zmiri-disable-stacked-borrows",
  "-Zmiri-disable-validation",
  "-Zmir-emit-retag=false",
  "-Zmiri-disable-isolation",
  "-Zmiri-panic-on-unsupported",
  "--color=never",
];

async function runRust(run: NativeRun, io: NativeIo): Promise<NativeResult> {
  io.status("loading-compiler");
  let assets: Awaited<ReturnType<typeof loadRust>>;
  try {
    assets = await loadRust(run.compilers, io);
  } catch (e: any) {
    return { ok: false, kind: "load", error: String(e?.message ?? e) };
  }
  io.status("running");
  const errBytes: Uint8Array[] = [];
  const stdin = new StdinFd(run.stdin, (s) => io.out("stdout", s), !!run.eofAtEnd);
  const libDir = new Directory(new Map<string, any>(assets.libs));
  const dir = (entries: [string, any][]) => new Directory(new Map<string, any>(entries));
  const sysroot = new PreopenDirectory(
    "/sysroot",
    new Map<string, any>([
      [
        "lib",
        dir([
          [
            "rustlib",
            dir([
              ["wasm32-wasi", dir([["lib", dir([])]])],
              ["x86_64-unknown-linux-gnu", dir([["lib", libDir]])],
            ]),
          ],
        ]),
      ],
    ]),
  );
  const fds = [
    stdin,
    textOut(io, "stdout"),
    new ConsoleStdout((b: Uint8Array) => errBytes.push(new Uint8Array(b))),
    new PreopenDirectory("/tmp", new Map()),
    sysroot,
    new PreopenDirectory("/", new Map<string, any>([["main.rs", new File(enc.encode(run.code))]])),
  ];
  const wasi = new WASI(MIRI_ARGS, [], fds);
  let nextThread = 1;
  let inst: WebAssembly.Instance;
  const errText = () => new TextDecoder().decode(concat(errBytes)).replace(/\r/g, "");
  try {
    inst = await WebAssembly.instantiate(assets.miri, {
      env: { memory: new WebAssembly.Memory({ initial: 256, maximum: 4096, shared: false }) },
      wasi: {
        "thread-spawn": (startArg: number) => {
          const id = nextThread++;
          (inst.exports as any).wasi_thread_start(id, startArg);
          return id;
        },
      },
      wasi_snapshot_preview1: wasi.wasiImport as any,
    });
    const code = wasi.start(inst as any);
    io.flush();
    if (code === 0) {
      const rest = errText();
      if (rest) io.out("stderr", rest);
      return { ok: true };
    }
    return rustError(errText(), code);
  } catch (e: any) {
    io.flush();
    if (e instanceof NeedInput) return { ok: false, kind: "input" };
    const text = errText();
    if (text.trim()) return rustError(text, 1);
    const t = trapMessage(e);
    return { ok: false, kind: "error", ...t, line: null };
  }
}

function rustError(text: string, code: number): NativeResult {
  const lines = text
    .split("\n")
    .filter((l) => !/^error: aborting due to/.test(l) && !/^For more information about/.test(l) && !/^note: run with `RUST_BACKTRACE/.test(l) && !/MIRIFLAGS|-Zmiri-backtrace/.test(l));
  const clean = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const panic = /thread '[^']*' panicked at main\.rs:(\d+):\d+/.exec(text);
  const compile = /^error(\[E\d+\])?:/m.test(text) && !panic;
  const at = /--> main\.rs:(\d+):\d+/.exec(text);
  const line = panic ? Number(panic[1]) : at ? Number(at[1]) : null;
  return {
    ok: false,
    kind: "error",
    error: clean || `Das Programm endete mit dem Code ${code}.`,
    errorType: panic ? "Panic" : compile ? "CompileError" : "ExitCode",
    line,
  };
}

export async function runNative(run: NativeRun, io: NativeIo): Promise<NativeResult> {
  if (run.language === "rust") return runRust(run, io);
  return runC(run, io);
}
