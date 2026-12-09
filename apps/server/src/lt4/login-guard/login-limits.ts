// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Grenzen für die Anmeldung mit Passwort (und LDAP).
 *
 * - Pro IP-Adresse: grobe Grenze gegen Massenversuche. Bewusst großzügig,
 *   weil eine ganze Klasse im Schulnetz oft über dieselbe öffentliche IP kommt.
 * - Pro IP + Konto: feine Grenze, damit sich Leute im selben Netz nicht
 *   gegenseitig aussperren.
 * - Pro Konto: Sperre nach vielen falschen Passwörtern, auch wenn die
 *   Versuche von verschiedenen IPs kommen (verteilte Angriffe, gefälschte IPs).
 *
 * Alle Werte lassen sich über Umgebungsvariablen ändern (docs/lt4/login-drosselung.md).
 */
import { createHash } from 'node:crypto';

function envInt(name: string, fallback: number, min: number, max: number) {
  const raw = Number.parseInt(String(process.env[name] ?? '').trim(), 10);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

export const LOGIN_WINDOW_MS = 60_000;

/** Anmeldeversuche pro Minute und IP-Adresse (alle Konten zusammen). */
export const LOGIN_IP_LIMIT = envInt('LT4_LOGIN_IP_LIMIT', 60, 1, 100_000);

/** Anmeldeversuche pro Minute für dasselbe Konto von derselben IP. */
export const LOGIN_ACCOUNT_LIMIT = envInt('LT4_LOGIN_ACCOUNT_LIMIT', 10, 1, 10_000);

/** Falsche Passwörter pro Konto, ab denen das Konto vorübergehend gesperrt wird (0 = aus). */
export const LOGIN_LOCK_ATTEMPTS = envInt('LT4_LOGIN_LOCK_ATTEMPTS', 20, 0, 10_000);

/** Dauer der Kontosperre in Minuten. */
export const LOGIN_LOCK_MINUTES = envInt('LT4_LOGIN_LOCK_MINUTES', 15, 1, 24 * 60);

/** Kleinschreibung, ohne Leerzeichen; nur als Zählschlüssel, nicht zur Anmeldung. */
export function normalizeLoginIdentifier(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase().slice(0, 320);
}

function shortHash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32);
}

/**
 * Zählschlüssel "IP + Konto" für den Throttler. Läuft vor der Validierung,
 * liest deshalb den rohen Body (email bei Passwort-Login, username bei LDAP).
 */
export async function loginAccountTracker(req: Record<string, any>): Promise<string> {
  const ip = req?.ip || req?.socket?.remoteAddress || 'unknown';
  const body = req?.body && typeof req.body === 'object' ? req.body : {};
  const id = normalizeLoginIdentifier(body.email ?? body.username);
  return `${ip}|${shortHash(id)}`;
}

/** Redis-Schlüssel für die Fehlversuche eines Kontos (lesbar, für die Entsperr-Liste). */
export const LOGIN_FAIL_PREFIX = 'lt4:login:fail:';
export function loginFailKey(workspaceId: string, identifier: string): string {
  return `${LOGIN_FAIL_PREFIX}${workspaceId}:${normalizeLoginIdentifier(identifier)}`;
}

// ------------------------------------------------------------- Pause

/**
 * Pause der Login-Drosselung (Einstellungen > Sicherheit). Liegt in Redis
 * (lt4:login:pause) und wird von LoginGuardService hier gespiegelt, weil
 * skipIf des Throttlers synchron sein muss.
 */
let pausedUntil = 0;

export function setLoginGuardPausedUntil(until: number) {
  pausedUntil = Number.isFinite(until) ? until : 0;
}

export function getLoginGuardPausedUntil(): number {
  return pausedUntil > Date.now() ? pausedUntil : 0;
}

export function isLoginGuardPaused(): boolean {
  return pausedUntil > Date.now();
}

// ------------------------------------------------------ Throttler-Schlüssel

/**
 * Lesbarer Schlüssel statt sha256, damit sich die Sperre einer einzelnen IP
 * gezielt aufheben lässt. Aufbau: lt4|<throttler>|<tracker>|<Controller-Handler>.
 * Der Tracker beginnt immer mit der IP (bei login-account: "ip|hash").
 */
export const LT4_THROTTLE_KEY_PREFIX = 'lt4|';
export function lt4ThrottleKey(context: any, tracker: string, name: string): string {
  const where = `${context?.getClass?.()?.name ?? '?'}-${context?.getHandler?.()?.name ?? '?'}`;
  return `${LT4_THROTTLE_KEY_PREFIX}${name}|${tracker}|${where}`;
}

/** Holt die IP aus einem gespeicherten Throttler-Schlüssel (throttle:{lt4|name|ip|…:name}:blocked). */
export function ipFromThrottleKey(redisKey: string): string | null {
  const m = /^throttle:\{lt4\|[^|]+\|([^|]+)\|/.exec(redisKey);
  return m ? m[1] : null;
}

/** Glob-Sonderzeichen für Redis SCAN MATCH maskieren. */
export function escapeRedisGlob(value: string): string {
  return value.replace(/[\\*?[\]^]/g, (c) => `\\${c}`);
}
