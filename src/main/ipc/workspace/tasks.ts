import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  CollaboratorTaskStatus,
  UpdateCollaboratorTaskInput
} from '../../../shared/project-workspace'
import { assertCollaboratorAssigned, assertProjectExists } from '../../db/assertions'
import { asRecord, isDateString, isPositiveId, requireId } from '../../utils/validation'

export function registerCollaboratorTaskHandlers(database: Database.Database): void {
  ipcMain.handle('collaborator-tasks:list', (_event, projectId: unknown): CollaboratorTask[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], CollaboratorTask>(
        `SELECT id, project_id, collaborator_id, title, description, due_date, status,
                created_at, updated_at
         FROM collaborator_tasks
         WHERE project_id = ?
         ORDER BY due_date ASC, id ASC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('collaborator-tasks:create', (_event, value: unknown): CollaboratorTask => {
    if (!isCollaboratorTaskInput(value)) {
      throw new Error('Os dados da tarefa do colaborador são inválidos.')
    }

    const input = validateCollaboratorTaskInput(value)
    assertProjectExists(database, input.project_id)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[number, number, string, string, string, CollaboratorTaskStatus]>(
        `INSERT INTO collaborator_tasks
           (project_id, collaborator_id, title, description, due_date, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.collaborator_id,
        input.title,
        input.description,
        input.due_date,
        input.status
      )

    return getCollaboratorTask(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('collaborator-tasks:update', (_event, value: unknown): CollaboratorTask => {
    if (!isUpdateCollaboratorTaskInput(value)) {
      throw new Error('Os dados da tarefa do colaborador são inválidos.')
    }

    const input = validateCollaboratorTaskInput(value)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[string, string, string, CollaboratorTaskStatus, number, number, number]>(
        `UPDATE collaborator_tasks
         SET title = ?, description = ?, due_date = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ? AND collaborator_id = ?`
      )
      .run(
        input.title,
        input.description,
        input.due_date,
        input.status,
        value.id,
        input.project_id,
        input.collaborator_id
      )

    if (result.changes === 0) throw new Error('A tarefa não foi encontrada para este colaborador.')
    return getCollaboratorTask(database, input.project_id, value.id)
  })

  ipcMain.handle('collaborator-tasks:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados da tarefa do colaborador são inválidos.')
    const id = requireId(input.id, 'tarefa')
    const projectId = requireId(input.project_id, 'projeto')
    deleteCollaboratorTask(database, id, projectId)
  })
}

export function deleteCollaboratorTask(
  database: Database.Database,
  id: number,
  projectId: number
): void {
  const result = database
    .prepare<[number, number]>('DELETE FROM collaborator_tasks WHERE id = ? AND project_id = ?')
    .run(id, projectId)
  if (result.changes === 0) {
    throw new Error('A tarefa não foi encontrada neste projeto.')
  }
}

function isCollaboratorTaskInput(value: unknown): value is CollaboratorTaskInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isPositiveId(record.collaborator_id) &&
    typeof record.title === 'string' &&
    typeof record.description === 'string' &&
    isDateString(record.due_date) &&
    isCollaboratorTaskStatus(record.status)
  )
}

function isUpdateCollaboratorTaskInput(value: unknown): value is UpdateCollaboratorTaskInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isCollaboratorTaskInput(value)
}

function validateCollaboratorTaskInput(input: CollaboratorTaskInput): CollaboratorTaskInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o que o colaborador deve fazer.')
  if (validatedInput.title.length > 200) {
    throw new Error('O título da tarefa excede o limite de 200 caracteres.')
  }
  if (validatedInput.description.length > 2000) {
    throw new Error('Os detalhes da tarefa excedem o limite de 2000 caracteres.')
  }
  return validatedInput
}

function isCollaboratorTaskStatus(value: unknown): value is CollaboratorTaskStatus {
  return value === 'pending' || value === 'in_progress' || value === 'completed'
}

function getCollaboratorTask(
  database: Database.Database,
  projectId: number,
  taskId: number
): CollaboratorTask {
  const task = database
    .prepare<[number, number], CollaboratorTask>(
      `SELECT id, project_id, collaborator_id, title, description, due_date, status,
              created_at, updated_at
       FROM collaborator_tasks
       WHERE project_id = ? AND id = ?`
    )
    .get(projectId, taskId)
  if (!task) throw new Error('Não foi possível recuperar a tarefa do colaborador.')
  return task
}
