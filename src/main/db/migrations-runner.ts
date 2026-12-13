import { createHash } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface MigrationDefinition {
  name: string
  sql: string
}

function migrationChecksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex')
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
 *
 * Applied migrations are recorded with a SHA-256 checksum of their SQL.
 * Databases created before checksums existed get theirs backfilled on the
 * first run with this runner; a later run whose file no longer matches the
 * recorded checksum refuses to start instead of silently ignoring the edit.
 */
export function applyPendingMigrations(
  database: Database.Database,
  migrations: MigrationDefinition[]
): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      checksum TEXT
    )
  `)

  const migrationColumns = database
    .prepare<[], { name: string }>('PRAGMA table_info(schema_migrations)')
    .all()
  if (!migrationColumns.some((column) => column.name === 'checksum')) {
    database.exec('ALTER TABLE schema_migrations ADD COLUMN checksum TEXT')
  }

  const findMigration = database.prepare<[string], { name: string; checksum: string | null }>(
    'SELECT name, checksum FROM schema_migrations WHERE name = ?'
  )
  const recordMigration = database.prepare<[string, string]>(
    'INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)'
  )
  const backfillChecksum = database.prepare<[string, string]>(
    'UPDATE schema_migrations SET checksum = ? WHERE name = ?'
  )
  const findForeignKeyViolations = database.prepare<[], { table: string }>(
    'PRAGMA foreign_key_check'
  )

  database.pragma('foreign_keys = OFF')
  try {
    for (const migration of migrations) {
      const checksum = migrationChecksum(migration.sql)
      const applied = findMigration.get(migration.name)

      if (applied) {
        if (applied.checksum === null) {
          backfillChecksum.run(checksum, migration.name)
        } else if (applied.checksum !== checksum) {
          throw new Error(
            `A migração ${migration.name} foi alterada depois de aplicada neste banco e não pode ser executada novamente. Restaure o arquivo original da migração.`
          )
        }
        continue
      }

      database.transaction(() => {
        database.exec(migration.sql)
        if (findForeignKeyViolations.all().length > 0) {
          throw new Error(
            `A migração ${migration.name} deixaria referências inválidas entre tabelas e foi desfeita.`
          )
        }
        recordMigration.run(migration.name, checksum)
      })()
    }
  } finally {
    database.pragma('foreign_keys = ON')
  }
}
