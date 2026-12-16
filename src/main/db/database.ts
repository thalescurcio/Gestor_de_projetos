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
import performanceIndexesMigration from './migrations/015_performance_indexes.sql?raw'
import quotationStatusCheckMigration from './migrations/016_quotation_status_check.sql?raw'
import globalSearchExpansionMigration from './migrations/017_global_search_expansion.sql?raw'
import integrityChecksMigration from './migrations/018_integrity_checks.sql?raw'
import timesDescriptionSubscriptionMigration from './migrations/019_times_description_subscription.sql?raw'
import correctionRecordsMigration from './migrations/020_correction_records.sql?raw'
import referenceCategoryMigration from './migrations/021_reference_category.sql?raw'
import expenseDocumentationTypeMigration from './migrations/022_expense_documentation_type.sql?raw'
import dailyActivityTitleMigration from './migrations/023_daily_activity_title.sql?raw'
import { applyPendingMigrations } from './migrations-runner'

// Note: there is intentionally no 006 migration — that number was skipped
// during development and the numbering is preserved as-is.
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
  { name: '014_restore_projects_search_triggers.sql', sql: restoreProjectsSearchTriggersMigration },
  { name: '015_performance_indexes.sql', sql: performanceIndexesMigration },
  { name: '016_quotation_status_check.sql', sql: quotationStatusCheckMigration },
  { name: '017_global_search_expansion.sql', sql: globalSearchExpansionMigration },
  { name: '018_integrity_checks.sql', sql: integrityChecksMigration },
  { name: '019_times_description_subscription.sql', sql: timesDescriptionSubscriptionMigration },
  { name: '020_correction_records.sql', sql: correctionRecordsMigration },
  { name: '021_reference_category.sql', sql: referenceCategoryMigration },
  { name: '022_expense_documentation_type.sql', sql: expenseDocumentationTypeMigration },
  { name: '023_daily_activity_title.sql', sql: dailyActivityTitleMigration }
]

export function initializeDatabase(): Database.Database {
  const database = new Database(join(app.getPath('userData'), 'gestor.db'))

  try {
    database.pragma('journal_mode = WAL')
    database.pragma('busy_timeout = 5000')
    database.pragma('foreign_keys = ON')
    applyPendingMigrations(database, migrations)

    return database
  } catch (error) {
    database.close()
    throw error
  }
}
