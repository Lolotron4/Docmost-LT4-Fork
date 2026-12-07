// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Hilfsfunktionen für den Minecraft-Server-Status-Block ("minecraftStatus").
 * Die eigentliche Abfrage (Server List Ping) macht der LT4-Server bzw. die
 * LT4-Docs-App; hier liegt alles, was beide gleich brauchen: Adresse lesen,
 * Antworten in ein gemeinsames Ergebnis umwandeln, MOTD-Farbcodes zerlegen.
 */

export type McEdition = 'java' | 'bedrock';

export const MC_DEFAULT_PORT: Record<McEdition, number> = {
  java: 25565,
  bedrock: 19132,
};

export const MC_REFRESH_CHOICES_SEC = [30, 60, 120, 300];
/** Höchstens so viele Spielernamen werden übertragen/angezeigt. */
export const MC_MAX_SAMPLE = 24;

export type McErrorCode =
  | 'invalid' // Adresse ungültig
  | 'not_found' // Name lässt sich nicht auflösen
  | 'blocked' // private Adresse, auf dem Server nicht erlaubt
  | 'refused' // Verbindung abgelehnt / Server aus
  | 'timeout' // keine Antwort
  | 'protocol' // Antwort ist kein Minecraft-Status
  | 'unavailable'; // Abfrage hier nicht möglich (z. B. ohne Anmeldung)

export interface McStatusResult {
  online: boolean;
  edition: McEdition;
  /** Abgefragter Name (ohne Port) */
  host: string;
  /** Tatsächlich genutzter Port (nach SRV-Eintrag) */
  port: number;
  latencyMs: number | null;
  version: string | null;
  protocol: number | null;
  playersOnline: number | null;
  playersMax: number | null;
  /** Namen der Spielenden, soweit der Server sie verrät */
  players: string[];
  /** MOTD mit §-Farbcodes, Zeilen mit \n getrennt */
  motd: string;
  /** data:image/png;base64,… (nur Java) */
  favicon: string | null;
  /** Nur Bedrock: Spielmodus / Welt */
  gameMode: string | null;
  map: string | null;
  checkedAt: string;
  error: McErrorCode | null;
}

export function emptyMcResult(
  edition: McEdition,
  host: string,
  port: number,
  error: McErrorCode | null,
): McStatusResult {
  return {
    online: false,
    edition,
    host,
    port,
    latencyMs: null,
    version: null,
    protocol: null,
    playersOnline: null,
    playersMax: null,
    players: [],
    motd: '',
    favicon: null,
    gameMode: null,
    map: null,
    checkedAt: new Date().toISOString(),
    error,
  };
}

export function normalizeMcEdition(v: unknown): McEdition {
  return v === 'bedrock' ? 'bedrock' : 'java';
}

const HOST_RE = /^(?=.{1,253}$)(?!-)[a-z0-9_-]{1,63}(?<!-)(\.(?!-)[a-z0-9_-]{1,63}(?<!-))*\.?$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export function isValidMcHost(host: string): boolean {
  if (!host) return false;
  const v4 = IPV4_RE.exec(host);
  if (v4) return v4.slice(1).every((p) => Number(p) <= 255);
  if (host.includes(':')) return /^[0-9a-f:.]+$/i.test(host) && host.length <= 45;
  return HOST_RE.test(host);
}

export function clampMcPort(v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1 || n > 65535) return 0;
  return n;
}

/**
 * Liest "play.example.de", "play.example.de:25566", "[2001:db8::1]:25565"
 * oder auch eine kopierte URL. Port 0 = Standard (Java: erst SRV-Eintrag).
 */
export function parseMcAddress(input: string): { host: string; port: number } | null {
  let s = String(input ?? '').trim();
  if (!s) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/.*$/, '');
  let host = s;
  let port = 0;
  const v6 = /^\[([^\]]+)\](?::(\d+))?$/.exec(s);
  if (v6) {
    host = v6[1];
    port = v6[2] ? clampMcPort(v6[2]) : 0;
    if (v6[2] && !port) return null;
  } else {
    const colons = (s.match(/:/g) || []).length;
    if (colons === 1) {
      const [h, p] = s.split(':');
      host = h;
      port = clampMcPort(p);
      if (!port) return null;
    }
  }
  host = host.toLowerCase().replace(/\.$/, '');
  if (!isValidMcHost(host)) return null;
  return { host, port };
}

export function formatMcAddress(host: string, port: number, edition: McEdition): string {
  if (!host) return '';
  const h = host.includes(':') ? `[${host}]` : host;
  if (!port || port === MC_DEFAULT_PORT[edition]) return h;
  return `${h}:${port}`;
}

// ---------------------------------------------------------------- MOTD

const COLOR_CODES: Record<string, string> = {
  '0': 'black',
  '1': 'dark_blue',
  '2': 'dark_green',
  '3': 'dark_aqua',
  '4': 'dark_red',
  '5': 'dark_purple',
  '6': 'gold',
  '7': 'gray',
  '8': 'dark_gray',
  '9': 'blue',
  a: 'green',
  b: 'aqua',
  c: 'red',
  d: 'light_purple',
  e: 'yellow',
  f: 'white',
  g: 'minecoin_gold',
};

/** Farben wie im Spiel (Vordergrund) */
export const MC_COLORS: Record<string, string> = {
  black: '#000000',
  dark_blue: '#0000AA',
  dark_green: '#00AA00',
  dark_aqua: '#00AAAA',
  dark_red: '#AA0000',
  dark_purple: '#AA00AA',
  gold: '#FFAA00',
  gray: '#AAAAAA',
  dark_gray: '#555555',
  blue: '#5555FF',
  green: '#55FF55',
  aqua: '#55FFFF',
  red: '#FF5555',
  light_purple: '#FF55FF',
  yellow: '#FFFF55',
  white: '#FFFFFF',
  minecoin_gold: '#DDD605',
};

const NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(COLOR_CODES).map(([code, name]) => [name, code]),
);

/**
 * Wandelt eine Text-Komponente (JSON-Chat, wie sie Java-Server als
 * "description" schicken) in einen §-codierten Text. Hex-Farben (#rrggbb)
 * werden als §x§r§r§g§g§b§b weitergegeben.
 */
export function mcChatToLegacy(component: unknown, depth = 0): string {
  if (component == null || depth > 20) return '';
  if (typeof component === 'string') return component;
  if (typeof component === 'number' || typeof component === 'boolean') return String(component);
  if (Array.isArray(component)) return component.map((c) => mcChatToLegacy(c, depth + 1)).join('');
  if (typeof component !== 'object') return '';
  const c = component as Record<string, any>;
  let prefix = '';
  const color = typeof c.color === 'string' ? c.color : '';
  if (color.startsWith('#') && /^#[0-9a-f]{6}$/i.test(color)) {
    prefix += '§x' + color.slice(1).split('').map((ch: string) => `§${ch}`).join('');
  } else if (NAME_TO_CODE[color]) {
    prefix += `§${NAME_TO_CODE[color]}`;
  }
  if (c.bold) prefix += '§l';
  if (c.italic) prefix += '§o';
  if (c.underlined) prefix += '§n';
  if (c.strikethrough) prefix += '§m';
  if (c.obfuscated) prefix += '§k';
  let text = typeof c.text === 'string' ? c.text : typeof c.translate === 'string' ? c.translate : '';
  if (c.text != null && typeof c.text !== 'string') text = String(c.text);
  const extra = Array.isArray(c.extra)
    ? c.extra.map((e: unknown) => prefix + mcChatToLegacy(e, depth + 1)).join('')
    : '';
  const own = text ? prefix + text : '';
  return own + extra + (prefix ? '§r' : '');
}

export interface McMotdSegment {
  text: string;
  color: string | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  obfuscated: boolean;
}

/** Zerlegt einen §-codierten Text in Abschnitte gleicher Formatierung. */
export function parseMcMotd(legacy: string): McMotdSegment[][] {
  const lines: McMotdSegment[][] = [];
  for (const line of String(legacy ?? '').replace(/\r/g, '').split('\n')) {
    const segs: McMotdSegment[] = [];
    let style: Omit<McMotdSegment, 'text'> = {
      color: null,
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      obfuscated: false,
    };
    let buf = '';
    const flush = () => {
      if (!buf) return;
      const last = segs[segs.length - 1];
      if (
        last &&
        last.color === style.color &&
        last.bold === style.bold &&
        last.italic === style.italic &&
        last.underline === style.underline &&
        last.strike === style.strike &&
        last.obfuscated === style.obfuscated
      ) {
        last.text += buf;
      } else {
        segs.push({ ...style, text: buf });
      }
      buf = '';
    };
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch !== '§' || i + 1 >= line.length) {
        buf += ch;
        continue;
      }
      const code = line[i + 1].toLowerCase();
      // Hex-Farbe §x§r§r§g§g§b§b
      if (code === 'x') {
        const hex = line.slice(i + 2, i + 14);
        if (/^(§[0-9a-f]){6}$/i.test(hex)) {
          flush();
          style = {
            ...style,
            color: '#' + hex.replace(/§/g, '').toUpperCase(),
            bold: false,
            italic: false,
            underline: false,
            strike: false,
            obfuscated: false,
          };
          i += 13;
          continue;
        }
      }
      i++;
      flush();
      if (COLOR_CODES[code]) {
        style = {
          color: MC_COLORS[COLOR_CODES[code]],
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          obfuscated: false,
        };
      } else if (code === 'l') style = { ...style, bold: true };
      else if (code === 'o') style = { ...style, italic: true };
      else if (code === 'n') style = { ...style, underline: true };
      else if (code === 'm') style = { ...style, strike: true };
      else if (code === 'k') style = { ...style, obfuscated: true };
      else if (code === 'r') {
        style = {
          color: null,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          obfuscated: false,
        };
      }
    }
    flush();
    lines.push(segs);
  }
  // Leere Zeilen am Ende weglassen
  while (lines.length && !lines[lines.length - 1].some((s) => s.text.trim())) lines.pop();
  return lines;
}

export function stripMcCodes(legacy: string): string {
  return String(legacy ?? '').replace(/§x(§[0-9a-f]){6}/gi, '').replace(/§[0-9a-gk-or]/gi, '');
}

// ---------------------------------------------------------------- Antworten

const clean = (s: unknown, max = 200) =>
  typeof s === 'string' ? s.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, max) : '';

function int(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Spielernamen aus der Beispielliste; manche Server füllen sie mit Werbetext. */
function sampleNames(sample: unknown): string[] {
  if (!Array.isArray(sample)) return [];
  const names: string[] = [];
  for (const p of sample) {
    const name = stripMcCodes(clean((p as any)?.name, 40)).trim();
    const id = String((p as any)?.id ?? '');
    // Werbezeilen haben meist die Null-UUID
    if (!name || id === '00000000-0000-0000-0000-000000000000') continue;
    if (!names.includes(name)) names.push(name);
    if (names.length >= MC_MAX_SAMPLE) break;
  }
  return names;
}

/** Antwort eines Java-Servers (Status-JSON) in das gemeinsame Ergebnis. */
export function parseMcJavaStatus(
  raw: unknown,
  meta: { host: string; port: number; latencyMs: number | null },
): McStatusResult {
  const r = emptyMcResult('java', meta.host, meta.port, null);
  const j: any = raw && typeof raw === 'object' ? raw : null;
  if (!j) return { ...r, error: 'protocol' };
  r.online = true;
  r.latencyMs = meta.latencyMs;
  r.version = stripMcCodes(clean(j.version?.name, 80)) || null;
  r.protocol = int(j.version?.protocol);
  r.playersOnline = int(j.players?.online);
  r.playersMax = int(j.players?.max);
  r.players = sampleNames(j.players?.sample);
  r.motd = clean(mcChatToLegacy(j.description), 600);
  const fav = typeof j.favicon === 'string' ? j.favicon.replace(/\s/g, '') : '';
  r.favicon = /^data:image\/png;base64,[a-z0-9+/=]+$/i.test(fav) && fav.length < 60000 ? fav : null;
  return r;
}

/**
 * Antwort eines Bedrock-Servers (Unconnected Pong, Text
 * "MCPE;MOTD;Protokoll;Version;Online;Max;ServerId;Welt;Spielmodus;…").
 */
export function parseMcBedrockPong(
  text: string,
  meta: { host: string; port: number; latencyMs: number | null },
): McStatusResult {
  const r = emptyMcResult('bedrock', meta.host, meta.port, null);
  const parts = String(text ?? '').split(';');
  if (parts.length < 6 || !/^(MCPE|MCEE)$/.test(parts[0])) return { ...r, error: 'protocol' };
  r.online = true;
  r.latencyMs = meta.latencyMs;
  r.motd = clean([parts[1], parts[7]].filter((p) => p && p.trim()).join('\n'), 600);
  r.protocol = int(parts[2]);
  r.version = clean(parts[3], 40) || null;
  r.playersOnline = int(parts[4]);
  r.playersMax = int(parts[5]);
  r.map = clean(parts[7], 80) || null;
  r.gameMode = clean(parts[8], 40) || null;
  return r;
}

// ---------------------------------------------------------------- Anzeige

export function mcStatusToPlainText(attrs: {
  title?: string;
  host?: string;
  port?: number;
  edition?: string;
}): string {
  const edition = normalizeMcEdition(attrs.edition);
  const addr = formatMcAddress(String(attrs.host || ''), Number(attrs.port) || 0, edition);
  const label = attrs.title?.trim() || 'Minecraft-Server';
  const ed = edition === 'bedrock' ? 'Bedrock' : 'Java';
  return addr ? `${label}: ${addr} (${ed})` : label;
}

export function createMcBlockId() {
  const c: any = (globalThis as any).crypto;
  if (c?.randomUUID) return c.randomUUID() as string;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
