import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  ProjectCollaborator,
  ProjectCollaboratorInput
} from '../../../shared/project-workspace'
import { createCollaboratorRecord } from '../collaborators'
import { assertCollaboratorExists, assertProjectExists } from '../../db/assertions'
import { asRecord, isPositiveId, requireId } from '../../utils/validation'

interface CollaboratorRow {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: number
  assigned_at: string
}

export function registerProjectTeamHandlers(database: Database.Database): void {
  ipcMain.handle('project-collaborators:list', (_event, projectId: unknown) => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return listProjectCollaborators(database, validatedProjectId)
  })

  ipcMain.handle('project-collaborators:assign', (_event, value: unknown) => {
    if (!isProjectCollaboratorInput(value)) {
      throw new Error('Os dados do vínculo do colaborador são inválidos.')
    }

    assertProjectExists(database, value.project_id)
    assertCollaboratorExists(database, value.collaborator_id)
    database
      .prepare<[number, number]>(
        `INSERT OR IGNORE INTO project_collaborators (project_id, collaborator_id)
         VALUES (?, ?)`
      )
      .run(value.project_id, value.collaborator_id)

    return listProjectCollaborators(database, value.project_id)
  })

  ipcMain.handle('project-collaborators:create', (_event, value: unknown) => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados do colaborador são inválidos.')

    const projectId = requireId(input.project_id, 'projeto')
    return database.transaction(() => {
      assertProjectExists(database, projectId)
      const collaborator = createCollaboratorRecord(database, input)
      database
        .prepare<[number, number]>(
          `INSERT INTO project_collaborators (project_id, collaborator_id)
           VALUES (?, ?)`
        )
        .run(projectId, collaborator.id)

      return listProjectCollaborators(database, projectId)
    })()
  })

  ipcMain.handle('project-collaborators:remove', (_event, value: unknown): void => {
    if (!isProjectCollaboratorInput(value)) {
      throw new Error('Os dados do vínculo do colaborador são inválidos.')
    }

    const result = database
      .prepare<[number, number]>(
        `DELETE FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .run(value.project_id, value.collaborator_id)

    if (result.changes === 0) {
      throw new Error('O colaborador não está associado a este projeto.')
    }
  })
}

function isProjectCollaboratorInput(value: unknown): value is ProjectCollaboratorInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.project_id) && isPositiveId(record.collaborator_id)
}

function listProjectCollaborators(
  database: Database.Database,
  projectId: number
): ProjectCollaborator[] {
  return database
    .prepare<[number], CollaboratorRow>(
      `SELECT c.id, c.name, c.email, c.role, c.default_hourly_rate, c.is_active, pc.assigned_at
       FROM project_collaborators pc
       JOIN collaborators c ON c.id = pc.collaborator_id
       WHERE pc.project_id = ?
       ORDER BY c.name COLLATE NOCASE ASC, c.id ASC
       LIMIT 1000`
    )
    .all(projectId)
    .map((row) => ({ ...row, is_active: row.is_active === 1 }))
}
