import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  BureaucraticStep,
  BureaucraticStepInput,
  BureaucraticStepStatus,
  DeleteBureaucraticStepInput,
  UpdateBureaucraticStepInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import { asRecord, isDateString, isPositiveId, requireId } from '../../utils/validation'

export function registerBureaucraticStepHandlers(database: Database.Database): void {
  ipcMain.handle('bureaucracy:list', (_event, projectId: unknown): BureaucraticStep[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], BureaucraticStep>(
        `SELECT id, project_id, title, description, status, due_date, created_at, updated_at
         FROM bureaucratic_steps
         WHERE project_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('bureaucracy:create', (_event, value: unknown): BureaucraticStep => {
    if (!isBureaucraticStepInput(value)) {
      throw new Error('Os dados da etapa burocrática são inválidos.')
    }

    const input = validateBureaucraticStepInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, BureaucraticStepStatus, string | null]>(
        `INSERT INTO bureaucratic_steps
           (project_id, title, description, status, due_date)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(input.project_id, input.title, input.description, input.status, input.due_date)

    const stepId = Number(result.lastInsertRowid)
    if (!Number.isSafeInteger(stepId)) {
      throw new Error('Não foi possível identificar a etapa burocrática criada.')
    }

    return getBureaucraticStep(database, input.project_id, stepId)
  })

  ipcMain.handle('bureaucracy:update', (_event, value: unknown): BureaucraticStep => {
    if (!isUpdateBureaucraticStepInput(value)) {
      throw new Error('Os dados da etapa burocrática são inválidos.')
    }

    const input = validateBureaucraticStepInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[string, string, BureaucraticStepStatus, string | null, number, number]>(
        `UPDATE bureaucratic_steps
         SET title = ?, description = ?, status = ?, due_date = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(input.title, input.description, input.status, input.due_date, value.id, input.project_id)

    if (result.changes === 0) {
      throw new Error('A etapa burocrática não foi encontrada neste projeto.')
    }

    return getBureaucraticStep(database, input.project_id, value.id)
  })

  ipcMain.handle('bureaucracy:delete', (_event, value: unknown): void => {
    if (!isDeleteBureaucraticStepInput(value)) {
      throw new Error('Os dados para excluir a etapa burocrática são inválidos.')
    }

    assertProjectExists(database, value.project_id)
    const result = database
      .prepare<[number, number]>('DELETE FROM bureaucratic_steps WHERE id = ? AND project_id = ?')
      .run(value.id, value.project_id)

    if (result.changes === 0) {
      throw new Error('A etapa burocrática não foi encontrada neste projeto.')
    }
  })
}

function isBureaucraticStepInput(value: unknown): value is BureaucraticStepInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.project_id) &&
    typeof input.title === 'string' &&
    typeof input.description === 'string' &&
    isBureaucraticStepStatus(input.status) &&
    (input.due_date === null || isDateString(input.due_date))
  )
}

function isUpdateBureaucraticStepInput(value: unknown): value is UpdateBureaucraticStepInput {
  const input = asRecord(value)
  return input !== null && isPositiveId(input.id) && isBureaucraticStepInput(value)
}

function isDeleteBureaucraticStepInput(value: unknown): value is DeleteBureaucraticStepInput {
  const input = asRecord(value)
  return input !== null && isPositiveId(input.id) && isPositiveId(input.project_id)
}

function validateBureaucraticStepInput(input: BureaucraticStepInput): BureaucraticStepInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o título da etapa burocrática.')
  return validatedInput
}

function isBureaucraticStepStatus(value: unknown): value is BureaucraticStepStatus {
  return value === 'pending' || value === 'in_progress' || value === 'completed'
}

function getBureaucraticStep(
  database: Database.Database,
  projectId: number,
  stepId: number
): BureaucraticStep {
  const step = database
    .prepare<[number, number], BureaucraticStep>(
      `SELECT id, project_id, title, description, status, due_date, created_at, updated_at
       FROM bureaucratic_steps
       WHERE project_id = ? AND id = ?`
    )
    .get(projectId, stepId)
  if (!step) throw new Error('Não foi possível recuperar a etapa burocrática.')
  return step
}
