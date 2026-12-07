// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Vite-Plugin für den ausführbaren Code-Block: legt den Python-Kern (Pyodide,
 * ca. 13 MB) unter /lt4/pyodide/<version>/ in den Build, damit Python ohne
 * fremden Server startet (Datenschutz, Schulnetz, Offline-App). Nur
 * Zusatzpakete wie numpy/matplotlib kommen bei Bedarf vom Pyodide-CDN.
 * Wird von apps/client und apps/client-app genutzt.
 */
import type { Plugin } from "vite";
import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";

const FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const MIME: Record<string, string> = {
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".zip": "application/zip",
  ".json": "application/json",
};

function pyodideDir(): string {
  const require = createRequire(import.meta.url);
  return path.dirname(require.resolve("pyodide/package.json"));
}

export function lt4Pyodide(): Plugin {
  const dir = pyodideDir();
  const version: string = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
  const base = `/lt4/pyodide/${version}/`;
  let outDir = "dist";
  return {
    name: "lt4-pyodide",
    config() {
      return {
        define: {
          __LT4_PYODIDE__: JSON.stringify({
            path: base,
            cdn: `https://cdn.jsdelivr.net/pyodide/v${version}/full/`,
            version,
          }),
        },
      };
    },
    configResolved(cfg) {
      outDir = path.resolve(cfg.root, cfg.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        if (!url.startsWith(base)) return next();
        const name = url.slice(base.length);
        if (!FILES.includes(name)) return next();
        res.setHeader("Content-Type", MIME[path.extname(name)] || "application/octet-stream");
        fs.createReadStream(path.join(dir, name)).pipe(res);
      });
    },
    writeBundle() {
      const target = path.join(outDir, "lt4", "pyodide", version);
      fs.mkdirSync(target, { recursive: true });
      for (const f of FILES) fs.copyFileSync(path.join(dir, f), path.join(target, f));
    },
  };
}
