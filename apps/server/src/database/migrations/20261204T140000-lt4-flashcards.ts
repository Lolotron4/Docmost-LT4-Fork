// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernkarten: Lernstand pro Person und Kartenstapel (deck_id = Block in der
// Seite). progress = { "<KartenId>[~r]": { b: Fach, d: fällig ab, n, w, l } }.
// Die Karten selbst stehen im Seiteninhalt.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_flashcard_progress')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('deck_id', 'varchar', (col) => col.notNull())
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('progress', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('sessions', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('last_studied_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_flashcard_progress_page_deck_user', ['page_id', 'deck_id', 'user_id'])
    .execute();

  await db.schema
    .createIndex('idx_lt4_flashcard_progress_page')
    .on('lt4_flashcard_progress')
    .column('page_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_flashcard_progress').ifExists().execute();
}
