import type Database from 'better-sqlite3'
import { registerDailyActivityHandlers } from './workspace/activities'
import { registerBureaucraticStepHandlers } from './workspace/bureaucracy'
import { registerProjectExpenseHandlers } from './workspace/expenses'
import { registerMeetingReportHandlers } from './workspace/meetings'
import { registerProjectReferenceHandlers } from './workspace/references'
import { registerCollaboratorTaskHandlers } from './workspace/tasks'
import { registerProjectTeamHandlers } from './workspace/team'
import { registerProjectEventHandlers } from './workspace/events'
import { registerCorrectionRecordHandlers } from './workspace/corrections'

export function registerProjectWorkspaceHandlers(database: Database.Database): void {
  registerProjectTeamHandlers(database)
  registerMeetingReportHandlers(database)
  registerDailyActivityHandlers(database)
  registerProjectExpenseHandlers(database)
  registerProjectEventHandlers(database)
  registerCollaboratorTaskHandlers(database)
  registerProjectReferenceHandlers(database)
  registerBureaucraticStepHandlers(database)
  registerCorrectionRecordHandlers(database)
}
