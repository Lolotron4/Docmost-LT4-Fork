// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Hilfsfunktionen für den ausführbaren Code-Block ("codeRun"). Der Code läuft
 * nur im Browser der Person, die auf "Ausführen" drückt (Python über Pyodide,
 * JavaScript in einem Web Worker) – nie auf dem Server. Alles, was der Block
 * braucht, steht in den Knoten-Attributen; keine Tabelle, keine Migration.
 */

export type CodeRunLanguage = 'python' | 'javascript';

export const CODE_RUN_LANGUAGES: CodeRunLanguage[] = ['python', 'javascript'];

export interface CodeRunSettings {
  /** Lesende dürfen den Code in einer eigenen Kopie ändern und ausführen. */
  readerEdit: boolean;
  /** Zeilennummern anzeigen */
  lineNumbers: boolean;
  /** Abbruch nach so vielen Sekunden (Endlosschleifen) */
  timeLimitSec: number;
  /** Code für Lesende einklappen (nur Ausgabe zeigen, z. B. für Vorführungen) */
  hideCode: boolean;
}

export type CodeRunCompare = 'exact' | 'trim' | 'contains';

export interface CodeRunTask {
  /** Arbeitsauftrag über dem Code */
  instruction: string;
  /** Erwartete Ausgabe – leer = kein Prüfen-Knopf */
  expectedOutput: string;
  compare: CodeRunCompare;
}

export const CODE_RUN_TIME_LIMITS = [5, 10, 30, 60, 120, 300];

export const DEFAULT_CODE_RUN_SETTINGS: CodeRunSettings = {
  readerEdit: true,
  lineNumbers: true,
  timeLimitSec: 30,
  hideCode: false,
};

export const DEFAULT_CODE_RUN_TASK: CodeRunTask = {
  instruction: '',
  expectedOutput: '',
  compare: 'trim',
};

export const CODE_RUN_STARTER: Record<CodeRunLanguage, string> = {
  python: 'name = input("Wie heißt du? ")\nprint(f"Hallo {name}!")\n\nfor i in range(1, 6):\n    print(i, "zum Quadrat ist", i * i)\n',
  javascript: 'const name = prompt("Wie heißt du?");\nconsole.log(`Hallo ${name}!`);\n\nfor (let i = 1; i <= 5; i++) {\n  console.log(i, "zum Quadrat ist", i * i);\n}\n',
};

export const CODE_RUN_LANGUAGE_LABEL: Record<CodeRunLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
};

export function createCodeRunId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export function normalizeCodeRunLanguage(v: unknown): CodeRunLanguage {
  const s = String(v ?? '').toLowerCase();
  if (s === 'javascript' || s === 'js') return 'javascript';
  return 'python';
}

export function normalizeCodeRunSettings(v: unknown): CodeRunSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CodeRunSettings>;
  const limit = Math.round(Number(o.timeLimitSec));
  return {
    readerEdit: o.readerEdit !== false,
    lineNumbers: o.lineNumbers !== false,
    timeLimitSec: Number.isFinite(limit) && limit >= 1 ? Math.min(limit, 600) : DEFAULT_CODE_RUN_SETTINGS.timeLimitSec,
    hideCode: o.hideCode === true,
  };
}

export function normalizeCodeRunTask(v: unknown): CodeRunTask {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CodeRunTask>;
  const compare: CodeRunCompare =
    o.compare === 'exact' || o.compare === 'contains' ? o.compare : 'trim';
  return {
    instruction: typeof o.instruction === 'string' ? o.instruction : '',
    expectedOutput: typeof o.expectedOutput === 'string' ? o.expectedOutput : '',
    compare,
  };
}

/** Zeilenenden vereinheitlichen, Leerzeichen am Zeilenende und Leerzeilen am Ende weg. */
function tidy(s: string) {
  return s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

/** Stimmt die Ausgabe mit der erwarteten überein? */
export function codeRunOutputMatches(output: string, task: CodeRunTask): boolean {
  const expected = task.expectedOutput ?? '';
  if (!expected.trim()) return false;
  const out = String(output ?? '');
  if (task.compare === 'exact') return out.replace(/\r\n?/g, '\n') === expected.replace(/\r\n?/g, '\n');
  if (task.compare === 'contains') return tidy(out).includes(tidy(expected));
  return tidy(out) === tidy(expected);
}

/**
 * Erste abweichende Zeile (1-basiert) für den Hinweis "Ab Zeile N weicht die
 * Ausgabe ab". null, wenn gleich.
 */
export function codeRunFirstDiffLine(output: string, expected: string): number | null {
  const a = tidy(output).split('\n');
  const b = tidy(expected).split('\n');
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if ((a[i] ?? null) !== (b[i] ?? null)) return i + 1;
  }
  return null;
}

/** Eingaben (eine pro Zeile) in eine Liste. Leere Eingabe = keine Zeilen. */
export function splitCodeRunInput(stdin: string): string[] {
  if (!stdin) return [];
  const lines = String(stdin).replace(/\r\n?/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Nutzt der Code Eingaben (input() bzw. prompt())? */
export function codeRunUsesInput(language: CodeRunLanguage, code: string): boolean {
  if (language === 'python') return /\binput\s*\(/.test(code || '');
  return /\bprompt\s*\(/.test(code || '');
}

/** Python-Pakete, die Pyodide nachladen muss (für den Hinweis "Lade numpy …"). */
export function codeRunPythonImports(code: string): string[] {
  const found = new Set<string>();
  const re = /^\s*(?:from\s+([A-Za-z_][\w]*)[\w.]*\s+import|import\s+([A-Za-z_][\w., \t]*))/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code || ''))) {
    if (m[1]) found.add(m[1]);
    else if (m[2]) {
      m[2].split(',').forEach((part) => {
        const name = part.trim().split(/\s+/)[0]?.split('.')[0];
        if (name) found.add(name);
      });
    }
  }
  return Array.from(found);
}

/** Text für Suche, Export und Druck. */
export function codeRunToPlainText(title: string, language: CodeRunLanguage, code: string): string {
  const head = `▶ ${title || CODE_RUN_LANGUAGE_LABEL[normalizeCodeRunLanguage(language)]}`;
  return code ? `${head}\n${code}` : head;
}

export interface CodeRunErrorInfo {
  /** Bereinigte Fehlermeldung (ohne Pyodide-interne Zeilen) */
  text: string;
  /** Fehlerart, z. B. "NameError" */
  type: string;
  /** Zeile im Programm (1-basiert) oder null */
  line: number | null;
}

/**
 * Python-Traceback aufräumen: nur Zeilen aus dem eigenen Programm
 * (`filename`) behalten, damit Schülerinnen und Schüler nicht von
 * Pyodide-internen Dateien abgelenkt werden.
 */
export function cleanPythonTraceback(message: string, filename = 'main.py'): CodeRunErrorInfo {
  const lines = String(message ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const out: string[] = [];
  let line: number | null = null;
  let keep = false;
  let inFrames = false;
  const tail: string[] = [];
  for (const l of lines) {
    if (/^Traceback \(most recent call last\):/.test(l)) {
      inFrames = true;
      continue;
    }
    const frame = /^ {2}File "([^"]*)", line (\d+)/.exec(l);
    if (frame) {
      inFrames = true;
      keep = frame[1] === filename;
      if (keep) {
        line = Number(frame[2]);
        out.push(l.replace(/, in <module>$/, ''));
      }
      continue;
    }
    if (inFrames && /^ {4}/.test(l)) {
      if (keep) out.push(l);
      continue;
    }
    inFrames = false;
    tail.push(l);
  }
  const last = [...tail].reverse().find((l) => l.trim()) ?? '';
  const typeMatch = /^([A-Za-z_][\w.]*)(?::|$)/.exec(last);
  const type = typeMatch ? typeMatch[1].split('.').pop()! : 'Error';
  const head = out.length ? ['Traceback (most recent call last):', ...out] : [];
  return { text: [...head, ...tail].join('\n'), type, line };
}

/** JavaScript-Fehler: Zeile aus dem Stack ("main.js:3:7") lesen. */
export function jsErrorLine(stack: string | undefined, offset = 0, filename = 'main.js'): number | null {
  if (!stack) return null;
  const re = new RegExp(`${filename.replace('.', '\\.')}:(\\d+)(?::\\d+)?`);
  const m = re.exec(stack);
  if (!m) return null;
  const n = Number(m[1]) - offset;
  return n >= 1 ? n : null;
}
