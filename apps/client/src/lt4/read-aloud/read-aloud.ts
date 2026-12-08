// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Vorlesen aus einem Editor: ganze Seite oder markierter Text. Relative Importe.
import type { Editor } from "@tiptap/core";
import { chunksFromDoc, getVoices, readAloud, ttsSupported, type SpeakChunk } from "./speech";
import { READ_ALOUD_SOURCE } from "./read-aloud-highlight";

/** Sprache fürs Vorlesen: Sprache der gewählten Stimme, sonst die der Oberfläche. */
export function readAloudLang(uiLang?: string | null): string {
  const uri = readAloud.getState().voiceURI;
  const v = uri ? getVoices().find((x) => x.voiceURI === uri) : null;
  return v?.lang || uiLang || (typeof navigator !== "undefined" ? navigator.language : "") || "de-DE";
}

/**
 * Seite vorlesen (mit Titel) oder nur den markierten Text (selectionOnly).
 * Rückgabe "unsupported", wenn der Browser keine Sprachausgabe hat.
 */
export function readAloudEditor(
  editor: Editor | null | undefined,
  opts: { title?: string | null; uiLang?: string | null; selectionOnly?: boolean } = {},
): "ok" | "unsupported" | "empty" {
  if (!ttsSupported()) return "unsupported";
  if (!editor || editor.isDestroyed) return "empty";
  let chunks: SpeakChunk[];
  if (opts.selectionOnly) {
    const { from, to, empty } = editor.state.selection;
    chunks = empty ? [] : chunksFromDoc(editor.state.doc, { from, to });
  } else {
    chunks = chunksFromDoc(editor.state.doc);
    if (opts.title && opts.title.trim()) chunks.unshift({ text: opts.title.trim() });
  }
  if (!chunks.length) return "empty";
  readAloud.start(chunks, { source: READ_ALOUD_SOURCE, lang: readAloudLang(opts.uiLang) });
  return "ok";
}
