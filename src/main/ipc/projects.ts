import { app, ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  CreateProjectInput,
  Project,
  ProjectStatus,
  UpdateProjectInput
} from '../../shared/project'
import { asRecord, isPositiveId, requireId } from '../utils/validation'

export function registerProjectsHandlers(database: Database.Database): void {
  ipcMain.handle('projects:list', (): Project[] =>
    database
      .prepare<[], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         ORDER BY created_at DESC, id DESC
         LIMIT 1000`
      )
      .all()
  )

  ipcMain.handle('projects:create', (_event, input: unknown): Project => {
    if (!isCreateProjectInput(input)) {
      throw new Error('Os dados do projeto são inválidos.')
    }

    const name = input.name.trim()
    if (name.length === 0) {
      throw new Error('Informe o nome do projeto.')
    }
    if (name.length > 200) {
      throw new Error('O nome do projeto excede o limite de 200 caracteres.')
    }
    if (input.description.trim().length > 2000) {
      throw new Error('A descrição do projeto excede o limite de 2000 caracteres.')
    }

    const result = database
      .prepare<[string, string, ProjectStatus]>(
        `INSERT INTO projects (name, description, status)
         VALUES (?, ?, ?)`
      )
      .run(name, input.description.trim(), input.status)
    const projectId = Number(result.lastInsertRowid)

    if (!Number.isSafeInteger(projectId)) {
      throw new Error('Não foi possível identificar o projeto criado.')
    }

    const project = database
      .prepare<[number], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         WHERE id = ?`
      )
      .get(projectId)

    if (!project) {
      throw new Error('O projeto foi criado, mas não foi possível recuperá-lo.')
    }

    return project
  })

  ipcMain.handle('projects:update', (_event, input: unknown): Project => {
    if (!isUpdateProjectInput(input)) {
      throw new Error('Os dados do projeto são inválidos.')
    }

    const name = input.name.trim()
    if (name.length === 0) {
      throw new Error('Informe o nome do projeto.')
    }
    if (name.length > 200) {
      throw new Error('O nome do projeto excede o limite de 200 caracteres.')
    }
    if (input.description.trim().length > 2000) {
      throw new Error('A descrição do projeto excede o limite de 2000 caracteres.')
    }

    const result = database
      .prepare<[string, string, ProjectStatus, number]>(
        `UPDATE projects
         SET name = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(name, input.description.trim(), input.status, input.id)

    if (result.changes === 0) {
      throw new Error('O projeto não foi encontrado.')
    }

    const project = database
      .prepare<[number], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         WHERE id = ?`
      )
      .get(input.id)

    if (!project) {
      throw new Error('Não foi possível recuperar o projeto atualizado.')
    }

    return project
  })

  ipcMain.handle('projects:delete', async (_event, value: unknown): Promise<void> => {
    const id = requireId(value, 'projeto')
    deleteProject(database, id)
    await deleteProjectAttachmentFolders(id, app.getPath('userData'))
  })
}

/** Removes stored attachment folders of a deleted project (best-effort). */
export async function deleteProjectAttachmentFolders(
  projectId: number,
  userDataPath: string
): Promise<void> {
  for (const folderName of ['project-documents', 'project-references']) {
    const folderPath = join(userDataPath, folderName, String(projectId))
    try {
      await rm(folderPath, {
        recursive: true,
        force: true
      })
    } catch (error) {
      console.error(`Não foi possível remover a pasta de anexos do projeto ${folderPath}:`, error)
    }
  }
}

export function deleteProject(database: Database.Database, id: number): void {
  const result = database.prepare<[number]>('DELETE FROM projects WHERE id = ?').run(id)
  if (result.changes === 0) {
    throw new Error('O projeto não foi encontrado.')
  }
}

function isCreateProjectInput(value: unknown): value is CreateProjectInput {
  const input = asRecord(value)
  if (!input) return false

  return (
    typeof input.name === 'string' &&
    typeof input.description === 'string' &&
    (input.status === 'Ativo' || input.status === 'Pausado' || input.status === 'Concluído')
  )
}

function isUpdateProjectInput(value: unknown): value is UpdateProjectInput {
  const input = asRecord(value)
  if (!input) return false

  return isPositiveId(input.id) && isCreateProjectInput(value)
}
