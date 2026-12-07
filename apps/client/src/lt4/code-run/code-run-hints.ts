// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Kurze, verständliche Hinweise zu häufigen Fehlern (für den Unterricht).
 * Gibt einen Übersetzungsschlüssel zurück (Deutsch in translation.json).
 */
import type { CodeRunLanguage } from "@docmost/editor-ext";

const PYTHON: Record<string, string> = {
  SyntaxError: "The code is not valid here. Check brackets, quotation marks and colons (e.g. after if, for, def).",
  IndentationError: "The indentation is wrong. All lines in a block need the same indentation (usually 4 spaces).",
  TabError: "Tabs and spaces are mixed. Use only spaces for indentation.",
  NameError: "A name is unknown. Is it spelled correctly (upper/lower case) and defined before it is used? Text needs quotation marks.",
  TypeError: "A value has the wrong type, e.g. text + number. int(), float() or str() can convert values.",
  ValueError: "A value does not fit, e.g. int('abc'). Check the input.",
  ZeroDivisionError: "You cannot divide by 0.",
  IndexError: "The list has no element at this position. Counting starts at 0.",
  KeyError: "This key does not exist in the dictionary.",
  AttributeError: "This value does not have this method or property. Check the spelling.",
  ModuleNotFoundError: "This module is not available in browser Python (e.g. turtle, tkinter or input/output with files on your computer).",
  ImportError: "This module is not available in browser Python.",
  RecursionError: "The function calls itself too often. Is the stop condition missing?",
  UnboundLocalError: "A variable is used in a function before it gets a value.",
  OverflowError: "The number is too large.",
  FileNotFoundError: "The file does not exist. Programs here cannot read files from your computer.",
};

const JS: Record<string, string> = {
  SyntaxError: "The code is not valid here. Check brackets, quotation marks and semicolons.",
  ReferenceError: "A name is unknown. Is it spelled correctly (upper/lower case) and declared with let or const?",
  TypeError: "A value has the wrong type, often undefined or null. Is the variable set?",
  RangeError: "A value is outside the allowed range (or a function calls itself too often).",
};

export function errorHint(type: string, language: CodeRunLanguage, text: string): string | null {
  if (language === "javascript") {
    if (type === "ReferenceError" && /\b(document|window)\b/.test(text)) {
      return "The program runs without a web page, so document and window are not available. Use console.log() for output.";
    }
    return JS[type] ?? null;
  }
  if (type === "ModuleNotFoundError" && /turtle|tkinter/.test(text)) {
    return "turtle and tkinter need a window and do not work in the browser. matplotlib can draw diagrams instead.";
  }
  return PYTHON[type] ?? null;
}
