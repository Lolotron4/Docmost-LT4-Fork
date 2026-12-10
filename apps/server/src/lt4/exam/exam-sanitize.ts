// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Prüfungsmodus: Seiteninhalt ohne Lösungen.
//
// Während der Prüfung bekommen Teilnehmende nicht das echte Dokument (die
// Lösungen stehen in den Knotenattributen), sondern eine bereinigte Kopie.
// Ausgewertet wird weiter auf dem Server gegen den echten Inhalt.
import {
  formatEquation,
  normalizeClozeAnswer,
  parseCloze,
  parseEquation,
  blankNetDevice,
  normalizeNetDevices,
} from '@docmost/editor-ext';

type Json = Record<string, any>;

function escapeCloze(value: string) {
  return value.replace(/\[/g, '\\[').replace(/\]/g, '\\]');
}

function shuffled<T>(list: T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Lückentext: Antworten in den Lücken ersetzen. Mit Wortliste bzw.
 * Auswahlmenü bleiben dieselben Wörter sichtbar, aber zufällig auf die Lücken
 * verteilt (die Ansicht baut die Liste aus den Lücken). Sonst nur Platzhalter.
 */
export function maskClozeText(
  text: unknown,
  opts: { keepWords: boolean },
  random: () => number = Math.random,
): string {
  const segments = parseCloze(typeof text === 'string' ? text : '');
  const words: string[] = [];
  const seen = new Set<string>();
  for (const s of segments) {
    if (s.type !== 'gap') continue;
    const w = s.answers[0];
    const key = normalizeClozeAnswer(w, true);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    words.push(w.trim());
  }
  const pool = opts.keepWords && words.length ? shuffled(words, random) : [];
  let gap = 0;
  return segments
    .map((s) => {
      if (s.type === 'text') return escapeCloze(s.value);
      const placeholder = pool.length ? pool[gap % pool.length] : '…';
      gap += 1;
      return `[${escapeCloze(placeholder)}]`;
    })
    .join('');
}

function parseMaybeJson(value: unknown): any {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

/** Gleiche Form wie vorher (Objekt bleibt Objekt, JSON-Text bleibt Text). */
function keepShape(original: unknown, value: any) {
  return typeof original === 'string' ? JSON.stringify(value) : value;
}

function sanitizeAttrs(type: string, attrs: Json, random: () => number): Json {
  const a: Json = { ...attrs };
  switch (type) {
    case 'cloze': {
      const keepWords = a.showWordBank !== false || a.inputMode === 'select';
      a.text = maskClozeText(a.text, { keepWords }, random);
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'quiz': {
      const questions = parseMaybeJson(a.questions);
      if (Array.isArray(questions)) {
        a.questions = keepShape(
          a.questions,
          questions.map((q: any) => ({
            ...q,
            explanation: '',
            options: Array.isArray(q?.options)
              ? q.options.map((o: any) => ({ ...o, correct: false }))
              : q?.options,
          })),
        );
      }
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'matching': {
      const items = parseMaybeJson(a.items);
      if (Array.isArray(items)) {
        const cleaned = items.map((it: any) => ({ ...it, targetId: null }));
        // Reihenfolge: die Liste selbst ist die Lösung -> mischen
        a.items = keepShape(a.items, a.kind === 'order' ? shuffled(cleaned, random) : cleaned);
      }
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'freetext': {
      a.sampleSolution = '';
      return a;
    }
    case 'mathtask': {
      a.allowCheck = false;
      a.allowSolution = false;
      a.allowNewNumbers = false;
      return a;
    }
    case 'plot': {
      const task = parseMaybeJson(a.task);
      if (task && typeof task === 'object') {
        a.task = keepShape(a.task, { ...task, allowCheck: false, allowSolution: false });
      }
      return a;
    }
    case 'codeRun': {
      const task = parseMaybeJson(a.task);
      if (task && typeof task === 'object') {
        // Versteckte Tests/Musterlösung (verschlüsselt) gar nicht erst ausliefern
        const hidden = task.hidden && typeof task.hidden === 'object' ? { ...task.hidden, sealed: '', hasSolution: false } : task.hidden;
        a.task = keepShape(a.task, { ...task, expectedOutput: '', ...(hidden ? { hidden } : {}) });
      }
      return a;
    }
    case 'chemeq': {
      // Aufgaben-Gleichungen ohne Koeffizienten ausliefern
      const equations = parseMaybeJson(a.equations);
      if (Array.isArray(equations)) {
        a.equations = keepShape(
          a.equations,
          equations.map((eq: any) => {
            if (!eq?.task || typeof eq.text !== 'string') return eq;
            const parsed = parseEquation(eq.text);
            if (parsed.error) return eq;
            const all = [...parsed.left, ...parsed.right];
            return { ...eq, text: formatEquation(parsed, all.map(() => null)) };
          }),
        );
      }
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'molecule': {
      if (a.task === 'name') {
        a.name = '';
        a.acceptedNames = '';
        a.showName = false;
      }
      if (a.task === 'formula') a.showFormula = false;
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'physcalc': {
      a.allowCheck = false;
      a.allowSolution = false;
      return a;
    }
    case 'circuit': {
      // Lösungen ergeben sich aus der Schaltung: während der Prüfung keine
      // Messwerte, kein Ausprobieren, kein Prüfen/Lösung
      a.allowCheck = false;
      a.allowSolution = false;
      a.allowExplore = false;
      if (a.taskMode) a.hideReadings = true;
      return a;
    }
    case 'network': {
      // Vorhersage-Fragen ließen sich per Konsole lösen; leer auszufüllende
      // Geräte verlieren ihre Musterlösung
      a.allowCheck = false;
      a.allowSolution = false;
      const qs = Array.isArray(a.questions) ? a.questions : [];
      if (qs.some((q: any) => q?.kind === 'predict')) a.allowTerminal = false;
      if (Array.isArray(a.devices)) a.devices = a.devices.map((d: any) => (d?.reader === 'blank' ? blankNetDevice(normalizeNetDevices([d])[0] ?? d) : d));
      return a;
    }
    default:
      return a;
  }
}

/** Kopie des Dokuments ohne Lösungen. */
export function sanitizeExamContent(content: unknown, random: () => number = Math.random): any {
  const walk = (node: any): any => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(walk);
    const out: Json = { ...node };
    if (typeof node.type === 'string' && node.attrs && typeof node.attrs === 'object') {
      out.attrs = sanitizeAttrs(node.type, node.attrs, random);
    }
    if (Array.isArray(node.content)) out.content = node.content.map(walk);
    return out;
  };
  return walk(content);
}
