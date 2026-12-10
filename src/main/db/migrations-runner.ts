import type Database from 'better-sqlite3'

export interface MigrationDefinition {
  name: string
  sql: string
}

/**
 * Applies pending migrations in order, each in its own transaction.
 *
 * Foreign keys are disabled before each transaction because SQLite cannot
 * toggle them inside one, and table rebuilds (e.g. migration 012 dropping
 * and recreating `projects`) would otherwise fire ON DELETE CASCADE and
 * wipe child rows. Referential integrity is verified inside the transaction
 * via foreign_key_check, so a migration that leaves dangling references
 * is rolled back instead of committed.
 */
export function applyPendingMigrations(
  database: Database.Database,
  migrations: MigrationDefinition[]
): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `)

  const findMigration = database.prepare<[string], { name: string }>(
    'SELECT name FROM schema_migrations WHERE name = ?'
  )
  const recordMigration = database.prepare<[string]>(
    'INSERT INTO schema_migrations (name) VALUES (?)'
  )
  const findForeignKeyViolations = database.prepare<[], { table: string }>(
    'PRAGMA foreign_key_check'
  )

  database.pragma('foreign_keys = OFF')
  try {
    for (const migration of migrations) {
      if (findMigration.get(migration.name)) continue

      database.transaction(() => {
        database.exec(migration.sql)
        if (findForeignKeyViolations.all().length > 0) {
          throw new Error(
            `A migração ${migration.name} deixaria referências inválidas entre tabelas e foi desfeita.`
          )
        }
        recordMigration.run(migration.name)
      })()
    }
  } finally {
    database.pragma('foreign_keys = ON')
  }
}
