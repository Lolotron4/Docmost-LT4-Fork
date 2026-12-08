// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Sitzplan & Anwesenheit: Anwesenheit pro Tag, Person und Sitzplan-Block.
//
// Sehen und eintragen darf, wer die Seite bearbeiten darf, oder wer das
// Rollenrecht "attendance" hat (dann auf jeder Seite, die er sehen darf).
// Lernende sehen höchstens ihre eigenen Einträge – und nur, wenn der Block
// "Lernende sehen ihre eigene Anwesenheit" erlaubt und ihr Konto mit einer
// Person im Sitzplan verknüpft ist (geprüft am gespeicherten Seiteninhalt).
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageRepo } from '@docmost/db/repos/page/page.repo';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { hasPermission } from '../roles/role-store';
import {
  ATTENDANCE_MAX_NOTE,
  cleanSeatingId,
  isAttendanceDate,
  isAttendanceStatus,
  normalizeSeatingAttrs,
  type AttendanceRecord,
  type SeatingAttributes,
} from '@docmost/editor-ext';

export interface MarkEntry {
  personId: string;
  /** leer = Eintrag löschen */
  status: string | null;
  note?: string | null;
}

const toDateString = (d: unknown): string => {
  if (d instanceof Date) {
    // Spalte "date" kommt als lokale Mitternacht zurück
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  return String(d).slice(0, 10);
};

/** Alle Sitzplan-Blöcke im (gespeicherten) Seiteninhalt. */
export function findSeatings(content: any): Map<string, SeatingAttributes> {
  const out = new Map<string, SeatingAttributes>();
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'seating' && typeof node.attrs?.seatingId === 'string') {
      if (!out.has(node.attrs.seatingId)) {
        out.set(node.attrs.seatingId, normalizeSeatingAttrs(node.attrs));
      }
      return;
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(content);
  return out;
}

/** Einträge prüfen und bereinigen (ohne Datenbank, testbar). */
export function cleanMarkEntries(entries: unknown): MarkEntry[] {
  if (!Array.isArray(entries)) throw new BadRequestException('entries must be a list');
  if (entries.length > 200) throw new BadRequestException('Too many entries');
  const out = new Map<string, MarkEntry>();
  for (const raw of entries) {
    const personId = cleanSeatingId((raw as any)?.personId);
    if (!personId) throw new BadRequestException('Invalid person');
    const status = (raw as any)?.status;
    if (status !== null && status !== '' && !isAttendanceStatus(status)) {
      throw new BadRequestException('Invalid status');
    }
    const noteRaw = (raw as any)?.note;
    const note =
      typeof noteRaw === 'string' && noteRaw.trim()
        ? noteRaw.trim().slice(0, ATTENDANCE_MAX_NOTE)
        : null;
    out.set(personId, { personId, status: status || null, note });
  }
  return [...out.values()];
}

@Injectable()
export class SeatingService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly pageRepo: PageRepo,
    private readonly pageAccessService: PageAccessService,
  ) {}

  private async loadPage(pageId: string, user: User): Promise<Page> {
    const page = await this.pageRepo.findById(pageId, { includeContent: true });
    if (!page || page.deletedAt || page.workspaceId !== user.workspaceId) {
      throw new NotFoundException('Page not found');
    }
    await this.pageAccessService.validateCanView(page, user);
    return page;
  }

  private async canRecord(page: Page, user: User) {
    if (hasPermission(user, 'attendance')) return true;
    try {
      await this.pageAccessService.validateCanEdit(page, user);
      return true;
    } catch {
      return false;
    }
  }

  private async requireRecord(pageId: string, user: User) {
    const page = await this.loadPage(pageId, user);
    if (!(await this.canRecord(page, user))) {
      throw new ForbiddenException('No permission for attendance');
    }
    return page;
  }

  private async records(
    pageId: string,
    seatingId: string,
    opts: { date?: string; from?: string; to?: string; personIds?: string[] } = {},
  ): Promise<AttendanceRecord[]> {
    let q = this.db
      .selectFrom('lt4Attendance')
      .select(['date', 'personId', 'status', 'note'])
      .where('pageId', '=', pageId)
      .where('seatingId', '=', seatingId);
    if (opts.date) q = q.where(sql`date`, '=', opts.date);
    if (opts.from) q = q.where(sql`date`, '>=', opts.from);
    if (opts.to) q = q.where(sql`date`, '<=', opts.to);
    if (opts.personIds) {
      if (!opts.personIds.length) return [];
      q = q.where('personId', 'in', opts.personIds);
    }
    const rows = await q.orderBy('date', 'asc').limit(50_000).execute();
    return rows
      .filter((r) => isAttendanceStatus(r.status))
      .map((r) => ({
        date: toDateString(r.date),
        personId: r.personId,
        status: r.status as AttendanceRecord['status'],
        ...(r.note ? { note: r.note } : {}),
      }));
  }

  /**
   * Zustand eines Sitzplans für einen Tag: wer darf eintragen, Einträge des
   * Tages (nur mit Recht) und eigene Einträge (Lernende, falls erlaubt).
   */
  async state(pageId: string, seatingId: string, date: string, user: User) {
    const id = cleanSeatingId(seatingId);
    if (!id) throw new BadRequestException('Invalid seating');
    if (!isAttendanceDate(date)) throw new BadRequestException('Invalid date');
    const page = await this.loadPage(pageId, user);
    const canRecord = await this.canRecord(page, user);
    if (canRecord) {
      return {
        canRecord,
        records: await this.records(page.id, id, { date }),
        own: null,
      };
    }
    return { canRecord, records: [], own: await this.ownRecords(page, id, user) };
  }

  /** Eigene Einträge, wenn der gespeicherte Block das erlaubt. */
  private async ownRecords(page: Page, seatingId: string, user: User) {
    const block = findSeatings(page.content).get(seatingId);
    if (!block || !block.attendance || !block.showOwn) return null;
    const person = block.people.find((p) => p.userId === user.id);
    if (!person) return null;
    const records = await this.records(page.id, seatingId, { personIds: [person.id] });
    return { personId: person.id, records };
  }

  async mark(
    dto: { pageId: string; seatingId: string; date: string; entries: unknown },
    user: User,
  ) {
    const id = cleanSeatingId(dto.seatingId);
    if (!id) throw new BadRequestException('Invalid seating');
    if (!isAttendanceDate(dto.date)) throw new BadRequestException('Invalid date');
    const entries = cleanMarkEntries(dto.entries);
    const page = await this.requireRecord(dto.pageId, user);

    // Verknüpfte Konten aus dem gespeicherten Block übernehmen (falls schon gespeichert)
    const block = findSeatings(page.content).get(id);
    const userOf = new Map((block?.people ?? []).map((p) => [p.id, p.userId ?? null]));

    const remove = entries.filter((e) => !e.status).map((e) => e.personId);
    const upsert = entries.filter((e) => e.status);

    await this.db.transaction().execute(async (trx) => {
      if (remove.length) {
        await trx
          .deleteFrom('lt4Attendance')
          .where('pageId', '=', page.id)
          .where('seatingId', '=', id)
          .where(sql`date`, '=', dto.date)
          .where('personId', 'in', remove)
          .execute();
      }
      if (upsert.length) {
        await trx
          .insertInto('lt4Attendance')
          .values(
            upsert.map((e) => ({
              workspaceId: page.workspaceId,
              pageId: page.id,
              seatingId: id,
              date: dto.date as any,
              personId: e.personId,
              userId: userOf.get(e.personId) ?? null,
              status: e.status!,
              note: e.note ?? null,
              recordedBy: user.id,
            })),
          )
          .onConflict((oc) =>
            oc.columns(['pageId', 'seatingId', 'date', 'personId']).doUpdateSet((eb) => ({
              status: eb.ref('excluded.status'),
              note: eb.ref('excluded.note'),
              userId: eb.ref('excluded.userId'),
              recordedBy: eb.ref('excluded.recordedBy'),
              updatedAt: sql`now()`,
            })),
          )
          .execute();
      }
    });
    return { success: true, records: await this.records(page.id, id, { date: dto.date }) };
  }

  /** Alle Einträge (für die Auswertung), optional im Zeitraum. */
  async summary(
    dto: { pageId: string; seatingId: string; from?: string; to?: string },
    user: User,
  ) {
    const id = cleanSeatingId(dto.seatingId);
    if (!id) throw new BadRequestException('Invalid seating');
    if (dto.from && !isAttendanceDate(dto.from)) throw new BadRequestException('Invalid date');
    if (dto.to && !isAttendanceDate(dto.to)) throw new BadRequestException('Invalid date');
    const page = await this.requireRecord(dto.pageId, user);
    return { records: await this.records(page.id, id, { from: dto.from, to: dto.to }) };
  }

  /** Alle Einträge eines Sitzplans löschen (z. B. neues Schuljahr). */
  async reset(dto: { pageId: string; seatingId: string }, user: User) {
    const id = cleanSeatingId(dto.seatingId);
    if (!id) throw new BadRequestException('Invalid seating');
    const page = await this.requireRecord(dto.pageId, user);
    const res = await this.db
      .deleteFrom('lt4Attendance')
      .where('pageId', '=', page.id)
      .where('seatingId', '=', id)
      .executeTakeFirst();
    return { success: true, deleted: Number(res.numDeletedRows ?? 0) };
  }

  /** Mitglieder einer Gruppe, um sie in den Sitzplan zu übernehmen. */
  async groupMembers(dto: { pageId: string; groupId: string }, user: User) {
    await this.requireRecord(dto.pageId, user);
    const group = await this.db
      .selectFrom('groups')
      .select(['id'])
      .where('id', '=', dto.groupId)
      .where('workspaceId', '=', user.workspaceId)
      .executeTakeFirst();
    if (!group) throw new NotFoundException('Group not found');
    const rows = await this.db
      .selectFrom('groupUsers')
      .innerJoin('users', 'users.id', 'groupUsers.userId')
      .select(['users.id', 'users.name'])
      .where('groupUsers.groupId', '=', group.id)
      .where('users.deletedAt', 'is', null)
      .where('users.deactivatedAt', 'is', null)
      .orderBy('users.name')
      .limit(500)
      .execute();
    return rows.map((r) => ({ userId: r.id, name: (r.name || '').trim() || '?' }));
  }
}
