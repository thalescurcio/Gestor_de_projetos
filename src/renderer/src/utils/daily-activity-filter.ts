import type { DailyActivity } from '../../../shared/project-workspace'
import { getTodayIsoDate, roundCurrency } from './formatters'
import { getPeriodRange, normalizeSearchText } from './period-filter'
import type { PeriodPreset } from './period-filter'

export type ActivityPeriodPreset = PeriodPreset

export type ActivitySortDirection = 'desc' | 'asc'

export {
  periodPresets as activityPeriodPresets,
  periodPresetLabels as activityPeriodPresetLabels,
  getPeriodRange as getActivityPeriodRange
} from './period-filter'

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

  const { startDate, endDate } = getPeriodRange(periodPreset, today, customStartDate, customEndDate)
  const normalizedSearch = normalizeSearchText(search)

  const filtered = activities.filter((activity) => {
    if (typeof collaboratorId === 'number' && activity.collaborator_id !== collaboratorId) {
      return false
    }
    if (startDate !== null && activity.activity_date < startDate) return false
    if (endDate !== null && activity.activity_date > endDate) return false
    if (normalizedSearch !== '') {
      const haystack = normalizeSearchText(
        `${activity.title} ${activity.description} ${activity.collaborator_name ?? ''}`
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
