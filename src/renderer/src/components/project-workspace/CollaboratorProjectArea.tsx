import { useMemo, useRef, useState } from 'react'
import {
  formatCurrencyBRL,
  formatDateBR,
  formatHoursWorked,
  getErrorMessage,
  getTimeRangeDurationHours,
  getTodayIsoDate,
  roundCurrency
} from '../../utils/formatters'
import { parseDailyActivityFile } from '../../utils/daily-activity-import'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityImportInput,
  DailyActivityImportResult,
  DailyActivityImportRow,
  DailyActivityInput,
  DeleteCollaboratorTaskInput,
  DeleteDailyActivityInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'
import type { ProjectCollaborator } from '../../../../shared/project-workspace'
import type { DailyActivityImportSource } from '../../utils/daily-activity-import'
import { ConfirmDialog } from '../ConfirmDialog'
import { FilterBar } from '../FilterBar'
import { matchesSearchTerm } from '../../utils/period-filter'
import {
  filterDailyActivities,
  summarizeDailyActivities,
  type ActivityPeriodPreset,
  type ActivitySortDirection
} from '../../utils/daily-activity-filter'
import { DailyActivityFilterBar } from './DailyActivityFilterBar'

interface CollaboratorProjectAreaProps {
  projectId: number
  collaborator: ProjectCollaborator
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onSaveActivity: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onImportActivities: (input: DailyActivityImportInput) => Promise<DailyActivityImportResult>
  onSaveTask: (input: CollaboratorTaskInput | UpdateCollaboratorTaskInput) => Promise<void>
  onDeleteActivity: (input: DeleteDailyActivityInput) => Promise<void>
  onDeleteTask: (input: DeleteCollaboratorTaskInput) => Promise<void>
  highlightedTaskId?: number | null
  onBack: () => void
}

type TaskStatus = CollaboratorTask['status']
const maximumActivityImportFileSize = 25 * 1024 * 1024
const activityDescriptionPreviewLength = 180

const taskStatusLabels: Record<TaskStatus, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  completed: 'Concluída'
}

function getActivityImportRowErrors(activity: DailyActivityImportRow): {
  date: boolean
  title: boolean
  hours: boolean
  description: boolean
} {
  return {
    date: activity.activity_date === '',
    title: activity.title.trim() === '',
    hours: !Number.isFinite(activity.hours_worked) || activity.hours_worked < 0,
    description: activity.description.trim() === ''
  }
}

function namesMatch(first: string, second: string): boolean {
  const normalize = (value: string): string =>
    value
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  return normalize(first) === normalize(second)
}

export function CollaboratorProjectArea({
  projectId,
  collaborator,
  activities,
  tasks,
  isSaving,
  onSaveActivity,
  onImportActivities,
  onSaveTask,
  onDeleteActivity,
  onDeleteTask,
  highlightedTaskId = null,
  onBack
}: CollaboratorProjectAreaProps): React.JSX.Element {
  const [activityDate, setActivityDate] = useState(getTodayIsoDate)
  const [activityTitle, setActivityTitle] = useState('')
  const [activityDescription, setActivityDescription] = useState('')
  const [activityHoursWorked, setActivityHoursWorked] = useState('0')
  const [activityStartTime, setActivityStartTime] = useState('')
  const [activityEndTime, setActivityEndTime] = useState('')
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [isActivityDescriptionExpanded, setIsActivityDescriptionExpanded] = useState(false)
  const [expandedActivityDescriptionIds, setExpandedActivityDescriptionIds] = useState<Set<number>>(
    () => new Set()
  )
  const [activityError, setActivityError] = useState<string | null>(null)
  const [discardTarget, setDiscardTarget] = useState<'activity' | 'task' | null>(null)
  const [activityToDelete, setActivityToDelete] = useState<DailyActivity | null>(null)
  const [activityDeleteError, setActivityDeleteError] = useState<string | null>(null)
  const [taskToDelete, setTaskToDelete] = useState<CollaboratorTask | null>(null)
  const [taskDeleteError, setTaskDeleteError] = useState<string | null>(null)
  const [activityImportPreview, setActivityImportPreview] = useState<
    DailyActivityImportRow[] | null
  >(null)
  const [activityImportFileName, setActivityImportFileName] = useState('')
  const [activityImportSource, setActivityImportSource] =
    useState<DailyActivityImportSource | null>(null)
  const [detectedCollaboratorName, setDetectedCollaboratorName] = useState<string | null>(null)
  const [confirmedPdfCollaborator, setConfirmedPdfCollaborator] = useState(false)
  const [activityImportError, setActivityImportError] = useState<string | null>(null)
  const [activityImportSummary, setActivityImportSummary] = useState<string | null>(null)
  const [activityImportProgress, setActivityImportProgress] = useState('')
  const [isReadingActivityFile, setIsReadingActivityFile] = useState(false)
  const [isImportingActivities, setIsImportingActivities] = useState(false)
  const activityImportInput = useRef<HTMLInputElement>(null)
  const [activityFilterPeriodPreset, setActivityFilterPeriodPreset] =
    useState<ActivityPeriodPreset>('all')
  const [activityFilterStartDate, setActivityFilterStartDate] = useState('')
  const [activityFilterEndDate, setActivityFilterEndDate] = useState('')
  const [activityFilterSearch, setActivityFilterSearch] = useState('')
  const [activityFilterSortDirection, setActivityFilterSortDirection] =
    useState<ActivitySortDirection>('desc')
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [taskDueDate, setTaskDueDate] = useState(getTodayIsoDate)
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('pending')
  const [editingTask, setEditingTask] = useState<CollaboratorTask | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)
  const [taskSearch, setTaskSearch] = useState('')
  const [taskStatusFilter, setTaskStatusFilter] = useState<'all' | TaskStatus>('all')

  const collaboratorActivityCount = useMemo(
    () => activities.filter((activity) => activity.collaborator_id === collaborator.id).length,
    [activities, collaborator.id]
  )

  const collaboratorActivities = useMemo(
    () =>
      filterDailyActivities(activities, {
        collaboratorId: collaborator.id,
        periodPreset: activityFilterPeriodPreset,
        customStartDate: activityFilterStartDate,
        customEndDate: activityFilterEndDate,
        search: activityFilterSearch,
        sortDirection: activityFilterSortDirection
      }),
    [
      activities,
      collaborator.id,
      activityFilterPeriodPreset,
      activityFilterStartDate,
      activityFilterEndDate,
      activityFilterSearch,
      activityFilterSortDirection
    ]
  )

  const collaboratorActivitySummary = useMemo(
    () => summarizeDailyActivities(collaboratorActivities),
    [collaboratorActivities]
  )

  const hasActiveActivityFilters =
    activityFilterPeriodPreset !== 'all' ||
    activityFilterSearch.trim() !== '' ||
    activityFilterSortDirection !== 'desc'

  function clearActivityFilters(): void {
    setActivityFilterPeriodPreset('all')
    setActivityFilterStartDate('')
    setActivityFilterEndDate('')
    setActivityFilterSearch('')
    setActivityFilterSortDirection('desc')
  }

  const collaboratorTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.collaborator_id === collaborator.id)
        .sort(
          (first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id
        ),
    [collaborator.id, tasks]
  )

  const filteredTasks = useMemo(
    () =>
      collaboratorTasks.filter(
        (task) =>
          (taskStatusFilter === 'all' || task.status === taskStatusFilter) &&
          matchesSearchTerm(taskSearch, task.title, task.description)
      ),
    [collaboratorTasks, taskStatusFilter, taskSearch]
  )

  const hasActiveTaskFilters = taskStatusFilter !== 'all' || taskSearch.trim() !== ''

  function clearTaskFilters(): void {
    setTaskSearch('')
    setTaskStatusFilter('all')
  }

  const todayIsoDate = getTodayIsoDate()

  const activityImportTotals = useMemo(() => {
    if (!activityImportPreview) return null
    return activityImportPreview.reduce(
      (totals, activity) => ({
        hours: totals.hours + activity.hours_worked,
        payment:
          totals.payment + roundCurrency(activity.hours_worked * collaborator.default_hourly_rate)
      }),
      { hours: 0, payment: 0 }
    )
  }, [activityImportPreview, collaborator.default_hourly_rate])

  const activityImportRowErrors = useMemo(
    () => activityImportPreview?.map(getActivityImportRowErrors) ?? null,
    [activityImportPreview]
  )

  const invalidActivityImportRows = useMemo(
    () =>
      (activityImportRowErrors ?? []).flatMap((errors, index) =>
        errors.date || errors.title || errors.hours || errors.description ? [index + 1] : []
      ),
    [activityImportRowErrors]
  )

  const isActivityEditingDirty =
    editingActivity !== null &&
    (activityDate !== editingActivity.activity_date ||
      activityStartTime !== (editingActivity.start_time ?? '') ||
      activityEndTime !== (editingActivity.end_time ?? '') ||
      activityTitle !== editingActivity.title ||
      activityDescription !== editingActivity.description ||
      Number(activityHoursWorked) !== editingActivity.hours_worked)

  function handleCancelActivityEdit(): void {
    if (isActivityEditingDirty) {
      setDiscardTarget('activity')
    } else {
      resetActivityForm()
    }
  }

  function resetActivityForm(): void {
    setActivityDate(getTodayIsoDate())
    setActivityTitle('')
    setActivityDescription('')
    setActivityHoursWorked('0')
    setActivityStartTime('')
    setActivityEndTime('')
    setEditingActivity(null)
    setIsActivityDescriptionExpanded(false)
    setActivityError(null)
  }

  function openActivityForEdit(activity: DailyActivity): void {
    setActivityDate(activity.activity_date)
    setActivityTitle(activity.title)
    setActivityDescription(activity.description)
    setActivityHoursWorked(activity.hours_worked.toString())
    setActivityStartTime(activity.start_time ?? '')
    setActivityEndTime(activity.end_time ?? '')
    setEditingActivity(activity)
    setIsActivityDescriptionExpanded(false)
    setActivityError(null)
  }

  function toggleActivityDescription(activityId: number): void {
    setExpandedActivityDescriptionIds((current) => {
      const next = new Set(current)
      if (next.has(activityId)) {
        next.delete(activityId)
      } else {
        next.add(activityId)
      }
      return next
    })
  }

  function isActivityDescriptionLong(description: string): boolean {
    return description.length > activityDescriptionPreviewLength
  }

  function getActivityDescriptionPreview(description: string): string {
    return `${description.slice(0, activityDescriptionPreviewLength).trimEnd()}…`
  }

  function handleActivityStartTimeChange(value: string): void {
    setActivityStartTime(value)
    const duration = getTimeRangeDurationHours(value, activityEndTime)
    if (duration !== null) setActivityHoursWorked(String(duration))
  }

  function handleActivityEndTimeChange(value: string): void {
    setActivityEndTime(value)
    const duration = getTimeRangeDurationHours(activityStartTime, value)
    if (duration !== null) setActivityHoursWorked(String(duration))
  }

  async function handleActivitySubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setActivityError(null)

    if (!activityTitle.trim()) {
      setActivityError('Informe o título da atividade.')
      return
    }
    if (!activityDescription.trim()) {
      setActivityError('Descreva o que foi feito nesta data.')
      return
    }
    if ((activityStartTime === '') !== (activityEndTime === '')) {
      setActivityError('Informe o horário de início e de término, ou deixe ambos vazios.')
      return
    }
    if (
      activityStartTime &&
      activityEndTime &&
      getTimeRangeDurationHours(activityStartTime, activityEndTime) === null
    ) {
      setActivityError('O horário de término deve ser posterior ao horário de início.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        collaborator_id: collaborator.id,
        activity_date: activityDate,
        start_time: activityStartTime || null,
        end_time: activityEndTime || null,
        title: activityTitle.trim(),
        description: activityDescription.trim(),
        hours_worked: Number(activityHoursWorked)
      }
      await onSaveActivity(editingActivity ? { ...input, id: editingActivity.id } : input)
      resetActivityForm()
    } catch (cause) {
      setActivityError(getErrorMessage(cause, 'Não foi possível registrar a atividade.'))
    }
  }

  async function handleActivityImportFileChange(
    event: React.ChangeEvent<HTMLInputElement>
  ): Promise<void> {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    setActivityImportError(null)
    setActivityImportSummary(null)
    setActivityImportPreview(null)
    setActivityImportFileName('')
    setActivityImportSource(null)
    setDetectedCollaboratorName(null)
    setConfirmedPdfCollaborator(false)

    if (!file) return
    if (file.size > maximumActivityImportFileSize) {
      setActivityImportError('O arquivo deve ter no máximo 25 MB.')
      return
    }

    setIsReadingActivityFile(true)
    setActivityImportProgress('Preparando a leitura do arquivo.')
    try {
      const parsedFile = await parseDailyActivityFile(file, setActivityImportProgress)
      setActivityImportFileName(file.name)
      setActivityImportSource(parsedFile.source)
      setDetectedCollaboratorName(parsedFile.detectedCollaboratorName)
      setActivityImportPreview(parsedFile.activities)
    } catch (cause) {
      setActivityImportError(getErrorMessage(cause, 'Não foi possível ler o arquivo selecionado.'))
    } finally {
      setIsReadingActivityFile(false)
      setActivityImportProgress('')
    }
  }

  async function handleActivityImport(): Promise<void> {
    if (!activityImportPreview) return
    if (invalidActivityImportRows.length > 0) {
      setActivityImportError(
        `Corrija as linhas ${invalidActivityImportRows.join(', ')} antes de importar.`
      )
      return
    }
    if (activityImportSource?.startsWith('PDF') && !confirmedPdfCollaborator) {
      setActivityImportError(
        'Confirme que as atividades do PDF pertencem ao colaborador selecionado.'
      )
      return
    }
    setActivityImportError(null)
    setIsImportingActivities(true)

    try {
      const result = await onImportActivities({
        project_id: projectId,
        collaborator_id: collaborator.id,
        activities: activityImportPreview
      })
      const createdLabel =
        result.created.length === 1 ? 'atividade importada' : 'atividades importadas'
      const skippedLabel =
        result.skipped_duplicates === 1 ? 'duplicata ignorada' : 'duplicatas ignoradas'
      setActivityImportSummary(
        `${result.created.length} ${createdLabel}${
          result.skipped_duplicates > 0 ? `; ${result.skipped_duplicates} ${skippedLabel}` : ''
        }.`
      )
      setActivityImportPreview(null)
      setActivityImportFileName('')
      setActivityImportSource(null)
      setDetectedCollaboratorName(null)
      setConfirmedPdfCollaborator(false)
    } catch (cause) {
      setActivityImportError(getErrorMessage(cause, 'Não foi possível importar as atividades.'))
    } finally {
      setIsImportingActivities(false)
    }
  }

  function cancelActivityImport(): void {
    setActivityImportPreview(null)
    setActivityImportFileName('')
    setActivityImportSource(null)
    setDetectedCollaboratorName(null)
    setConfirmedPdfCollaborator(false)
    setActivityImportError(null)
    setActivityImportSummary(null)
  }

  function updateActivityImportRow(index: number, updates: Partial<DailyActivityImportRow>): void {
    setActivityImportError(null)
    setActivityImportPreview(
      (current) =>
        current?.map((activity, activityIndex) =>
          activityIndex === index ? { ...activity, ...updates } : activity
        ) ?? null
    )
  }

  function removeActivityImportRow(index: number): void {
    setActivityImportError(null)
    setActivityImportPreview(
      (current) => current?.filter((_, activityIndex) => activityIndex !== index) ?? null
    )
  }

  const isTaskFormDirty = editingTask
    ? taskTitle !== editingTask.title ||
      taskDescription !== editingTask.description ||
      taskDueDate !== editingTask.due_date ||
      taskStatus !== editingTask.status
    : taskTitle.trim() !== '' || taskDescription.trim() !== ''

  function handleCancelTaskForm(): void {
    if (isTaskFormDirty) {
      setDiscardTarget('task')
    } else {
      resetTaskForm()
    }
  }

  function handleConfirmDiscard(): Promise<void> {
    const target = discardTarget
    setDiscardTarget(null)
    if (target === 'activity') resetActivityForm()
    else if (target === 'task') resetTaskForm()
    return Promise.resolve()
  }

  function resetTaskForm(): void {
    setIsTaskFormOpen(false)
    setTaskTitle('')
    setTaskDescription('')
    setTaskDueDate(getTodayIsoDate())
    setTaskStatus('pending')
    setEditingTask(null)
    setTaskError(null)
  }

  function openNewTaskForm(): void {
    setEditingTask(null)
    setTaskTitle('')
    setTaskDescription('')
    setTaskDueDate(getTodayIsoDate())
    setTaskStatus('pending')
    setTaskError(null)
    setIsTaskFormOpen(true)
  }

  function openTaskForEdit(task: CollaboratorTask): void {
    setEditingTask(task)
    setTaskTitle(task.title)
    setTaskDescription(task.description)
    setTaskDueDate(task.due_date)
    setTaskStatus(task.status)
    setTaskError(null)
    setIsTaskFormOpen(true)
  }

  async function handleTaskSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setTaskError(null)

    if (!taskTitle.trim()) {
      setTaskError('Informe a tarefa.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        collaborator_id: collaborator.id,
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        due_date: taskDueDate,
        status: taskStatus
      }
      await onSaveTask(editingTask ? { ...input, id: editingTask.id } : input)
      resetTaskForm()
    } catch (cause) {
      setTaskError(getErrorMessage(cause, 'Não foi possível salvar a tarefa.'))
    }
  }

  async function handleConfirmDeleteActivity(): Promise<void> {
    if (!activityToDelete) return
    setActivityDeleteError(null)
    try {
      await onDeleteActivity({ id: activityToDelete.id, project_id: projectId })
      if (editingActivity?.id === activityToDelete.id) resetActivityForm()
      setActivityToDelete(null)
    } catch (cause) {
      setActivityDeleteError(getErrorMessage(cause, 'Não foi possível excluir a atividade.'))
    }
  }

  async function handleConfirmDeleteTask(): Promise<void> {
    if (!taskToDelete) return
    setTaskDeleteError(null)
    try {
      await onDeleteTask({ id: taskToDelete.id, project_id: projectId })
      if (editingTask?.id === taskToDelete.id) resetTaskForm()
      setTaskToDelete(null)
    } catch (cause) {
      setTaskDeleteError(getErrorMessage(cause, 'Não foi possível excluir a tarefa.'))
    }
  }

  return (
    <div className="collaborator-area">
      <header className="collaborator-area-heading">
        <div>
          <button className="workspace-back-button" type="button" onClick={onBack}>
            Voltar para a equipe
          </button>
          <h3>Área de {collaborator.name}</h3>
          <p>{collaborator.role}</p>
        </div>
      </header>

      <section className="projects-panel" aria-labelledby="collaborator-activity-heading">
        <div className="panel-heading workspace-panel-heading">
          <h4 id="collaborator-activity-heading">O que já fez</h4>
          {!editingActivity && (
            <button
              className="secondary-button"
              type="button"
              disabled={isSaving || isReadingActivityFile || isImportingActivities}
              onClick={() => activityImportInput.current?.click()}
            >
              Importar arquivo
            </button>
          )}
        </div>

        <input
          ref={activityImportInput}
          className="visually-hidden"
          type="file"
          accept=".csv,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          aria-label="Selecionar arquivo CSV, Excel ou PDF de atividades"
          onChange={handleActivityImportFileChange}
        />
        <p className="activity-import-help">
          Aceita CSV, Excel (.xlsx, primeira aba) e PDF com texto ou digitalizado. Organize as
          colunas em data, horas trabalhadas e descrição; a leitura de PDFs digitalizados usa OCR
          local em português.
        </p>
        {isReadingActivityFile && (
          <p className="notice activity-import-progress" role="status" aria-live="polite">
            {activityImportProgress || 'Lendo arquivo...'}
          </p>
        )}
        {activityImportError && (
          <p className="notice error-notice" role="alert">
            {activityImportError}
          </p>
        )}
        {activityImportSummary && (
          <p className="notice activity-import-success" role="status">
            {activityImportSummary}
          </p>
        )}
        {activityImportPreview && activityImportTotals && (
          <div className="activity-import-preview">
            <div className="activity-import-summary">
              <div>
                <strong>
                  Prévia: {activityImportFileName} · {activityImportSource}
                </strong>
                <p>
                  {activityImportPreview.length} atividades ·{' '}
                  {formatHoursWorked(activityImportTotals.hours)}h · valor/hora de{' '}
                  {formatCurrencyBRL(collaborator.default_hourly_rate)} · estimativa se todas forem
                  importadas: {formatCurrencyBRL(activityImportTotals.payment)}
                </p>
                {invalidActivityImportRows.length > 0 && (
                  <p className="form-error" role="alert">
                    Corrija as linhas {invalidActivityImportRows.join(', ')} antes de importar:
                    data, título, descrição e horas iguais ou maiores que zero são obrigatórios.
                  </p>
                )}
              </div>
              <div className="workspace-form-actions">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={isSaving || isReadingActivityFile || isImportingActivities}
                  onClick={cancelActivityImport}
                >
                  Cancelar
                </button>
                <button
                  className="primary-button"
                  type="button"
                  disabled={
                    isSaving ||
                    isReadingActivityFile ||
                    isImportingActivities ||
                    activityImportPreview.length === 0 ||
                    invalidActivityImportRows.length > 0 ||
                    (activityImportSource?.startsWith('PDF') && !confirmedPdfCollaborator)
                  }
                  onClick={handleActivityImport}
                >
                  {isImportingActivities ? 'Importando...' : 'Importar atividades'}
                </button>
              </div>
            </div>
            {activityImportSource?.startsWith('PDF') && (
              <label className="activity-import-confirmation">
                <input
                  type="checkbox"
                  checked={confirmedPdfCollaborator}
                  onChange={(event) => setConfirmedPdfCollaborator(event.target.checked)}
                  disabled={isSaving || isImportingActivities}
                />
                <span>
                  {detectedCollaboratorName &&
                  !namesMatch(detectedCollaboratorName, collaborator.name)
                    ? `O PDF identifica ${detectedCollaboratorName}, mas a área aberta é de ${collaborator.name}. Confirmo que devo vincular essas atividades a ${collaborator.name}.`
                    : `Confirmo que as atividades deste PDF pertencem a ${collaborator.name}.`}
                </span>
              </label>
            )}
            <div className="table-wrapper activity-import-table-wrapper">
              <table className="workspace-table activity-import-table">
                <thead>
                  <tr>
                    <th scope="col">Data</th>
                    <th scope="col">Horas</th>
                    <th scope="col">Título</th>
                    <th scope="col">Atividade</th>
                    <th scope="col">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {activityImportPreview.map((activity, index) => (
                    <tr key={`${activity.activity_date}-${index}`}>
                      <td>
                        <input
                          type="date"
                          aria-label={`Data da atividade ${index + 1}`}
                          aria-invalid={activityImportRowErrors?.[index]?.date ?? false}
                          value={activity.activity_date}
                          disabled={isSaving || isImportingActivities}
                          onChange={(event) =>
                            updateActivityImportRow(index, { activity_date: event.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          aria-label={`Horas da atividade ${index + 1}`}
                          aria-invalid={activityImportRowErrors?.[index]?.hours ?? false}
                          min="0"
                          step="0.01"
                          value={activity.hours_worked}
                          disabled={isSaving || isImportingActivities}
                          onChange={(event) =>
                            updateActivityImportRow(index, {
                              hours_worked: Number(event.target.value)
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          aria-label={`Título da atividade ${index + 1}`}
                          aria-invalid={activityImportRowErrors?.[index]?.title ?? false}
                          maxLength={200}
                          value={activity.title}
                          disabled={isSaving || isImportingActivities}
                          onChange={(event) =>
                            updateActivityImportRow(index, { title: event.target.value })
                          }
                        />
                      </td>
                      <td className="activity-description">
                        <textarea
                          aria-label={`Descrição da atividade ${index + 1}`}
                          aria-invalid={activityImportRowErrors?.[index]?.description ?? false}
                          rows={2}
                          value={activity.description}
                          disabled={isSaving || isImportingActivities}
                          onChange={(event) =>
                            updateActivityImportRow(index, { description: event.target.value })
                          }
                        />
                      </td>
                      <td>
                        <button
                          className="secondary-button activity-import-remove"
                          type="button"
                          aria-label={`Remover atividade ${index + 1} da importação`}
                          disabled={isSaving || isImportingActivities}
                          onClick={() => removeActivityImportRow(index)}
                        >
                          Remover
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <form className="workspace-form" onSubmit={handleActivitySubmit}>
          <h5>{editingActivity ? 'Editar atividade' : 'Registrar atividade realizada'}</h5>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="collaborator-activity-date">Data</label>
              <input
                id="collaborator-activity-date"
                type="date"
                value={activityDate}
                onChange={(event) => setActivityDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-activity-hours-worked">Horas trabalhadas</label>
              <input
                id="collaborator-activity-hours-worked"
                type="number"
                min="0"
                step="0.01"
                value={activityHoursWorked}
                onChange={(event) => setActivityHoursWorked(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-activity-start-time">Horário de início (opcional)</label>
              <input
                id="collaborator-activity-start-time"
                type="time"
                step="60"
                value={activityStartTime}
                onChange={(event) => handleActivityStartTimeChange(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-activity-end-time">Horário de término (opcional)</label>
              <input
                id="collaborator-activity-end-time"
                type="time"
                step="60"
                value={activityEndTime}
                onChange={(event) => handleActivityEndTimeChange(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="collaborator-activity-title">Título da atividade</label>
            <input
              id="collaborator-activity-title"
              type="text"
              maxLength={200}
              value={activityTitle}
              onChange={(event) => setActivityTitle(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <div className="form-field-label-row">
              <label htmlFor="collaborator-activity-description">O que foi feito</label>
              <button
                className="description-toggle-button"
                type="button"
                onClick={() => setIsActivityDescriptionExpanded((current) => !current)}
                aria-expanded={isActivityDescriptionExpanded}
                aria-controls="collaborator-activity-description"
                disabled={isSaving}
              >
                {isActivityDescriptionExpanded ? 'Recolher' : 'Expandir'}
              </button>
            </div>
            <textarea
              id="collaborator-activity-description"
              rows={isActivityDescriptionExpanded ? 10 : 3}
              value={activityDescription}
              onChange={(event) => setActivityDescription(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          {activityError && (
            <p className="form-error" role="alert">
              {activityError}
            </p>
          )}
          <div className="workspace-form-actions">
            {editingActivity && (
              <button
                className="secondary-button"
                type="button"
                onClick={handleCancelActivityEdit}
                disabled={isSaving}
              >
                Cancelar edição
              </button>
            )}
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving
                ? 'Salvando...'
                : editingActivity
                  ? 'Salvar atividade'
                  : 'Registrar atividade'}
            </button>
          </div>
        </form>

        {collaboratorActivityCount > 0 && (
          <>
            <DailyActivityFilterBar
              idPrefix="collaborator-activity-filter"
              periodPreset={activityFilterPeriodPreset}
              onPeriodPresetChange={setActivityFilterPeriodPreset}
              customStartDate={activityFilterStartDate}
              customEndDate={activityFilterEndDate}
              onCustomStartDateChange={setActivityFilterStartDate}
              onCustomEndDateChange={setActivityFilterEndDate}
              search={activityFilterSearch}
              onSearchChange={setActivityFilterSearch}
              sortDirection={activityFilterSortDirection}
              onSortDirectionChange={setActivityFilterSortDirection}
              onClearFilters={hasActiveActivityFilters ? clearActivityFilters : undefined}
            />
            {collaboratorActivities.length > 0 && (
              <p className="activity-filter-summary" role="status">
                {collaboratorActivitySummary.count}{' '}
                {collaboratorActivitySummary.count === 1 ? 'atividade' : 'atividades'} ·{' '}
                {formatHoursWorked(collaboratorActivitySummary.totalHours)}h ·{' '}
                {formatCurrencyBRL(collaboratorActivitySummary.totalPayment)}
                {hasActiveActivityFilters ? ' no filtro atual' : ` de ${collaborator.name}`}
              </p>
            )}
          </>
        )}

        {collaboratorActivities.length === 0 ? (
          <p className="notice empty-notice">
            {collaboratorActivityCount === 0
              ? 'Nenhuma atividade registrada para este colaborador.'
              : 'Nenhuma atividade encontrada neste filtro. Ajuste o período ou a busca.'}
          </p>
        ) : (
          <ul className="collaborator-activity-list">
            {collaboratorActivities.map((activity) => (
              <li key={activity.id}>
                <div>
                  <time dateTime={activity.activity_date}>
                    {formatDateBR(activity.activity_date)}
                    {activity.start_time && activity.end_time
                      ? ` · ${activity.start_time}–${activity.end_time}`
                      : ''}
                  </time>
                  <p className="activity-title">{activity.title}</p>
                  <p>
                    {expandedActivityDescriptionIds.has(activity.id) ||
                    !isActivityDescriptionLong(activity.description)
                      ? activity.description
                      : getActivityDescriptionPreview(activity.description)}
                  </p>
                  {isActivityDescriptionLong(activity.description) && (
                    <div className="activity-description-toggle">
                      <button
                        className="description-toggle-button"
                        type="button"
                        onClick={() => toggleActivityDescription(activity.id)}
                        aria-expanded={expandedActivityDescriptionIds.has(activity.id)}
                        aria-label={`${
                          expandedActivityDescriptionIds.has(activity.id) ? 'Recolher' : 'Expandir'
                        } descrição da atividade de ${formatDateBR(activity.activity_date)}`}
                      >
                        {expandedActivityDescriptionIds.has(activity.id)
                          ? 'Recolher descrição'
                          : 'Expandir descrição'}
                      </button>
                    </div>
                  )}
                  <p>
                    {formatHoursWorked(activity.hours_worked)}h -{' '}
                    {formatCurrencyBRL(activity.total_payment)}
                  </p>
                </div>
                <div className="table-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => openActivityForEdit(activity)}
                    disabled={isSaving}
                    aria-label={`Editar atividade de ${formatDateBR(activity.activity_date)}`}
                  >
                    Editar
                  </button>
                  <button
                    className="danger-button"
                    type="button"
                    aria-label={`Excluir atividade de ${formatDateBR(activity.activity_date)}`}
                    onClick={() => {
                      setActivityDeleteError(null)
                      setActivityToDelete(activity)
                    }}
                    disabled={isSaving}
                  >
                    Excluir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="projects-panel" aria-labelledby="collaborator-tasks-heading">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h4 id="collaborator-tasks-heading">O que deve fazer</h4>
            <p>Atribuições futuras com prazo e acompanhamento de status.</p>
          </div>
          {!isTaskFormOpen && (
            <button className="primary-button" type="button" onClick={openNewTaskForm}>
              Nova tarefa
            </button>
          )}
        </div>

        {isTaskFormOpen && (
          <form className="workspace-form" onSubmit={handleTaskSubmit}>
            <h5>{editingTask ? 'Editar tarefa' : 'Adicionar tarefa'}</h5>
            <div className="workspace-form-grid workspace-form-grid-three">
              <div className="form-field">
                <label htmlFor="collaborator-task-title">Tarefa</label>
                <input
                  id="collaborator-task-title"
                  type="text"
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="collaborator-task-due-date">Prazo</label>
                <input
                  id="collaborator-task-due-date"
                  type="date"
                  value={taskDueDate}
                  onChange={(event) => setTaskDueDate(event.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="collaborator-task-status">Status</label>
                <select
                  id="collaborator-task-status"
                  value={taskStatus}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value === 'pending' || value === 'in_progress' || value === 'completed') {
                      setTaskStatus(value)
                    }
                  }}
                  disabled={isSaving}
                >
                  <option value="pending">Pendente</option>
                  <option value="in_progress">Em andamento</option>
                  <option value="completed">Concluída</option>
                </select>
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-task-description">Detalhes</label>
              <textarea
                id="collaborator-task-description"
                rows={3}
                value={taskDescription}
                onChange={(event) => setTaskDescription(event.target.value)}
                disabled={isSaving}
              />
            </div>
            {taskError && (
              <p className="form-error" role="alert">
                {taskError}
              </p>
            )}
            <div className="workspace-form-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={handleCancelTaskForm}
                disabled={isSaving}
              >
                Cancelar
              </button>
              <button className="primary-button" type="submit" disabled={isSaving}>
                {isSaving ? 'Salvando...' : editingTask ? 'Salvar alterações' : 'Salvar tarefa'}
              </button>
            </div>
          </form>
        )}

        {collaboratorTasks.length > 0 && (
          <>
            <FilterBar
              idPrefix="collaborator-task-filter"
              search={taskSearch}
              onSearchChange={setTaskSearch}
              searchLabel="Buscar tarefa"
              searchPlaceholder="Título ou detalhes"
              onClearFilters={hasActiveTaskFilters ? clearTaskFilters : undefined}
            >
              <div className="form-field">
                <label htmlFor="collaborator-task-filter-status">Status</label>
                <select
                  id="collaborator-task-filter-status"
                  value={taskStatusFilter}
                  onChange={(event) => {
                    const value = event.target.value
                    if (
                      value === 'all' ||
                      value === 'pending' ||
                      value === 'in_progress' ||
                      value === 'completed'
                    ) {
                      setTaskStatusFilter(value)
                    }
                  }}
                >
                  <option value="all">Todos os status</option>
                  <option value="pending">Pendente</option>
                  <option value="in_progress">Em andamento</option>
                  <option value="completed">Concluída</option>
                </select>
              </div>
            </FilterBar>
            {filteredTasks.length > 0 && hasActiveTaskFilters && (
              <p className="filter-summary" role="status">
                {filteredTasks.length} {filteredTasks.length === 1 ? 'tarefa' : 'tarefas'} no filtro
                atual
              </p>
            )}
          </>
        )}

        {collaboratorTasks.length === 0 ? (
          <p className="notice empty-notice">Nenhuma tarefa atribuída a este colaborador.</p>
        ) : filteredTasks.length === 0 ? (
          <p className="notice empty-notice">Nenhuma tarefa encontrada neste filtro.</p>
        ) : (
          <ul className="collaborator-task-list">
            {filteredTasks.map((task) => (
              <li
                key={task.id}
                id={highlightedTaskId === task.id ? `highlighted-item-${task.id}` : undefined}
                className={highlightedTaskId === task.id ? 'is-highlighted' : undefined}
              >
                <div className="collaborator-task-content">
                  <div className="collaborator-task-summary">
                    <strong>{task.title}</strong>
                    <span className={`task-status is-${task.status}`}>
                      {taskStatusLabels[task.status]}
                    </span>
                    {task.status !== 'completed' && task.due_date < todayIsoDate && (
                      <span className="task-status is-overdue">Atrasada</span>
                    )}
                  </div>
                  {task.description && <p>{task.description}</p>}
                  <time dateTime={task.due_date}>Prazo: {formatDateBR(task.due_date)}</time>
                </div>
                <div className="table-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => openTaskForEdit(task)}
                    disabled={isSaving}
                    aria-label={`Editar tarefa: ${task.title}`}
                  >
                    Editar
                  </button>
                  <button
                    className="danger-button"
                    type="button"
                    aria-label={`Excluir tarefa: ${task.title}`}
                    onClick={() => {
                      setTaskDeleteError(null)
                      setTaskToDelete(task)
                    }}
                    disabled={isSaving}
                  >
                    Excluir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {discardTarget && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={handleConfirmDiscard}
          onClose={() => setDiscardTarget(null)}
        />
      )}

      {activityToDelete && (
        <ConfirmDialog
          title="Excluir atividade"
          message={
            <>
              Excluir a atividade de <strong>{formatDateBR(activityToDelete.activity_date)}</strong>{' '}
              ({activityToDelete.description})? As horas e o pagamento dela sairão dos totais. Esta
              ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={activityDeleteError}
          onConfirm={handleConfirmDeleteActivity}
          onClose={() => {
            setActivityToDelete(null)
            setActivityDeleteError(null)
          }}
        />
      )}

      {taskToDelete && (
        <ConfirmDialog
          title="Excluir tarefa"
          message={
            <>
              Excluir a tarefa <strong>{taskToDelete.title}</strong>? Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={taskDeleteError}
          onConfirm={handleConfirmDeleteTask}
          onClose={() => {
            setTaskToDelete(null)
            setTaskDeleteError(null)
          }}
        />
      )}
    </div>
  )
}
