import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  MeetingReport,
  MeetingReportInput,
  UpdateMeetingReportInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import {
  asRecord,
  isDateString,
  isPositiveId,
  isValidOptionalTimeRange,
  requireId
} from '../../utils/validation'

export function registerMeetingReportHandlers(database: Database.Database): void {
  ipcMain.handle('meeting-reports:list', (_event, projectId: unknown): MeetingReport[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], MeetingReport>(
        `SELECT id, project_id, meeting_date, start_time, end_time, title, report,
                created_at, updated_at
         FROM meeting_reports
         WHERE project_id = ?
         ORDER BY meeting_date DESC, id DESC
         LIMIT 2000`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('meeting-reports:create', (_event, value: unknown): MeetingReport => {
    if (!isMeetingReportInput(value)) {
      throw new Error('Os dados do relatório de reunião são inválidos.')
    }

    const input = validateMeetingReportInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string | null, string | null, string, string]>(
        `INSERT INTO meeting_reports (project_id, meeting_date, start_time, end_time, title, report)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.meeting_date,
        input.start_time,
        input.end_time,
        input.title,
        input.report
      )

    return getMeetingReport(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('meeting-reports:update', (_event, value: unknown): MeetingReport => {
    if (!isUpdateMeetingReportInput(value)) {
      throw new Error('Os dados do relatório de reunião são inválidos.')
    }

    const input = validateMeetingReportInput(value)
    const result = database
      .prepare<[string, string | null, string | null, string, string, number, number]>(
        `UPDATE meeting_reports
         SET meeting_date = ?, start_time = ?, end_time = ?, title = ?, report = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.meeting_date,
        input.start_time,
        input.end_time,
        input.title,
        input.report,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('O relatório de reunião não foi encontrado.')
    return getMeetingReport(database, input.project_id, value.id)
  })

  ipcMain.handle('meeting-reports:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados do relatório de reunião são inválidos.')
    const id = requireId(input.id, 'relatório de reunião')
    const projectId = requireId(input.project_id, 'projeto')
    deleteMeetingReport(database, id, projectId)
  })
}

export function deleteMeetingReport(
  database: Database.Database,
  id: number,
  projectId: number
): void {
  const result = database
    .prepare<[number, number]>('DELETE FROM meeting_reports WHERE id = ? AND project_id = ?')
    .run(id, projectId)
  if (result.changes === 0) {
    throw new Error('O relatório de reunião não foi encontrado neste projeto.')
  }
}

function isMeetingReportInput(value: unknown): value is MeetingReportInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.meeting_date) &&
    isValidOptionalTimeRange(record.start_time, record.end_time) &&
    typeof record.title === 'string' &&
    typeof record.report === 'string'
  )
}

function isUpdateMeetingReportInput(value: unknown): value is UpdateMeetingReportInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isMeetingReportInput(value)
}

function validateMeetingReportInput(input: MeetingReportInput): MeetingReportInput {
  const validatedInput = { ...input, title: input.title.trim(), report: input.report.trim() }
  if (!validatedInput.title) throw new Error('Informe um título para a reunião.')
  if (!validatedInput.report) throw new Error('Informe o conteúdo do relatório.')
  if (validatedInput.title.length > 200) {
    throw new Error('O título da reunião excede o limite de 200 caracteres.')
  }
  if (validatedInput.report.length > 10000) {
    throw new Error('O relatório excede o limite de 10000 caracteres.')
  }
  return validatedInput
}

function getMeetingReport(
  database: Database.Database,
  projectId: number,
  reportId: number
): MeetingReport {
  const report = database
    .prepare<[number, number], MeetingReport>(
      `SELECT id, project_id, meeting_date, start_time, end_time, title, report,
              created_at, updated_at
       FROM meeting_reports WHERE project_id = ? AND id = ?`
    )
    .get(projectId, reportId)
  if (!report) throw new Error('Não foi possível recuperar o relatório de reunião.')
  return report
}
