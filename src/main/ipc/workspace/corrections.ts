import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  CorrectionRecord,
  CorrectionRecordInput,
  CorrectionStage,
  UpdateCorrectionRecordInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import {
  asRecord,
  isDateString,
  isPositiveId,
  isTimeString,
  requireId
} from '../../utils/validation'

const correctionStages: CorrectionStage[] = ['identificada', 'em_correcao', 'validada', 'concluida']

export function registerCorrectionRecordHandlers(database: Database.Database): void {
  ipcMain.handle('correction-records:list', (_event, projectId: unknown): CorrectionRecord[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], CorrectionRecord>(
        `SELECT id, project_id, correction_date, correction_time, stage, title, description,
                created_at, updated_at
         FROM correction_records
         WHERE project_id = ?
         ORDER BY correction_date DESC, correction_time DESC, id DESC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('correction-records:create', (_event, value: unknown): CorrectionRecord => {
    if (!isCorrectionRecordInput(value)) {
      throw new Error('Os dados do registro de correção são inválidos.')
    }

    const input = validateCorrectionRecordInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string | null, string, string, string]>(
        `INSERT INTO correction_records
           (project_id, correction_date, correction_time, stage, title, description)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.correction_date,
        input.correction_time,
        input.stage,
        input.title,
        input.description
      )

    return getCorrectionRecord(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('correction-records:update', (_event, value: unknown): CorrectionRecord => {
    if (!isUpdateCorrectionRecordInput(value)) {
      throw new Error('Os dados do registro de correção são inválidos.')
    }

    const input = validateCorrectionRecordInput(value)
    const result = database
      .prepare<[string, string | null, string, string, string, number, number]>(
        `UPDATE correction_records
         SET correction_date = ?, correction_time = ?, stage = ?, title = ?, description = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.correction_date,
        input.correction_time,
        input.stage,
        input.title,
        input.description,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('O registro de correção não foi encontrado.')
    return getCorrectionRecord(database, input.project_id, value.id)
  })

  ipcMain.handle('correction-records:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados do registro de correção são inválidos.')
    const id = requireId(input.id, 'registro de correção')
    const projectId = requireId(input.project_id, 'projeto')
    deleteCorrectionRecord(database, id, projectId)
  })
}

export function deleteCorrectionRecord(
  database: Database.Database,
  id: number,
  projectId: number
): void {
  const result = database
    .prepare<[number, number]>('DELETE FROM correction_records WHERE id = ? AND project_id = ?')
    .run(id, projectId)
  if (result.changes === 0) {
    throw new Error('O registro de correção não foi encontrado neste projeto.')
  }
}

function isCorrectionStage(value: unknown): value is CorrectionStage {
  return typeof value === 'string' && correctionStages.includes(value as CorrectionStage)
}

function isCorrectionRecordInput(value: unknown): value is CorrectionRecordInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.correction_date) &&
    (record.correction_time === null || isTimeString(record.correction_time)) &&
    isCorrectionStage(record.stage) &&
    typeof record.title === 'string' &&
    typeof record.description === 'string'
  )
}

function isUpdateCorrectionRecordInput(value: unknown): value is UpdateCorrectionRecordInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isCorrectionRecordInput(value)
}

function validateCorrectionRecordInput(input: CorrectionRecordInput): CorrectionRecordInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe um título para a correção.')
  if (!validatedInput.description) throw new Error('Descreva a correção realizada.')
  if (validatedInput.title.length > 200) {
    throw new Error('O título da correção excede o limite de 200 caracteres.')
  }
  if (validatedInput.description.length > 10000) {
    throw new Error('A descrição da correção excede o limite de 10000 caracteres.')
  }
  return validatedInput
}

function getCorrectionRecord(
  database: Database.Database,
  projectId: number,
  recordId: number
): CorrectionRecord {
  const record = database
    .prepare<[number, number], CorrectionRecord>(
      `SELECT id, project_id, correction_date, correction_time, stage, title, description,
              created_at, updated_at
       FROM correction_records WHERE project_id = ? AND id = ?`
    )
    .get(projectId, recordId)
  if (!record) throw new Error('Não foi possível recuperar o registro de correção.')
  return record
}
