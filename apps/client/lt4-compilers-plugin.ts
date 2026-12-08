// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Vite-Plugin für C, C++ und Rust im Code-Block. Alles läuft im Browser:
 *
 * - C/C++: Clang/LLD als WebAssembly (Paket @yowasp/clang, ISC-Lizenz,
 *   ca. 104 MB, gepackt ca. 27 MB). Liegt unter /lt4/clang/<version>/.
 * - Rust: der Rust-Interpreter Miri als WebAssembly samt Standardbibliothek
 *   (Build aus dem Projekt "rubri", MIT/Apache-2.0, ca. 150 MB, gepackt ca.
 *   54 MB). Wird beim Bauen einmal geladen, per SHA-256 geprüft und unter
 *   /lt4/rust/<version>/ abgelegt. Schlägt das Laden fehl, baut der Build
 *   trotzdem; Rust meldet dann "auf diesem Server nicht installiert".
 *
 * Die Web-Version liefert die Dateien selbst aus (Schulnetz, Datenschutz).
 * Große Dateien bekommen eine .gz-Fassung daneben (der Server schickt sie
 * gepackt). Die LT4-Docs-App bündelt sie nicht (Installer bliebe sonst
 * riesig), sondern lädt sie bei Bedarf aus dem Netz (`selfHost: false`).
 *
 * Abschalten (z. B. für schnelle Test-Builds): LT4_RUST=off.
 */
import type { Plugin } from "vite";
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";
import { createRequire } from "node:module";

const CLANG_FILES = ["bundle.js", "llvm.core.wasm", "llvm.core2.wasm", "llvm.core3.wasm", "llvm.core4.wasm", "llvm-resources.tar"];

/** Fester Stand von rubri (Miri für WebAssembly, Rust nightly 2024-06) */
const RUST_COMMIT = "00de75bcec3d8cf5156aef2382c738cbfe069986";
const RUST_VERSION = "miri-20240615";
const RUST_REMOTE = `https://raw.githubusercontent.com/LyonSyonII/rubri/${RUST_COMMIT}/example/public/wasm-rustc/`;
const RUST_WASM_REMOTE = "bin/miri.opt.1718474653.wasm";
const RUST_LIB_REMOTE = "lib/rustlib/x86_64-unknown-linux-gnu/lib/";

/** Name, Größe, SHA-256 */
const RUST_FILES: [string, number, string][] = [
  ["miri.wasm", 47210125, "f798916b905aa271292b124e3afceaf4d9f0109a29d2aeb8b027e0d0616f24a5"],
  ["libaddr2line-b8754aeb03c02354.rlib", 430940, "6a40c89085041fe27c17d6458e20fc2eef1bfecfa758de9696fc3c0bd6bc9d9b"],
  ["libadler-05c3545f6cd12159.rlib", 49972, "f43096f3192382812e3340623401347b34de99dcec95f77a02224514bb027476"],
  ["liballoc-0dab879bc41cd6bd.rlib", 5628610, "184a1e737a3d4c4327ff8b3c7eab06f8b8a0c3c7266f45652e516c93cb6f459d"],
  ["libcfg_if-c7fd2cef50341546.rlib", 9270, "d47c3e7fc84dedef557705b7b371e780610eb01790bcb9025d0dd5d8bee3a874"],
  ["libcompiler_builtins-a99947d020d809d6.rlib", 1414176, "32fceaf5f383a3815c40ceea1ff90ba3da51f7cd8aa87f5bd6e31d3ac389c9af"],
  ["libcore-4b8e8a815d049db3.rlib", 46461066, "cc0c9075d213bf42ff0295b59281d431096d184eabaa26cf8e37430cd00a811a"],
  ["libgetopts-bbb75529e85d129d.rlib", 613676, "c05e3857ac7ab52a78b3b13563d1311b6d3767776ec0f8efb8ad00c2393488f7"],
  ["libgimli-598847d27d7a3cbf.rlib", 6504952, "10b1e83f562130d01d2d9beefe7097229dc3d46f842b5cf235224570f1a9668f"],
  ["libhashbrown-d2ff91fdf93cacb2.rlib", 1489138, "0ab528c65543f5cecf6b2aa938db18c0e3e4c15f98d1768a3fac9e3a3c101400"],
  ["liblibc-dc63949c664c3fce.rlib", 3259674, "2b97915e7100402f8f585b99cfef407b453e2b36f6408163143a23845b0def55"],
  ["libmemchr-2d3a423be1a6cb96.rlib", 1035988, "6e937bedc0333f6cc13e680909562a0ac0e1ecb02998b1061e6f38db4f117507"],
  ["libminiz_oxide-b109506a0ccc4c6a.rlib", 448294, "425a25c0e4185d1999137c538a0664846a8d5fd44f144b6cc3b586dc5a33790c"],
  ["libobject-7b48def7544c748b.rlib", 8334806, "8c5b5cbcb09dc054f5525639e9a587389a75b09cf6b6d38345fcab97a27693cb"],
  ["libpanic_abort-c93441899b93b849.rlib", 10356, "4342a4ebbf9f7e6efc469b5eb2f8c0e3e0a3c56321a7521375275806415b9f1e"],
  ["libpanic_unwind-11d9ba05b60bf694.rlib", 30462, "27b33fdfbc896cfbd31ac958183f9cd5730a010fa906637b2ed49b0005793e49"],
  ["libproc_macro-1a7f7840bb9983dc.rlib", 3643370, "9c088a784d9d810f02ee3450984088a768a1215f1395d624b5c0071c0713e9a1"],
  ["librustc_demangle-59342a335246393d.rlib", 685706, "4559ede5556ccc418e0b8f2934c916a3f4d59c0b08c9e676d9e920c2df3e455c"],
  ["librustc_std_workspace_alloc-552b185085090ff6.rlib", 5620, "5ac4cd9b4a3c75a201b6716fea4c6c2f0326972d0f2cf8443eb21573d86abd54"],
  ["librustc_std_workspace_core-5d8a121daa7eeaa9.rlib", 8170, "9084702378a777ce7400903ca1f4f475c275c1cbe79abc7c175ccb0e66045ad7"],
  ["librustc_std_workspace_std-97f43841ce452f7d.rlib", 9904, "f517d17fa641f0006d2908e4109b42c7d8c37581a7cd213d87eba58d5d91a6ae"],
  ["libstd-bdedb7706a556da2.rlib", 13351706, "bbed378603a6f70c0972bee550d91d24400bed3ac918d66157942381e51b16ca"],
  ["libstd-bdedb7706a556da2.so", 10694856, "eaa9d53bfda9523b06551f1a78a0b7f7d90a12da75f527da8873f163d3099087"],
  ["libstd_detect-cca21eebc4281add.rlib", 463752, "6ea9750164e9c27a5c853c74c5e67972a559af68c4a0aa05e46e236a523481ea"],
  ["libsysroot-f654e185be3ffebd.rlib", 5608, "616c307f032c5e10cb0b49c22b060a1f85f98f919b630b4725a21d4b92940bc6"],
  ["libtest-f06fa3fbc201c558.rlib", 4417108, "8713293465d9056b368e66017f2697803dac29b5f92b167e3f4f39e90c4bc606"],
  ["libunicode_width-19a0dcd589fa0877.rlib", 43832, "5dbf55bd424b4c6156a646391d6b590526486a804936d9531c4e7ae2f4b78b47"],
  ["libunwind-747b693f90af9445.rlib", 36798, "ec66356410ce304b664a0d6baad970e111231fb22337be9906af08944b338b2e"],
];

export type Lt4CompilersConfig = {
  clang: { base: string; version: string };
  rust: {
    /** Wo miri.wasm liegt */
    wasmUrl: string;
    /** Ordner der Bibliotheken (mit / am Ende) */
    libBase: string;
    libs: string[];
    /** Liste, ob Rust installiert ist (nur selbst ausgeliefert), sonst leer */
    manifestUrl: string;
    version: string;
    totalBytes: number;
  };
};

function clangDir(): string {
  // Das Paket gibt nur gen/bundle.js frei (kein package.json in "exports")
  const require = createRequire(import.meta.url);
  return path.dirname(require.resolve("@yowasp/clang"));
}

function clangVersion(): string {
  return JSON.parse(fs.readFileSync(path.join(clangDir(), "..", "package.json"), "utf8")).version;
}

const sha256 = (buf: Buffer) => crypto.createHash("sha256").update(buf).digest("hex");

function rustCacheDir(): string {
  return path.resolve(import.meta.dirname, "node_modules", ".cache", "lt4-rust", RUST_VERSION);
}

/** Lädt die Rust-Dateien (einmal, dann aus dem Cache). true = vollständig. */
async function ensureRust(log: (m: string) => void): Promise<boolean> {
  const dir = rustCacheDir();
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, size, hash] of RUST_FILES) {
    const file = path.join(dir, name);
    if (fs.existsSync(file) && fs.statSync(file).size === size) continue;
    const url = RUST_REMOTE + (name === "miri.wasm" ? RUST_WASM_REMOTE : RUST_LIB_REMOTE + name);
    let buf: Buffer | null = null;
    for (let attempt = 1; attempt <= 3 && !buf; attempt++) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        buf = Buffer.from(await res.arrayBuffer());
      } catch (e: any) {
        log(`Rust: ${name} konnte nicht geladen werden (${e?.message ?? e}), Versuch ${attempt}/3`);
      }
    }
    if (!buf) return false;
    if (sha256(buf) !== hash) {
      log(`Rust: Prüfsumme von ${name} stimmt nicht – Rust wird nicht eingebaut.`);
      return false;
    }
    fs.writeFileSync(file, buf);
  }
  return true;
}

function writeGz(file: string) {
  const data = fs.readFileSync(file);
  fs.writeFileSync(`${file}.gz`, zlib.gzipSync(data, { level: 7 }));
}

const MIME: Record<string, string> = {
  ".js": "text/javascript",
  ".wasm": "application/wasm",
  ".json": "application/json",
};

export function lt4Compilers(opts: { selfHost?: boolean } = {}): Plugin {
  const selfHost = opts.selfHost !== false;
  const cDir = clangDir();
  const cVersion = clangVersion();
  const clangBase = selfHost ? `/lt4/clang/${cVersion}/` : `https://cdn.jsdelivr.net/npm/@yowasp/clang@${cVersion}/gen/`;
  const rustBase = `/lt4/rust/${RUST_VERSION}/`;
  const rustLibs = RUST_FILES.map((f) => f[0]).filter((n) => n !== "miri.wasm");
  const config: Lt4CompilersConfig = {
    clang: { base: clangBase, version: cVersion },
    rust: selfHost
      ? {
          wasmUrl: `${rustBase}miri.wasm`,
          libBase: rustBase,
          libs: rustLibs,
          manifestUrl: `${rustBase}manifest.json`,
          version: RUST_VERSION,
          totalBytes: RUST_FILES.reduce((a, f) => a + f[1], 0),
        }
      : {
          wasmUrl: RUST_REMOTE + RUST_WASM_REMOTE,
          libBase: RUST_REMOTE + RUST_LIB_REMOTE,
          libs: rustLibs,
          manifestUrl: "",
          version: RUST_VERSION,
          totalBytes: RUST_FILES.reduce((a, f) => a + f[1], 0),
        },
  };
  let outDir = "dist";
  let isBuild = false;
  return {
    name: "lt4-compilers",
    config(_cfg, env) {
      isBuild = env.command === "build";
      return { define: { __LT4_COMPILERS__: JSON.stringify(config) } };
    },
    configResolved(cfg) {
      outDir = path.resolve(cfg.root, cfg.build.outDir);
    },
    configureServer(server) {
      if (!selfHost) return;
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        let file: string | null = null;
        if (url.startsWith(clangBase) && CLANG_FILES.includes(url.slice(clangBase.length))) {
          file = path.join(cDir, url.slice(clangBase.length));
        } else if (url.startsWith(rustBase)) {
          const name = url.slice(rustBase.length);
          const cached = path.join(rustCacheDir(), name);
          if (name === "manifest.json") {
            if (!fs.existsSync(path.join(rustCacheDir(), "miri.wasm"))) return next();
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ version: RUST_VERSION }));
            return;
          }
          if (RUST_FILES.some((f) => f[0] === name) && fs.existsSync(cached)) file = cached;
        }
        if (!file) return next();
        res.setHeader("Content-Type", MIME[path.extname(file)] || "application/octet-stream");
        fs.createReadStream(file).pipe(res);
      });
    },
    async writeBundle() {
      if (!selfHost || !isBuild) return;
      const log = (m: string) => console.warn(`[lt4-compilers] ${m}`);
      // C/C++
      const cTarget = path.join(outDir, "lt4", "clang", cVersion);
      fs.mkdirSync(cTarget, { recursive: true });
      for (const f of CLANG_FILES) {
        const dst = path.join(cTarget, f);
        fs.copyFileSync(path.join(cDir, f), dst);
        if (fs.statSync(dst).size > 1_000_000) writeGz(dst);
      }
      // Rust
      if ((process.env.LT4_RUST || "").toLowerCase() === "off") {
        log("Rust übersprungen (LT4_RUST=off).");
        return;
      }
      const ok = await ensureRust(log);
      if (!ok) {
        log("Rust ist in diesem Build nicht enthalten.");
        return;
      }
      const rTarget = path.join(outDir, "lt4", "rust", RUST_VERSION);
      fs.mkdirSync(rTarget, { recursive: true });
      for (const [name] of RUST_FILES) {
        const dst = path.join(rTarget, name);
        fs.copyFileSync(path.join(rustCacheDir(), name), dst);
        if (fs.statSync(dst).size > 1_000_000) writeGz(dst);
      }
      fs.writeFileSync(path.join(rTarget, "manifest.json"), JSON.stringify({ version: RUST_VERSION }));
    },
  };
}
