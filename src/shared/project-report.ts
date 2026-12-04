export interface ProjectReportExpense {
  expense_date: string
  description: string
  amount: number
}

export interface ProjectReportActivity {
  activity_date: string
  collaborator_name: string | null
  hours_worked: number
  total_payment: number
}

export interface ProjectReportTotals {
  totalInvestment: number
  totalExpenses: number
  laborCost: number
}

export interface ProjectReportData {
  expenses: ProjectReportExpense[]
  activities: ProjectReportActivity[]
  totals: ProjectReportTotals
}

export interface GenerateProjectReportInput {
  projectName: string
  projectData: ProjectReportData
}
