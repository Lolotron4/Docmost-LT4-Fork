// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Aufnahme über das Mikrofon (MediaRecorder). Liefert Pegel für die Anzeige,
 * stoppt automatisch bei der Höchstdauer. Relative Importe (auch für die App).
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderStatus = "idle" | "requesting" | "recording" | "error";
export type RecorderError = "unsupported" | "denied" | "nodevice" | "insecure" | "failed";

export type Recording = {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  url: string;
};

const CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/aac",
];

export function recorderSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as any).MediaRecorder === "function" &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

function pickMime(): string {
  const MR: any = (window as any).MediaRecorder;
  for (const m of CANDIDATES) {
    try {
      if (MR.isTypeSupported?.(m)) return m;
    } catch {
      /* weiter */
    }
  }
  return "";
}

export function useVoiceRecorder(opts: { maxSeconds: number; onDone: (rec: Recording) => void }) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [error, setError] = useState<RecorderError | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [level, setLevel] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const raf = useRef<number | null>(null);
  const onDoneRef = useRef(opts.onDone);
  onDoneRef.current = opts.onDone;
  const maxMs = Math.max(1, opts.maxSeconds) * 1000;

  const cleanup = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setLevel(0);
  }, []);

  useEffect(
    () => () => {
      try {
        if (recRef.current && recRef.current.state !== "inactive") {
          recRef.current.ondataavailable = null;
          recRef.current.onstop = null;
          recRef.current.stop();
        }
      } catch {
        /* egal */
      }
      cleanup();
    },
    [cleanup],
  );

  const stop = useCallback(() => {
    const r = recRef.current;
    if (r && r.state !== "inactive") r.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!recorderSupported()) {
      setError(typeof window !== "undefined" && !window.isSecureContext ? "insecure" : "unsupported");
      setStatus("error");
      return;
    }
    setStatus("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (err: any) {
      const name = err?.name || "";
      setError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "nodevice"
            : "failed",
      );
      setStatus("error");
      return;
    }
    streamRef.current = stream;
    const mime = pickMime();
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    } catch {
      try {
        rec = new MediaRecorder(stream);
      } catch {
        cleanup();
        setError("failed");
        setStatus("error");
        return;
      }
    }
    recRef.current = rec;
    const parts: BlobPart[] = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size) parts.push(e.data);
    };
    rec.onstop = () => {
      const durationMs = Math.min(Date.now() - startedAt.current, maxMs);
      cleanup();
      setStatus("idle");
      const type = (rec.mimeType || mime || "audio/webm").split(";")[0];
      const blob = new Blob(parts, { type });
      if (!blob.size) {
        setError("failed");
        setStatus("error");
        return;
      }
      onDoneRef.current({ blob, mimeType: type, durationMs, url: URL.createObjectURL(blob) });
    };

    // Pegel für die Anzeige
    try {
      const Ctx: any = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (Ctx) {
        const ctx: AudioContext = new Ctx();
        ctxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (let i = 0; i < data.length; i += 1) peak = Math.max(peak, Math.abs(data[i] - 128));
          setLevel(Math.min(1, peak / 90));
          raf.current = requestAnimationFrame(tick);
        };
        tick();
      }
    } catch {
      /* ohne Pegel */
    }

    startedAt.current = Date.now();
    setElapsedMs(0);
    rec.start(1000);
    setStatus("recording");
    timer.current = setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setElapsedMs(ms);
      if (ms >= maxMs) stop();
    }, 200);
  }, [cleanup, maxMs, stop]);

  return { status, error, elapsedMs, level, start, stop, reset: () => setError(null) };
}

/** Text zu einem Fehler (Übersetzungsschlüssel, Englisch). */
export const RECORDER_ERROR_TEXT: Record<RecorderError, string> = {
  unsupported: "This browser cannot record audio.",
  insecure: "Recording only works over HTTPS.",
  denied: "Access to the microphone was denied. Allow it in the browser (lock symbol in the address bar) and try again.",
  nodevice: "No microphone found.",
  failed: "The recording failed. Please try again.",
};
