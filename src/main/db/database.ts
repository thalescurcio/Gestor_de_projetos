/// <reference types="vite/client" />

import { app } from 'electron'
import Database from 'better-sqlite3'
import { join } from 'node:path'
import initialMigration from './migrations/001_init.sql?raw'

const migrations = [{ name: '001_init.sql', sql: initialMigration }]

export function initializeDatabase(): Database.Database {
  const database = new Database(join(app.getPath('userData'), 'gestor.db'))

  try {
    database.pragma('foreign_keys = ON')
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

    for (const migration of migrations) {
      if (findMigration.get(migration.name)) continue

      database.transaction(() => {
        database.exec(migration.sql)
        recordMigration.run(migration.name)
      })()
    }

    return database
  } catch (error) {
    database.close()
    throw error
  }
}
