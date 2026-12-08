// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Push-Benachrichtigungen. Quelle sind die normalen In-App-Benachrichtigungen
// (Glocke): jede neue Benachrichtigung löst das Ereignis NOTIFICATION_CREATED aus.
//  - Browser (Web Push, auch die installierte PWA): Versand sofort per VAPID.
//  - LT4-Docs Client-App: holt neue Meldungen selbst ab (/api/lt4-push/app/poll),
//    gekoppelt per Kopplungscode, damit kein Login in der App nötig ist.
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import * as webpush from 'web-push';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { User } from '@docmost/db/types/entity.types';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { EventName } from '../../common/events/event.contants';
import { EnvironmentService } from '../../integrations/environment/environment.service';
import { WsGateway } from '../../ws/ws.gateway';
import {
  isInQuietHours,
  minutesInTimezone,
  normalizePushSettings,
  pushCategoryOf,
  pushTestText,
  renderPushText,
  type PushSettings,
} from './push-text';

export type PushMessage = {
  id: string;
  title: string;
  body: string;
  url: string;
  createdAt: string;
};

type NotificationRow = {
  id: string;
  userId: string;
  type: string;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
  pageId: string | null;
  actorName: string | null;
  pageTitle: string | null;
  pageSlugId: string | null;
  spaceSlug: string | null;
  commentId: string | null;
};

type PushUser = {
  id: string;
  locale: string | null;
  timezone: string | null;
  settings: unknown;
};

/** Bekannte Push-Dienste der Browser. Andere Adressen nur mit LT4_PUSH_ALLOW_ANY_ENDPOINT=true. */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  'push.apple.com',
];

export function isAllowedPushEndpoint(endpoint: string, allowAny = false): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (allowAny) return true;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizePairCode(code: string): string {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Proxy aus HTTPS_PROXY, außer der Host steht in NO_PROXY. */
export function proxyFor(endpoint: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const proxy = env.HTTPS_PROXY || env.https_proxy;
  if (!proxy) return undefined;
  let host = '';
  try {
    host = new URL(endpoint).hostname.toLowerCase();
  } catch {
    return proxy;
  }
  const noProxy = (env.NO_PROXY || env.no_proxy || '')
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/^\*?\./, ''))
    .filter(Boolean);
  if (noProxy.includes('*')) return undefined;
  return noProxy.some((h) => host === h || host.endsWith(`.${h}`)) ? undefined : proxy;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const APP_POLL_SECONDS = 30;
const PAIR_MINUTES = 10;
const MAX_FAILURES = 10;

@Injectable()
export class PushService {
  private readonly logger = new Logger('LT4 Push');
  private vapid: { publicKey: string; privateKey: string } | null = null;
  private vapidLoading: Promise<{ publicKey: string; privateKey: string }> | null = null;
  /** Test-Meldungen für App-Geräte (Geräte-ID -> Meldung), werden beim nächsten Abholen geliefert */
  private readonly pendingAppTests = new Map<string, PushMessage>();

  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly env: EnvironmentService,
    private readonly wsGateway: WsGateway,
    private readonly pagePermissionRepo: PagePermissionRepo,
  ) {}

  isEnabled(): boolean {
    return String(process.env.LT4_PUSH_ENABLED ?? 'true').toLowerCase() !== 'false';
  }

  private allowAnyEndpoint(): boolean {
    return String(process.env.LT4_PUSH_ALLOW_ANY_ENDPOINT ?? '').toLowerCase() === 'true';
  }

  // ---------- VAPID ----------

  /** VAPID-Schlüssel: aus der Umgebung, sonst einmalig erzeugt und in der DB gespeichert. */
  async getVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
    if (this.vapid) return this.vapid;
    const envPublic = process.env.LT4_VAPID_PUBLIC_KEY?.trim();
    const envPrivate = process.env.LT4_VAPID_PRIVATE_KEY?.trim();
    if (envPublic && envPrivate) {
      this.vapid = { publicKey: envPublic, privateKey: envPrivate };
      return this.vapid;
    }
    if (!this.vapidLoading) {
      this.vapidLoading = (async () => {
        let row = await this.db
          .selectFrom('lt4PushVapid')
          .select(['publicKey', 'privateKey'])
          .where('id', '=', 1)
          .executeTakeFirst();
        if (!row) {
          const keys = webpush.generateVAPIDKeys();
          await this.db
            .insertInto('lt4PushVapid')
            .values({ id: 1, publicKey: keys.publicKey, privateKey: keys.privateKey })
            .onConflict((oc) => oc.column('id').doNothing())
            .execute();
          row = await this.db
            .selectFrom('lt4PushVapid')
            .select(['publicKey', 'privateKey'])
            .where('id', '=', 1)
            .executeTakeFirstOrThrow();
          this.logger.log('VAPID-Schlüssel für Push-Benachrichtigungen erzeugt.');
        }
        this.vapid = { publicKey: row.publicKey, privateKey: row.privateKey };
        return this.vapid;
      })().finally(() => {
        this.vapidLoading = null;
      });
    }
    return this.vapidLoading;
  }

  vapidSubject(): string {
    const fromEnv = process.env.LT4_VAPID_SUBJECT?.trim();
    if (fromEnv) return fromEnv;
    const appUrl = this.env.getAppUrl();
    if (appUrl.startsWith('https://')) return appUrl;
    return 'mailto:push@lt4-docs.invalid';
  }

  // ---------- Einstellungen + Geräte ----------

  private async loadUser(userId: string): Promise<PushUser | undefined> {
    return this.db
      .selectFrom('users')
      .select(['id', 'locale', 'timezone', 'settings'])
      .where('id', '=', userId)
      .where('deletedAt', 'is', null)
      .where('deactivatedAt', 'is', null)
      .executeTakeFirst();
  }

  settingsOf(user: { settings: unknown }): PushSettings {
    return normalizePushSettings((user.settings as any)?.lt4Push);
  }

  async info(user: User, endpoint?: string) {
    const full = await this.loadUser(user.id);
    const devices = await this.db
      .selectFrom('lt4PushDevices')
      .select(['id', 'kind', 'label', 'endpoint', 'createdAt', 'lastUsedAt', 'tokenHash', 'pairExpiresAt'])
      .where('userId', '=', user.id)
      .orderBy('createdAt', 'asc')
      .execute();
    const now = Date.now();
    return {
      enabled: this.isEnabled(),
      publicKey: this.isEnabled() ? (await this.getVapidKeys()).publicKey : null,
      settings: this.settingsOf(full ?? { settings: null }),
      timezone: full?.timezone ?? null,
      devices: devices
        .filter((d) => d.kind === 'web' || d.tokenHash || (d.pairExpiresAt && new Date(d.pairExpiresAt).getTime() > now))
        .map((d) => ({
          id: d.id,
          kind: d.kind,
          label: d.label,
          createdAt: d.createdAt,
          lastUsedAt: d.lastUsedAt,
          paired: d.kind === 'web' || !!d.tokenHash,
          current: !!endpoint && d.kind === 'web' && d.endpoint === endpoint,
        })),
    };
  }

  async saveSettings(user: User, raw: unknown) {
    const settings = normalizePushSettings(raw);
    await this.db
      .updateTable('users')
      .set({
        settings: sql`COALESCE(settings, '{}'::jsonb) || jsonb_build_object('lt4Push', ${JSON.stringify(settings)}::text::jsonb)`,
        updatedAt: new Date(),
      })
      .where('id', '=', user.id)
      .execute();
    return settings;
  }

  async subscribeWeb(
    user: User,
    dto: { endpoint: string; p256dh: string; auth: string; label?: string },
  ) {
    if (!this.isEnabled()) throw new BadRequestException('Push ist auf diesem Server abgeschaltet.');
    if (!isAllowedPushEndpoint(dto.endpoint, this.allowAnyEndpoint())) {
      throw new BadRequestException('Unbekannter Push-Dienst.');
    }
    const label = (dto.label || '').slice(0, 80) || null;
    const existing = await this.db
      .selectFrom('lt4PushDevices')
      .select(['id'])
      .where('endpoint', '=', dto.endpoint)
      .executeTakeFirst();
    if (existing) {
      // Gleiches Gerät/Browserprofil: gehört ab jetzt der angemeldeten Person.
      await this.db
        .updateTable('lt4PushDevices')
        .set({
          userId: user.id,
          workspaceId: user.workspaceId,
          p256dh: dto.p256dh,
          auth: dto.auth,
          label,
          failures: 0,
        })
        .where('id', '=', existing.id)
        .execute();
      return { id: existing.id };
    }
    const row = await this.db
      .insertInto('lt4PushDevices')
      .values({
        workspaceId: user.workspaceId,
        userId: user.id,
        kind: 'web',
        label,
        endpoint: dto.endpoint,
        p256dh: dto.p256dh,
        auth: dto.auth,
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    return { id: row.id };
  }

  async unsubscribeWeb(user: User, endpoint: string) {
    await this.db
      .deleteFrom('lt4PushDevices')
      .where('userId', '=', user.id)
      .where('endpoint', '=', endpoint)
      .execute();
    return { ok: true };
  }

  async removeDevice(user: User, id: string) {
    const res = await this.db
      .deleteFrom('lt4PushDevices')
      .where('userId', '=', user.id)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!Number(res.numDeletedRows)) throw new NotFoundException('Gerät nicht gefunden');
    this.pendingAppTests.delete(id);
    return { ok: true };
  }

  /** Test an alle Geräte der Person (Browser sofort, Apps beim nächsten Abholen). */
  async sendTest(user: User) {
    const full = await this.loadUser(user.id);
    const text = pushTestText(full?.locale ?? user.locale);
    const devices = await this.db
      .selectFrom('lt4PushDevices')
      .selectAll()
      .where('userId', '=', user.id)
      .execute();
    let web = 0;
    let apps = 0;
    const message: PushMessage = {
      id: `test-${Date.now()}`,
      ...text,
      url: `${this.env.getAppUrl()}/settings/account/preferences`,
      createdAt: new Date().toISOString(),
    };
    for (const d of devices) {
      if (d.kind === 'web' && d.endpoint) {
        if (await this.sendWeb(d, { ...message, url: '/settings/account/preferences' })) web++;
      } else if (d.kind === 'app' && d.tokenHash) {
        this.pendingAppTests.set(d.id, message);
        apps++;
      }
    }
    return { web, apps };
  }

  // ---------- Kopplung der Client-App ----------

  async createPairCode(user: User) {
    if (!this.isEnabled()) throw new BadRequestException('Push ist auf diesem Server abgeschaltet.');
    // Abgelaufene, nie gekoppelte Einträge aufräumen
    await this.db
      .deleteFrom('lt4PushDevices')
      .where('kind', '=', 'app')
      .where('tokenHash', 'is', null)
      .where('pairExpiresAt', '<', new Date())
      .execute();
    let code = '';
    for (let i = 0; i < 8; i++) code += PAIR_ALPHABET[randomInt(PAIR_ALPHABET.length)];
    const expiresAt = new Date(Date.now() + PAIR_MINUTES * 60_000);
    await this.db
      .insertInto('lt4PushDevices')
      .values({
        workspaceId: user.workspaceId,
        userId: user.id,
        kind: 'app',
        label: null,
        pairCodeHash: sha256(code),
        pairExpiresAt: expiresAt,
      })
      .execute();
    return {
      code: `${code.slice(0, 4)}-${code.slice(4)}`,
      expiresAt,
      serverUrl: this.env.getAppUrl(),
    };
  }

  async pairApp(rawCode: string, label?: string) {
    const code = normalizePairCode(rawCode);
    if (code.length !== 8) throw new BadRequestException('Ungültiger Kopplungscode');
    const device = await this.db
      .selectFrom('lt4PushDevices')
      .select(['id', 'userId', 'pairExpiresAt'])
      .where('kind', '=', 'app')
      .where('pairCodeHash', '=', sha256(code))
      .where('tokenHash', 'is', null)
      .executeTakeFirst();
    if (!device || !device.pairExpiresAt || new Date(device.pairExpiresAt).getTime() < Date.now()) {
      throw new BadRequestException('Kopplungscode ungültig oder abgelaufen');
    }
    const token = randomBytes(32).toString('base64url');
    await this.db
      .updateTable('lt4PushDevices')
      .set({
        tokenHash: sha256(token),
        pairCodeHash: null,
        pairExpiresAt: null,
        label: (label || '').slice(0, 80) || 'LT4-Docs App',
        cursorAt: new Date(),
        lastUsedAt: new Date(),
      })
      .where('id', '=', device.id)
      .execute();
    const user = await this.db
      .selectFrom('users')
      .innerJoin('workspaces', 'workspaces.id', 'users.workspaceId')
      .select(['users.name as userName', 'workspaces.name as workspaceName'])
      .where('users.id', '=', device.userId)
      .executeTakeFirst();
    return {
      token,
      userName: user?.userName ?? null,
      workspaceName: user?.workspaceName ?? null,
      pollSeconds: APP_POLL_SECONDS,
    };
  }

  private async deviceByToken(token: string) {
    if (!token) throw new UnauthorizedException();
    const device = await this.db
      .selectFrom('lt4PushDevices')
      .selectAll()
      .where('kind', '=', 'app')
      .where('tokenHash', '=', sha256(token))
      .executeTakeFirst();
    if (!device) throw new UnauthorizedException('Gerät nicht (mehr) gekoppelt');
    return device;
  }

  async unpairApp(token: string) {
    const device = await this.deviceByToken(token);
    await this.db.deleteFrom('lt4PushDevices').where('id', '=', device.id).execute();
    return { ok: true };
  }

  /** Neue Meldungen für ein gekoppeltes App-Gerät seit dem letzten Abholen. */
  async pollApp(token: string): Promise<{ messages: PushMessage[]; pollSeconds: number }> {
    const device = await this.deviceByToken(token);
    const user = await this.loadUser(device.userId);
    if (!user) {
      await this.db.deleteFrom('lt4PushDevices').where('id', '=', device.id).execute();
      throw new UnauthorizedException('Konto nicht mehr aktiv');
    }
    const messages: PushMessage[] = [];
    const test = this.pendingAppTests.get(device.id);
    if (test) {
      messages.push(test);
      this.pendingAppTests.delete(device.id);
    }

    const rows = await this.notificationQuery()
      .where('notifications.userId', '=', user.id)
      .where(
        'notifications.createdAt',
        '>',
        sql<Date>`COALESCE((SELECT cursor_at FROM lt4_push_devices WHERE id = ${device.id}), now())`,
      )
      .orderBy('notifications.createdAt', 'asc')
      .limit(20)
      .execute();

    const lastId = rows.length ? rows[rows.length - 1].id : null;
    if (this.isEnabled() && rows.length) {
      const settings = this.settingsOf(user);
      const online = settings.skipWhenOnline ? await this.isOnline(user.id) : false;
      const accessible = await this.accessiblePages(user.id, rows);
      for (const row of rows) {
        if (row.readAt) continue; // schon in der Glocke gelesen
        if (!this.shouldSend(row, user, settings, online, accessible)) continue;
        const msg = this.toMessage(row, user, settings);
        messages.push({ ...msg, url: `${this.env.getAppUrl()}${msg.url}` });
      }
    }

    await this.db
      .updateTable('lt4PushDevices')
      .set({
        // Zeitstempel direkt aus der DB übernehmen (Mikrosekunden), sonst käme die
        // letzte Meldung wegen gerundeter JS-Zeit beim nächsten Abholen noch einmal.
        cursorAt: lastId
          ? sql`(SELECT created_at FROM notifications WHERE id = ${lastId})`
          : sql`COALESCE(cursor_at, now())`,
        lastUsedAt: new Date(),
      })
      .where('id', '=', device.id)
      .execute();
    return { messages, pollSeconds: APP_POLL_SECONDS };
  }

  // ---------- Versand ----------

  private notificationQuery() {
    return this.db
      .selectFrom('notifications')
      .leftJoin('users as actor', 'actor.id', 'notifications.actorId')
      .leftJoin('pages', 'pages.id', 'notifications.pageId')
      .leftJoin('spaces', 'spaces.id', 'notifications.spaceId')
      .select([
        'notifications.id',
        'notifications.userId',
        'notifications.type',
        'notifications.data',
        'notifications.readAt',
        'notifications.createdAt',
        'notifications.pageId',
        'notifications.commentId',
        'actor.name as actorName',
        'pages.title as pageTitle',
        'pages.slugId as pageSlugId',
        'spaces.slug as spaceSlug',
      ]);
  }

  private async accessiblePages(userId: string, rows: NotificationRow[]): Promise<Set<string>> {
    const pageIds = [...new Set(rows.map((r) => r.pageId).filter(Boolean))] as string[];
    if (!pageIds.length) return new Set();
    try {
      return new Set(await this.pagePermissionRepo.filterAccessiblePageIds({ pageIds, userId }));
    } catch {
      return new Set();
    }
  }

  private async isOnline(userId: string): Promise<boolean> {
    try {
      const sockets = await this.wsGateway.server.in(`user-${userId}`).fetchSockets();
      return sockets.length > 0;
    } catch {
      return false;
    }
  }

  private shouldSend(
    row: NotificationRow,
    user: PushUser,
    settings: PushSettings,
    online: boolean,
    accessible: Set<string>,
  ): boolean {
    if (!settings.categories[pushCategoryOf(row.type)]) return false;
    if (row.pageId && !accessible.has(row.pageId)) return false;
    if (online) return false;
    if (isInQuietHours(settings, minutesInTimezone(new Date(), user.timezone))) return false;
    return true;
  }

  private toMessage(row: NotificationRow, user: PushUser, settings: PushSettings): PushMessage {
    const text = renderPushText({
      type: row.type,
      data: (row.data as Record<string, any>) ?? null,
      actorName: row.actorName,
      pageTitle: row.pageId ? row.pageTitle ?? '' : null,
      locale: user.locale,
      hideContent: settings.hideContent,
    });
    let url = '/home';
    if (row.type.startsWith('siem_destination.')) url = '/settings/audit/siem';
    else if (row.pageSlugId && row.spaceSlug) {
      url = `/s/${row.spaceSlug}/p/${row.pageSlugId}`;
      if (row.commentId) url += `?commentId=${row.commentId}`;
    }
    return { id: row.id, ...text, url, createdAt: new Date(row.createdAt).toISOString() };
  }

  /** Sendet an ein Browser-Abo. Liefert true bei Erfolg; abgelaufene Abos werden gelöscht. */
  private async sendWeb(
    device: { id: string; endpoint: string | null; p256dh: string | null; auth: string | null },
    message: PushMessage,
  ): Promise<boolean> {
    if (!device.endpoint || !device.p256dh || !device.auth) return false;
    try {
      const keys = await this.getVapidKeys();
      const proxy = proxyFor(device.endpoint);
      await webpush.sendNotification(
        { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
        JSON.stringify({
          title: message.title,
          body: message.body,
          url: message.url,
          tag: message.id,
        }),
        {
          vapidDetails: {
            subject: this.vapidSubject(),
            publicKey: keys.publicKey,
            privateKey: keys.privateKey,
          },
          TTL: 24 * 60 * 60,
          timeout: 10_000,
          ...(proxy ? { proxy } : {}),
        },
      );
      await this.db
        .updateTable('lt4PushDevices')
        .set({ lastUsedAt: new Date(), failures: 0 })
        .where('id', '=', device.id)
        .execute();
      return true;
    } catch (err: any) {
      const status = Number(err?.statusCode);
      if (status === 404 || status === 410) {
        // Abo beim Push-Dienst abgelaufen oder im Browser abbestellt
        await this.db.deleteFrom('lt4PushDevices').where('id', '=', device.id).execute();
      } else {
        this.logger.warn(`Push an Gerät ${device.id} fehlgeschlagen: ${status || ''} ${err?.message ?? err}`);
        const res = await this.db
          .updateTable('lt4PushDevices')
          .set({ failures: sql`failures + 1` })
          .where('id', '=', device.id)
          .returning(['failures'])
          .executeTakeFirst();
        if (res && res.failures >= MAX_FAILURES) {
          await this.db.deleteFrom('lt4PushDevices').where('id', '=', device.id).execute();
        }
      }
      return false;
    }
  }

  @OnEvent(EventName.NOTIFICATION_CREATED, { async: true })
  async onNotificationCreated(notification: { id: string; userId: string }) {
    if (!this.isEnabled() || !notification?.id) return;
    try {
      const devices = await this.db
        .selectFrom('lt4PushDevices')
        .select(['id', 'endpoint', 'p256dh', 'auth'])
        .where('userId', '=', notification.userId)
        .where('kind', '=', 'web')
        .execute();
      if (!devices.length) return; // Apps holen selbst ab
      const user = await this.loadUser(notification.userId);
      if (!user) return;
      const row = await this.notificationQuery()
        .where('notifications.id', '=', notification.id)
        .executeTakeFirst();
      if (!row) return;
      const settings = this.settingsOf(user);
      const online = settings.skipWhenOnline ? await this.isOnline(user.id) : false;
      const accessible = await this.accessiblePages(user.id, [row]);
      if (!this.shouldSend(row, user, settings, online, accessible)) return;
      const message = this.toMessage(row, user, settings);
      await Promise.all(devices.map((d) => this.sendWeb(d, message)));
    } catch (err: any) {
      this.logger.warn(`Push für Benachrichtigung ${notification.id} fehlgeschlagen: ${err?.message ?? err}`);
    }
  }
}
