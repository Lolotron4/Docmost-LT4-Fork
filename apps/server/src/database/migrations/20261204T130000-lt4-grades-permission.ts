// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Notenübersicht: neues Rollenrecht "grades" (alle Bereiche sehen) für Rollen,
// die bisher schon alle Abgaben verwalten durften.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await sql`
    UPDATE lt4_roles
    SET permissions = permissions || '["grades"]'::jsonb
    WHERE jsonb_typeof(permissions) = 'array'
      AND permissions ? 'assignments'
      AND NOT permissions ? 'grades'
  `.execute(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await sql`
    UPDATE lt4_roles
    SET permissions = permissions - 'grades'
    WHERE jsonb_typeof(permissions) = 'array'
  `.execute(db);
}
