import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  DailyActivity,
  DailyActivityInput,
  UpdateDailyActivityInput
} from '../../../shared/project-workspace'
import { assertCollaboratorAssigned, assertProjectExists } from '../../db/assertions'
import {
  asRecord,
  isDateString,
  isPositiveId,
  requireId,
  roundCurrency
} from '../../utils/validation'

export function registerDailyActivityHandlers(database: Database.Database): void {
  ipcMain.handle('daily-activities:list', (_event, projectId: unknown): DailyActivity[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return listDailyActivities(database, validatedProjectId)
  })

  ipcMain.handle('daily-activities:create', (_event, value: unknown): DailyActivity => {
    if (!isDailyActivityInput(value)) {
      throw new Error('Os dados do registro diário são inválidos.')
    }

    const input = validateDailyActivityInput(value)
    assertProjectExists(database, input.project_id)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const hourlyRateSnapshot = getHourlyRateSnapshot(database, input.collaborator_id)
    const totalPayment = calculateTotalPayment(input.hours_worked, hourlyRateSnapshot)
    const result = database
      .prepare<[number, number | null, string, string, number, number, number]>(
        `INSERT INTO daily_activities (
           project_id, collaborator_id, activity_date, description,
           hours_worked, hourly_rate_snapshot, total_payment
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.collaborator_id,
        input.activity_date,
        input.description,
        input.hours_worked,
        hourlyRateSnapshot,
        totalPayment
      )

    return getDailyActivity(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('daily-activities:update', (_event, value: unknown): DailyActivity => {
    if (!isUpdateDailyActivityInput(value)) {
      throw new Error('Os dados do registro diário são inválidos.')
    }

    const input = validateDailyActivityInput(value)
    const existing = database
      .prepare<[number, number], { collaborator_id: number | null; hourly_rate_snapshot: number }>(
        `SELECT collaborator_id, hourly_rate_snapshot FROM daily_activities
         WHERE id = ? AND project_id = ?`
      )
      .get(value.id, input.project_id)

    if (!existing) throw new Error('O registro diário não foi encontrado.')

    const collaboratorChanged = input.collaborator_id !== existing.collaborator_id
    if (collaboratorChanged) {
      assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    }
    const hourlyRateSnapshot = collaboratorChanged
      ? getHourlyRateSnapshot(database, input.collaborator_id)
      : existing.hourly_rate_snapshot
    const totalPayment = calculateTotalPayment(input.hours_worked, hourlyRateSnapshot)

    database
      .prepare<[number | null, string, string, number, number, number, number, number], never>(
        `UPDATE daily_activities
         SET collaborator_id = ?, activity_date = ?, description = ?,
             hours_worked = ?, hourly_rate_snapshot = ?, total_payment = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.collaborator_id,
        input.activity_date,
        input.description,
        input.hours_worked,
        hourlyRateSnapshot,
        totalPayment,
        value.id,
        input.project_id
      )

    return getDailyActivity(database, input.project_id, value.id)
  })
}

function isDailyActivityInput(value: unknown): value is DailyActivityInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    (record.collaborator_id === null || isPositiveId(record.collaborator_id)) &&
    isDateString(record.activity_date) &&
    typeof record.description === 'string' &&
    typeof record.hours_worked === 'number' &&
    Number.isFinite(record.hours_worked) &&
    record.hours_worked >= 0
  )
}

function isUpdateDailyActivityInput(value: unknown): value is UpdateDailyActivityInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isDailyActivityInput(value)
}

function validateDailyActivityInput(input: DailyActivityInput): DailyActivityInput {
  const validatedInput = { ...input, description: input.description.trim() }
  if (!validatedInput.description) throw new Error('Descreva o que foi feito nesta data.')
  return validatedInput
}

function getHourlyRateSnapshot(database: Database.Database, collaboratorId: number | null): number {
  if (collaboratorId === null) return 0

  const collaborator = database
    .prepare<[number], { default_hourly_rate: number }>(
      'SELECT default_hourly_rate FROM collaborators WHERE id = ?'
    )
    .get(collaboratorId)

  if (!collaborator) throw new Error('O colaborador do registro não foi encontrado.')
  if (!Number.isFinite(collaborator.default_hourly_rate) || collaborator.default_hourly_rate < 0) {
    throw new Error('O valor por hora do colaborador é inválido.')
  }

  return collaborator.default_hourly_rate
}

function calculateTotalPayment(hoursWorked: number, hourlyRateSnapshot: number): number {
  const totalPayment = roundCurrency(hoursWorked * hourlyRateSnapshot)
  if (!Number.isFinite(totalPayment)) {
    throw new Error('O pagamento calculado excede o valor permitido.')
  }
  return totalPayment
}

function listDailyActivities(database: Database.Database, projectId: number): DailyActivity[] {
  return database
    .prepare<[number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.description, a.hours_worked, a.hourly_rate_snapshot,
              a.total_payment, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ?
       ORDER BY a.activity_date DESC, a.id DESC`
    )
    .all(projectId)
}

function getDailyActivity(
  database: Database.Database,
  projectId: number,
  activityId: number
): DailyActivity {
  const activity = database
    .prepare<[number, number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.description, a.hours_worked, a.hourly_rate_snapshot,
              a.total_payment, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ? AND a.id = ?`
    )
    .get(projectId, activityId)
  if (!activity) throw new Error('Não foi possível recuperar o registro diário.')
  return activity
}
