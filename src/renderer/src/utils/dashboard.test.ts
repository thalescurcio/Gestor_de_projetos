import { describe, expect, it } from 'vitest'
import type { ProjectExpense } from '../../../shared/project-workspace'
import { getMonthlyExpenseTotals } from './dashboard'

function createExpense(expense_date: string, amount: number): ProjectExpense {
  return {
    id: 1,
    project_id: 1,
    expense_date,
    expense_type: 'supply',
    description: 'Material',
    justification: '',
    amount,
    third_party_name: null,
    created_at: expense_date,
    updated_at: expense_date
  }
}

describe('getMonthlyExpenseTotals', () => {
  it('groups expenses by month, rounds totals, and sorts them chronologically', () => {
    expect(
      getMonthlyExpenseTotals([
        createExpense('2026-02-02', 3.335),
        createExpense('2026-01-15', 4.5),
        createExpense('2026-02-20', 2)
      ])
    ).toEqual([
      { month: '2026-01', label: 'jan/26', amount: 4.5 },
      { month: '2026-02', label: 'fev/26', amount: 5.34 }
    ])
  })

  it('returns no chart data when there are no expenses', () => {
    expect(getMonthlyExpenseTotals([])).toEqual([])
  })
})
