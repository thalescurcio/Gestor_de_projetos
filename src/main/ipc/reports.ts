import { ipcMain } from 'electron'
import type {
  GenerateProjectReportInput,
  ProjectReportActivity,
  ProjectReportExpense,
  ProjectReportTotals
} from '../../shared/project-report'
import { generateProjectReport } from '../services/pdf-generator'
import { asRecord, isDateString } from '../utils/validation'

export function registerReportsHandlers(): void {
  ipcMain.handle('reports:generate', async (_event, value: unknown): Promise<string> => {
    if (!isGenerateProjectReportInput(value)) {
      throw new Error('Os dados do relatório são inválidos.')
    }

    return generateProjectReport(value.projectName.trim(), value.projectData)
  })
}

function isGenerateProjectReportInput(value: unknown): value is GenerateProjectReportInput {
  const input = asRecord(value)
  const projectData = asRecord(input?.projectData)
  const totals = asRecord(projectData?.totals)

  return (
    input !== null &&
    typeof input.projectName === 'string' &&
    input.projectName.trim().length > 0 &&
    input.projectName.length <= 200 &&
    projectData !== null &&
    Array.isArray(projectData.expenses) &&
    projectData.expenses.every(isProjectReportExpense) &&
    Array.isArray(projectData.activities) &&
    projectData.activities.every(isProjectReportActivity) &&
    totals !== null &&
    isProjectReportTotals(totals)
  )
}

function isProjectReportExpense(value: unknown): value is ProjectReportExpense {
  const expense = asRecord(value)
  return (
    expense !== null &&
    isDateString(expense.expense_date) &&
    typeof expense.description === 'string' &&
    typeof expense.amount === 'number' &&
    Number.isFinite(expense.amount) &&
    expense.amount >= 0
  )
}

function isProjectReportActivity(value: unknown): value is ProjectReportActivity {
  const activity = asRecord(value)
  return (
    activity !== null &&
    isDateString(activity.activity_date) &&
    (activity.collaborator_name === null || typeof activity.collaborator_name === 'string') &&
    typeof activity.hours_worked === 'number' &&
    Number.isFinite(activity.hours_worked) &&
    activity.hours_worked >= 0 &&
    typeof activity.total_payment === 'number' &&
    Number.isFinite(activity.total_payment) &&
    activity.total_payment >= 0
  )
}

function isProjectReportTotals(value: unknown): value is ProjectReportTotals {
  const totals = asRecord(value)
  return (
    totals !== null &&
    isNonNegativeFiniteNumber(totals.totalInvestment) &&
    isNonNegativeFiniteNumber(totals.totalExpenses) &&
    isNonNegativeFiniteNumber(totals.laborCost)
  )
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}
