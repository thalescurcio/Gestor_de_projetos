import type {
  BureaucraticStep,
  CollaboratorTask,
  DailyActivity,
  ProjectCollaborator,
  ProjectEvent,
  ProjectExpense
} from '../../../shared/project-workspace'
import { expandExpenseOccurrences } from '../../../shared/subscription'
import { getTodayIsoDate, parseTimeToMinutes, roundCurrency } from './formatters'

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

export function getMonthlyExpenseTotals(
  expenses: ProjectExpense[],
  throughDate: string = getTodayIsoDate()
): MonthlyExpenseTotal[] {
  return groupAmountsByMonth(
    expenses.flatMap((expense) =>
      expandExpenseOccurrences(expense, throughDate).map((occurrence) => ({
        date: occurrence.expense_date,
        amount: occurrence.amount
      }))
    )
  )
}

export function getExpandedExpenseTotal(
  expenses: ProjectExpense[],
  throughDate: string = getTodayIsoDate()
): number {
  return roundCurrency(
    expenses.reduce(
      (total, expense) =>
        total +
        expandExpenseOccurrences(expense, throughDate).reduce(
          (subtotal, occurrence) => subtotal + occurrence.amount,
          0
        ),
      0
    )
  )
}

/**
 * Project (calendar) hours: intervals on the same day are merged, so
 * collaborators working simultaneously count once towards the project
 * total. Activities without a time range fall back to their declared
 * hours. Per-collaborator totals remain in getCollaboratorLaborTotals.
 */
export function getProjectHoursWorked(activities: DailyActivity[]): number {
  const intervalsByDate = new Map<string, Array<[number, number]>>()
  let untimedMinutes = 0

  for (const activity of activities) {
    const start = parseTimeToMinutes(activity.start_time)
    const end = parseTimeToMinutes(activity.end_time)
    if (start !== null && end !== null && end > start) {
      const intervals = intervalsByDate.get(activity.activity_date) ?? []
      intervals.push([start, end])
      intervalsByDate.set(activity.activity_date, intervals)
    } else {
      untimedMinutes += activity.hours_worked * 60
    }
  }

  let totalMinutes = untimedMinutes
  for (const intervals of intervalsByDate.values()) {
    const sorted = [...intervals].sort((a, b) => a[0] - b[0] || a[1] - b[1])
    let mergedStart = sorted[0]?.[0] ?? 0
    let mergedEnd = sorted[0]?.[1] ?? 0
    for (const [start, end] of sorted.slice(1)) {
      if (start <= mergedEnd) {
        mergedEnd = Math.max(mergedEnd, end)
      } else {
        totalMinutes += mergedEnd - mergedStart
        mergedStart = start
        mergedEnd = end
      }
    }
    totalMinutes += mergedEnd - mergedStart
  }

  return roundCurrency(totalMinutes / 60)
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
