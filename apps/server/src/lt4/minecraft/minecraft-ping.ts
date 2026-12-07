// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Server List Ping für Minecraft, ohne fremde Pakete:
 * - Java Edition: TCP, Handshake (Status) + Status-Anfrage + Ping/Pong.
 *   Ohne Port wird zuerst der SRV-Eintrag _minecraft._tcp.<name> gesucht.
 * - Bedrock Edition: UDP, "Unconnected Ping" (RakNet).
 *
 * Verbunden wird immer mit der vorher aufgelösten IP-Adresse, damit die
 * Prüfung auf private Adressen nicht per DNS umgangen werden kann.
 */
import * as net from 'node:net';
import * as dgram from 'node:dgram';
import { promises as dns } from 'node:dns';
import { randomBytes } from 'node:crypto';
import {
  type McEdition,
  type McErrorCode,
  type McStatusResult,
  MC_DEFAULT_PORT,
  emptyMcResult,
  parseMcBedrockPong,
  parseMcJavaStatus,
} from '@docmost/editor-ext';

export const MC_TIMEOUT_MS = 5000;
const MAX_RESPONSE_BYTES = 256 * 1024;

export class McPingError extends Error {
  constructor(readonly code: McErrorCode, message?: string) {
    super(message || code);
  }
}

// ---------------------------------------------------------------- Adressen

function ipv4ToInt(ip: string) {
  return ip.split('.').reduce((acc, p) => (acc << 8) + Number(p), 0) >>> 0;
}

function inV4(ip: string, cidr: string) {
  const [base, bits] = cidr.split('/');
  const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const PRIVATE_V4 = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '224.0.0.0/3',
];

/** true für Adressen, die nicht im öffentlichen Internet liegen. */
export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return PRIVATE_V4.some((c) => inV4(ip, c));
  if (!net.isIPv6(ip)) return true;
  const v6 = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPrivateAddress(mapped[1]);
  if (v6 === '::' || v6 === '::1') return true;
  const first = parseInt(v6.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8
  if (v6.startsWith('64:ff9b:') || v6.startsWith('2001:db8')) return true;
  return false;
}

export type McTarget = { host: string; port: number; ip: string };

/**
 * Port (SRV) und IP-Adresse ermitteln. Bei allowPrivate=false werden
 * Namen abgelehnt, die (auch) auf eine private Adresse zeigen.
 */
export async function resolveMcTarget(
  host: string,
  port: number,
  edition: McEdition,
  allowPrivate: boolean,
): Promise<McTarget> {
  let connectHost = host;
  let connectPort = port || MC_DEFAULT_PORT[edition];
  if (!port && edition === 'java' && !net.isIP(host)) {
    try {
      const srv = await withTimeout(dns.resolveSrv(`_minecraft._tcp.${host}`), 3000);
      if (srv?.length) {
        const best = [...srv].sort((a, b) => a.priority - b.priority || b.weight - a.weight)[0];
        connectHost = best.name.replace(/\.$/, '');
        connectPort = best.port;
      }
    } catch {
      // kein SRV-Eintrag – Standardport
    }
  }
  let ips: string[];
  if (net.isIP(connectHost)) {
    ips = [connectHost];
  } else {
    try {
      const found = await withTimeout(dns.lookup(connectHost, { all: true, verbatim: true }), 4000);
      ips = found.map((a) => a.address);
    } catch {
      throw new McPingError('not_found');
    }
  }
  if (!ips.length) throw new McPingError('not_found');
  if (!allowPrivate && ips.some(isPrivateAddress)) throw new McPingError('blocked');
  // IPv4 bevorzugen (viele Minecraft-Server lauschen nur dort)
  const ip = ips.find((a) => net.isIPv4(a)) ?? ips[0];
  return { host: connectHost, port: connectPort, ip };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new McPingError('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

// ---------------------------------------------------------------- Java

export function encodeVarInt(value: number): Buffer {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    bytes.push(b);
  } while (v !== 0);
  return Buffer.from(bytes);
}

/** VarInt lesen; null = noch nicht genug Bytes. */
export function decodeVarInt(buf: Buffer, offset: number): { value: number; size: number } | null {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    if (offset + i >= buf.length) return null;
    const b = buf[offset + i];
    value |= (b & 0x7f) << (7 * i);
    if (!(b & 0x80)) return { value: value | 0, size: i + 1 };
  }
  throw new McPingError('protocol');
}

function packet(id: number, ...parts: Buffer[]) {
  const body = Buffer.concat([encodeVarInt(id), ...parts]);
  return Buffer.concat([encodeVarInt(body.length), body]);
}

function mcString(s: string) {
  const b = Buffer.from(s, 'utf8');
  return Buffer.concat([encodeVarInt(b.length), b]);
}

export function javaHandshake(host: string, port: number): Buffer {
  const portBuf = Buffer.alloc(2);
  portBuf.writeUInt16BE(port);
  return Buffer.concat([
    // Protokoll -1: "egal", der Server antwortet mit seiner Version
    packet(0x00, encodeVarInt(-1), mcString(host), portBuf, encodeVarInt(1)),
    packet(0x00),
  ]);
}

export async function pingJava(
  target: McTarget,
  displayHost: string,
  timeoutMs = MC_TIMEOUT_MS,
): Promise<McStatusResult> {
  return new Promise<McStatusResult>((resolve, reject) => {
    const socket = new net.Socket();
    let buf = Buffer.alloc(0);
    let statusJson: unknown = null;
    let sentAt = 0;
    let statusAt = 0;
    let pingAt = 0;
    let done = false;

    const finish = (err: McPingError | null, latency?: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) return reject(err);
      resolve(
        parseMcJavaStatus(statusJson, {
          host: displayHost,
          port: target.port,
          latencyMs: latency ?? (statusAt ? statusAt - sentAt : null),
        }),
      );
    };

    const timer = setTimeout(() => {
      // Status schon da, nur Pong fehlt: trotzdem online
      if (statusJson) finish(null, null);
      else finish(new McPingError('timeout'));
    }, timeoutMs);

    socket.on('error', (e: any) => {
      if (statusJson) return finish(null);
      const code = e?.code;
      finish(
        new McPingError(
          code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH'
            ? 'refused'
            : code === 'ETIMEDOUT'
              ? 'timeout'
              : 'refused',
        ),
      );
    });
    socket.on('close', () => {
      if (!done) finish(statusJson ? null : new McPingError('protocol'));
    });

    socket.on('data', (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      if (buf.length > MAX_RESPONSE_BYTES) return finish(new McPingError('protocol'));
      try {
        while (true) {
          const len = decodeVarInt(buf, 0);
          if (!len) return;
          if (len.value < 1 || len.value > MAX_RESPONSE_BYTES) throw new McPingError('protocol');
          if (buf.length < len.size + len.value) return;
          const body = buf.subarray(len.size, len.size + len.value);
          buf = buf.subarray(len.size + len.value);
          const id = decodeVarInt(body, 0);
          if (!id) throw new McPingError('protocol');
          if (id.value === 0x00 && !statusJson) {
            const strLen = decodeVarInt(body, id.size);
            if (!strLen) throw new McPingError('protocol');
            const start = id.size + strLen.size;
            const text = body.subarray(start, start + strLen.value).toString('utf8');
            try {
              statusJson = JSON.parse(text);
            } catch {
              throw new McPingError('protocol');
            }
            if (!statusJson || typeof statusJson !== 'object') throw new McPingError('protocol');
            statusAt = Date.now();
            const payload = Buffer.alloc(8);
            payload.writeBigInt64BE(BigInt(statusAt));
            pingAt = Date.now();
            socket.write(packet(0x01, payload));
          } else if (id.value === 0x01 && statusJson) {
            return finish(null, Date.now() - pingAt);
          }
        }
      } catch (e) {
        finish(e instanceof McPingError ? e : new McPingError('protocol'));
      }
    });

    socket.connect({ host: target.ip, port: target.port }, () => {
      sentAt = Date.now();
      socket.write(javaHandshake(target.host, target.port));
    });
  });
}

// ---------------------------------------------------------------- Bedrock

const RAKNET_MAGIC = Buffer.from('00ffff00fefefefefdfdfdfd12345678', 'hex');

export function bedrockPingPacket(now = Date.now()): Buffer {
  const b = Buffer.alloc(1 + 8 + 16 + 8);
  b[0] = 0x01;
  b.writeBigInt64BE(BigInt(now), 1);
  RAKNET_MAGIC.copy(b, 9);
  randomBytes(8).copy(b, 25);
  return b;
}

/** Text aus einem Unconnected Pong (0x1c), sonst null. */
export function readBedrockPong(msg: Buffer): string | null {
  if (msg.length < 35 || msg[0] !== 0x1c) return null;
  if (!msg.subarray(17, 33).equals(RAKNET_MAGIC)) return null;
  const len = msg.readUInt16BE(33);
  if (35 + len > msg.length) return null;
  return msg.subarray(35, 35 + len).toString('utf8');
}

export async function pingBedrock(
  target: McTarget,
  displayHost: string,
  timeoutMs = MC_TIMEOUT_MS,
): Promise<McStatusResult> {
  return new Promise<McStatusResult>((resolve, reject) => {
    const socket = dgram.createSocket(net.isIPv6(target.ip) ? 'udp6' : 'udp4');
    let done = false;
    let sentAt = 0;
    let retry: NodeJS.Timeout | null = null;
    const finish = (err: McPingError | null, r?: McStatusResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (retry) clearInterval(retry);
      try {
        socket.close();
      } catch {
        /* schon zu */
      }
      if (err) reject(err);
      else resolve(r!);
    };
    const timer = setTimeout(() => finish(new McPingError('timeout')), timeoutMs);
    socket.on('error', () => finish(new McPingError('refused')));
    socket.on('message', (msg, rinfo) => {
      if (rinfo.port !== target.port) return;
      const text = readBedrockPong(msg);
      if (text === null) return;
      const r = parseMcBedrockPong(text, {
        host: displayHost,
        port: target.port,
        latencyMs: Date.now() - sentAt,
      });
      if (r.error) finish(new McPingError('protocol'));
      else finish(null, r);
    });
    const send = () => socket.send(bedrockPingPacket(), target.port, target.ip, () => undefined);
    sentAt = Date.now();
    send();
    // UDP kann verloren gehen: noch zweimal nachfragen
    let tries = 1;
    retry = setInterval(() => {
      if (tries++ >= 3) return;
      send();
    }, 1200);
  });
}

// ---------------------------------------------------------------- Gesamt

export async function queryMinecraft(opts: {
  host: string;
  port: number;
  edition: McEdition;
  allowPrivate: boolean;
  timeoutMs?: number;
}): Promise<McStatusResult> {
  const { host, port, edition } = opts;
  const fallbackPort = port || MC_DEFAULT_PORT[edition];
  let target: McTarget;
  try {
    target = await resolveMcTarget(host, port, edition, opts.allowPrivate);
  } catch (e) {
    return emptyMcResult(edition, host, fallbackPort, e instanceof McPingError ? e.code : 'not_found');
  }
  try {
    return edition === 'bedrock'
      ? await pingBedrock(target, host, opts.timeoutMs)
      : await pingJava(target, host, opts.timeoutMs);
  } catch (e) {
    return emptyMcResult(edition, host, target.port, e instanceof McPingError ? e.code : 'refused');
  }
}
