import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  DailyActivity,
  DailyActivityImportInput,
  DailyActivityImportResult,
  DailyActivityImportRow,
  DailyActivityInput,
  UpdateDailyActivityInput
} from '../../../shared/project-workspace'
import { assertCollaboratorAssigned, assertProjectExists } from '../../db/assertions'
import { calculateTotalPayment } from '../../utils/financial'
import {
  asRecord,
  isDateString,
  isPositiveId,
  isValidOptionalTimeRange,
  requireId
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
      .prepare<
        [
          number,
          number | null,
          string,
          string | null,
          string | null,
          string,
          string,
          number,
          number,
          number
        ]
      >(
        `INSERT INTO daily_activities (
           project_id, collaborator_id, activity_date, start_time, end_time, title, description,
           hours_worked, hourly_rate_snapshot, total_payment
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.collaborator_id,
        input.activity_date,
        input.start_time,
        input.end_time,
        input.title,
        input.description,
        input.hours_worked,
        hourlyRateSnapshot,
        totalPayment
      )

    return getDailyActivity(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('daily-activities:import', (_event, value: unknown): DailyActivityImportResult => {
    const input = validateDailyActivityImportInput(value)
    assertProjectExists(database, input.project_id)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)

    const hourlyRateSnapshot = getHourlyRateSnapshot(database, input.collaborator_id)
    const findDuplicate = database.prepare<
      [number, number, string, string, string, number],
      { id: number }
    >(
      `SELECT id FROM daily_activities
         WHERE project_id = ? AND collaborator_id = ? AND activity_date = ?
           AND title = ? AND description = ? AND hours_worked = ?
         LIMIT 1`
    )
    const insert = database.prepare<
      [number, number, string, string, string, number, number, number]
    >(
      `INSERT INTO daily_activities (
           project_id, collaborator_id, activity_date, title, description,
           hours_worked, hourly_rate_snapshot, total_payment
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )

    return database
      .transaction((activities: DailyActivityImportRow[]): DailyActivityImportResult => {
        const created: DailyActivity[] = []
        let skippedDuplicates = 0

        for (const activity of activities) {
          const title = activity.title.trim()
          const description = activity.description.trim()
          const duplicate = findDuplicate.get(
            input.project_id,
            input.collaborator_id,
            activity.activity_date,
            title,
            description,
            activity.hours_worked
          )
          if (duplicate) {
            skippedDuplicates += 1
            continue
          }

          const totalPayment = calculateTotalPayment(activity.hours_worked, hourlyRateSnapshot)
          const result = insert.run(
            input.project_id,
            input.collaborator_id,
            activity.activity_date,
            title,
            description,
            activity.hours_worked,
            hourlyRateSnapshot,
            totalPayment
          )
          created.push(getDailyActivity(database, input.project_id, Number(result.lastInsertRowid)))
        }

        return { created, skipped_duplicates: skippedDuplicates }
      })
      .immediate(input.activities)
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
      .prepare<
        [
          number | null,
          string,
          string | null,
          string | null,
          string,
          string,
          number,
          number,
          number,
          number,
          number
        ],
        never
      >(
        `UPDATE daily_activities
         SET collaborator_id = ?, activity_date = ?, start_time = ?, end_time = ?,
             title = ?, description = ?, hours_worked = ?, hourly_rate_snapshot = ?,
             total_payment = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.collaborator_id,
        input.activity_date,
        input.start_time,
        input.end_time,
        input.title,
        input.description,
        input.hours_worked,
        hourlyRateSnapshot,
        totalPayment,
        value.id,
        input.project_id
      )

    return getDailyActivity(database, input.project_id, value.id)
  })

  ipcMain.handle('daily-activities:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados do registro diário são inválidos.')
    const id = requireId(input.id, 'registro')
    const projectId = requireId(input.project_id, 'projeto')
    deleteDailyActivity(database, id, projectId)
  })
}

export function deleteDailyActivity(
  database: Database.Database,
  id: number,
  projectId: number
): void {
  const result = database
    .prepare<[number, number]>('DELETE FROM daily_activities WHERE id = ? AND project_id = ?')
    .run(id, projectId)
  if (result.changes === 0) {
    throw new Error('O registro diário não foi encontrado neste projeto.')
  }
}

function isDailyActivityInput(value: unknown): value is DailyActivityInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    (record.collaborator_id === null || isPositiveId(record.collaborator_id)) &&
    isDateString(record.activity_date) &&
    isValidOptionalTimeRange(record.start_time, record.end_time) &&
    typeof record.title === 'string' &&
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

function validateDailyActivityImportInput(value: unknown): DailyActivityImportInput {
  const record = asRecord(value)
  if (
    record === null ||
    !isPositiveId(record.project_id) ||
    !isPositiveId(record.collaborator_id) ||
    !Array.isArray(record.activities)
  ) {
    throw new Error('Os dados da importação de atividades são inválidos.')
  }

  const rawActivities: unknown[] = record.activities
  if (rawActivities.length === 0 || rawActivities.length > 500) {
    throw new Error('A importação deve conter entre 1 e 500 atividades.')
  }

  const activities = rawActivities.map((rawActivity, index) => {
    const activity = asRecord(rawActivity)
    const activityDate = activity?.activity_date
    const title = activity?.title
    const description = activity?.description
    const hoursWorked = activity?.hours_worked

    if (
      activity === null ||
      !isDateString(activityDate) ||
      typeof title !== 'string' ||
      typeof description !== 'string' ||
      typeof hoursWorked !== 'number' ||
      !Number.isFinite(hoursWorked) ||
      hoursWorked < 0
    ) {
      throw new Error(`Os dados da atividade na linha ${index + 2} são inválidos.`)
    }

    const normalizedTitle = title.trim()
    if (!normalizedTitle) {
      throw new Error(`Informe o título da atividade na linha ${index + 2}.`)
    }
    if (normalizedTitle.length > 200) {
      throw new Error(`O título da atividade na linha ${index + 2} excede 200 caracteres.`)
    }

    const normalizedDescription = description.trim()
    if (!normalizedDescription) {
      throw new Error(`Descreva a atividade na linha ${index + 2}.`)
    }

    return {
      activity_date: activityDate,
      title: normalizedTitle,
      description: normalizedDescription,
      hours_worked: hoursWorked
    }
  })

  return {
    project_id: record.project_id,
    collaborator_id: record.collaborator_id,
    activities
  }
}

function validateDailyActivityInput(input: DailyActivityInput): DailyActivityInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o título da atividade.')
  if (validatedInput.title.length > 200) {
    throw new Error('O título da atividade excede o limite de 200 caracteres.')
  }
  if (!validatedInput.description) throw new Error('Descreva o que foi feito nesta data.')
  if (validatedInput.description.length > 5000) {
    throw new Error('A descrição da atividade excede o limite de 5000 caracteres.')
  }
  if (validatedInput.hours_worked > 744) {
    throw new Error('As horas trabalhadas excedem o limite permitido.')
  }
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

function listDailyActivities(database: Database.Database, projectId: number): DailyActivity[] {
  return database
    .prepare<[number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.start_time, a.end_time, a.title, a.description, a.hours_worked,
              a.hourly_rate_snapshot,
              a.total_payment, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ?
       ORDER BY a.activity_date DESC, a.id DESC
       LIMIT 5000`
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
              a.activity_date, a.start_time, a.end_time, a.title, a.description, a.hours_worked,
              a.hourly_rate_snapshot,
              a.total_payment, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ? AND a.id = ?`
    )
    .get(projectId, activityId)
  if (!activity) throw new Error('Não foi possível recuperar o registro diário.')
  return activity
}
