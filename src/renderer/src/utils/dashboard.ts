import type { ProjectExpense } from '../../../shared/project-workspace'
import { roundCurrency } from './formatters'

export interface MonthlyExpenseTotal {
  month: string
  label: string
  amount: number
}

export function getMonthlyExpenseTotals(expenses: ProjectExpense[]): MonthlyExpenseTotal[] {
  const totalsByMonth = new Map<string, number>()

  for (const expense of expenses) {
    const month = expense.expense_date.slice(0, 7)
    totalsByMonth.set(month, (totalsByMonth.get(month) ?? 0) + expense.amount)
  }

  return Array.from(totalsByMonth, ([month, amount]) => {
    const [year, monthNumber] = month.split('-')
    const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
      .format(new Date(Number(year), Number(monthNumber) - 1, 1))
      .replace('.', '')

    return {
      month,
      label: `${monthLabel}/${year.slice(-2)}`,
      amount: roundCurrency(amount)
    }
  }).sort((left, right) => left.month.localeCompare(right.month))
}
