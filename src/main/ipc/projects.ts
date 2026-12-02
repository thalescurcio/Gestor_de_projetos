import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type { Project } from '../../shared/project'

export function registerProjectsHandlers(database: Database.Database): void {
  ipcMain.handle('projects:list', (): Project[] =>
    database
      .prepare<[], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         ORDER BY created_at DESC, id DESC`
      )
      .all()
  )
}
