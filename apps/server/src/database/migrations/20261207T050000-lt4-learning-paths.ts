// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
// Lernpfade: ein Pfad hängt an einer Startseite, ihre Unterseiten sind die
// Schritte. Bedingungen stehen in settings (jsonb). lt4_learning_path_progress
// merkt sich "Erledigt" (kind = 'done') und von der Lehrkraft freigeschaltete
// Schritte (kind = 'unlock') pro Person.
import { Kysely, sql } from 'kysely';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('lt4_learning_paths')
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
    .addColumn('enabled', 'boolean', (col) => col.notNull().defaultTo(true))
    .addColumn('settings', 'jsonb', (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn('created_by_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn('updated_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .execute();

  await db.schema
    .createIndex('idx_lt4_learning_paths_space')
    .on('lt4_learning_paths')
    .column('space_id')
    .execute();

  await db.schema
    .createTable('lt4_learning_path_progress')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_uuid_v7()`))
    .addColumn('path_id', 'uuid', (col) =>
      col.notNull().references('lt4_learning_paths.id').onDelete('cascade'),
    )
    .addColumn('page_id', 'uuid', (col) =>
      col.notNull().references('pages.id').onDelete('cascade'),
    )
    .addColumn('user_id', 'uuid', (col) =>
      col.notNull().references('users.id').onDelete('cascade'),
    )
    .addColumn('kind', 'varchar', (col) => col.notNull())
    .addColumn('created_by_id', 'uuid', (col) => col.references('users.id').onDelete('set null'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('lt4_learning_path_progress_unique', ['path_id', 'page_id', 'user_id', 'kind'])
    .execute();

  await db.schema
    .createIndex('idx_lt4_learning_path_progress_path')
    .on('lt4_learning_path_progress')
    .column('path_id')
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable('lt4_learning_path_progress').ifExists().execute();
  await db.schema.dropTable('lt4_learning_paths').ifExists().execute();
}
