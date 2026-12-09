// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Anmeldeschutz: Kontosperre nach falschen Passwörtern, Pause der Drosselung
 * und ein IP-Register (letzte 24 Stunden) zum gezielten Freigeben.
 * Alles liegt in Redis, nichts in der Datenbank.
 */
import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { RedisService } from '@nestjs-labs/nestjs-ioredis';
import { ClsService } from 'nestjs-cls';
import type Redis from 'ioredis';
import { AUDIT_CONTEXT_KEY, AuditContext } from '../../common/middlewares/audit-context.middleware';
import {
  LOGIN_ACCOUNT_LIMIT,
  LOGIN_FAIL_PREFIX,
  LOGIN_IP_LIMIT,
  LOGIN_LOCK_ATTEMPTS,
  LOGIN_LOCK_MINUTES,
  escapeRedisGlob,
  getLoginGuardPausedUntil,
  ipFromThrottleKey,
  isLoginGuardPaused,
  loginFailKey,
  normalizeLoginIdentifier,
  setLoginGuardPausedUntil,
} from './login-limits';

const PAUSE_KEY = 'lt4:login:pause';
const IPS_KEY = 'lt4:login:ips';
const IP_KEY = (ip: string) => `lt4:login:ip:${ip}`;
const REGISTER_TTL_S = 24 * 60 * 60;
const REGISTER_MAX = 500;
const POLL_MS = 5_000;
export const MAX_PAUSE_MINUTES = 24 * 60;

export type LoginIpEntry = {
  ip: string;
  attempts: number;
  failures: number;
  successes: number;
  lastSeen: string | null;
  accounts: string[];
  blocked: boolean;
  blockedForSeconds: number;
};

export type LockedAccount = { identifier: string; failures: number; locked: boolean; expiresInSeconds: number };

@Injectable()
export class LoginGuardService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LoginGuardService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly redisService: RedisService,
    private readonly cls: ClsService,
  ) {}

  private get redis(): Redis {
    return this.redisService.getOrThrow();
  }

  onModuleInit() {
    void this.refreshPause();
    this.timer = setInterval(() => void this.refreshPause(), POLL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async refreshPause() {
    try {
      const raw = await this.redis.get(PAUSE_KEY);
      setLoginGuardPausedUntil(raw ? Number(raw) : 0);
    } catch {
      // Redis kurz weg: letzten bekannten Stand behalten
    }
  }

  // ------------------------------------------------------------- Pause

  async pause(minutes: number) {
    const m = Math.min(MAX_PAUSE_MINUTES, Math.max(1, Math.round(minutes)));
    const until = Date.now() + m * 60_000;
    await this.redis.set(PAUSE_KEY, String(until), 'PX', m * 60_000);
    setLoginGuardPausedUntil(until);
    return until;
  }

  async resume() {
    await this.redis.del(PAUSE_KEY);
    setLoginGuardPausedUntil(0);
  }

  // ----------------------------------------------------- Kontosperre

  async assertNotLocked(workspaceId: string, identifier: string) {
    if (LOGIN_LOCK_ATTEMPTS <= 0 || isLoginGuardPaused()) return;
    const failures = Number((await this.redis.get(loginFailKey(workspaceId, identifier)).catch(() => 0)) ?? 0);
    if (failures >= LOGIN_LOCK_ATTEMPTS) {
      throw new HttpException(
        `Too many failed login attempts. Please wait ${LOGIN_LOCK_MINUTES} minutes and try again.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async registerFailure(workspaceId: string, identifier: string) {
    await this.record(identifier, false);
    if (LOGIN_LOCK_ATTEMPTS <= 0 || isLoginGuardPaused()) return;
    const key = loginFailKey(workspaceId, identifier);
    try {
      await this.redis.multi().incr(key).pexpire(key, LOGIN_LOCK_MINUTES * 60_000).exec();
    } catch (err: any) {
      this.logger.warn(`Fehlversuch nicht gezählt: ${err?.message ?? err}`);
    }
  }

  async registerSuccess(workspaceId: string, identifier: string) {
    await this.record(identifier, true);
    await this.redis.del(loginFailKey(workspaceId, identifier)).catch(() => undefined);
  }

  /** Für Anmeldungen ohne Kontosperre (LDAP): nur ins IP-Register schreiben. */
  async record(identifier: string, success: boolean) {
    const ip = this.currentIp();
    if (!ip) return;
    const id = normalizeLoginIdentifier(identifier);
    const key = IP_KEY(ip);
    try {
      const now = Date.now();
      const tx = this.redis
        .multi()
        .zadd(IPS_KEY, now, ip)
        .hincrby(key, 'attempts', 1)
        .hincrby(key, success ? 'successes' : 'failures', 1)
        .hset(key, 'lastSeen', String(now));
      if (id) tx.lpush(`${key}:accounts`, id).ltrim(`${key}:accounts`, 0, 19).expire(`${key}:accounts`, REGISTER_TTL_S);
      tx.expire(key, REGISTER_TTL_S).zremrangebyscore(IPS_KEY, 0, now - REGISTER_TTL_S * 1000);
      await tx.exec();
      const size = await this.redis.zcard(IPS_KEY);
      if (size > REGISTER_MAX) await this.redis.zremrangebyrank(IPS_KEY, 0, size - REGISTER_MAX - 1);
    } catch (err: any) {
      this.logger.warn(`IP-Register nicht aktualisiert: ${err?.message ?? err}`);
    }
  }

  private currentIp(): string | null {
    try {
      if (!this.cls.isActive()) return null;
      return this.cls.get<AuditContext>(AUDIT_CONTEXT_KEY)?.ipAddress ?? null;
    } catch {
      return null;
    }
  }

  // -------------------------------------------------------- Übersicht

  private async scan(pattern: string): Promise<string[]> {
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, batch] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 500);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0' && keys.length < 20_000);
    return keys;
  }

  /** Gesperrte IPs mit Restzeit in Sekunden. */
  private async blockedIps(): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    const keys = await this.scan('throttle:{lt4|*}:blocked');
    if (keys.length === 0) return result;
    const ttls = await Promise.all(keys.map((k) => this.redis.pttl(k)));
    keys.forEach((k, i) => {
      const ip = ipFromThrottleKey(k);
      if (!ip || ttls[i] <= 0) return;
      result.set(ip, Math.max(result.get(ip) ?? 0, Math.ceil(ttls[i] / 1000)));
    });
    return result;
  }

  async status(workspaceId: string) {
    const blocked = await this.blockedIps();
    const now = Date.now();
    const ips = await this.redis.zrevrangebyscore(IPS_KEY, '+inf', now - REGISTER_TTL_S * 1000);
    const all = new Set<string>([...blocked.keys(), ...ips]);
    const entries: LoginIpEntry[] = [];
    for (const ip of all) {
      const [h, accounts] = await Promise.all([
        this.redis.hgetall(IP_KEY(ip)),
        this.redis.lrange(`${IP_KEY(ip)}:accounts`, 0, 19),
      ]);
      entries.push({
        ip,
        attempts: Number(h.attempts ?? 0),
        failures: Number(h.failures ?? 0),
        successes: Number(h.successes ?? 0),
        lastSeen: h.lastSeen ? new Date(Number(h.lastSeen)).toISOString() : null,
        accounts: [...new Set(accounts)].slice(0, 5),
        blocked: blocked.has(ip),
        blockedForSeconds: blocked.get(ip) ?? 0,
      });
    }
    entries.sort(
      (a, b) =>
        Number(b.blocked) - Number(a.blocked) ||
        (b.lastSeen ?? '').localeCompare(a.lastSeen ?? ''),
    );

    const prefix = `${LOGIN_FAIL_PREFIX}${workspaceId}:`;
    const failKeys = await this.scan(`${escapeRedisGlob(prefix)}*`);
    const accounts: LockedAccount[] = [];
    for (const k of failKeys) {
      const [v, ttl] = await Promise.all([this.redis.get(k), this.redis.pttl(k)]);
      const failures = Number(v ?? 0);
      if (!failures) continue;
      accounts.push({
        identifier: k.slice(prefix.length),
        failures,
        locked: LOGIN_LOCK_ATTEMPTS > 0 && failures >= LOGIN_LOCK_ATTEMPTS,
        expiresInSeconds: ttl > 0 ? Math.ceil(ttl / 1000) : 0,
      });
    }
    accounts.sort((a, b) => Number(b.locked) - Number(a.locked) || b.failures - a.failures);

    const pausedUntil = getLoginGuardPausedUntil();
    return {
      paused: pausedUntil > 0,
      pausedUntil: pausedUntil ? new Date(pausedUntil).toISOString() : null,
      maxPauseMinutes: MAX_PAUSE_MINUTES,
      limits: {
        ipPerMinute: LOGIN_IP_LIMIT,
        accountPerMinute: LOGIN_ACCOUNT_LIMIT,
        lockAttempts: LOGIN_LOCK_ATTEMPTS,
        lockMinutes: LOGIN_LOCK_MINUTES,
      },
      ips: entries.slice(0, 200),
      accounts: accounts.slice(0, 200),
    };
  }

  // -------------------------------------------------------- Freigeben

  /** Hebt alle Drosselungen einer IP auf (Login, 2FA, Beitrittslinks, SSO …). */
  async resetIp(ip: string): Promise<number> {
    const keys = await this.scan(`throttle:{lt4|*|${escapeRedisGlob(ip)}|*`);
    if (keys.length) await this.redis.del(...keys);
    return keys.length;
  }

  async resetAllIps(): Promise<number> {
    const keys = await this.scan('throttle:{lt4|*');
    for (let i = 0; i < keys.length; i += 500) await this.redis.del(...keys.slice(i, i + 500));
    return keys.length;
  }

  async unlockAccount(workspaceId: string, identifier: string) {
    await this.redis.del(loginFailKey(workspaceId, identifier));
  }

  async unlockAllAccounts(workspaceId: string): Promise<number> {
    const keys = await this.scan(`${escapeRedisGlob(`${LOGIN_FAIL_PREFIX}${workspaceId}:`)}*`);
    if (keys.length) await this.redis.del(...keys);
    return keys.length;
  }
}
