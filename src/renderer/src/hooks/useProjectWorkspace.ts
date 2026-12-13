import { useEffect, useMemo, useState } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'
import type {
  AttachProjectDocumentInput,
  AttachProjectReferenceDocumentInput,
  BureaucraticStep,
  BureaucraticStepInput,
  CollaboratorTask,
  CollaboratorTaskInput,
  CreateProjectReferenceLinkInput,
  DailyActivity,
  CorrectionRecord,
  CorrectionRecordInput,
  DailyActivityImportInput,
  DailyActivityImportResult,
  DailyActivityInput,
  DeleteCorrectionRecordInput,
  DeleteCollaboratorTaskInput,
  DeleteDailyActivityInput,
  DeleteMeetingReportInput,
  DeleteBureaucraticStepInput,
  DeleteProjectDocumentInput,
  DeleteProjectEventInput,
  DeleteProjectExpenseInput,
  DeleteProjectReferenceInput,
  MeetingReport,
  MeetingReportInput,
  ProjectEvent,
  ProjectEventInput,
  ProjectCollaborator,
  ProjectDocument,
  ProjectReference,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateBureaucraticStepInput,
  UpdateCollaboratorTaskInput,
  UpdateCorrectionRecordInput,
  UpdateDailyActivityInput,
  UpdateMeetingReportInput,
  UpdateProjectEventInput,
  UpdateProjectExpenseInput,
  UpdateProjectReferenceInput,
  UploadProjectDocumentInput
} from '../../../shared/project-workspace'
import { sortCorrectionsByDateTime } from '../utils/corrections'
import { sortDailyActivitiesByDate } from '../utils/daily-activity-filter'

interface UseProjectWorkspaceResult {
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  meetings: MeetingReport[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  references: ProjectReference[]
  bureaucraticSteps: BureaucraticStep[]
  corrections: CorrectionRecord[]
  expenses: ProjectExpense[]
  tasks: CollaboratorTask[]
  events: ProjectEvent[]
  isLoading: boolean
  isSaving: boolean
  isUploading: boolean
  error: string | null
  loadWarnings: string[]
  retryLoad: () => void
  assignCollaborator: (collaboratorId: number) => Promise<void>
  createCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  updateCollaborator: (input: UpdateCollaboratorInput) => Promise<void>
  removeCollaborator: (collaboratorId: number) => Promise<void>
  createMeeting: (input: MeetingReportInput) => Promise<void>
  updateMeeting: (input: UpdateMeetingReportInput) => Promise<void>
  deleteMeeting: (input: DeleteMeetingReportInput) => Promise<void>
  createActivity: (input: DailyActivityInput) => Promise<void>
  importActivities: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  updateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  deleteActivity: (input: DeleteDailyActivityInput) => Promise<void>
  uploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  attachDocument: (input: AttachProjectDocumentInput) => Promise<ProjectDocument>
  deleteDocument: (input: DeleteProjectDocumentInput) => Promise<void>
  openDocument: (documentId: number) => Promise<void>
  createExpense: (input: ProjectExpenseInput) => Promise<ProjectExpense>
  updateExpense: (input: UpdateProjectExpenseInput) => Promise<ProjectExpense>
  deleteExpense: (input: DeleteProjectExpenseInput) => Promise<void>
  createProjectEvent: (input: ProjectEventInput) => Promise<void>
  updateProjectEvent: (input: UpdateProjectEventInput) => Promise<void>
  deleteProjectEvent: (input: DeleteProjectEventInput) => Promise<void>
  createTask: (input: CollaboratorTaskInput) => Promise<void>
  updateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
  deleteTask: (input: DeleteCollaboratorTaskInput) => Promise<void>
  updateReference: (input: UpdateProjectReferenceInput) => Promise<ProjectReference>
  addReferenceLink: (input: CreateProjectReferenceLinkInput) => Promise<ProjectReference>
  attachReferenceDocument: (input: AttachProjectReferenceDocumentInput) => Promise<ProjectReference>
  deleteReference: (input: DeleteProjectReferenceInput) => Promise<void>
  openReference: (referenceId: number) => Promise<void>
  createBureaucraticStep: (input: BureaucraticStepInput) => Promise<BureaucraticStep>
  updateBureaucraticStep: (input: UpdateBureaucraticStepInput) => Promise<BureaucraticStep>
  deleteBureaucraticStep: (input: DeleteBureaucraticStepInput) => Promise<void>
  createCorrection: (input: CorrectionRecordInput) => Promise<CorrectionRecord>
  updateCorrection: (input: UpdateCorrectionRecordInput) => Promise<CorrectionRecord>
  deleteCorrection: (input: DeleteCorrectionRecordInput) => Promise<void>
}

function sortByDateDescending<
  T extends {
    id: number
    activity_date?: string
    meeting_date?: string
    expense_date?: string
    uploaded_at?: string
  }
>(items: T[], dateKey: 'activity_date' | 'meeting_date' | 'expense_date' | 'uploaded_at'): T[] {
  return [...items].sort((first, second) => {
    const firstDate = first[dateKey] ?? ''
    const secondDate = second[dateKey] ?? ''
    return secondDate.localeCompare(firstDate) || second.id - first.id
  })
}

function sortReferencesByDateDescending(references: ProjectReference[]): ProjectReference[] {
  return [...references].sort(
    (first, second) => second.created_at.localeCompare(first.created_at) || second.id - first.id
  )
}

function sortTasksByDueDate(tasks: CollaboratorTask[]): CollaboratorTask[] {
  return [...tasks].sort(
    (first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id
  )
}

type Settled<T> = { ok: true; value: T } | { ok: false }

async function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await promise }
  } catch {
    return { ok: false }
  }
}

function sortProjectEvents(events: ProjectEvent[]): ProjectEvent[] {
  return [...events].sort(
    (first, second) =>
      first.event_date.localeCompare(second.event_date) ||
      first.event_time.localeCompare(second.event_time) ||
      first.id - second.id
  )
}

export function useProjectWorkspace(projectId: number): UseProjectWorkspaceResult {
  const [team, setTeam] = useState<ProjectCollaborator[]>([])
  const [allCollaborators, setAllCollaborators] = useState<Collaborator[]>([])
  const [meetings, setMeetings] = useState<MeetingReport[]>([])
  const [activities, setActivities] = useState<DailyActivity[]>([])
  const [documents, setDocuments] = useState<ProjectDocument[]>([])
  const [references, setReferences] = useState<ProjectReference[]>([])
  const [bureaucraticSteps, setBureaucraticSteps] = useState<BureaucraticStep[]>([])
  const [corrections, setCorrections] = useState<CorrectionRecord[]>([])
  const [expenses, setExpenses] = useState<ProjectExpense[]>([])
  const [tasks, setTasks] = useState<CollaboratorTask[]>([])
  const [events, setEvents] = useState<ProjectEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadWarnings, setLoadWarnings] = useState<string[]>([])
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let isActive = true

    async function loadWorkspace(): Promise<void> {
      const [
        collaboratorsResult,
        teamResult,
        meetingsResult,
        activitiesResult,
        documentsResult,
        expensesResult,
        tasksResult,
        eventsResult,
        referencesResult,
        bureaucraticStepsResult,
        correctionsResult
      ] = await Promise.all([
        settle(window.api.collaborators.list()),
        settle(window.api.projectWorkspace.team.list(projectId)),
        settle(window.api.projectWorkspace.meetings.list(projectId)),
        settle(window.api.projectWorkspace.activities.list(projectId)),
        settle(window.api.projectWorkspace.documents.list(projectId)),
        settle(window.api.projectWorkspace.expenses.list(projectId)),
        settle(window.api.projectWorkspace.tasks.list(projectId)),
        settle(window.api.projectWorkspace.events.list(projectId)),
        settle(window.api.projectWorkspace.references.list(projectId)),
        settle(window.api.projectWorkspace.bureaucracy.list(projectId)),
        settle(window.api.projectWorkspace.corrections.list(projectId))
      ])

      if (!isActive) return

      const failures: string[] = []
      if (collaboratorsResult.ok) setAllCollaborators(collaboratorsResult.value)
      else failures.push('colaboradores')
      if (teamResult.ok) setTeam(teamResult.value)
      else failures.push('equipe')
      if (meetingsResult.ok) setMeetings(sortByDateDescending(meetingsResult.value, 'meeting_date'))
      else failures.push('reuniões')
      if (activitiesResult.ok)
        setActivities(sortDailyActivitiesByDate(activitiesResult.value, 'desc'))
      else failures.push('atividades')
      if (documentsResult.ok)
        setDocuments(sortByDateDescending(documentsResult.value, 'uploaded_at'))
      else failures.push('documentos')
      if (expensesResult.ok) setExpenses(sortByDateDescending(expensesResult.value, 'expense_date'))
      else failures.push('despesas')
      if (tasksResult.ok) setTasks(sortTasksByDueDate(tasksResult.value))
      else failures.push('tarefas')
      if (eventsResult.ok) setEvents(sortProjectEvents(eventsResult.value))
      else failures.push('agenda')
      if (referencesResult.ok) setReferences(referencesResult.value)
      else failures.push('referências')
      if (bureaucraticStepsResult.ok) setBureaucraticSteps(bureaucraticStepsResult.value)
      else failures.push('etapas burocráticas')
      if (correctionsResult.ok) setCorrections(sortCorrectionsByDateTime(correctionsResult.value))
      else failures.push('correções')

      if (failures.length === 11) {
        setError('Não foi possível carregar os dados deste projeto.')
      } else {
        setLoadWarnings(failures)
      }
      setIsLoading(false)
    }

    void loadWorkspace()

    return () => {
      isActive = false
    }
  }, [projectId, loadAttempt])

  function retryLoad(): void {
    setError(null)
    setLoadWarnings([])
    setIsLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  const availableCollaborators = useMemo(() => {
    const assignedIds = new Set(team.map((collaborator) => collaborator.id))
    return allCollaborators.filter(
      (collaborator) => collaborator.is_active && !assignedIds.has(collaborator.id)
    )
  }, [allCollaborators, team])

  async function assignCollaborator(collaboratorId: number): Promise<void> {
    setIsSaving(true)
    try {
      const updatedTeam = await window.api.projectWorkspace.team.assign({
        project_id: projectId,
        collaborator_id: collaboratorId
      })
      setTeam(updatedTeam)
    } finally {
      setIsSaving(false)
    }
  }

  async function removeCollaborator(collaboratorId: number): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.team.remove({
        project_id: projectId,
        collaborator_id: collaboratorId
      })
      setTeam((current) => current.filter((collaborator) => collaborator.id !== collaboratorId))
    } finally {
      setIsSaving(false)
    }
  }

  async function createCollaborator(input: CreateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    try {
      const updatedTeam = await window.api.projectWorkspace.team.create({
        ...input,
        project_id: projectId
      })
      setTeam(updatedTeam)
      const refreshedCollaborators = await window.api.collaborators.list().catch(() => null)
      if (refreshedCollaborators !== null) {
        setAllCollaborators(refreshedCollaborators)
      }
    } finally {
      setIsSaving(false)
    }
  }

  async function updateCollaborator(input: UpdateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.collaborators.update(input)
      const [updatedTeam, updatedCollaborators] = await Promise.all([
        window.api.projectWorkspace.team.list(projectId),
        window.api.collaborators.list()
      ])
      setTeam(updatedTeam)
      setAllCollaborators(updatedCollaborators)
    } finally {
      setIsSaving(false)
    }
  }

  async function createMeeting(input: MeetingReportInput): Promise<void> {
    setIsSaving(true)
    try {
      const meeting = await window.api.projectWorkspace.meetings.create(input)
      setMeetings((current) => sortByDateDescending([...current, meeting], 'meeting_date'))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateMeeting(input: UpdateMeetingReportInput): Promise<void> {
    setIsSaving(true)
    try {
      const meeting = await window.api.projectWorkspace.meetings.update(input)
      setMeetings((current) =>
        sortByDateDescending(
          current.map((item) => (item.id === meeting.id ? meeting : item)),
          'meeting_date'
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteMeeting(input: DeleteMeetingReportInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.meetings.delete(input)
      setMeetings((current) => current.filter((meeting) => meeting.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function createActivity(input: DailyActivityInput): Promise<void> {
    setIsSaving(true)
    try {
      const activity = await window.api.projectWorkspace.activities.create(input)
      setActivities((current) => sortDailyActivitiesByDate([...current, activity], 'desc'))
    } finally {
      setIsSaving(false)
    }
  }

  async function importActivities(
    input: DailyActivityImportInput
  ): Promise<DailyActivityImportResult> {
    setIsSaving(true)
    try {
      const result = await window.api.projectWorkspace.activities.import(input)
      setActivities((current) => sortDailyActivitiesByDate([...current, ...result.created], 'desc'))
      return result
    } finally {
      setIsSaving(false)
    }
  }

  async function updateActivity(input: UpdateDailyActivityInput): Promise<void> {
    setIsSaving(true)
    try {
      const activity = await window.api.projectWorkspace.activities.update(input)
      setActivities((current) =>
        sortDailyActivitiesByDate(
          current.map((item) => (item.id === activity.id ? activity : item)),
          'desc'
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteActivity(input: DeleteDailyActivityInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.activities.delete(input)
      setActivities((current) => current.filter((activity) => activity.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function uploadDocument(input: UploadProjectDocumentInput): Promise<void> {
    setIsUploading(true)
    try {
      const uploadedDocuments = await window.api.projectWorkspace.documents.upload(input)
      if (uploadedDocuments.length > 0) {
        setDocuments((current) =>
          sortByDateDescending([...current, ...uploadedDocuments], 'uploaded_at')
        )
      }
    } finally {
      setIsUploading(false)
    }
  }

  async function attachDocument(input: AttachProjectDocumentInput): Promise<ProjectDocument> {
    const document = await window.api.projectWorkspace.documents.attach(input)
    setDocuments((current) => sortByDateDescending([...current, document], 'uploaded_at'))
    return document
  }

  async function deleteDocument(input: DeleteProjectDocumentInput): Promise<void> {
    await window.api.projectWorkspace.documents.delete(input)
    setDocuments((current) => current.filter((doc) => doc.id !== input.id))
  }

  async function openDocument(documentId: number): Promise<void> {
    await window.api.projectWorkspace.documents.open(documentId)
  }

  async function createExpense(input: ProjectExpenseInput): Promise<ProjectExpense> {
    setIsSaving(true)
    try {
      const expense = await window.api.projectWorkspace.expenses.create(input)
      setExpenses((current) => sortByDateDescending([...current, expense], 'expense_date'))
      return expense
    } finally {
      setIsSaving(false)
    }
  }

  async function updateExpense(input: UpdateProjectExpenseInput): Promise<ProjectExpense> {
    setIsSaving(true)
    try {
      const expense = await window.api.projectWorkspace.expenses.update(input)
      setExpenses((current) =>
        sortByDateDescending(
          current.map((item) => (item.id === expense.id ? expense : item)),
          'expense_date'
        )
      )
      return expense
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteExpense(input: DeleteProjectExpenseInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.expenses.delete(input)
      setExpenses((current) => current.filter((expense) => expense.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function createProjectEvent(input: ProjectEventInput): Promise<void> {
    setIsSaving(true)
    try {
      const event = await window.api.projectWorkspace.events.create(input)
      setEvents((current) => sortProjectEvents([...current, event]))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateProjectEvent(input: UpdateProjectEventInput): Promise<void> {
    setIsSaving(true)
    try {
      const event = await window.api.projectWorkspace.events.update(input)
      setEvents((current) =>
        sortProjectEvents(current.map((item) => (item.id === event.id ? event : item)))
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteProjectEvent(input: DeleteProjectEventInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.events.delete(input)
      setEvents((current) => current.filter((event) => event.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function createTask(input: CollaboratorTaskInput): Promise<void> {
    setIsSaving(true)
    try {
      const task = await window.api.projectWorkspace.tasks.create(input)
      setTasks((current) => sortTasksByDueDate([...current, task]))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateTask(input: UpdateCollaboratorTaskInput): Promise<void> {
    setIsSaving(true)
    try {
      const task = await window.api.projectWorkspace.tasks.update(input)
      setTasks((current) =>
        sortTasksByDueDate(current.map((item) => (item.id === task.id ? task : item)))
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteTask(input: DeleteCollaboratorTaskInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.tasks.delete(input)
      setTasks((current) => current.filter((task) => task.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateReference(input: UpdateProjectReferenceInput): Promise<ProjectReference> {
    const reference = await window.api.projectWorkspace.references.update(input)
    setReferences((current) => current.map((item) => (item.id === reference.id ? reference : item)))
    return reference
  }

  async function addReferenceLink(
    input: CreateProjectReferenceLinkInput
  ): Promise<ProjectReference> {
    const reference = await window.api.projectWorkspace.references.addLink(input)
    setReferences((current) => sortReferencesByDateDescending([...current, reference]))
    return reference
  }

  async function attachReferenceDocument(
    input: AttachProjectReferenceDocumentInput
  ): Promise<ProjectReference> {
    const reference = await window.api.projectWorkspace.references.attachDocument(input)
    setReferences((current) => sortReferencesByDateDescending([...current, reference]))
    return reference
  }

  async function deleteReference(input: DeleteProjectReferenceInput): Promise<void> {
    await window.api.projectWorkspace.references.delete(input)
    setReferences((current) => current.filter((reference) => reference.id !== input.id))
  }

  async function openReference(referenceId: number): Promise<void> {
    await window.api.projectWorkspace.references.open(referenceId)
  }

  async function createBureaucraticStep(input: BureaucraticStepInput): Promise<BureaucraticStep> {
    setIsSaving(true)
    try {
      const step = await window.api.projectWorkspace.bureaucracy.create(input)
      setBureaucraticSteps((current) => [step, ...current])
      return step
    } finally {
      setIsSaving(false)
    }
  }

  async function updateBureaucraticStep(
    input: UpdateBureaucraticStepInput
  ): Promise<BureaucraticStep> {
    setIsSaving(true)
    try {
      const step = await window.api.projectWorkspace.bureaucracy.update(input)
      setBureaucraticSteps((current) => current.map((item) => (item.id === step.id ? step : item)))
      return step
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteBureaucraticStep(input: DeleteBureaucraticStepInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.bureaucracy.delete(input)
      setBureaucraticSteps((current) => current.filter((step) => step.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  async function createCorrection(input: CorrectionRecordInput): Promise<CorrectionRecord> {
    setIsSaving(true)
    try {
      const record = await window.api.projectWorkspace.corrections.create(input)
      setCorrections((current) => sortCorrectionsByDateTime([...current, record]))
      return record
    } finally {
      setIsSaving(false)
    }
  }

  async function updateCorrection(input: UpdateCorrectionRecordInput): Promise<CorrectionRecord> {
    setIsSaving(true)
    try {
      const record = await window.api.projectWorkspace.corrections.update(input)
      setCorrections((current) =>
        sortCorrectionsByDateTime(current.map((item) => (item.id === record.id ? record : item)))
      )
      return record
    } finally {
      setIsSaving(false)
    }
  }

  async function deleteCorrection(input: DeleteCorrectionRecordInput): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.corrections.delete(input)
      setCorrections((current) => current.filter((record) => record.id !== input.id))
    } finally {
      setIsSaving(false)
    }
  }

  return {
    team,
    availableCollaborators,
    meetings,
    activities,
    documents,
    references,
    bureaucraticSteps,
    corrections,
    expenses,
    tasks,
    events,
    isLoading,
    isSaving,
    isUploading,
    error,
    loadWarnings,
    retryLoad,
    assignCollaborator,
    createCollaborator,
    updateCollaborator,
    removeCollaborator,
    createMeeting,
    updateMeeting,
    deleteMeeting,
    createActivity,
    importActivities,
    updateActivity,
    deleteActivity,
    uploadDocument,
    attachDocument,
    deleteDocument,
    openDocument,
    createExpense,
    updateExpense,
    deleteExpense,
    createProjectEvent,
    updateProjectEvent,
    deleteProjectEvent,
    createTask,
    updateTask,
    deleteTask,
    updateReference,
    addReferenceLink,
    attachReferenceDocument,
    deleteReference,
    openReference,
    createBureaucraticStep,
    updateBureaucraticStep,
    deleteBureaucraticStep,
    createCorrection,
    updateCorrection,
    deleteCorrection
  }
}
