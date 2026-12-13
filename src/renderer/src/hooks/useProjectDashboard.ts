import { useMemo } from 'react'
import type {
  DailyActivity,
  ProjectCollaborator,
  ProjectExpense
} from '../../../shared/project-workspace'
import { getExpandedExpenseTotal, getProjectHoursWorked } from '../utils/dashboard'
import { roundCurrency } from '../utils/formatters'

interface UseProjectDashboardResult {
  totalExpenses: number
  laborCost: number
  totalInvestment: number
  hoursWorked: number
  personHoursWorked: number
  collaboratorCount: number
}

export function useProjectDashboard(
  expenses: ProjectExpense[],
  activities: DailyActivity[],
  team: ProjectCollaborator[]
): UseProjectDashboardResult {
  return useMemo(() => {
    const totalExpenses = getExpandedExpenseTotal(expenses)
    const laborCost = roundCurrency(
      activities.reduce((total, activity) => total + activity.total_payment, 0)
    )

    return {
      totalExpenses,
      laborCost,
      totalInvestment: roundCurrency(totalExpenses + laborCost),
      hoursWorked: getProjectHoursWorked(activities),
      personHoursWorked: roundCurrency(
        activities.reduce((total, activity) => total + activity.hours_worked, 0)
      ),
      collaboratorCount: team.length
    }
  }, [activities, expenses, team])
}
