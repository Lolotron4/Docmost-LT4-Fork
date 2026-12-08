// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Geteilte Seiten:
//  - Darstellung pro Freigabe (Breitmodus als Standard, Seiteninfos zeigen)
//  - Gastzugriff für Seiten mit eigenen Rechten (lt4_page_guest_access)
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable('lt4_share_settings')
    .addColumn('full_width', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('show_page_info', 'boolean', (col) =>
      col.notNull().defaultTo(false),
    )
    .execute();

  await db.schema
    .createTable('lt4_page_guest_access')
    .addColumn('page_id', 'uuid', (col) =>
      col.primaryKey().references('pages.id').onDelete('cascade'),
    )
    .addColumn('workspace_id', 'uuid', (col) =>
      col.references('workspaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.references('spaces.id').onDelete('cascade').notNull(),
    )
    .addColumn('creator_id', 'uuid', (col) =>
      col.references('users.id').onDelete('set null'),
    )
    .addColumn('created_at', 'timestamptz', (col) =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_page_guest_access').execute();
  await db.schema
    .alterTable('lt4_share_settings')
    .dropColumn('full_width')
    .dropColumn('show_page_info')
    .execute();
}
