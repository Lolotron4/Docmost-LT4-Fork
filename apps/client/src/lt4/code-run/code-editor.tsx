// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Schlankes Code-Feld mit Syntaxhervorhebung (lowlight) und Zeilennummern:
 * ein durchsichtiges <textarea> liegt genau über dem eingefärbten <pre>.
 * Tab rückt ein, Enter übernimmt die Einrückung (nach ":" bzw. "{" eine
 * Stufe mehr), Strg+Enter führt aus, Esc verlässt das Feld.
 * Von Web und LT4-Docs-App genutzt (nur relative Importe).
 */
import { type ReactNode, useMemo, useRef } from "react";
import { common, createLowlight } from "lowlight";
import type { CodeRunLanguage } from "@docmost/editor-ext";
import classes from "./code-run.module.css";

const lowlight = createLowlight(common);

/** Name der Sprache für die Syntaxfarben */
const HIGHLIGHT: Record<CodeRunLanguage, string> = {
  python: "python",
  javascript: "javascript",
  html: "xml",
  blocks: "json",
  c: "c",
  cpp: "cpp",
  rust: "rust",
};

type HastNode = { type: string; value?: string; tagName?: string; properties?: any; children?: HastNode[] };

function toReact(nodes: HastNode[] | undefined, key = "k"): ReactNode[] {
  if (!nodes) return [];
  return nodes.map((n, i) => {
    if (n.type === "text") return n.value;
    if (n.type === "element") {
      const cls = n.properties?.className;
      return (
        <span key={`${key}-${i}`} className={Array.isArray(cls) ? cls.join(" ") : cls}>
          {toReact(n.children, `${key}-${i}`)}
        </span>
      );
    }
    return null;
  });
}

const VOID_TAGS = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;

/** Endet die Zeile mit einem öffnenden HTML-Tag (z. B. "<div>"), das hier nicht geschlossen wird? */
function htmlOpensTag(line: string): boolean {
  const m = /<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/i.exec(line);
  if (!m || m[0].endsWith("/>") || VOID_TAGS.test(m[1])) return false;
  return !new RegExp(`</${m[1]}>`, "i").test(line.slice(m.index));
}

type Props = {
  value: string;
  onChange?: (v: string) => void;
  language: CodeRunLanguage;
  readOnly?: boolean;
  lineNumbers?: boolean;
  /** Zeile mit Fehler (1-basiert) markieren */
  errorLine?: number | null;
  onRun?: () => void;
  onFocusChange?: (focused: boolean) => void;
  autoFocus?: boolean;
  ariaLabel?: string;
};

export default function CodeEditor({
  value,
  onChange,
  language,
  readOnly,
  lineNumbers = true,
  errorLine,
  onRun,
  onFocusChange,
  autoFocus,
  ariaLabel,
}: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const indentUnit = language === "javascript" || language === "html" || language === "blocks" ? "  " : "    ";

  const highlighted = useMemo(() => {
    try {
      return toReact(lowlight.highlight(HIGHLIGHT[language] ?? "plaintext", value).children as HastNode[]);
    } catch {
      return [value];
    }
  }, [value, language]);

  const lineCount = Math.max(1, value.split("\n").length);

  /** Text einfügen, so dass Strg+Z weiter funktioniert. */
  const insert = (text: string, selStart?: number, selEnd?: number) => {
    const ta = ref.current;
    if (!ta) return;
    if (selStart !== undefined) ta.setSelectionRange(selStart, selEnd ?? selStart);
    let ok = false;
    try {
      ok = document.execCommand("insertText", false, text);
    } catch {
      ok = false;
    }
    if (!ok) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, "end");
      onChange?.(ta.value);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      onRun?.();
      return;
    }
    if (e.key === "Escape") {
      ta.blur();
      return;
    }
    if (readOnly) return;
    const { selectionStart: s, selectionEnd: end, value: v } = ta;
    if (e.key === "Tab") {
      e.preventDefault();
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const multi = v.slice(s, end).includes("\n");
      if (!multi && !e.shiftKey) {
        insert(indentUnit);
        return;
      }
      // Mehrere Zeilen (oder Umschalt+Tab): ganze Zeilen ein-/ausrücken
      const blockEnd = end > s && v[end - 1] === "\n" ? end - 1 : end;
      const lines = v.slice(lineStart, blockEnd).split("\n");
      const changed = lines.map((l) => {
        if (!e.shiftKey) return indentUnit + l;
        if (l.startsWith("\t")) return l.slice(1);
        const n = /^ */.exec(l)![0].length;
        return l.slice(Math.min(n, indentUnit.length));
      });
      const text = changed.join("\n");
      insert(text, lineStart, blockEnd);
      ta.setSelectionRange(lineStart, lineStart + text.length);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const line = v.slice(lineStart, s);
      const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
      const trimmed = line.trimEnd();
      const opens =
        language === "python" ? trimmed.endsWith(":") : /[{[(]$/.test(trimmed) || (language === "html" && htmlOpensTag(trimmed));
      const next = v[end] ?? "";
      if (language !== "python" && opens && /[}\])]/.test(next)) {
        // Zwischen Klammern: Klammer in eigene Zeile
        insert(`\n${indent}${indentUnit}\n${indent}`);
        const pos = s + 1 + indent.length + indentUnit.length;
        ta.setSelectionRange(pos, pos);
        return;
      }
      insert(`\n${indent}${opens ? indentUnit : ""}`);
      return;
    }
    if (e.key === "Backspace" && s === end && s > 0) {
      // Rücktaste in der Einrückung löscht eine ganze Stufe
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const before = v.slice(lineStart, s);
      if (before.length >= indentUnit.length && /^ +$/.test(before) && before.length % indentUnit.length === 0) {
        e.preventDefault();
        ta.setSelectionRange(s - indentUnit.length, s);
        let ok = false;
        try {
          ok = document.execCommand("delete", false);
        } catch {
          ok = false;
        }
        if (!ok) {
          ta.setRangeText("", s - indentUnit.length, s, "end");
          onChange?.(ta.value);
        }
        const pos = s - indentUnit.length;
        requestAnimationFrame(() => ta.setSelectionRange(pos, pos));
      }
    }
  };

  return (
    <div className={classes.editor} data-code-run-interactive>
      {lineNumbers && (
        <div className={classes.gutter} aria-hidden>
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i} className={errorLine === i + 1 ? classes.gutterError : undefined}>
              {i + 1}
            </div>
          ))}
        </div>
      )}
      <div className={classes.editorScroll}>
        <div className={classes.editorStack}>
          <pre className={`${classes.highlight} hljs`} aria-hidden>
            {errorLine ? (
              <span className={classes.errorLineMark} style={{ top: `calc(${errorLine - 1} * var(--lt4-code-lh) + var(--lt4-code-pad))` }} />
            ) : null}
            <code>{highlighted}</code>
            {"\n"}
          </pre>
          <textarea
            ref={ref}
            className={classes.textarea}
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            wrap="off"
            aria-label={ariaLabel}
            autoFocus={autoFocus}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => onFocusChange?.(false)}
          />
        </div>
      </div>
    </div>
  );
}
