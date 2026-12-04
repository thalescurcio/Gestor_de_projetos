import { useMemo, useState } from 'react'
import {
  formatCurrencyBRL,
  formatDateBR,
  formatHoursWorked,
  getErrorMessage,
  getTodayIsoDate
} from '../../utils/formatters'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'
import type { ProjectCollaborator } from '../../../../shared/project-workspace'

interface CollaboratorProjectAreaProps {
  projectId: number
  collaborator: ProjectCollaborator
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onSaveActivity: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onSaveTask: (input: CollaboratorTaskInput | UpdateCollaboratorTaskInput) => Promise<void>
  onBack: () => void
}

type TaskStatus = CollaboratorTask['status']

const taskStatusLabels: Record<TaskStatus, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  completed: 'Concluída'
}

export function CollaboratorProjectArea({
  projectId,
  collaborator,
  activities,
  tasks,
  isSaving,
  onSaveActivity,
  onSaveTask,
  onBack
}: CollaboratorProjectAreaProps): React.JSX.Element {
  const [activityDate, setActivityDate] = useState(getTodayIsoDate)
  const [activityDescription, setActivityDescription] = useState('')
  const [activityHoursWorked, setActivityHoursWorked] = useState('0')
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [activityError, setActivityError] = useState<string | null>(null)
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [taskDueDate, setTaskDueDate] = useState(getTodayIsoDate)
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('pending')
  const [editingTask, setEditingTask] = useState<CollaboratorTask | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)

  const collaboratorActivities = useMemo(
    () =>
      activities
        .filter((activity) => activity.collaborator_id === collaborator.id)
        .sort(
          (first, second) =>
            second.activity_date.localeCompare(first.activity_date) || second.id - first.id
        ),
    [activities, collaborator.id]
  )

  const collaboratorTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.collaborator_id === collaborator.id)
        .sort(
          (first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id
        ),
    [collaborator.id, tasks]
  )

  function resetActivityForm(): void {
    setActivityDate(getTodayIsoDate())
    setActivityDescription('')
    setActivityHoursWorked('0')
    setEditingActivity(null)
    setActivityError(null)
  }

  function openActivityForEdit(activity: DailyActivity): void {
    setActivityDate(activity.activity_date)
    setActivityDescription(activity.description)
    setActivityHoursWorked(activity.hours_worked.toString())
    setEditingActivity(activity)
    setActivityError(null)
  }

  async function handleActivitySubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setActivityError(null)

    try {
      const input = {
        project_id: projectId,
        collaborator_id: collaborator.id,
        activity_date: activityDate,
        description: activityDescription.trim(),
        hours_worked: Number(activityHoursWorked)
      }
      await onSaveActivity(editingActivity ? { ...input, id: editingActivity.id } : input)
      resetActivityForm()
    } catch (cause) {
      setActivityError(getErrorMessage(cause, 'Não foi possível registrar a atividade.'))
    }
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
        <div className="panel-heading">
          <h4 id="collaborator-activity-heading">O que já fez</h4>
        </div>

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
          </div>
          <div className="form-field">
            <label htmlFor="collaborator-activity-description">O que foi feito</label>
            <textarea
              id="collaborator-activity-description"
              rows={3}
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
                onClick={resetActivityForm}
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

        {collaboratorActivities.length === 0 ? (
          <p className="notice empty-notice">Nenhuma atividade registrada para este colaborador.</p>
        ) : (
          <ul className="collaborator-activity-list">
            {collaboratorActivities.map((activity) => (
              <li key={activity.id}>
                <div>
                  <time dateTime={activity.activity_date}>
                    {formatDateBR(activity.activity_date)}
                  </time>
                  <p>{activity.description}</p>
                  <p>
                    {formatHoursWorked(activity.hours_worked)}h -{' '}
                    {formatCurrencyBRL(activity.total_payment)}
                  </p>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openActivityForEdit(activity)}
                  disabled={isSaving}
                >
                  Editar
                </button>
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
                onClick={resetTaskForm}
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

        {collaboratorTasks.length === 0 ? (
          <p className="notice empty-notice">Nenhuma tarefa atribuída a este colaborador.</p>
        ) : (
          <ul className="collaborator-task-list">
            {collaboratorTasks.map((task) => (
              <li key={task.id}>
                <div className="collaborator-task-content">
                  <div className="collaborator-task-summary">
                    <strong>{task.title}</strong>
                    <span className={`task-status is-${task.status}`}>
                      {taskStatusLabels[task.status]}
                    </span>
                  </div>
                  {task.description && <p>{task.description}</p>}
                  <time dateTime={task.due_date}>Prazo: {formatDateBR(task.due_date)}</time>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openTaskForEdit(task)}
                  disabled={isSaving}
                >
                  Editar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
