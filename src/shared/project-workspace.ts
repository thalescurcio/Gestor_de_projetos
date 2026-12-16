import type { Collaborator, CreateCollaboratorInput } from './collaborator'

export interface ProjectCollaborator extends Collaborator {
  assigned_at: string
}

export interface ProjectCollaboratorInput {
  project_id: number
  collaborator_id: number
}

export interface CreateProjectCollaboratorInput extends CreateCollaboratorInput {
  project_id: number
}

export interface MeetingReport {
  id: number
  project_id: number
  meeting_date: string
  start_time: string | null
  end_time: string | null
  title: string
  report: string
  created_at: string
  updated_at: string
}

export interface MeetingReportInput {
  project_id: number
  meeting_date: string
  start_time: string | null
  end_time: string | null
  title: string
  report: string
}

export interface UpdateMeetingReportInput extends MeetingReportInput {
  id: number
}

export interface DeleteMeetingReportInput {
  id: number
  project_id: number
}

export interface DailyActivity {
  id: number
  project_id: number
  collaborator_id: number | null
  collaborator_name: string | null
  activity_date: string
  start_time: string | null
  end_time: string | null
  title: string
  description: string
  hours_worked: number
  hourly_rate_snapshot: number
  total_payment: number
  created_at: string
  updated_at: string
}

export interface DailyActivityInput {
  project_id: number
  collaborator_id: number | null
  activity_date: string
  start_time: string | null
  end_time: string | null
  title: string
  description: string
  hours_worked: number
}

export interface UpdateDailyActivityInput extends DailyActivityInput {
  id: number
}

export interface DeleteDailyActivityInput {
  id: number
  project_id: number
}

export interface DailyActivityImportRow {
  activity_date: string
  title: string
  description: string
  hours_worked: number
}

export interface DailyActivityImportInput {
  project_id: number
  collaborator_id: number
  activities: DailyActivityImportRow[]
}

export interface DailyActivityImportResult {
  created: DailyActivity[]
  skipped_duplicates: number
}

export interface ProjectDocument {
  id: number
  project_id: number
  collaborator_id: number | null
  collaborator_name: string | null
  daily_activity_id: number | null
  expense_id: number | null
  correction_id: number | null
  original_name: string
  mime_type: string
  file_size: number
  uploaded_at: string
}

export interface UploadProjectDocumentInput {
  project_id: number
  collaborator_id: number | null
  daily_activity_id: number | null
  expense_id: number | null
  correction_id: number | null
}

export interface DeleteProjectDocumentInput {
  id: number
  project_id: number
}

export interface AttachProjectDocumentInput {
  project_id: number
  expense_id: number | null
  correction_id: number | null
  /** Absolute path of a file already selected by the user in the renderer. */
  source_path: string
}

export type ProjectExpenseType = 'supply' | 'third_party' | 'subscription' | 'documentation'

export interface ProjectExpense {
  id: number
  project_id: number
  expense_date: string
  expense_type: ProjectExpenseType
  description: string
  justification: string
  amount: number
  third_party_name: string | null
  service_name: string | null
  created_at: string
  updated_at: string
}

export interface ProjectExpenseInput {
  project_id: number
  expense_date: string
  expense_type: ProjectExpenseType
  description: string
  justification: string
  amount: number
  third_party_name: string | null
  service_name: string | null
}

export interface UpdateProjectExpenseInput extends ProjectExpenseInput {
  id: number
}

export interface DeleteProjectExpenseInput {
  id: number
  project_id: number
}

export type ProjectEventType = 'reuniao' | 'prazo' | 'entrega'

export interface ProjectEvent {
  id: number
  project_id: number
  title: string
  description: string
  event_date: string
  event_time: string
  event_type: ProjectEventType
  created_at: string
}

export interface ProjectEventInput {
  project_id: number
  title: string
  description: string
  event_date: string
  event_time: string
  event_type: ProjectEventType
}

export interface DeleteProjectEventInput {
  id: number
  project_id: number
}

export interface UpdateProjectEventInput extends ProjectEventInput {
  id: number
}

export type CollaboratorTaskStatus = 'pending' | 'in_progress' | 'completed'

export interface CollaboratorTask {
  id: number
  project_id: number
  collaborator_id: number
  title: string
  description: string
  due_date: string
  status: CollaboratorTaskStatus
  created_at: string
  updated_at: string
}

export interface CollaboratorTaskInput {
  project_id: number
  collaborator_id: number
  title: string
  description: string
  due_date: string
  status: CollaboratorTaskStatus
}

export interface UpdateCollaboratorTaskInput extends CollaboratorTaskInput {
  id: number
}

export interface DeleteCollaboratorTaskInput {
  id: number
  project_id: number
}

// ─── Project References ────────────────────────────────────────────────────

export type ProjectReferenceKind = 'document' | 'link'

export type ProjectReferenceCategory = 'burocratico' | 'desenvolvimento' | 'design'

export interface ProjectReference {
  id: number
  project_id: number
  kind: ProjectReferenceKind
  category: ProjectReferenceCategory
  title: string
  description: string
  url: string | null
  original_name: string | null
  mime_type: string | null
  file_size: number | null
  created_at: string
}

export interface CreateProjectReferenceLinkInput {
  project_id: number
  category: ProjectReferenceCategory
  title: string
  description: string
  url: string
}

export interface CreateProjectReferenceDocumentInput {
  project_id: number
  category: ProjectReferenceCategory
  title: string
  description: string
}

export interface AttachProjectReferenceDocumentInput {
  project_id: number
  category: ProjectReferenceCategory
  title: string
  description: string
  /** Absolute path of a file already selected by the user in the renderer. */
  source_path: string
}

export interface DeleteProjectReferenceInput {
  id: number
  project_id: number
}

export interface UpdateProjectReferenceInput {
  id: number
  project_id: number
  category: ProjectReferenceCategory
  title: string
  description: string
  url: string | null
}

// ─── Bureaucratic Steps ───────────────────────────────────────────────────

export type BureaucraticStepStatus = 'pending' | 'in_progress' | 'completed'

export interface BureaucraticStep {
  id: number
  project_id: number
  title: string
  description: string
  status: BureaucraticStepStatus
  due_date: string | null
  created_at: string
  updated_at: string
}

export interface BureaucraticStepInput {
  project_id: number
  title: string
  description: string
  status: BureaucraticStepStatus
  due_date: string | null
}

export interface UpdateBureaucraticStepInput extends BureaucraticStepInput {
  id: number
}

export interface DeleteBureaucraticStepInput {
  id: number
  project_id: number
}

// ─── Correction Records (program fixes) ────────────────────────────────────

export type CorrectionStage = 'identificada' | 'em_correcao' | 'validada' | 'concluida'

export interface CorrectionRecord {
  id: number
  project_id: number
  correction_date: string
  correction_time: string | null
  stage: CorrectionStage
  title: string
  description: string
  created_at: string
  updated_at: string
}

export interface CorrectionRecordInput {
  project_id: number
  correction_date: string
  correction_time: string | null
  stage: CorrectionStage
  title: string
  description: string
}

export interface UpdateCorrectionRecordInput extends CorrectionRecordInput {
  id: number
}

export interface DeleteCorrectionRecordInput {
  id: number
  project_id: number
}

export interface ProjectWorkspaceApi {
  team: {
    list: (projectId: number) => Promise<ProjectCollaborator[]>
    assign: (input: ProjectCollaboratorInput) => Promise<ProjectCollaborator[]>
    create: (input: CreateProjectCollaboratorInput) => Promise<ProjectCollaborator[]>
    remove: (input: ProjectCollaboratorInput) => Promise<void>
  }
  meetings: {
    list: (projectId: number) => Promise<MeetingReport[]>
    create: (input: MeetingReportInput) => Promise<MeetingReport>
    update: (input: UpdateMeetingReportInput) => Promise<MeetingReport>
    delete: (input: DeleteMeetingReportInput) => Promise<void>
  }
  activities: {
    list: (projectId: number) => Promise<DailyActivity[]>
    create: (input: DailyActivityInput) => Promise<DailyActivity>
    update: (input: UpdateDailyActivityInput) => Promise<DailyActivity>
    delete: (input: DeleteDailyActivityInput) => Promise<void>
    import: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  }
  documents: {
    list: (projectId: number) => Promise<ProjectDocument[]>
    listByExpense: (projectId: number, expenseId: number) => Promise<ProjectDocument[]>
    listByCorrection: (projectId: number, correctionId: number) => Promise<ProjectDocument[]>
    upload: (input: UploadProjectDocumentInput) => Promise<ProjectDocument[]>
    attach: (input: AttachProjectDocumentInput) => Promise<ProjectDocument>
    delete: (input: DeleteProjectDocumentInput) => Promise<void>
    open: (documentId: number) => Promise<void>
  }
  expenses: {
    list: (projectId: number) => Promise<ProjectExpense[]>
    create: (input: ProjectExpenseInput) => Promise<ProjectExpense>
    update: (input: UpdateProjectExpenseInput) => Promise<ProjectExpense>
    delete: (input: DeleteProjectExpenseInput) => Promise<void>
  }
  events: {
    list: (projectId: number) => Promise<ProjectEvent[]>
    create: (input: ProjectEventInput) => Promise<ProjectEvent>
    delete: (input: DeleteProjectEventInput) => Promise<void>
    update: (input: UpdateProjectEventInput) => Promise<ProjectEvent>
  }
  tasks: {
    list: (projectId: number) => Promise<CollaboratorTask[]>
    create: (input: CollaboratorTaskInput) => Promise<CollaboratorTask>
    update: (input: UpdateCollaboratorTaskInput) => Promise<CollaboratorTask>
    delete: (input: DeleteCollaboratorTaskInput) => Promise<void>
  }
  references: {
    list: (projectId: number) => Promise<ProjectReference[]>
    addLink: (input: CreateProjectReferenceLinkInput) => Promise<ProjectReference>
    uploadDocument: (input: CreateProjectReferenceDocumentInput) => Promise<ProjectReference | null>
    attachDocument: (input: AttachProjectReferenceDocumentInput) => Promise<ProjectReference>
    update: (input: UpdateProjectReferenceInput) => Promise<ProjectReference>
    delete: (input: DeleteProjectReferenceInput) => Promise<void>
    open: (referenceId: number) => Promise<void>
  }
  bureaucracy: {
    list: (projectId: number) => Promise<BureaucraticStep[]>
    create: (input: BureaucraticStepInput) => Promise<BureaucraticStep>
    update: (input: UpdateBureaucraticStepInput) => Promise<BureaucraticStep>
    delete: (input: DeleteBureaucraticStepInput) => Promise<void>
  }
  corrections: {
    list: (projectId: number) => Promise<CorrectionRecord[]>
    create: (input: CorrectionRecordInput) => Promise<CorrectionRecord>
    update: (input: UpdateCorrectionRecordInput) => Promise<CorrectionRecord>
    delete: (input: DeleteCorrectionRecordInput) => Promise<void>
  }
}
