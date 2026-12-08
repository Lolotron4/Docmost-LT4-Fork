// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Hilfsfunktionen für den ausführbaren Code-Block ("codeRun"). Der Code läuft
 * nur im Browser der Person, die auf "Ausführen" drückt (Python über Pyodide,
 * JavaScript in einem Web Worker) – nie auf dem Server. Alles, was der Block
 * braucht, steht in den Knoten-Attributen; keine Tabelle, keine Migration.
 */

export type CodeRunLanguage = 'python' | 'javascript' | 'html' | 'blocks' | 'c' | 'cpp' | 'rust';

export const CODE_RUN_LANGUAGES: CodeRunLanguage[] = ['python', 'javascript', 'html', 'blocks', 'c', 'cpp', 'rust'];

/** Sprachen, die vor dem Start übersetzt werden (Clang im Browser) */
export const CODE_RUN_COMPILED: CodeRunLanguage[] = ['c', 'cpp', 'rust'];

/** Kann der Prüfcode eines Tests auf das Programm zugreifen? (JS-Prüfcode bei HTML/Blöcken) */
export function codeRunSupportsCheck(language: CodeRunLanguage): boolean {
  return language === 'python' || language === 'javascript' || language === 'html' || language === 'blocks';
}

/** Sprache des Prüfcodes (für die Syntaxfarben) */
export function codeRunCheckLanguage(language: CodeRunLanguage): CodeRunLanguage {
  return language === 'python' ? 'python' : 'javascript';
}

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

/**
 * Ein Testfall einer Programmieraufgabe. Bestanden, wenn das Programm (mit den
 * Eingaben) ohne Fehler durchläuft, die Ausgabe passt (falls angegeben) und
 * der Prüfcode (falls angegeben) keinen Fehler wirft.
 */
export interface CodeTest {
  id: string;
  /** Kurzer Name, z. B. "Negative Zahlen" */
  name: string;
  /** Eingaben für input()/prompt(), eine pro Zeile */
  stdin: string;
  /** Erwartete Ausgabe – leer = Ausgabe egal */
  expectedOutput: string;
  compare: CodeRunCompare;
  /** Prüfcode, läuft nach dem Programm (z. B. assert quadrat(3) == 9) */
  check: string;
  points: number;
}

/** Was verschlüsselt in der Seite liegt (nur mit Schreibrecht lesbar). */
export interface CodeTaskSecret {
  tests: CodeTest[];
  /** Musterlösung (nur für die Lehrkraft) */
  solution: string;
}

/** Versteckte Tests: Inhalt verschlüsselt, nur Anzahl/Punkte lesbar. */
export interface CodeTaskHidden {
  count: number;
  points: number;
  /** Gibt es eine Musterlösung? */
  hasSolution: boolean;
  /** Verschlüsselt vom Server (AES-GCM), leer = nichts versteckt */
  sealed: string;
}

export type CodeTaskSaveMode = 'person' | 'group';

export interface CodeRunTask {
  /** Arbeitsauftrag über dem Code */
  instruction: string;
  /** Erwartete Ausgabe – leer = kein Prüfen-Knopf (einfache Aufgabe, ohne Tests) */
  expectedOutput: string;
  compare: CodeRunCompare;
  /** Sichtbare Tests (Lernende können sie selbst laufen lassen) */
  tests: CodeTest[];
  hidden: CodeTaskHidden;
  /** Abgabe einschalten (Punkte, Ergebnisübersicht, Notenübersicht) */
  submit: boolean;
  saveMode: CodeTaskSaveMode;
  /** Nur bei saveMode "group": erlaubte Gruppen (leer = alle) */
  groupIds: string[];
  /** Lernende sehen bei sichtbaren Tests erwartete und eigene Ausgabe */
  showDetails: boolean;
  /** Zeitlimit pro Test in Sekunden */
  testTimeLimitSec: number;
}

export const CODE_RUN_TIME_LIMITS = [5, 10, 30, 60, 120, 300];

export const DEFAULT_CODE_RUN_SETTINGS: CodeRunSettings = {
  readerEdit: true,
  lineNumbers: true,
  timeLimitSec: 30,
  hideCode: false,
};

export const EMPTY_CODE_TASK_HIDDEN: CodeTaskHidden = { count: 0, points: 0, hasSolution: false, sealed: '' };

export const CODE_TEST_TIME_LIMITS = [2, 5, 10, 30, 60];

export const DEFAULT_CODE_RUN_TASK: CodeRunTask = {
  instruction: '',
  expectedOutput: '',
  compare: 'trim',
  tests: [],
  hidden: { ...EMPTY_CODE_TASK_HIDDEN },
  submit: false,
  saveMode: 'person',
  groupIds: [],
  showDetails: true,
  testTimeLimitSec: 10,
};

/** Höchstwerte, damit Seiten nicht riesig werden */
export const CODE_TASK_MAX_TESTS = 50;
export const CODE_TASK_MAX_CODE_LENGTH = 100_000;
export const CODE_TASK_MAX_FEEDBACK_LENGTH = 5000;

export const CODE_RUN_STARTER: Record<CodeRunLanguage, string> = {
  python: 'name = input("Wie heißt du? ")\nprint(f"Hallo {name}!")\n\nfor i in range(1, 6):\n    print(i, "zum Quadrat ist", i * i)\n',
  javascript: 'const name = prompt("Wie heißt du?");\nconsole.log(`Hallo ${name}!`);\n\nfor (let i = 1; i <= 5; i++) {\n  console.log(i, "zum Quadrat ist", i * i);\n}\n',
  html: [
    '<!DOCTYPE html>',
    '<html lang="de">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <title>Meine Seite</title>',
    '  <style>',
    '    body { font-family: sans-serif; margin: 2rem; }',
    '    h1 { color: #1c7ed6; }',
    '    button { font-size: 1rem; padding: .4rem .8rem; }',
    '  </style>',
    '</head>',
    '<body>',
    '  <h1>Hallo Welt!</h1>',
    '  <p>Klicke auf den Knopf:</p>',
    '  <button id="knopf">Zählen</button>',
    '  <p id="anzeige">0</p>',
    '',
    '  <script>',
    '    let zaehler = 0;',
    '    document.getElementById("knopf").addEventListener("click", () => {',
    '      zaehler++;',
    '      document.getElementById("anzeige").textContent = zaehler;',
    '      console.log("Geklickt:", zaehler);',
    '    });',
    '  </script>',
    '</body>',
    '</html>',
    '',
  ].join('\n'),
  blocks: JSON.stringify({
    blocks: {
      languageVersion: 0,
      blocks: [
        {
          type: 'lt4_start',
          x: 30,
          y: 30,
          next: {
            block: {
              type: 'lt4_say',
              inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: 'Hallo! Ich zeichne ein Quadrat.' } } } },
              next: {
                block: {
                  type: 'lt4_pen_down',
                  next: {
                    block: {
                      type: 'controls_repeat_ext',
                      inputs: {
                        TIMES: { shadow: { type: 'math_number', fields: { NUM: 4 } } },
                        DO: {
                          block: {
                            type: 'lt4_move',
                            inputs: { STEPS: { shadow: { type: 'math_number', fields: { NUM: 100 } } } },
                            next: {
                              block: {
                                type: 'lt4_turn',
                                fields: { DIR: 'right' },
                                inputs: { DEG: { shadow: { type: 'math_number', fields: { NUM: 90 } } } },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      ],
    },
  }),
  c: '#include <stdio.h>\n\nint main(void) {\n    char name[100];\n    printf("Wie heißt du? ");\n    scanf("%99s", name);\n    printf("Hallo %s!\\n", name);\n\n    for (int i = 1; i <= 5; i++) {\n        printf("%d zum Quadrat ist %d\\n", i, i * i);\n    }\n    return 0;\n}\n',
  cpp: '#include <iostream>\n#include <string>\n\nint main() {\n    std::string name;\n    std::cout << "Wie heißt du? ";\n    std::cin >> name;\n    std::cout << "Hallo " << name << "!" << std::endl;\n\n    for (int i = 1; i <= 5; i++) {\n        std::cout << i << " zum Quadrat ist " << i * i << std::endl;\n    }\n    return 0;\n}\n',
  rust: 'use std::io;\n\nfn main() {\n    println!("Wie heißt du?");\n    let mut name = String::new();\n    io::stdin().read_line(&mut name).unwrap();\n    println!("Hallo {}!", name.trim());\n\n    for i in 1..=5 {\n        println!("{} zum Quadrat ist {}", i, i * i);\n    }\n}\n',
};

export const CODE_RUN_LANGUAGE_LABEL: Record<CodeRunLanguage, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  html: 'HTML',
  blocks: 'Blöcke',
  c: 'C',
  cpp: 'C++',
  rust: 'Rust',
};

/** Dateiname im Fehlertext des Compilers */
export const CODE_RUN_FILENAME: Record<CodeRunLanguage, string> = {
  python: 'main.py',
  javascript: 'main.js',
  html: 'index.html',
  blocks: 'main.js',
  c: 'main.c',
  cpp: 'main.cpp',
  rust: 'main.rs',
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
  if (s === 'html' || s === 'htm') return 'html';
  if (s === 'blocks' || s === 'blockly') return 'blocks';
  if (s === 'c') return 'c';
  if (s === 'cpp' || s === 'c++' || s === 'cxx') return 'cpp';
  if (s === 'rust' || s === 'rs') return 'rust';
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

const normCompare = (v: unknown): CodeRunCompare => (v === 'exact' || v === 'contains' ? v : 'trim');

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function normalizeCodeTestPoints(v: unknown, def = 1): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return def;
  return Math.min(100, Math.round(n * 2) / 2);
}

export function normalizeCodeTest(v: unknown, index = 0): CodeTest {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CodeTest>;
  return {
    id: typeof o.id === 'string' && o.id ? o.id.slice(0, 64) : `t${index + 1}`,
    name: str(o.name).slice(0, 200),
    stdin: str(o.stdin),
    expectedOutput: str(o.expectedOutput),
    compare: normCompare(o.compare),
    check: str(o.check),
    points: normalizeCodeTestPoints(o.points),
  };
}

export function normalizeCodeTests(v: unknown): CodeTest[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.slice(0, CODE_TASK_MAX_TESTS).map((t, i) => {
    const test = normalizeCodeTest(t, i);
    // doppelte IDs (z. B. kopierte Tests) eindeutig machen
    let id = test.id;
    let n = 2;
    while (seen.has(id)) id = `${test.id}-${n++}`;
    seen.add(id);
    return { ...test, id };
  });
}

export function normalizeCodeTaskHidden(v: unknown): CodeTaskHidden {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CodeTaskHidden>;
  const sealed = str(o.sealed);
  if (!sealed) return { ...EMPTY_CODE_TASK_HIDDEN, hasSolution: false };
  const count = Math.max(0, Math.min(CODE_TASK_MAX_TESTS, Math.round(Number(o.count) || 0)));
  const points = Math.max(0, Number(o.points) || 0);
  return { count, points, hasSolution: o.hasSolution === true, sealed };
}

export function normalizeCodeTaskSecret(v: unknown): CodeTaskSecret {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<CodeTaskSecret>;
  return { tests: normalizeCodeTests(o.tests), solution: str(o.solution).slice(0, CODE_TASK_MAX_CODE_LENGTH) };
}

export function normalizeCodeRunTask(v: unknown): CodeRunTask {
  let raw: unknown = v;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<CodeRunTask>;
  const limit = Math.round(Number(o.testTimeLimitSec));
  return {
    instruction: str(o.instruction),
    expectedOutput: str(o.expectedOutput),
    compare: normCompare(o.compare),
    tests: normalizeCodeTests(o.tests),
    hidden: normalizeCodeTaskHidden(o.hidden),
    submit: o.submit === true,
    saveMode: o.saveMode === 'group' ? 'group' : 'person',
    groupIds: Array.isArray(o.groupIds) ? o.groupIds.filter((g) => typeof g === 'string') : [],
    showDetails: o.showDetails !== false,
    testTimeLimitSec: Number.isFinite(limit) && limit >= 1 ? Math.min(limit, 120) : DEFAULT_CODE_RUN_TASK.testTimeLimitSec,
  };
}

/** Hat der Block Tests (sichtbar oder versteckt)? */
export function codeTaskHasTests(task: CodeRunTask): boolean {
  return task.tests.length > 0 || task.hidden.count > 0;
}

/** Erreichbare Punkte (sichtbare + versteckte Tests). */
export function codeTaskMaxPoints(task: CodeRunTask): number {
  const visible = task.tests.reduce((s, t) => s + (t.points || 0), 0);
  return Math.round((visible + (task.hidden.points || 0)) * 2) / 2;
}

/** Ergebnis eines Tests, wie es gespeichert wird. */
export interface CodeTestResult {
  id: string;
  passed: boolean;
  /** true = versteckter Test (Lernende sehen keine Details) */
  hidden?: boolean;
  /** Kurzer Grund, z. B. "output" | "error" | "check" | "input" | "timeout" */
  reason?: string;
  /** Meldung (Fehlertext, Abweichung) – bei versteckten Tests nur für die Lehrkraft */
  message?: string;
  /** Ausgabe des Programms (gekürzt) */
  output?: string;
}

export function normalizeCodeTestResults(v: unknown): CodeTestResult[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, CODE_TASK_MAX_TESTS * 2).map((r: any) => ({
    id: str(r?.id).slice(0, 80),
    passed: r?.passed === true,
    ...(r?.hidden === true ? { hidden: true } : {}),
    ...(typeof r?.reason === 'string' ? { reason: r.reason.slice(0, 40) } : {}),
    ...(typeof r?.message === 'string' ? { message: r.message.slice(0, 2000) } : {}),
    ...(typeof r?.output === 'string' ? { output: r.output.slice(0, 4000) } : {}),
  }));
}

/**
 * Punkte aus Testergebnissen: Summe der Punkte aller bestandenen Tests. Tests,
 * zu denen kein Ergebnis vorliegt, zählen als nicht bestanden.
 */
export function codeTaskScore(
  visible: CodeTest[],
  hidden: CodeTest[],
  results: CodeTestResult[],
): { points: number; maxPoints: number; passed: number; total: number } {
  const passedVisible = new Set(results.filter((r) => r.passed && !r.hidden).map((r) => r.id));
  const passedHidden = new Set(results.filter((r) => r.passed && r.hidden).map((r) => r.id));
  let points = 0;
  let maxPoints = 0;
  let passed = 0;
  for (const t of visible) {
    maxPoints += t.points;
    if (passedVisible.has(t.id)) {
      points += t.points;
      passed++;
    }
  }
  for (const t of hidden) {
    maxPoints += t.points;
    if (passedHidden.has(t.id)) {
      points += t.points;
      passed++;
    }
  }
  const r2 = (n: number) => Math.round(n * 2) / 2;
  return { points: r2(points), maxPoints: r2(maxPoints), passed, total: visible.length + hidden.length };
}

/** Einfache Aufgabe (nur erwartete Ausgabe) in einen ersten Test umwandeln. */
export function codeTaskWithLegacyAsTest(task: CodeRunTask, stdin = ''): CodeRunTask {
  if (!task.expectedOutput.trim() || task.tests.length) return task;
  return {
    ...task,
    expectedOutput: '',
    tests: [
      {
        id: 't1',
        name: '',
        stdin,
        expectedOutput: task.expectedOutput,
        compare: task.compare,
        check: '',
        points: 1,
      },
    ],
  };
}

export function formatCodePoints(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '–';
  return String(Math.round(Number(n) * 2) / 2).replace('.', ',');
}

export type CodeTaskStatus = 'draft' | 'submitted' | 'returned' | 'graded';

/** Abgegeben oder bewertet: Code nicht mehr änderbar. */
export function codeTaskIsLocked(status: CodeTaskStatus | null | undefined): boolean {
  return status === 'submitted' || status === 'graded';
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
export function codeRunOutputMatches(output: string, task: Pick<CodeRunTask, 'expectedOutput' | 'compare'>): boolean {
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
  if (language === 'blocks') return /"lt4_ask"/.test(code || '');
  if (language === 'c') return /\b(scanf|getchar|fgets|getline|gets)\s*\(/.test(code || '');
  if (language === 'cpp') return /\b(cin|getline|scanf|getchar)\b/.test(code || '');
  if (language === 'rust') return /\bstdin\s*\(/.test(code || '');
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
  const lang = normalizeCodeRunLanguage(language);
  const head = `▶ ${title || CODE_RUN_LANGUAGE_LABEL[lang]}`;
  if (lang === 'blocks') return `${head}\n${codeRunBlocksSummary(code)}`.trim();
  return code ? `${head}\n${code}` : head;
}

/**
 * Blockprogramm als lesbarer Text (Suche, Export, Druck): die Texte und
 * Zahlen der Blöcke, ohne den gespeicherten JSON-Aufbau.
 */
export function codeRunBlocksSummary(code: string): string {
  let data: any;
  try {
    data = JSON.parse(code || '{}');
  } catch {
    return '';
  }
  const words: string[] = [];
  const visit = (v: any) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach(visit);
    if (v.fields && typeof v.fields === 'object') {
      for (const f of Object.values(v.fields)) {
        if (typeof f === 'string' && f.trim()) words.push(f.trim());
        else if (typeof f === 'number') words.push(String(f));
      }
    }
    for (const [k, x] of Object.entries(v)) if (k !== 'fields') visit(x);
  };
  visit(data?.blocks);
  return words.length ? `[Blockprogramm] ${words.join(' · ')}`.slice(0, 2000) : '[Blockprogramm]';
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
