// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Prüfungsmodus: eine Prüfung hängt an einer Seite. Zeitfenster (starts_at,
// ends_at), vorzeitiges Beenden (ended_at) und Freigabe der Ergebnisse
// (released_at) stehen in lt4_exams, Einstellungen in settings (jsonb).
// lt4_exam_attempts merkt sich pro Person Beginn, Abgabe und Zusatzzeit.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_exams')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('workspace_id', 'uuid', (col) =>
      col.notNull().references('workspaces.id').onDelete('cascade'),
    )
    .addColumn('space_id', 'uuid', (col) =>
      col.notNull().references('spaces.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().unique().references('pages.id').onDelete('cascade'),
    )
    .addColumn('settings', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('starts_at', 'timestamptz')
    .addColumn('ends_at', 'timestamptz')
    .addColumn('ended_at', 'timestamptz')
    .addColumn('released_at', 'timestamptz')
    // Freitext-Entwürfe nach dem Ende einmal automatisch abgegeben
    .addColumn('finalized_at', 'timestamptz')
    .addColumn('created_by_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createIndex('idx_lt4_exams_space')
    .on('lt4_exams')
    .column('space_id')
    .execute();

  await db.schema
    .createTable('lt4_exam_attempts')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('exam_id', 'uuid', (col) =>
      col.notNull().references('lt4_exams.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('started_at', 'timestamptz')
    .addColumn('submitted_at', 'timestamptz')
    // manual | time | teacher
    .addColumn('submit_kind', 'varchar')
    .addColumn('extra_minutes', 'integer', (col) => col.notNull().defaultTo(0))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_exam_attempts_exam_user', ['exam_id', 'user_id'])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_exam_attempts').ifExists().execute();
  await db.schema.dropTable('lt4_exams').ifExists().execute();
}
