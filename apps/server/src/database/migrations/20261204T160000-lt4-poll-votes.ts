// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Umfragen: eine Stimme pro Person und Umfrage-Block. Die Umfrage selbst
// (Frage, Optionen, Einstellungen) steht im Seiteninhalt.
// "anonymous" merkt sich, ob die Stimme in einer anonymen Umfrage abgegeben
// wurde – dann wird der Name nie angezeigt, auch wenn die Umfrage später
// auf "nicht anonym" umgestellt wird.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_poll_votes')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('poll_id', 'varchar', (col) => col.notNull())
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('choices', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('anonymous', 'boolean', (col) => col.notNull().defaultTo(false))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_poll_votes_page_poll_user', ['page_id', 'poll_id', 'user_id'])
    .execute();

  await db.schema
    .createIndex('idx_lt4_poll_votes_page')
    .on('lt4_poll_votes')
    .column('page_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_poll_votes').ifExists().execute();
}
