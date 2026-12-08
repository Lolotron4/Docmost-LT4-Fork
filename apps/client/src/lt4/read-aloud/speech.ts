// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Vorlesen mit der Sprachausgabe des Browsers (Web Speech API, speechSynthesis).
 * Läuft komplett im Browser bzw. im Betriebssystem – es wird kein Text an den
 * LT4-Server geschickt. (Manche Browser-Stimmen, z. B. "Google ..." in Chrome,
 * sind Online-Stimmen des Browser-Herstellers.)
 *
 * Wird auch von der LT4-Docs-App genutzt: nur relative Importe!
 *
 * Der Text wird in kurze Stücke (Sätze) zerlegt. Das umgeht den Chrome-Fehler,
 * dass lange Äußerungen nach ~15 s abbrechen, und erlaubt "vor/zurück".
 * Pause = abbrechen und später den aktuellen Satz neu beginnen (pause()/resume()
 * der API ist in Chrome und auf Android unzuverlässig).
 */
import { useSyncExternalStore } from "react";

export type SpeakChunk = {
  text: string;
  /** Sprache (BCP-47), sonst die eingestellte */
  lang?: string;
  /** Position im Editor (für die Markierung), optional */
  from?: number;
  to?: number;
  /** Offset im Text -> Position im Editor */
  map?: (offset: number) => number;
};

export type ReadAloudState = {
  status: "idle" | "playing" | "paused";
  index: number;
  total: number;
  /** aktueller Satz im Editor */
  range: { from: number; to: number } | null;
  /** aktuelles Wort im Editor (falls der Browser Wortgrenzen meldet) */
  word: { from: number; to: number } | null;
  rate: number;
  voiceURI: string | null;
  /** Quelle, z. B. "page" oder eine Block-ID (für Knöpfe im Block) */
  source: string | null;
  error: string | null;
};

const RATE_KEY = "lt4-tts-rate";
const VOICE_KEY = "lt4-tts-voice";

export function ttsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof (window as any).SpeechSynthesisUtterance === "function"
  );
}

function readNumber(key: string, def: number) {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : def;
  } catch {
    return def;
  }
}
function readString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    /* privates Fenster */
  }
}

// ---------- Stimmen ----------

let voicesCache: SpeechSynthesisVoice[] = [];
const voiceListeners = new Set<() => void>();
let voicesHooked = false;

function loadVoices() {
  if (!ttsSupported()) return;
  const list = window.speechSynthesis.getVoices();
  if (list.length) {
    voicesCache = list.slice().sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
    voiceListeners.forEach((l) => l());
  }
}

function hookVoices() {
  if (voicesHooked || !ttsSupported()) return;
  voicesHooked = true;
  loadVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
  // Manche Browser feuern "voiceschanged" nie: kurz nachfragen
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    loadVoices();
    if (voicesCache.length || tries > 20) clearInterval(timer);
  }, 250);
}

export function getVoices(): SpeechSynthesisVoice[] {
  hookVoices();
  return voicesCache;
}

export function useVoices(): SpeechSynthesisVoice[] {
  hookVoices();
  return useSyncExternalStore(
    (cb) => {
      voiceListeners.add(cb);
      return () => voiceListeners.delete(cb);
    },
    () => voicesCache,
    () => voicesCache,
  );
}

const langBase = (l: string) => l.toLowerCase().split(/[-_]/)[0];

/**
 * Passende Stimme: zuerst die gewählte (wenn die Sprache passt), dann eine
 * Stimme mit genau dieser Sprache, dann gleiche Grundsprache (en-GB ~ en-US).
 * Lokale Stimmen und "natürliche" Stimmen werden bevorzugt.
 */
export function pickVoice(lang: string | null | undefined, preferredURI?: string | null): SpeechSynthesisVoice | null {
  const voices = getVoices();
  if (!voices.length) return null;
  const preferred = preferredURI ? voices.find((v) => v.voiceURI === preferredURI) : null;
  if (!lang) return preferred ?? voices.find((v) => v.default) ?? null;
  if (preferred && langBase(preferred.lang) === langBase(lang)) return preferred;
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|premium|enhanced|online/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  const exact = voices.filter((v) => v.lang.toLowerCase().replace("_", "-") === lang.toLowerCase());
  const base = voices.filter((v) => langBase(v.lang) === langBase(lang));
  const list = exact.length ? exact : base;
  if (!list.length) return null;
  return list.slice().sort((a, b) => score(b) - score(a))[0];
}

// ---------- Text zerlegen ----------

const MAX_CHUNK = 220;

/** Text in Sätze (mit Offsets) zerlegen; sehr lange Sätze an Kommas/Leerzeichen teilen. */
export function splitSentences(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const re = /[^.!?…。！？\n]+(?:[.!?…。！？]+["'”»)\]]*|\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0]) {
      re.lastIndex += 1;
      continue;
    }
    let start = m.index;
    const end = m.index + m[0].length;
    while (end - start > MAX_CHUNK) {
      const slice = text.slice(start, start + MAX_CHUNK);
      let cut = Math.max(slice.lastIndexOf(", "), slice.lastIndexOf("; "), slice.lastIndexOf(": "));
      if (cut < 60) cut = slice.lastIndexOf(" ");
      if (cut < 30) cut = MAX_CHUNK - 1;
      out.push({ start, end: start + cut + 1 });
      start += cut + 1;
    }
    out.push({ start, end });
  }
  return out.filter((s) => /[\p{L}\p{N}]/u.test(text.slice(s.start, s.end)));
}

/** Reiner Text in Stücke (ohne Editor-Positionen), z. B. für den Sprachaufnahme-Block. */
export function chunksFromText(text: string, lang?: string): SpeakChunk[] {
  return splitSentences(text).map((s) => ({ text: text.slice(s.start, s.end).trim(), lang }));
}

type Segment = { textStart: number; pos: number; length: number };

const SKIP_BLOCKS = new Set(["codeBlock", "mathBlock", "drawio", "excalidraw"]);

/**
 * Stücke aus einem ProseMirror-Dokument (Absätze, Überschriften, Listen,
 * Tabellenzellen …). from/to begrenzen auf eine Auswahl.
 */
export function chunksFromDoc(doc: any, opts: { from?: number; to?: number; lang?: string } = {}): SpeakChunk[] {
  const from = opts.from ?? 0;
  const to = opts.to ?? doc.content.size;
  const chunks: SpeakChunk[] = [];
  doc.nodesBetween(from, to, (node: any, pos: number) => {
    if (SKIP_BLOCKS.has(node.type.name)) return false;
    if (!node.isTextblock) return true;
    let text = "";
    const segments: Segment[] = [];
    node.forEach((child: any, offset: number) => {
      const childPos = pos + 1 + offset;
      let t = "";
      if (child.isText) t = child.text || "";
      else if (child.type.name === "hardBreak") t = "\n";
      else if (child.attrs?.label) t = String(child.attrs.label);
      else if (child.type.name === "mathInline") t = "";
      else t = " ";
      // Auswahl beachten
      let cutStart = 0;
      let cutEnd = t.length;
      if (child.isText) {
        cutStart = Math.max(0, from - childPos);
        cutEnd = Math.min(t.length, to - childPos);
        if (cutEnd <= cutStart) return;
      } else if (childPos + child.nodeSize <= from || childPos >= to) {
        return;
      }
      const piece = child.isText ? t.slice(cutStart, cutEnd) : t;
      segments.push({ textStart: text.length, pos: childPos + (child.isText ? cutStart : 0), length: piece.length });
      text += piece;
    });
    if (!text.trim()) return false;
    const map = (offset: number) => {
      let seg = segments[0];
      for (const s of segments) {
        if (s.textStart <= offset) seg = s;
        else break;
      }
      if (!seg) return pos + 1;
      return seg.pos + Math.min(Math.max(offset - seg.textStart, 0), seg.length);
    };
    for (const s of splitSentences(text)) {
      const raw = text.slice(s.start, s.end);
      const lead = raw.length - raw.trimStart().length;
      const trail = raw.length - raw.trimEnd().length;
      const start = s.start + lead;
      const end = s.end - trail;
      chunks.push({
        text: text.slice(start, end).replace(/\n/g, " "),
        lang: opts.lang,
        from: map(start),
        to: map(end),
        map: (o: number) => map(start + o),
      });
    }
    return false;
  });
  return chunks;
}

// ---------- Steuerung ----------

type Listener = () => void;

class ReadAloudController {
  private state: ReadAloudState = {
    status: "idle",
    index: 0,
    total: 0,
    range: null,
    word: null,
    rate: readNumber(RATE_KEY, 1),
    voiceURI: readString(VOICE_KEY),
    source: null,
    error: null,
  };
  private chunks: SpeakChunk[] = [];
  private token = 0;
  private listeners = new Set<Listener>();
  private defaultLang = "de-DE";
  private keepAlive: ReturnType<typeof setInterval> | null = null;
  /** Geschwindigkeit nur für die aktuelle Wiedergabe (z. B. "langsam") */
  private rateOverride: number | null = null;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  getState = () => this.state;

  private set(patch: Partial<ReadAloudState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Neue Wiedergabe starten (beendet eine laufende). */
  start(chunks: SpeakChunk[], opts: { source?: string; lang?: string; startIndex?: number; rate?: number } = {}) {
    if (!ttsSupported()) {
      this.set({ error: "unsupported" });
      return;
    }
    hookVoices();
    this.cancelSpeech();
    this.chunks = chunks.filter((c) => c.text && c.text.trim());
    if (opts.lang) this.defaultLang = opts.lang;
    this.rateOverride = opts.rate ?? null;
    if (!this.chunks.length) {
      this.set({ status: "idle", total: 0, index: 0, range: null, word: null, source: null, error: "empty" });
      return;
    }
    const index = Math.min(Math.max(opts.startIndex ?? 0, 0), this.chunks.length - 1);
    this.set({ status: "playing", total: this.chunks.length, index, source: opts.source ?? null, error: null });
    this.speakCurrent();
  }

  private cancelSpeech() {
    this.token += 1;
    if (this.keepAlive) {
      clearInterval(this.keepAlive);
      this.keepAlive = null;
    }
    if (ttsSupported()) window.speechSynthesis.cancel();
  }

  private speakCurrent() {
    const chunk = this.chunks[this.state.index];
    if (!chunk) {
      this.stop();
      return;
    }
    const token = ++this.token;
    const u = new SpeechSynthesisUtterance(chunk.text);
    const lang = chunk.lang || this.defaultLang;
    const voice = pickVoice(lang, this.state.voiceURI);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || lang;
    u.rate = this.rateOverride ?? this.state.rate;
    u.onboundary = (ev: SpeechSynthesisEvent) => {
      if (token !== this.token || !chunk.map || ev.name === "sentence") return;
      const start = ev.charIndex;
      let len = (ev as any).charLength as number | undefined;
      if (!len) {
        const m = /^[\p{L}\p{N}'’-]+/u.exec(chunk.text.slice(start));
        len = m ? m[0].length : 1;
      }
      this.set({ word: { from: chunk.map(start), to: chunk.map(start + len) } });
    };
    u.onend = () => {
      if (token !== this.token) return;
      if (this.state.index + 1 < this.chunks.length) {
        this.set({ index: this.state.index + 1, word: null });
        this.speakCurrent();
      } else {
        this.stop();
      }
    };
    u.onerror = (ev: SpeechSynthesisErrorEvent) => {
      if (token !== this.token) return;
      if (ev.error === "interrupted" || ev.error === "canceled") return;
      this.set({ error: ev.error || "error" });
      this.stop();
    };
    this.set({
      range: chunk.from !== undefined && chunk.to !== undefined ? { from: chunk.from, to: chunk.to } : null,
      word: null,
    });
    window.speechSynthesis.speak(u);
    // Chrome hält die Ausgabe manchmal an, wenn der Tab im Hintergrund ist
    if (!this.keepAlive) {
      this.keepAlive = setInterval(() => {
        if (this.state.status === "playing" && window.speechSynthesis.paused) window.speechSynthesis.resume();
      }, 5000);
    }
  }

  pause() {
    if (this.state.status !== "playing") return;
    this.cancelSpeech();
    this.set({ status: "paused", word: null });
  }

  resume() {
    if (this.state.status !== "paused") return;
    this.set({ status: "playing" });
    this.speakCurrent();
  }

  toggle() {
    if (this.state.status === "playing") this.pause();
    else if (this.state.status === "paused") this.resume();
  }

  stop() {
    this.cancelSpeech();
    this.chunks = [];
    this.rateOverride = null;
    this.set({ status: "idle", index: 0, total: 0, range: null, word: null, source: null });
  }

  jump(delta: number) {
    if (this.state.status === "idle") return;
    const index = Math.min(Math.max(this.state.index + delta, 0), this.chunks.length - 1);
    this.cancelSpeech();
    this.set({ index, word: null, status: "playing" });
    this.speakCurrent();
  }

  setRate(rate: number) {
    write(RATE_KEY, String(rate));
    this.rateOverride = null;
    this.set({ rate });
    if (this.state.status === "playing") {
      this.cancelSpeech();
      this.speakCurrent();
    }
  }

  setVoice(voiceURI: string | null) {
    write(VOICE_KEY, voiceURI);
    const v = voiceURI ? getVoices().find((x) => x.voiceURI === voiceURI) : null;
    if (v) this.defaultLang = v.lang;
    this.set({ voiceURI });
    if (this.state.status === "playing") {
      this.cancelSpeech();
      this.speakCurrent();
    }
  }

  clearError() {
    if (this.state.error) this.set({ error: null });
  }
}

export const readAloud = new ReadAloudController();

export function useReadAloud(): ReadAloudState {
  return useSyncExternalStore(readAloud.subscribe, readAloud.getState, readAloud.getState);
}

/** Kurzer Text sofort vorlesen (z. B. "Text anhören" im Sprachaufnahme-Block). */
export function speakText(text: string, opts: { lang?: string; source?: string; rate?: number } = {}) {
  readAloud.start(chunksFromText(text, opts.lang), opts);
}
