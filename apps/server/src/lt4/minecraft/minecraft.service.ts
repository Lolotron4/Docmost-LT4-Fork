// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
/**
 * Status-Abfrage für den Minecraft-Block mit kurzem Zwischenspeicher: Schauen
 * 30 Leute gleichzeitig auf dieselbe Seite, fragt der Server den
 * Minecraft-Server trotzdem nur einmal je 30 Sekunden.
 */
import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { FastifyRequest } from 'fastify';
import {
  type McEdition,
  type McStatusResult,
  normalizeMcEdition,
  parseMcAddress,
} from '@docmost/editor-ext';
import { ShareService } from '../../core/share/share.service';
import { ShareGuardService } from '../share-guard/share-guard.service';
import { queryMinecraft } from './minecraft-ping';

const ONLINE_TTL_MS = 30_000;
const OFFLINE_TTL_MS = 15_000;
const MAX_CACHE = 500;
/** Neue (nicht zwischengespeicherte) Abfragen pro Person/IP und Minute */
const MAX_FRESH_PER_MIN = 30;

type CacheEntry = { at: number; result: McStatusResult };

export function minecraftAllowPrivate() {
  return /^(1|true|yes|ja)$/i.test(String(process.env.LT4_MINECRAFT_ALLOW_PRIVATE ?? '').trim());
}

/** Alle Minecraft-Blöcke im gespeicherten Seiteninhalt (blockId -> Attribute). */
export function findMinecraftBlocks(content: any): Map<string, any> {
  const out = new Map<string, any>();
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'minecraftStatus' && typeof node.attrs?.blockId === 'string') {
      if (!out.has(node.attrs.blockId)) out.set(node.attrs.blockId, node.attrs);
      return;
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(content);
  return out;
}

@Injectable()
export class MinecraftService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<McStatusResult>>();
  private readonly fresh = new Map<string, number[]>();

  constructor(
    private readonly shareService: ShareService,
    private readonly shareGuard: ShareGuardService,
  ) {}

  private rateLimit(who: string) {
    const now = Date.now();
    const list = (this.fresh.get(who) ?? []).filter((t) => now - t < 60_000);
    if (list.length >= MAX_FRESH_PER_MIN) {
      throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
    }
    list.push(now);
    this.fresh.set(who, list);
    if (this.fresh.size > 2000) {
      for (const [k, v] of this.fresh) if (!v.some((t) => now - t < 60_000)) this.fresh.delete(k);
    }
  }

  async status(
    input: { host: string; port?: number; edition?: string; force?: boolean },
    who: string,
  ): Promise<McStatusResult> {
    const raw = input.port ? `${input.host}:${input.port}` : input.host;
    const addr = parseMcAddress(raw);
    if (!addr) throw new BadRequestException('Invalid server address');
    const edition: McEdition = normalizeMcEdition(input.edition);
    const key = `${edition}|${addr.host}|${addr.port}`;
    const now = Date.now();
    const hit = this.cache.get(key);
    // "Jetzt prüfen" darf den Speicher nach 5 s umgehen, nicht öfter
    const maxAge = input.force ? 5_000 : hit?.result.online ? ONLINE_TTL_MS : OFFLINE_TTL_MS;
    if (hit && now - hit.at < maxAge) return hit.result;
    const running = this.inflight.get(key);
    if (running) return running;

    this.rateLimit(who);
    const p = queryMinecraft({
      host: addr.host,
      port: addr.port,
      edition,
      allowPrivate: minecraftAllowPrivate(),
    })
      .then((result) => {
        this.cache.set(key, { at: Date.now(), result });
        if (this.cache.size > MAX_CACHE) {
          const oldest = this.cache.keys().next().value;
          if (oldest) this.cache.delete(oldest);
        }
        return result;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  /** Öffentliche Freigabe: Adresse kommt aus dem gespeicherten Block, nicht vom Browser. */
  async shareStatus(
    dto: { pageId: string; blockId: string },
    workspaceId: string,
    req: FastifyRequest,
  ): Promise<McStatusResult> {
    const { page, share } = await this.shareService.getSharedPage({ pageId: dto.pageId } as any, workspaceId);
    const allowed = await this.shareService.isSharingAllowed(workspaceId, share.spaceId);
    if (!allowed) throw new NotFoundException('Shared page not found');
    await this.shareGuard.assertAccess({ id: share.id, workspaceId }, req);
    const attrs = findMinecraftBlocks(page.content).get(dto.blockId);
    if (!attrs?.host) throw new NotFoundException('Block not found');
    return this.status(
      { host: String(attrs.host), port: Number(attrs.port) || 0, edition: attrs.edition },
      `ip:${req.ip}`,
    );
  }
}
