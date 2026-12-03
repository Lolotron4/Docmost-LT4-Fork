// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lückentext: Antworten pro Block und "Besitzer" (scope_key):
//   u:<userId>  pro Person, g:<groupId>  pro Gruppe, all  gemeinsam für alle.
// Die Aufgabe selbst (Text, Lösungen) steht im Seiteninhalt.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_cloze_answers')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('cloze_id', 'varchar', (col) => col.notNull())
    .addColumn('scope_key', 'varchar', (col) => col.notNull())
    // Person (bei u:) bzw. wer zuletzt geändert hat (bei Gruppe/alle)
    .addColumn('user_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('group_id', 'uuid', (col) => col.references('groups.id').onDelete('cascade'))
    .addColumn('answers', 'jsonb', (col) => col.notNull().defaultTo(sql`'[]'::jsonb`))
    .addColumn('check_count', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('last_checked_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_cloze_answers_page_cloze_scope', ['page_id', 'cloze_id', 'scope_key'])
    .execute();

  await db.schema
    .createIndex('idx_lt4_cloze_answers_page')
    .on('lt4_cloze_answers')
    .column('page_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_cloze_answers').ifExists().execute();
}
