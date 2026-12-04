// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Notenübersicht: sammelt die Punkte aller Aufgabenblöcke (Lückentext,
// Auswahlfragen und alles, was sich als Notenquelle anmeldet) eines Bereichs.
//
// Sehen darf sie
//   - wer das Rollenrecht "grades" hat: alle Bereiche, alle Seiten,
//   - sonst nur Seiten, die man selbst bearbeiten darf (wie die Ergebnisse
//     am einzelnen Block).
//
// Der Server liefert Rohdaten (Blöcke, Personen, Gruppen, Ergebnisse); die
// Tabelle (Personen/Gruppen, Gruppen anrechnen, Notenschlüssel) rechnet der
// Client, damit Umschalten ohne neue Abfrage geht.
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { Page, User } from '@docmost/db/types/entity.types';
import { PageAccessService } from '../../core/page/page-access/page-access.service';
import { hasPermission } from '../roles/role-store';
import { GradeBlock, GradeResult, GradeSourceRegistry } from './grade-source';

export type GradeScaleStep = { label: string; min: number };

/** Standard: Schulnoten 1–6 nach Prozent (in vielen Bundesländern üblich). */
export const DEFAULT_GRADE_SCALE: GradeScaleStep[] = [
  { label: '1', min: 85 },
  { label: '2', min: 70 },
  { label: '3', min: 55 },
  { label: '4', min: 40 },
  { label: '5', min: 20 },
  { label: '6', min: 0 },
];

const MAX_PEOPLE = 3000;
const WRITE_ROLES = ['admin', 'writer'];

export function sanitizeScale(value: unknown): GradeScaleStep[] | null {
  if (!Array.isArray(value)) return null;
  const steps = value
    .filter((s) => s && typeof s === 'object')
    .map((s: any) => ({
      label: String(s.label ?? '').trim().slice(0, 20),
      min: Math.max(0, Math.min(100, Number(s.min))),
    }))
    .filter((s) => s.label && Number.isFinite(s.min))
    .slice(0, 20)
    .sort((a, b) => b.min - a.min);
  return steps.length ? steps : null;
}

/** Alle Knoten eines ProseMirror-Dokuments der gesuchten Typen (in Reihenfolge). */
export function collectNodes(content: any, types: Set<string>): { type: string; attrs?: any }[] {
  const out: { type: string; attrs?: any }[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (typeof node.type === 'string' && types.has(node.type)) out.push(node);
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };
  walk(content);
  return out;
}

@Injectable()
export class GradesService {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: GradeSourceRegistry,
    private readonly pageAccessService: PageAccessService,
  ) {}

  private canSeeAll(user: User) {
    return hasPermission(user, 'grades');
  }

  /** Bereiche, für die man eine Notenübersicht sehen kann. */
  async spaces(user: User) {
    const all = this.canSeeAll(user);
    let q = this.db
      .selectFrom('spaces')
      .select(['spaces.id', 'spaces.name', 'spaces.slug', 'spaces.logo', 'spaces.isPersonal'])
      .where('spaces.workspaceId', '=', user.workspaceId)
      .where('spaces.deletedAt', 'is', null);
    if (!all) {
      q = q.where((eb) =>
        eb.or([
          eb(
            'spaces.id',
            'in',
            eb
              .selectFrom('spaceMembers')
              .select('spaceMembers.spaceId')
              .where('spaceMembers.userId', '=', user.id)
              .where('spaceMembers.role', 'in', WRITE_ROLES),
          ),
          eb(
            'spaces.id',
            'in',
            eb
              .selectFrom('spaceMembers')
              .innerJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
              .select('spaceMembers.spaceId')
              .where('groupUsers.userId', '=', user.id)
              .where('spaceMembers.role', 'in', WRITE_ROLES),
          ),
        ]),
      );
    }
    const items = await q.orderBy('spaces.name').execute();
    return { canSeeAll: all, items };
  }

  private async loadSpace(spaceId: string, user: User) {
    const space = await this.db
      .selectFrom('spaces')
      .select(['id', 'name', 'slug', 'logo', 'settings', 'workspaceId'])
      .where('id', '=', spaceId)
      .where('workspaceId', '=', user.workspaceId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    if (!space) throw new NotFoundException('Space not found');
    return space;
  }

  private async canEditPage(page: Pick<Page, 'id' | 'spaceId'>, user: User) {
    try {
      await this.pageAccessService.validateCanEdit(page as Page, user);
      return true;
    } catch {
      return false;
    }
  }

  private scaleOf(settings: unknown): GradeScaleStep[] {
    const s = (settings as any)?.lt4Grades?.scale;
    return sanitizeScale(s) ?? DEFAULT_GRADE_SCALE;
  }

  async overview(spaceId: string, user: User) {
    const space = await this.loadSpace(spaceId, user);
    const seeAll = this.canSeeAll(user);

    // 1) Seiten mit Aufgabenblöcken finden (Vorfilter in SQL, dann genau prüfen)
    const byType = this.registry.byNodeType();
    const types = new Set(byType.keys());
    const typePattern = `"type": "(${[...types].map((t) => t.replace(/[^a-zA-Z0-9_-]/g, '')).join('|')})"`;

    const allPages = await this.db
      .selectFrom('pages')
      .select(['id', 'title', 'icon', 'slugId', 'parentPageId', 'position'])
      .where('spaceId', '=', space.id)
      .where('deletedAt', 'is', null)
      .execute();

    const contentPages = types.size
      ? await this.db
          .selectFrom('pages')
          .select(['id', 'spaceId', 'content'])
          .where('spaceId', '=', space.id)
          .where('deletedAt', 'is', null)
          .where(sql<boolean>`content::text ~ ${typePattern}`)
          .execute()
      : [];

    const blocks: GradeBlock[] = [];
    let hiddenPages = 0;
    for (const p of contentPages) {
      const found: GradeBlock[] = [];
      for (const node of collectNodes(p.content, types)) {
        const block = byType.get(node.type)?.blockFromNode(node, p.id);
        if (block) found.push(block);
      }
      if (!found.length) continue;
      if (!seeAll && !(await this.canEditPage(p, user))) {
        hiddenPages += 1;
        continue;
      }
      // doppelte Block-IDs (kopierte Blöcke) nur einmal zählen
      const seen = new Set<string>();
      for (const b of found) {
        if (seen.has(b.blockId)) continue;
        seen.add(b.blockId);
        blocks.push(b);
      }
    }
    if (!seeAll && !blocks.length) {
      // Darf man im Bereich überhaupt etwas bearbeiten?
      const roles = await this.spaceRolesOf(user.id, space.id);
      if (!roles.some((r) => WRITE_ROLES.includes(r))) throw new ForbiddenException();
    }

    // 2) Ergebnisse je Quelle
    const results: GradeResult[] = [];
    for (const source of this.registry.all()) {
      const own = blocks.filter((b) => b.source === source.id);
      if (!own.length) continue;
      results.push(...(await source.results({ workspaceId: space.workspaceId, blocks: own })));
    }

    // 3) Personen und Gruppen
    const resultUserIds = new Set<string>();
    const resultGroupIds = new Set<string>();
    for (const r of results) {
      if (r.scopeKey.startsWith('u:')) resultUserIds.add(r.scopeKey.slice(2));
      else if (r.scopeKey.startsWith('g:')) resultGroupIds.add(r.scopeKey.slice(2));
    }
    for (const b of blocks) if (b.mode === 'group') b.groupIds.forEach((g) => resultGroupIds.add(g));

    const members = await this.spaceMembers(space.id);
    const memberRole = new Map(members.users.map((m) => [m.id, m.role]));
    const userIds = [...new Set([...members.users.map((m) => m.id), ...resultUserIds])].slice(
      0,
      MAX_PEOPLE,
    );
    const users = userIds.length
      ? await this.db
          .selectFrom('users')
          .select(['id', 'name', 'avatarUrl', 'deactivatedAt', 'deletedAt'])
          .where('workspaceId', '=', space.workspaceId)
          .where('id', 'in', userIds)
          .execute()
      : [];

    const groupIds = [...new Set([...members.groupIds, ...resultGroupIds])];
    const groups = groupIds.length
      ? await this.db
          .selectFrom('groups')
          .select(['id', 'name', 'isDefault'])
          .where('workspaceId', '=', space.workspaceId)
          .where('id', 'in', groupIds)
          .where('isDefault', '=', false)
          .orderBy('name')
          .execute()
      : [];
    const memberships = groups.length
      ? await this.db
          .selectFrom('groupUsers')
          .select(['groupId', 'userId'])
          .where(
            'groupId',
            'in',
            groups.map((g) => g.id),
          )
          .execute()
      : [];
    const groupsOfUser = new Map<string, string[]>();
    const membersOfGroup = new Map<string, string[]>();
    for (const m of memberships) {
      if (!groupsOfUser.has(m.userId)) groupsOfUser.set(m.userId, []);
      groupsOfUser.get(m.userId).push(m.groupId);
      if (!membersOfGroup.has(m.groupId)) membersOfGroup.set(m.groupId, []);
      membersOfGroup.get(m.groupId).push(m.userId);
    }

    const pagesById = new Map(allPages.map((p) => [p.id, p]));
    const ancestorsOf = (id: string) => {
      const out: string[] = [];
      let cur = pagesById.get(id)?.parentPageId;
      while (cur && !out.includes(cur) && out.length < 100) {
        out.push(cur);
        cur = pagesById.get(cur)?.parentPageId;
      }
      return out;
    };
    const blockPageIds = new Set(blocks.map((b) => b.pageId));
    const relevantPageIds = new Set<string>();
    for (const id of blockPageIds) {
      relevantPageIds.add(id);
      ancestorsOf(id).forEach((a) => relevantPageIds.add(a));
    }

    return {
      space: { id: space.id, name: space.name, slug: space.slug, logo: space.logo },
      canSeeAll: seeAll,
      hiddenPages,
      scale: this.scaleOf(space.settings),
      scaleIsDefault: !sanitizeScale((space.settings as any)?.lt4Grades?.scale),
      pages: allPages
        .filter((p) => relevantPageIds.has(p.id))
        .map((p) => ({
          id: p.id,
          title: p.title,
          icon: p.icon,
          slugId: p.slugId,
          parentPageId: p.parentPageId,
          position: p.position,
          ancestorIds: ancestorsOf(p.id),
          hasBlocks: blockPageIds.has(p.id),
        })),
      blocks: blocks.map((b) => ({
        key: `${b.pageId}:${b.blockId}`,
        source: b.source,
        type: b.type,
        blockId: b.blockId,
        pageId: b.pageId,
        title: b.title,
        mode: b.mode,
        groupIds: b.groupIds,
        maxPoints: b.maxPoints,
      })),
      people: users
        .filter((u) => !u.deletedAt)
        .map((u) => ({
          id: u.id,
          name: u.name,
          avatarUrl: u.avatarUrl,
          deactivated: !!u.deactivatedAt,
          spaceRole: memberRole.get(u.id) ?? null,
          groupIds: groupsOfUser.get(u.id) ?? [],
        }))
        .sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'de')),
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        memberIds: membersOfGroup.get(g.id) ?? [],
        isSpaceMember: members.groupIds.includes(g.id),
      })),
      results: results.map((r) => ({
        blockKey: `${r.pageId}:${r.blockId}`,
        scopeKey: r.scopeKey,
        points: r.points,
        maxPoints: r.maxPoints ?? null,
        updatedAt: r.updatedAt ?? null,
      })),
    };
  }

  private async spaceRolesOf(userId: string, spaceId: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom('spaceMembers')
      .leftJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
      .select('spaceMembers.role')
      .where('spaceMembers.spaceId', '=', spaceId)
      .where((eb) =>
        eb.or([eb('spaceMembers.userId', '=', userId), eb('groupUsers.userId', '=', userId)]),
      )
      .execute();
    return rows.map((r) => r.role);
  }

  /** Mitglieder eines Bereichs (direkt und über Gruppen) mit ihrer höchsten Rolle. */
  private async spaceMembers(spaceId: string) {
    const rows = await this.db
      .selectFrom('spaceMembers')
      .leftJoin('groupUsers', 'groupUsers.groupId', 'spaceMembers.groupId')
      .select([
        'spaceMembers.userId as directUserId',
        'spaceMembers.groupId',
        'groupUsers.userId as groupUserId',
        'spaceMembers.role',
      ])
      .where('spaceMembers.spaceId', '=', spaceId)
      .execute();
    const rank = (r: string) => (r === 'admin' ? 3 : r === 'writer' ? 2 : 1);
    const users = new Map<string, string>();
    const groupIds = new Set<string>();
    for (const r of rows) {
      if (r.groupId) groupIds.add(r.groupId);
      const id = r.directUserId ?? r.groupUserId;
      if (!id) continue;
      const prev = users.get(id);
      if (!prev || rank(r.role) > rank(prev)) users.set(id, r.role);
    }
    return {
      users: [...users.entries()].map(([id, role]) => ({ id, role })),
      groupIds: [...groupIds],
    };
  }

  /** Notenschlüssel eines Bereichs speichern (null = Standard). */
  async saveScale(spaceId: string, scale: unknown, user: User) {
    const space = await this.loadSpace(spaceId, user);
    if (!this.canSeeAll(user)) {
      const roles = await this.spaceRolesOf(user.id, space.id);
      if (!roles.some((r) => WRITE_ROLES.includes(r))) throw new ForbiddenException();
    }
    let value: GradeScaleStep[] | null = null;
    if (scale !== null && scale !== undefined) {
      value = sanitizeScale(scale);
      if (!value) throw new BadRequestException('Invalid grade scale');
    }
    const json = JSON.stringify({ scale: value });
    await sql`
      UPDATE spaces
      SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object('lt4Grades', ${json}::text::jsonb)
      WHERE id = ${space.id}
    `.execute(this.db);
    return { scale: value ?? DEFAULT_GRADE_SCALE, scaleIsDefault: !value };
  }
}
