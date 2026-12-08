// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Programmieraufgaben (Code-Block mit Tests): Code und Testergebnisse pro Block
// und "Besitzer" (scope_key): u:<userId> pro Person, g:<groupId> pro Gruppe.
// Die Aufgabe selbst (Tests, verschlüsselte versteckte Tests) steht im
// Seiteninhalt. Für Notenübersichten: bewertet = status 'graded' und points
// nicht NULL; max_points ist der Stand beim Bewerten.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_code_submissions')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('code_id', 'varchar', (col) => col.notNull())
    .addColumn('scope_key', 'varchar', (col) => col.notNull())
    // Person (bei u:) bzw. wer zuletzt geschrieben hat (bei Gruppe)
    .addColumn('user_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('group_id', 'uuid', (col) => col.references('groups.id').onDelete('cascade'))
    .addColumn('language', 'varchar', (col) => col.notNull().defaultTo('python'))
    .addColumn('code', 'text', (col) => col.notNull().defaultTo(''))
    // draft | submitted | returned | graded
    .addColumn('status', 'varchar', (col) => col.notNull().defaultTo('draft'))
    .addColumn('submitted_at', 'timestamptz')
    // Ergebnis der sichtbaren Tests im Browser der lernenden Person (vorläufig)
    .addColumn('self_results', 'jsonb')
    // Ergebnis aller Tests beim Prüfen durch die Lehrkraft
    .addColumn('results', 'jsonb')
    .addColumn('auto_points', 'double precision')
    .addColumn('checked_at', 'timestamptz')
    .addColumn('points', 'double precision')
    .addColumn('max_points', 'double precision')
    .addColumn('feedback', 'text')
    .addColumn('graded_by_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('graded_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_code_submissions_page_block_scope', [
      'page_id',
      'code_id',
      'scope_key',
    ])
    .execute();

  await db.schema
    .createIndex('idx_lt4_code_submissions_page')
    .on('lt4_code_submissions')
    .column('page_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_code_submissions').ifExists().execute();
}
