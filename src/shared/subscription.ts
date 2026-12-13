export interface ExpenseOccurrenceInput {
  expense_date: string
  amount: number
  expense_type: string
}

export interface ExpenseOccurrence {
  expense_date: string
  amount: number
}

const MAX_SUBSCRIPTION_MONTHS = 600

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

function formatIsoDate(year: number, month: number, day: number): string {
  const monthPart = String(month).padStart(2, '0')
  const dayPart = String(day).padStart(2, '0')
  return `${year}-${monthPart}-${dayPart}`
}

/**
 * Expands an expense into monthly occurrences for totals/charts.
 * A subscription repeats every month from its first charge month through
 * `throughDate` (inclusive). A first charge in the future counts once, in
 * its own month. Non-subscription expenses occur exactly once.
 */
export function expandExpenseOccurrences(
  expense: ExpenseOccurrenceInput,
  throughDate: string
): ExpenseOccurrence[] {
  if (expense.expense_type !== 'subscription') {
    return [{ expense_date: expense.expense_date, amount: expense.amount }]
  }

  const [startYear, startMonth, startDay] = expense.expense_date.split('-').map(Number)
  const [throughYear, throughMonth] = throughDate.split('-').map(Number)
  if (
    !Number.isFinite(startYear) ||
    !Number.isFinite(startMonth) ||
    !Number.isFinite(startDay) ||
    !Number.isFinite(throughYear) ||
    !Number.isFinite(throughMonth)
  ) {
    return [{ expense_date: expense.expense_date, amount: expense.amount }]
  }

  const endYear =
    throughYear < startYear || (throughYear === startYear && throughMonth < startMonth)
      ? startYear
      : throughYear
  const endMonth =
    throughYear < startYear || (throughYear === startYear && throughMonth < startMonth)
      ? startMonth
      : throughMonth

  const occurrences: ExpenseOccurrence[] = []
  let year = startYear
  let month = startMonth
  while (
    (year < endYear || (year === endYear && month <= endMonth)) &&
    occurrences.length < MAX_SUBSCRIPTION_MONTHS
  ) {
    const day = Math.min(startDay, daysInMonth(year, month))
    occurrences.push({ expense_date: formatIsoDate(year, month, day), amount: expense.amount })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }

  return occurrences.length > 0
    ? occurrences
    : [{ expense_date: expense.expense_date, amount: expense.amount }]
}
