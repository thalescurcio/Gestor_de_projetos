export interface ProjectReportExpense {
  expense_date: string
  description: string
  amount: number
}

export interface ProjectReportActivity {
  activity_date: string
  start_time: string | null
  end_time: string | null
  collaborator_name: string | null
  title: string
  description: string
  hours_worked: number
  total_payment: number
}

export interface ProjectReportTeamMember {
  collaborator_name: string
  hours_worked: number
  total_payment: number
}

export interface ProjectReportMeeting {
  meeting_date: string
  start_time: string | null
  end_time: string | null
  title: string
  report: string
}

export interface ProjectReportEvent {
  event_date: string
  event_time: string
  title: string
  event_type: string
}

export interface ProjectReportBureaucraticStep {
  title: string
  status: string
  due_date: string | null
}

export interface ProjectReportQuotation {
  product_name: string
  platform: string
  total_cost: number
  status: string
}

export interface ProjectReportTask {
  collaborator_name: string | null
  title: string
  due_date: string
  status: string
}

export interface ProjectReportCorrection {
  correction_date: string
  correction_time: string | null
  stage: string
  title: string
  description: string
}

export interface ProjectReportReference {
  kind: string
  category: string
  title: string
  description: string
  created_at: string
}

export interface ProjectReportTotals {
  totalInvestment: number
  totalExpenses: number
  laborCost: number
}

export interface ProjectReportData {
  expenses: ProjectReportExpense[]
  activities: ProjectReportActivity[]
  team: ProjectReportTeamMember[]
  meetings: ProjectReportMeeting[]
  events: ProjectReportEvent[]
  bureaucraticSteps: ProjectReportBureaucraticStep[]
  quotations: ProjectReportQuotation[]
  tasks: ProjectReportTask[]
  references: ProjectReportReference[]
  corrections: ProjectReportCorrection[]
  totals: ProjectReportTotals
}

export interface GenerateProjectReportInput {
  project_id: number
}
