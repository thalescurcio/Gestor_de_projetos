import { useMemo } from 'react'
import type {
  DailyActivity,
  ProjectCollaborator,
  ProjectExpense
} from '../../../shared/project-workspace'
import { roundCurrency } from '../utils/formatters'

interface UseProjectDashboardResult {
  totalExpenses: number
  laborCost: number
  totalInvestment: number
  hoursWorked: number
  collaboratorCount: number
}

export function useProjectDashboard(
  expenses: ProjectExpense[],
  activities: DailyActivity[],
  team: ProjectCollaborator[]
): UseProjectDashboardResult {
  return useMemo(() => {
    const totalExpenses = roundCurrency(
      expenses.reduce((total, expense) => total + expense.amount, 0)
    )
    const laborCost = roundCurrency(
      activities.reduce((total, activity) => total + activity.total_payment, 0)
    )

    return {
      totalExpenses,
      laborCost,
      totalInvestment: roundCurrency(totalExpenses + laborCost),
      hoursWorked: activities.reduce((total, activity) => total + activity.hours_worked, 0),
      collaboratorCount: team.length
    }
  }, [activities, expenses, team])
}
