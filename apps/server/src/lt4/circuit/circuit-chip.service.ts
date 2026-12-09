// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Schaltungssimulator: gemeinsame Bibliothek eigener Bausteine. Alle im
// Arbeitsbereich dürfen Bausteine ansehen und anlegen; ändern/löschen darf,
// wer ihn angelegt hat, oder wer fremde Vorlagen verwalten darf.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { User } from '@docmost/db/types/entity.types';
import { type CircuitChipDef, customChipPins, normalizeChips } from '@docmost/editor-ext';
import { hasPermission } from '../roles/role-store';

const MAX_CHIPS_PER_WORKSPACE = 500;
const MAX_DEFINITION_BYTES = 200_000;

@Injectable()
export class CircuitChipService {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  private canManage(user: User) {
    return hasPermission(user as any, 'templates');
  }

  /** Beschreibung prüfen und bereinigen (Pins aus der Schaltung ableiten). */
  private clean(raw: unknown, name: string, description: string | undefined): CircuitChipDef {
    const json = JSON.stringify(raw ?? null);
    if (json.length > MAX_DEFINITION_BYTES) throw new BadRequestException('Baustein ist zu groß');
    const parsed = normalizeChips([{ ...(raw as object), id: 'tmp', name: name || 'Baustein', pins: ['x'] }])['tmp'];
    if (!parsed?.elements?.length) throw new BadRequestException('Baustein ohne Schaltung');
    const pins = customChipPins(parsed.elements, parsed.pinOrder).map((p) => p.label || '');
    if (!pins.length) throw new BadRequestException('Baustein braucht mindestens einen Pin');
    if (pins.length > 40) throw new BadRequestException('Höchstens 40 Pins');
    return { ...parsed, name: name.trim().slice(0, 40), description: description?.trim().slice(0, 200) || undefined, pins };
  }

  async list(user: User) {
    const rows = await this.db
      .selectFrom('lt4CircuitChips')
      .leftJoin('users', 'users.id', 'lt4CircuitChips.creatorId')
      .select([
        'lt4CircuitChips.id',
        'lt4CircuitChips.name',
        'lt4CircuitChips.description',
        'lt4CircuitChips.definition',
        'lt4CircuitChips.creatorId',
        'lt4CircuitChips.updatedAt',
        'users.name as creatorName',
      ])
      .where('lt4CircuitChips.workspaceId', '=', user.workspaceId)
      .orderBy('lt4CircuitChips.name')
      .limit(MAX_CHIPS_PER_WORKSPACE)
      .execute();
    const manage = this.canManage(user);
    return {
      items: rows.map((r) => ({
        ...r,
        definition: { ...(r.definition as object), id: `lib:${r.id}`, name: r.name },
        canEdit: manage || r.creatorId === user.id,
      })),
    };
  }

  async create(dto: { name: string; description?: string; definition: unknown }, user: User) {
    const count = await this.db
      .selectFrom('lt4CircuitChips')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('workspaceId', '=', user.workspaceId)
      .executeTakeFirst();
    if (Number(count?.n ?? 0) >= MAX_CHIPS_PER_WORKSPACE) throw new BadRequestException('Bibliothek ist voll');
    const def = this.clean(dto.definition, dto.name, dto.description);
    const row = await this.db
      .insertInto('lt4CircuitChips')
      .values({
        workspaceId: user.workspaceId,
        creatorId: user.id,
        name: def.name,
        description: def.description ?? null,
        definition: sql`${JSON.stringify(def)}::text::jsonb`,
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    return { id: row.id, definition: { ...def, id: `lib:${row.id}` } };
  }

  private async own(id: string, user: User) {
    const row = await this.db
      .selectFrom('lt4CircuitChips')
      .select(['id', 'creatorId'])
      .where('id', '=', id)
      .where('workspaceId', '=', user.workspaceId)
      .executeTakeFirst();
    if (!row) throw new NotFoundException();
    if (row.creatorId !== user.id && !this.canManage(user)) throw new ForbiddenException();
    return row;
  }

  async update(dto: { id: string; name: string; description?: string; definition?: unknown }, user: User) {
    await this.own(dto.id, user);
    const patch: Record<string, unknown> = {
      name: dto.name.trim().slice(0, 40),
      description: dto.description?.trim().slice(0, 200) || null,
      updatedAt: new Date(),
    };
    let def: any = null;
    if (dto.definition !== undefined) {
      def = this.clean(dto.definition, dto.name, dto.description);
      patch.definition = sql`${JSON.stringify(def)}::text::jsonb`;
    }
    await this.db.updateTable('lt4CircuitChips').set(patch as any).where('id', '=', dto.id).execute();
    return { ok: true, definition: def ? { ...def, id: `lib:${dto.id}`, name: patch.name } : null };
  }

  async remove(id: string, user: User) {
    await this.own(id, user);
    await this.db.deleteFrom('lt4CircuitChips').where('id', '=', id).execute();
    return { ok: true };
  }
}
