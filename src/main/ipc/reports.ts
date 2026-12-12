import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  ProjectReportActivity,
  ProjectReportBureaucraticStep,
  ProjectReportData,
  ProjectReportEvent,
  ProjectReportExpense,
  ProjectReportMeeting,
  ProjectReportQuotation,
  ProjectReportReference,
  ProjectReportTask,
  ProjectReportTeamMember
} from '../../shared/project-report'
import { assertProjectExists } from '../db/assertions'
import { generateProjectReport } from '../services/pdf-generator'
import { requireId, roundCurrency } from '../utils/validation'

export function registerReportsHandlers(database: Database.Database): void {
  ipcMain.handle('reports:generate', async (_event, value: unknown): Promise<string> => {
    const projectId = requireId(
      typeof value === 'object' && value !== null
        ? (value as Record<string, unknown>).project_id
        : undefined,
      'projeto'
    )
    assertProjectExists(database, projectId)

    const projectName = database
      .prepare<[number], { name: string }>('SELECT name FROM projects WHERE id = ?')
      .get(projectId)?.name
    if (!projectName) throw new Error('O projeto não foi encontrado.')

    return generateProjectReport(projectName, loadProjectReportData(database, projectId))
  })
}

function loadProjectReportData(database: Database.Database, projectId: number): ProjectReportData {
  const expenses = database
    .prepare<[number], ProjectReportExpense>(
      `SELECT expense_date, description, amount
       FROM project_expenses
       WHERE project_id = ?
       ORDER BY expense_date ASC, id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const activities = database
    .prepare<[number], ProjectReportActivity>(
      `SELECT a.activity_date, c.name AS collaborator_name, a.description,
              a.hours_worked, a.total_payment
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ?
       ORDER BY a.activity_date ASC, a.id ASC
       LIMIT 5000`
    )
    .all(projectId)

  const team = database
    .prepare<[number], ProjectReportTeamMember>(
      `SELECT c.name AS collaborator_name,
              COALESCE(SUM(a.hours_worked), 0) AS hours_worked,
              COALESCE(SUM(a.total_payment), 0) AS total_payment
       FROM project_collaborators pc
       JOIN collaborators c ON c.id = pc.collaborator_id
       LEFT JOIN daily_activities a
         ON a.collaborator_id = c.id AND a.project_id = pc.project_id
       WHERE pc.project_id = ?
       GROUP BY c.id, c.name
       ORDER BY c.name COLLATE NOCASE ASC`
    )
    .all(projectId)
    .map((member) => ({
      ...member,
      hours_worked: roundCurrency(member.hours_worked),
      total_payment: roundCurrency(member.total_payment)
    }))

  const unassignedTotals = database
    .prepare<[number], { hours_worked: number; total_payment: number }>(
      `SELECT COALESCE(SUM(hours_worked), 0) AS hours_worked,
              COALESCE(SUM(total_payment), 0) AS total_payment
       FROM daily_activities
       WHERE project_id = ? AND collaborator_id IS NULL`
    )
    .get(projectId)
  if (
    unassignedTotals &&
    (unassignedTotals.hours_worked > 0 || unassignedTotals.total_payment > 0)
  ) {
    team.push({
      collaborator_name: 'Projeto (sem colaborador)',
      hours_worked: roundCurrency(unassignedTotals.hours_worked),
      total_payment: roundCurrency(unassignedTotals.total_payment)
    })
  }

  const meetings = database
    .prepare<[number], ProjectReportMeeting>(
      `SELECT meeting_date, title, report
       FROM meeting_reports
       WHERE project_id = ?
       ORDER BY meeting_date ASC, id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const events = database
    .prepare<[number], ProjectReportEvent>(
      `SELECT event_date, event_time, title, event_type
       FROM project_events
       WHERE project_id = ?
       ORDER BY event_date ASC, event_time ASC, id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const bureaucraticSteps = database
    .prepare<[number], ProjectReportBureaucraticStep>(
      `SELECT title, status, due_date
       FROM bureaucratic_steps
       WHERE project_id = ?
       ORDER BY due_date IS NULL, due_date ASC, created_at ASC
       LIMIT 2000`
    )
    .all(projectId)

  const quotations = database
    .prepare<[number], ProjectReportQuotation>(
      `SELECT product_name, platform, total_cost, status
       FROM quotations
       WHERE project_id = ?
       ORDER BY created_at ASC, id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const tasks = database
    .prepare<[number], ProjectReportTask>(
      `SELECT c.name AS collaborator_name, t.title, t.due_date, t.status
       FROM collaborator_tasks t
       LEFT JOIN collaborators c ON c.id = t.collaborator_id
       WHERE t.project_id = ?
       ORDER BY t.due_date ASC, t.id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const references = database
    .prepare<[number], ProjectReportReference>(
      `SELECT kind, title, created_at
       FROM project_references
       WHERE project_id = ?
       ORDER BY created_at ASC, id ASC
       LIMIT 2000`
    )
    .all(projectId)

  const totalExpenses = roundCurrency(
    expenses.reduce((total, expense) => total + expense.amount, 0)
  )
  const laborCost = roundCurrency(
    activities.reduce((total, activity) => total + activity.total_payment, 0)
  )

  return {
    expenses,
    activities,
    team,
    meetings,
    events,
    bureaucraticSteps,
    quotations,
    tasks,
    references,
    totals: {
      totalInvestment: roundCurrency(totalExpenses + laborCost),
      totalExpenses,
      laborCost
    }
  }
}
