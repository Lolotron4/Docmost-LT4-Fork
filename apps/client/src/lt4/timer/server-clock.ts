// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Server-Zeit für den Timer-Block: Geräteuhren gehen oft ein paar Sekunden
 * falsch. Wir lesen die Uhrzeit aus dem Date-Header einer leichten Anfrage
 * und merken uns den Unterschied zur Geräteuhr (Genauigkeit etwa 0,5 s).
 */
let offsetMs = 0;
let lastSync = 0;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

const RESYNC_MS = 5 * 60_000;

export function serverNow(): number {
  return Date.now() + offsetMs;
}

async function measure(): Promise<number | null> {
  const t0 = Date.now();
  const res = await fetch(`/api/health/live?t=${t0}`, { cache: "no-store", credentials: "same-origin" });
  const t1 = Date.now();
  const header = res.headers.get("date");
  if (!header) return null;
  const server = Date.parse(header);
  if (!Number.isFinite(server)) return null;
  // Date-Header ist auf Sekunden abgeschnitten -> Mitte der Sekunde annehmen
  return server + 500 - (t0 + (t1 - t0) / 2);
}

export function syncServerClock(): Promise<void> {
  if (pending) return pending;
  if (Date.now() - lastSync < RESYNC_MS) return Promise.resolve();
  pending = (async () => {
    try {
      const values: number[] = [];
      for (let i = 0; i < 2; i++) {
        const v = await measure();
        if (v !== null) values.push(v);
      }
      if (values.length) {
        const next = values.reduce((a, b) => a + b, 0) / values.length;
        // Kleine Abweichungen ignorieren, damit die Anzeige nicht springt
        if (Math.abs(next - offsetMs) > 400) {
          offsetMs = next;
          listeners.forEach((fn) => fn());
        }
      }
      lastSync = Date.now();
    } catch {
      lastSync = Date.now() - RESYNC_MS + 30_000; // in 30 s erneut versuchen
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export function onServerClockChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
