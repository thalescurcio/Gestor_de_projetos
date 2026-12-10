import type { DailyActivity } from '../../../shared/project-workspace'
import { getTodayIsoDate, roundCurrency } from './formatters'

export type ActivityPeriodPreset =
  'all' | 'today' | 'last7Days' | 'last30Days' | 'thisMonth' | 'custom'

export type ActivitySortDirection = 'desc' | 'asc'

export const activityPeriodPresets: ActivityPeriodPreset[] = [
  'all',
  'today',
  'last7Days',
  'last30Days',
  'thisMonth',
  'custom'
]

export const activityPeriodPresetLabels: Record<ActivityPeriodPreset, string> = {
  all: 'Todas as datas',
  today: 'Hoje',
  last7Days: 'Últimos 7 dias',
  last30Days: 'Últimos 30 dias',
  thisMonth: 'Este mês',
  custom: 'Personalizado'
}

export interface DailyActivityFilterOptions {
  /** Specific collaborator id; null/undefined/'all' means every collaborator. */
  collaboratorId?: number | null | 'all'
  periodPreset?: ActivityPeriodPreset
  customStartDate?: string
  customEndDate?: string
  search?: string
  sortDirection?: ActivitySortDirection
  /** ISO date used as "today" for the presets; injectable for tests. */
  today?: string
}

export interface DailyActivityFilterSummary {
  count: number
  totalHours: number
  totalPayment: number
}

export const defaultActivitySortDirection: ActivitySortDirection = 'desc'

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/

function isValidIsoDate(value: string): boolean {
  if (!isoDatePattern.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

function addDaysToIsoDate(value: string, days: number): string {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  const resultMonth = String(date.getUTCMonth() + 1).padStart(2, '0')
  const resultDay = String(date.getUTCDate()).padStart(2, '0')
  return `${date.getUTCFullYear()}-${resultMonth}-${resultDay}`
}

/**
 * Returns the inclusive date range for a period preset.
 * Empty/invalid custom bounds are treated as unbounded; a reversed
 * custom range is normalized by swapping its bounds.
 */
export function getActivityPeriodRange(
  preset: ActivityPeriodPreset,
  today: string,
  customStartDate = '',
  customEndDate = ''
): { startDate: string | null; endDate: string | null } {
  const referenceToday = isValidIsoDate(today) ? today : getTodayIsoDate()

  switch (preset) {
    case 'today':
      return { startDate: referenceToday, endDate: referenceToday }
    case 'last7Days':
      return { startDate: addDaysToIsoDate(referenceToday, -6), endDate: referenceToday }
    case 'last30Days':
      return { startDate: addDaysToIsoDate(referenceToday, -29), endDate: referenceToday }
    case 'thisMonth':
      return { startDate: `${referenceToday.slice(0, 8)}01`, endDate: referenceToday }
    case 'custom': {
      const startDate = isValidIsoDate(customStartDate) ? customStartDate : null
      const endDate = isValidIsoDate(customEndDate) ? customEndDate : null
      if (startDate !== null && endDate !== null && startDate > endDate) {
        return { startDate: endDate, endDate: startDate }
      }
      return { startDate, endDate }
    }
    case 'all':
    default:
      return { startDate: null, endDate: null }
  }
}

export function sortDailyActivitiesByDate(
  activities: DailyActivity[],
  sortDirection: ActivitySortDirection = defaultActivitySortDirection
): DailyActivity[] {
  const direction = sortDirection === 'asc' ? 1 : -1
  return [...activities].sort(
    (first, second) =>
      direction * first.activity_date.localeCompare(second.activity_date) ||
      direction * (first.id - second.id)
  )
}

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function filterDailyActivities(
  activities: DailyActivity[],
  options: DailyActivityFilterOptions = {}
): DailyActivity[] {
  const {
    collaboratorId,
    periodPreset = 'all',
    customStartDate = '',
    customEndDate = '',
    search = '',
    sortDirection = defaultActivitySortDirection,
    today = getTodayIsoDate()
  } = options

  const { startDate, endDate } = getActivityPeriodRange(
    periodPreset,
    today,
    customStartDate,
    customEndDate
  )
  const normalizedSearch = normalizeSearchText(search)

  const filtered = activities.filter((activity) => {
    if (typeof collaboratorId === 'number' && activity.collaborator_id !== collaboratorId) {
      return false
    }
    if (startDate !== null && activity.activity_date < startDate) return false
    if (endDate !== null && activity.activity_date > endDate) return false
    if (normalizedSearch !== '') {
      const haystack = normalizeSearchText(
        `${activity.description} ${activity.collaborator_name ?? ''}`
      )
      if (!haystack.includes(normalizedSearch)) return false
    }
    return true
  })

  return sortDailyActivitiesByDate(filtered, sortDirection)
}

export function summarizeDailyActivities(activities: DailyActivity[]): DailyActivityFilterSummary {
  return activities.reduce<DailyActivityFilterSummary>(
    (summary, activity) => ({
      count: summary.count + 1,
      totalHours: summary.totalHours + activity.hours_worked,
      totalPayment: roundCurrency(summary.totalPayment + activity.total_payment)
    }),
    { count: 0, totalHours: 0, totalPayment: 0 }
  )
}
