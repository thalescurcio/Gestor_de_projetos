import type {
  BureaucraticStep,
  CollaboratorTask,
  DailyActivity,
  ProjectCollaborator,
  ProjectEvent,
  ProjectExpense
} from '../../../shared/project-workspace'
import { roundCurrency } from './formatters'

export interface MonthlyExpenseTotal {
  month: string
  label: string
  amount: number
}

export type MonthlyLaborTotal = MonthlyExpenseTotal

function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split('-')
  const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(
    new Date(Number(year), Number(monthNumber) - 1, 1)
  )
  return `${monthLabel.replace('.', '')}/${year.slice(-2)}`
}

function groupAmountsByMonth(
  items: Array<{ date: string; amount: number }>
): MonthlyExpenseTotal[] {
  const totalsByMonth = new Map<string, number>()
  for (const item of items) {
    const month = item.date.slice(0, 7)
    totalsByMonth.set(month, (totalsByMonth.get(month) ?? 0) + item.amount)
  }
  return Array.from(totalsByMonth, ([month, amount]) => ({
    month,
    label: formatMonthLabel(month),
    amount: roundCurrency(amount)
  })).sort((left, right) => left.month.localeCompare(right.month))
}

export function getMonthlyExpenseTotals(expenses: ProjectExpense[]): MonthlyExpenseTotal[] {
  return groupAmountsByMonth(
    expenses.map((expense) => ({ date: expense.expense_date, amount: expense.amount }))
  )
}

export function getMonthlyLaborTotals(activities: DailyActivity[]): MonthlyLaborTotal[] {
  return groupAmountsByMonth(
    activities.map((activity) => ({
      date: activity.activity_date,
      amount: activity.total_payment
    }))
  )
}

export interface CollaboratorLaborTotal {
  collaboratorId: number | null
  name: string
  hours: number
  payment: number
}

export function getCollaboratorLaborTotals(
  activities: DailyActivity[],
  team: ProjectCollaborator[] = []
): CollaboratorLaborTotal[] {
  const totalsByCollaborator = new Map<number | null, CollaboratorLaborTotal>()

  for (const member of team) {
    totalsByCollaborator.set(member.id, {
      collaboratorId: member.id,
      name: member.name,
      hours: 0,
      payment: 0
    })
  }

  for (const activity of activities) {
    const existing =
      totalsByCollaborator.get(activity.collaborator_id) ??
      ({
        collaboratorId: activity.collaborator_id,
        name: activity.collaborator_name ?? 'Projeto',
        hours: 0,
        payment: 0
      } satisfies CollaboratorLaborTotal)
    totalsByCollaborator.set(activity.collaborator_id, {
      ...existing,
      hours: roundCurrency(existing.hours + activity.hours_worked),
      payment: roundCurrency(existing.payment + activity.total_payment)
    })
  }

  return Array.from(totalsByCollaborator.values()).sort(
    (first, second) => second.payment - first.payment || first.name.localeCompare(second.name)
  )
}

export function getOverdueTasks(tasks: CollaboratorTask[], today: string): CollaboratorTask[] {
  return tasks
    .filter((task) => task.status !== 'completed' && task.due_date < today)
    .sort((first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id)
}

export function getOverdueBureaucraticSteps(
  steps: BureaucraticStep[],
  today: string
): BureaucraticStep[] {
  return steps
    .filter(
      (step) => step.status !== 'completed' && step.due_date !== null && step.due_date < today
    )
    .sort(
      (first, second) =>
        (first.due_date ?? '').localeCompare(second.due_date ?? '') || first.id - second.id
    )
}

export function getUpcomingEvents(
  events: ProjectEvent[],
  today: string,
  limit = 5
): ProjectEvent[] {
  return events
    .filter((event) => event.event_date >= today)
    .sort(
      (first, second) =>
        first.event_date.localeCompare(second.event_date) ||
        first.event_time.localeCompare(second.event_time) ||
        first.id - second.id
    )
    .slice(0, limit)
}
