import type Database from 'better-sqlite3'
import { registerDailyActivityHandlers } from './workspace/activities'
import { registerProjectExpenseHandlers } from './workspace/expenses'
import { registerMeetingReportHandlers } from './workspace/meetings'
import { registerCollaboratorTaskHandlers } from './workspace/tasks'
import { registerProjectTeamHandlers } from './workspace/team'

export function registerProjectWorkspaceHandlers(database: Database.Database): void {
  registerProjectTeamHandlers(database)
  registerMeetingReportHandlers(database)
  registerDailyActivityHandlers(database)
  registerProjectExpenseHandlers(database)
  registerCollaboratorTaskHandlers(database)
}
