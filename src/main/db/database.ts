/// <reference types="vite/client" />

import { app } from 'electron'
import Database from 'better-sqlite3'
import { join } from 'node:path'
import initialMigration from './migrations/001_init.sql?raw'
import collaboratorsMigration from './migrations/002_collaborators.sql?raw'
import projectWorkspaceMigration from './migrations/003_project_workspace.sql?raw'
import collaboratorTasksMigration from './migrations/004_collaborator_tasks.sql?raw'
import quotationsMigration from './migrations/005_quotations.sql?raw'
import activityHoursMigration from './migrations/007_activity_hours.sql?raw'
import projectEventsMigration from './migrations/008_project_events.sql?raw'
import globalSearchMigration from './migrations/009_global_search.sql?raw'
import expenseDocumentsMigration from './migrations/010_expense_documents.sql?raw'
import renameBureaucraticMigration from './migrations/011_rename_bureaucratic.sql?raw'
import normalizeProjectStatusMigration from './migrations/012_normalize_project_status.sql?raw'
import projectReferencesMigration from './migrations/013_project_references.sql?raw'
import restoreProjectsSearchTriggersMigration from './migrations/014_restore_projects_search_triggers.sql?raw'

const migrations = [
  { name: '001_init.sql', sql: initialMigration },
  { name: '002_collaborators.sql', sql: collaboratorsMigration },
  { name: '003_project_workspace.sql', sql: projectWorkspaceMigration },
  { name: '004_collaborator_tasks.sql', sql: collaboratorTasksMigration },
  { name: '005_quotations.sql', sql: quotationsMigration },
  { name: '007_activity_hours.sql', sql: activityHoursMigration },
  { name: '008_project_events.sql', sql: projectEventsMigration },
  { name: '009_global_search.sql', sql: globalSearchMigration },
  { name: '010_expense_documents.sql', sql: expenseDocumentsMigration },
  { name: '011_rename_bureaucratic.sql', sql: renameBureaucraticMigration },
  { name: '012_normalize_project_status.sql', sql: normalizeProjectStatusMigration },
  { name: '013_project_references.sql', sql: projectReferencesMigration },
  { name: '014_restore_projects_search_triggers.sql', sql: restoreProjectsSearchTriggersMigration }
]

export function initializeDatabase(): Database.Database {
  const database = new Database(join(app.getPath('userData'), 'gestor.db'))

  try {
    database.pragma('journal_mode = WAL')
    database.pragma('busy_timeout = 5000')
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
