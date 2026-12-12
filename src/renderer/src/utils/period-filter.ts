import { getTodayIsoDate } from './formatters'

export type PeriodPreset = 'all' | 'today' | 'last7Days' | 'last30Days' | 'thisMonth' | 'custom'

export type FilterSortDirection = 'desc' | 'asc'

export const periodPresets: PeriodPreset[] = [
  'all',
  'today',
  'last7Days',
  'last30Days',
  'thisMonth',
  'custom'
]

export const periodPresetLabels: Record<PeriodPreset, string> = {
  all: 'Todas as datas',
  today: 'Hoje',
  last7Days: 'Últimos 7 dias',
  last30Days: 'Últimos 30 dias',
  thisMonth: 'Este mês',
  custom: 'Personalizado'
}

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
export function getPeriodRange(
  preset: PeriodPreset,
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
    case 'thisMonth': {
      const [year, month] = referenceToday.split('-').map(Number)
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
      return {
        startDate: `${referenceToday.slice(0, 8)}01`,
        endDate: `${referenceToday.slice(0, 8)}${String(lastDay).padStart(2, '0')}`
      }
    }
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

export function isIsoDateInPeriod(
  dateValue: string,
  preset: PeriodPreset,
  today: string = getTodayIsoDate(),
  customStartDate = '',
  customEndDate = ''
): boolean {
  const { startDate, endDate } = getPeriodRange(preset, today, customStartDate, customEndDate)
  if (startDate !== null && dateValue < startDate) return false
  if (endDate !== null && dateValue > endDate) return false
  return true
}

export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function matchesSearchTerm(
  search: string,
  ...values: Array<string | null | undefined>
): boolean {
  const normalizedSearch = normalizeSearchText(search)
  if (normalizedSearch === '') return true
  const haystack = normalizeSearchText(values.filter((value) => value != null).join(' '))
  return haystack.includes(normalizedSearch)
}
