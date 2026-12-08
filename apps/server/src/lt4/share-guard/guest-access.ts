// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
//
// Gastzugriff für Seiten mit eigenen Rechten.
//
// Im Docmost-Kern sind eingeschränkte Seiten (Eintrag in page_access) über
// öffentliche Links nie erreichbar. LT4 ergänzt eine "Gast"-Freigabe pro Seite
// (lt4_page_guest_access): Wer die Rechte einer Seite verwalten darf, kann sie
// für Gäste geteilter Links freigeben.
//
// Regel für eine Seite X (Weg von X nach oben zur obersten Seite):
//   Die nächste eingeschränkte Seite auf dem Weg (X selbst oder ein Vorfahre)
//   muss selbst oder unterhalb von ihr eine Gast-Freigabe haben.
//   => Eine Gast-Freigabe auf Seite F deckt die Einschränkungen von F und allen
//      Vorfahren von F ab, aber nicht die eigener Unterseiten von F: Diese
//      brauchen eine eigene Gast-Freigabe.
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';

/** true, wenn Gäste geteilter Links die Seite NICHT sehen dürfen. */
export async function isBlockedForGuests(
  db: KyselyDB,
  pageId: string,
): Promise<boolean> {
  const { rows } = await sql<{
    restrictedDepth: number | null;
    guestDepth: number | null;
  }>`
    WITH RECURSIVE ancestors AS (
      SELECT id, parent_page_id, 0 AS depth FROM pages WHERE id = ${pageId}
      UNION ALL
      SELECT p.id, p.parent_page_id, a.depth + 1
      FROM pages p
      JOIN ancestors a ON a.parent_page_id = p.id
      WHERE a.depth < 100
    )
    SELECT
      (SELECT min(a.depth) FROM ancestors a
         JOIN page_access pa ON pa.page_id = a.id) AS "restrictedDepth",
      (SELECT min(a.depth) FROM ancestors a
         JOIN lt4_page_guest_access g ON g.page_id = a.id) AS "guestDepth"
  `.execute(db);
  return guestBlocked(rows[0]?.restrictedDepth, rows[0]?.guestDepth);
}

export function guestBlocked(
  restrictedDepth: number | null | undefined,
  guestDepth: number | null | undefined,
): boolean {
  if (restrictedDepth === null || restrictedDepth === undefined) return false;
  if (guestDepth === null || guestDepth === undefined) return true;
  return Number(guestDepth) > Number(restrictedDepth);
}

/** Hat die Seite selbst eine Gast-Freigabe? */
export async function hasGuestAccess(
  db: KyselyDB,
  pageId: string,
): Promise<boolean> {
  const row = await db
    .selectFrom('lt4PageGuestAccess')
    .select('pageId')
    .where('pageId', '=', pageId)
    .executeTakeFirst();
  return !!row;
}

export type GuestTreePage = {
  id: string;
  slugId: string;
  title: string | null;
  icon: string | null;
  position: string | null;
  parentPageId: string | null;
  spaceId: string;
  workspaceId: string;
  updatedAt: Date;
};

/**
 * Seite und alle Unterseiten, die Gäste sehen dürfen. Wie
 * PageRepo.getPageAndDescendantsExcludingRestricted, aber eingeschränkte
 * Seiten mit Gast-Freigabe bleiben sichtbar. Die Startseite selbst muss der
 * Aufrufer vorher mit isBlockedForGuests() geprüft haben.
 */
export async function getGuestVisibleDescendants(
  db: KyselyDB,
  rootPageId: string,
): Promise<GuestTreePage[]> {
  const { rows } = await sql<GuestTreePage>`
    WITH RECURSIVE tree AS (
      SELECT p.id, p.slug_id, p.title, p.icon, p.position, p.parent_page_id,
             p.space_id, p.workspace_id, p.updated_at, false AS blocked
      FROM pages p
      WHERE p.id = ${rootPageId} AND p.deleted_at IS NULL
      UNION ALL
      SELECT c.id, c.slug_id, c.title, c.icon, c.position, c.parent_page_id,
             c.space_id, c.workspace_id, c.updated_at,
             (pa.id IS NOT NULL AND g.page_id IS NULL) AS blocked
      FROM pages c
      JOIN tree t ON c.parent_page_id = t.id
      LEFT JOIN page_access pa ON pa.page_id = c.id
      LEFT JOIN lt4_page_guest_access g ON g.page_id = c.id
      WHERE c.deleted_at IS NULL
        AND c.space_id = t.space_id
        AND t.blocked = false
    )
    SELECT id, slug_id AS "slugId", title, icon, position,
           parent_page_id AS "parentPageId", space_id AS "spaceId",
           workspace_id AS "workspaceId", updated_at AS "updatedAt"
    FROM tree
    WHERE blocked = false
  `.execute(db);
  return rows;
}
