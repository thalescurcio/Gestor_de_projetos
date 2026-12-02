import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { createCollaboratorRecord } from './collaborators'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  CollaboratorTaskStatus,
  DailyActivity,
  DailyActivityInput,
  MeetingReport,
  MeetingReportInput,
  ProjectCollaborator,
  ProjectCollaboratorInput,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateDailyActivityInput,
  UpdateCollaboratorTaskInput,
  UpdateMeetingReportInput,
  UpdateProjectExpenseInput
} from '../../shared/project-workspace'

interface CollaboratorRow {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: number
  assigned_at: string
}

export function registerProjectWorkspaceHandlers(database: Database.Database): void {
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

  ipcMain.handle('meeting-reports:list', (_event, projectId: unknown): MeetingReport[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], MeetingReport>(
        `SELECT id, project_id, meeting_date, title, report, created_at, updated_at
         FROM meeting_reports
         WHERE project_id = ?
         ORDER BY meeting_date DESC, id DESC`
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
      .prepare<[number, string, string, string]>(
        `INSERT INTO meeting_reports (project_id, meeting_date, title, report)
         VALUES (?, ?, ?, ?)`
      )
      .run(input.project_id, input.meeting_date, input.title, input.report)

    return getMeetingReport(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('meeting-reports:update', (_event, value: unknown): MeetingReport => {
    if (!isUpdateMeetingReportInput(value)) {
      throw new Error('Os dados do relatório de reunião são inválidos.')
    }

    const input = validateMeetingReportInput(value)
    const result = database
      .prepare<[string, string, string, number, number]>(
        `UPDATE meeting_reports
         SET meeting_date = ?, title = ?, report = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(input.meeting_date, input.title, input.report, value.id, input.project_id)

    if (result.changes === 0) throw new Error('O relatório de reunião não foi encontrado.')
    return getMeetingReport(database, input.project_id, value.id)
  })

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
    const result = database
      .prepare<[number, number | null, string, string]>(
        `INSERT INTO daily_activities (project_id, collaborator_id, activity_date, description)
         VALUES (?, ?, ?, ?)`
      )
      .run(input.project_id, input.collaborator_id, input.activity_date, input.description)

    return getDailyActivity(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('daily-activities:update', (_event, value: unknown): DailyActivity => {
    if (!isUpdateDailyActivityInput(value)) {
      throw new Error('Os dados do registro diário são inválidos.')
    }

    const input = validateDailyActivityInput(value)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[number | null, string, string, number, number]>(
        `UPDATE daily_activities
         SET collaborator_id = ?, activity_date = ?, description = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.collaborator_id,
        input.activity_date,
        input.description,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('O registro diário não foi encontrado.')
    return getDailyActivity(database, input.project_id, value.id)
  })

  ipcMain.handle('project-expenses:list', (_event, projectId: unknown): ProjectExpense[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], ProjectExpense>(
        `SELECT id, project_id, expense_date, expense_type, description,
                justification, amount, third_party_name, created_at, updated_at
         FROM project_expenses
         WHERE project_id = ?
         ORDER BY expense_date DESC, id DESC`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('project-expenses:create', (_event, value: unknown): ProjectExpense => {
    if (!isProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, string, string, number, string | null]>(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount, third_party_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name
      )

    return getProjectExpense(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('project-expenses:update', (_event, value: unknown): ProjectExpense => {
    if (!isUpdateProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    const result = database
      .prepare<[string, string, string, string, number, string | null, number, number]>(
        `UPDATE project_expenses
         SET expense_date = ?, expense_type = ?, description = ?, justification = ?,
             amount = ?, third_party_name = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('A despesa não foi encontrada.')
    return getProjectExpense(database, input.project_id, value.id)
  })

  ipcMain.handle('collaborator-tasks:list', (_event, projectId: unknown): CollaboratorTask[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], CollaboratorTask>(
        `SELECT id, project_id, collaborator_id, title, description, due_date, status,
                created_at, updated_at
         FROM collaborator_tasks
         WHERE project_id = ?
         ORDER BY due_date ASC, id ASC`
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
}

function isProjectCollaboratorInput(value: unknown): value is ProjectCollaboratorInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.project_id) && isPositiveId(record.collaborator_id)
}

function isMeetingReportInput(value: unknown): value is MeetingReportInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.meeting_date) &&
    typeof record.title === 'string' &&
    typeof record.report === 'string'
  )
}

function isUpdateMeetingReportInput(value: unknown): value is UpdateMeetingReportInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isMeetingReportInput(value)
}

function isDailyActivityInput(value: unknown): value is DailyActivityInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    (record.collaborator_id === null || isPositiveId(record.collaborator_id)) &&
    isDateString(record.activity_date) &&
    typeof record.description === 'string'
  )
}

function isUpdateDailyActivityInput(value: unknown): value is UpdateDailyActivityInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isDailyActivityInput(value)
}

function isProjectExpenseInput(value: unknown): value is ProjectExpenseInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.expense_date) &&
    (record.expense_type === 'supply' || record.expense_type === 'third_party') &&
    typeof record.description === 'string' &&
    typeof record.justification === 'string' &&
    typeof record.amount === 'number' &&
    Number.isFinite(record.amount) &&
    record.amount >= 0 &&
    (record.third_party_name === null || typeof record.third_party_name === 'string')
  )
}

function isUpdateProjectExpenseInput(value: unknown): value is UpdateProjectExpenseInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isProjectExpenseInput(value)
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

function validateMeetingReportInput(input: MeetingReportInput): MeetingReportInput {
  const validatedInput = { ...input, title: input.title.trim(), report: input.report.trim() }
  if (!validatedInput.title) throw new Error('Informe um título para a reunião.')
  if (!validatedInput.report) throw new Error('Informe o conteúdo do relatório.')
  return validatedInput
}

function validateDailyActivityInput(input: DailyActivityInput): DailyActivityInput {
  const validatedInput = { ...input, description: input.description.trim() }
  if (!validatedInput.description) throw new Error('Descreva o que foi feito nesta data.')
  return validatedInput
}

function validateProjectExpenseInput(input: ProjectExpenseInput): ProjectExpenseInput {
  const validatedInput = {
    ...input,
    description: input.description.trim(),
    justification: input.justification.trim(),
    third_party_name: input.third_party_name?.trim() || null
  }
  if (!validatedInput.description) throw new Error('Informe a descrição da despesa.')
  if (!validatedInput.justification) throw new Error('Informe a justificativa da despesa.')
  if (validatedInput.expense_type === 'third_party' && !validatedInput.third_party_name) {
    throw new Error('Informe o nome do trabalhador ou fornecedor terceiro.')
  }
  return validatedInput
}

function validateCollaboratorTaskInput(input: CollaboratorTaskInput): CollaboratorTaskInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o que o colaborador deve fazer.')
  return validatedInput
}

function isCollaboratorTaskStatus(value: unknown): value is CollaboratorTaskStatus {
  return value === 'pending' || value === 'in_progress' || value === 'completed'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function requireId(value: unknown, entity: string): number {
  if (!isPositiveId(value)) throw new Error(`O identificador do ${entity} é inválido.`)
  return value
}

function assertProjectExists(database: Database.Database, projectId: number): void {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(projectId)
  if (!project) throw new Error('O projeto não foi encontrado.')
}

function assertCollaboratorExists(database: Database.Database, collaboratorId: number): void {
  const collaborator = database
    .prepare<[number], { id: number }>('SELECT id FROM collaborators WHERE id = ?')
    .get(collaboratorId)
  if (!collaborator) throw new Error('O colaborador não foi encontrado.')
}

function assertCollaboratorAssigned(
  database: Database.Database,
  projectId: number,
  collaboratorId: number | null
): void {
  if (collaboratorId === null) return

  const assignment = database
    .prepare<[number, number], { collaborator_id: number }>(
      `SELECT collaborator_id FROM project_collaborators
       WHERE project_id = ? AND collaborator_id = ?`
    )
    .get(projectId, collaboratorId)
  if (!assignment) {
    throw new Error('Associe o colaborador ao projeto antes de registrar atividades ou documentos.')
  }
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
       ORDER BY c.name COLLATE NOCASE ASC, c.id ASC`
    )
    .all(projectId)
    .map((row) => ({ ...row, is_active: row.is_active === 1 }))
}

function getMeetingReport(
  database: Database.Database,
  projectId: number,
  reportId: number
): MeetingReport {
  const report = database
    .prepare<[number, number], MeetingReport>(
      `SELECT id, project_id, meeting_date, title, report, created_at, updated_at
       FROM meeting_reports WHERE project_id = ? AND id = ?`
    )
    .get(projectId, reportId)
  if (!report) throw new Error('Não foi possível recuperar o relatório de reunião.')
  return report
}

function listDailyActivities(database: Database.Database, projectId: number): DailyActivity[] {
  return database
    .prepare<[number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.description, a.created_at, a.updated_at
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
              a.activity_date, a.description, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ? AND a.id = ?`
    )
    .get(projectId, activityId)
  if (!activity) throw new Error('Não foi possível recuperar o registro diário.')
  return activity
}

function getProjectExpense(
  database: Database.Database,
  projectId: number,
  expenseId: number
): ProjectExpense {
  const expense = database
    .prepare<[number, number], ProjectExpense>(
      `SELECT id, project_id, expense_date, expense_type, description,
              justification, amount, third_party_name, created_at, updated_at
       FROM project_expenses WHERE project_id = ? AND id = ?`
    )
    .get(projectId, expenseId)
  if (!expense) throw new Error('Não foi possível recuperar a despesa.')
  return expense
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
