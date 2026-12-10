import { useEffect, useMemo, useState } from 'react'
import type { Collaborator, CreateCollaboratorInput } from '../../../shared/collaborator'
import type {
  AttachProjectDocumentInput,
  AttachProjectReferenceDocumentInput,
  BureaucraticStep,
  BureaucraticStepInput,
  CollaboratorTask,
  CollaboratorTaskInput,
  CreateProjectReferenceLinkInput,
  DailyActivity,
  DailyActivityImportInput,
  DailyActivityImportResult,
  DailyActivityInput,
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
  UpdateDailyActivityInput,
  UpdateMeetingReportInput,
  UpdateProjectExpenseInput,
  UploadProjectDocumentInput
} from '../../../shared/project-workspace'
import { sortDailyActivitiesByDate } from '../utils/daily-activity-filter'

interface UseProjectWorkspaceResult {
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  meetings: MeetingReport[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  references: ProjectReference[]
  bureaucraticSteps: BureaucraticStep[]
  expenses: ProjectExpense[]
  tasks: CollaboratorTask[]
  events: ProjectEvent[]
  isLoading: boolean
  isSaving: boolean
  isUploading: boolean
  error: string | null
  assignCollaborator: (collaboratorId: number) => Promise<void>
  createCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  removeCollaborator: (collaboratorId: number) => Promise<void>
  createMeeting: (input: MeetingReportInput) => Promise<void>
  updateMeeting: (input: UpdateMeetingReportInput) => Promise<void>
  createActivity: (input: DailyActivityInput) => Promise<void>
  importActivities: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  updateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  uploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  attachDocument: (input: AttachProjectDocumentInput) => Promise<ProjectDocument>
  deleteDocument: (input: DeleteProjectDocumentInput) => Promise<void>
  openDocument: (documentId: number) => Promise<void>
  createExpense: (input: ProjectExpenseInput) => Promise<ProjectExpense>
  updateExpense: (input: UpdateProjectExpenseInput) => Promise<ProjectExpense>
  deleteExpense: (input: DeleteProjectExpenseInput) => Promise<void>
  createProjectEvent: (input: ProjectEventInput) => Promise<void>
  deleteProjectEvent: (input: DeleteProjectEventInput) => Promise<void>
  createTask: (input: CollaboratorTaskInput) => Promise<void>
  updateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
  addReferenceLink: (input: CreateProjectReferenceLinkInput) => Promise<ProjectReference>
  attachReferenceDocument: (input: AttachProjectReferenceDocumentInput) => Promise<ProjectReference>
  deleteReference: (input: DeleteProjectReferenceInput) => Promise<void>
  openReference: (referenceId: number) => Promise<void>
  createBureaucraticStep: (input: BureaucraticStepInput) => Promise<BureaucraticStep>
  updateBureaucraticStep: (input: UpdateBureaucraticStepInput) => Promise<BureaucraticStep>
  deleteBureaucraticStep: (input: DeleteBureaucraticStepInput) => Promise<void>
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
  const [expenses, setExpenses] = useState<ProjectExpense[]>([])
  const [tasks, setTasks] = useState<CollaboratorTask[]>([])
  const [events, setEvents] = useState<ProjectEvent[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isActive = true

    Promise.all([
      window.api.collaborators.list(),
      window.api.projectWorkspace.team.list(projectId),
      window.api.projectWorkspace.meetings.list(projectId),
      window.api.projectWorkspace.activities.list(projectId),
      window.api.projectWorkspace.documents.list(projectId),
      window.api.projectWorkspace.expenses.list(projectId),
      window.api.projectWorkspace.tasks.list(projectId),
      window.api.projectWorkspace.events.list(projectId),
      window.api.projectWorkspace.references.list(projectId),
      window.api.projectWorkspace.bureaucracy.list(projectId)
    ])
      .then(
        ([
          collaborators,
          loadedTeam,
          loadedMeetings,
          loadedActivities,
          loadedDocuments,
          loadedExpenses,
          loadedTasks,
          loadedEvents,
          loadedReferences,
          loadedBureaucraticSteps
        ]) => {
          if (!isActive) return
          setAllCollaborators(collaborators)
          setTeam(loadedTeam)
          setMeetings(sortByDateDescending(loadedMeetings, 'meeting_date'))
          setActivities(sortDailyActivitiesByDate(loadedActivities, 'desc'))
          setDocuments(sortByDateDescending(loadedDocuments, 'uploaded_at'))
          setExpenses(sortByDateDescending(loadedExpenses, 'expense_date'))
          setTasks(sortTasksByDueDate(loadedTasks))
          setEvents(sortProjectEvents(loadedEvents))
          setReferences(loadedReferences)
          setBureaucraticSteps(loadedBureaucraticSteps)
        }
      )
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao carregar os dados deste projeto.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [projectId])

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
      const [updatedTeam, updatedCollaborators] = await Promise.all([
        window.api.projectWorkspace.team.create({
          ...input,
          project_id: projectId
        }),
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

  async function uploadDocument(input: UploadProjectDocumentInput): Promise<void> {
    setIsUploading(true)
    try {
      const document = await window.api.projectWorkspace.documents.upload(input)
      if (document) {
        setDocuments((current) => sortByDateDescending([...current, document], 'uploaded_at'))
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

  return {
    team,
    availableCollaborators,
    meetings,
    activities,
    documents,
    references,
    bureaucraticSteps,
    expenses,
    tasks,
    events,
    isLoading,
    isSaving,
    isUploading,
    error,
    assignCollaborator,
    createCollaborator,
    removeCollaborator,
    createMeeting,
    updateMeeting,
    createActivity,
    importActivities,
    updateActivity,
    uploadDocument,
    attachDocument,
    deleteDocument,
    openDocument,
    createExpense,
    updateExpense,
    deleteExpense,
    createProjectEvent,
    deleteProjectEvent,
    createTask,
    updateTask,
    addReferenceLink,
    attachReferenceDocument,
    deleteReference,
    openReference,
    createBureaucraticStep,
    updateBureaucraticStep,
    deleteBureaucraticStep
  }
}
