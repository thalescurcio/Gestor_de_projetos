import { useMemo, useState } from 'react'
import type {
  BureaucraticStep,
  BureaucraticStepInput,
  BureaucraticStepStatus,
  DeleteBureaucraticStepInput,
  UpdateBureaucraticStepInput
} from '../../../../shared/project-workspace'
import { formatDateBR, getErrorMessage } from '../../utils/formatters'
import { ConfirmDialog } from '../ConfirmDialog'

interface ProjectBureaucracyTabProps {
  projectId: number
  steps: BureaucraticStep[]
  isSaving: boolean
  onCreate: (input: BureaucraticStepInput) => Promise<BureaucraticStep>
  onUpdate: (input: UpdateBureaucraticStepInput) => Promise<BureaucraticStep>
  onDelete: (input: DeleteBureaucraticStepInput) => Promise<void>
  highlightedItemId?: number | null
}

const statusOptions: { value: BureaucraticStepStatus; label: string }[] = [
  { value: 'pending', label: 'Pendente' },
  { value: 'in_progress', label: 'Em andamento' },
  { value: 'completed', label: 'Concluído' }
]

const statusSortOrder: Record<BureaucraticStepStatus, number> = {
  pending: 0,
  in_progress: 1,
  completed: 2
}

function getStatusLabel(status: BureaucraticStepStatus): string {
  return statusOptions.find((option) => option.value === status)?.label ?? status
}

function parseStatus(value: string): BureaucraticStepStatus | null {
  const match = statusOptions.find((option) => option.value === value)
  return match ? match.value : null
}

export function ProjectBureaucracyTab({
  projectId,
  steps,
  isSaving,
  onCreate,
  onUpdate,
  onDelete,
  highlightedItemId = null
}: ProjectBureaucracyTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingStep, setEditingStep] = useState<BureaucraticStep | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<BureaucraticStepStatus>('pending')
  const [dueDate, setDueDate] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | BureaucraticStepStatus>('all')
  const [error, setError] = useState<string | null>(null)
  const [stepToDelete, setStepToDelete] = useState<BureaucraticStep | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)

  const isFormDirty = editingStep
    ? title !== editingStep.title ||
      description !== editingStep.description ||
      status !== editingStep.status ||
      dueDate !== (editingStep.due_date ?? '')
    : title.trim() !== '' || description.trim() !== '' || dueDate !== ''

  function handleCancelForm(): void {
    if (isFormDirty) {
      setIsDiscardConfirmOpen(true)
    } else {
      closeForm()
    }
  }

  const summary = useMemo(() => {
    let pending = 0
    let inProgress = 0
    let completed = 0
    for (const step of steps) {
      if (step.status === 'pending') pending += 1
      else if (step.status === 'in_progress') inProgress += 1
      else completed += 1
    }
    return { total: steps.length, pending, inProgress, completed }
  }, [steps])

  const visibleSteps = useMemo(() => {
    const filtered =
      statusFilter === 'all' ? steps : steps.filter((step) => step.status === statusFilter)
    return [...filtered].sort((first, second) => {
      const statusDiff = statusSortOrder[first.status] - statusSortOrder[second.status]
      if (statusDiff !== 0) return statusDiff
      if (first.due_date && second.due_date) {
        return first.due_date.localeCompare(second.due_date) || second.id - first.id
      }
      if (first.due_date) return -1
      if (second.due_date) return 1
      return second.id - first.id
    })
  }, [steps, statusFilter])

  function openCreateForm(): void {
    setEditingStep(null)
    setTitle('')
    setDescription('')
    setStatus('pending')
    setDueDate('')
    setError(null)
    setIsFormOpen(true)
  }

  function openEditForm(step: BureaucraticStep): void {
    setEditingStep(step)
    setTitle(step.title)
    setDescription(step.description)
    setStatus(step.status)
    setDueDate(step.due_date ?? '')
    setError(null)
    setIsFormOpen(true)
  }

  function closeForm(): void {
    setIsFormOpen(false)
    setEditingStep(null)
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setError('Informe o título da etapa burocrática.')
      return
    }

    const payload: BureaucraticStepInput = {
      project_id: projectId,
      title: trimmedTitle,
      description: description.trim(),
      status,
      due_date: dueDate.trim() === '' ? null : dueDate.trim()
    }

    try {
      if (editingStep) {
        await onUpdate({ ...payload, id: editingStep.id })
      } else {
        await onCreate(payload)
      }
      closeForm()
    } catch (cause) {
      setError(
        getErrorMessage(cause, 'Não foi possível salvar a etapa burocrática. Tente novamente.')
      )
    }
  }

  async function handleStatusChange(step: BureaucraticStep, nextValue: string): Promise<void> {
    const nextStatus = parseStatus(nextValue)
    if (!nextStatus || nextStatus === step.status) return

    setError(null)
    try {
      await onUpdate({
        id: step.id,
        project_id: projectId,
        title: step.title,
        description: step.description,
        status: nextStatus,
        due_date: step.due_date
      })
    } catch (cause) {
      setError(
        getErrorMessage(cause, 'Não foi possível atualizar o status da etapa. Tente novamente.')
      )
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!stepToDelete) return
    setDeleteError(null)
    try {
      await onDelete({ id: stepToDelete.id, project_id: projectId })
      if (editingStep?.id === stepToDelete.id) closeForm()
      setStepToDelete(null)
    } catch (cause) {
      setDeleteError(
        getErrorMessage(cause, 'Não foi possível excluir a etapa burocrática. Tente novamente.')
      )
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="bureaucracy-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="bureaucracy-heading">Checklist burocrático</h3>
          <p>Acompanhe alvarás, registros, certificações e exigências regulatórias do projeto.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova etapa
          </button>
        )}
      </div>

      <div className="bureaucracy-toolbar">
        <div className="bureaucracy-summary" aria-label="Resumo das etapas burocráticas">
          <span className="bureaucracy-count">Total: {summary.total}</span>
          <span className="task-status is-pending">Pendentes: {summary.pending}</span>
          <span className="task-status is-in_progress">Em andamento: {summary.inProgress}</span>
          <span className="task-status is-completed">Concluídas: {summary.completed}</span>
        </div>

        <div className="bureaucracy-filter">
          <label htmlFor="bureaucracy-status-filter">Filtrar:</label>
          <select
            id="bureaucracy-status-filter"
            value={statusFilter}
            onChange={(event) => {
              const value = event.target.value
              if (value === 'all') {
                setStatusFilter('all')
              } else {
                const parsed = parseStatus(value)
                if (parsed) setStatusFilter(parsed)
              }
            }}
          >
            <option value="all">Todas</option>
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingStep ? 'Editar etapa burocrática' : 'Nova etapa burocrática'}</h4>
          <div className="workspace-form-grid workspace-form-grid-three">
            <div className="form-field">
              <label htmlFor="bureaucracy-title">Título</label>
              <input
                id="bureaucracy-title"
                type="text"
                value={title}
                placeholder="Ex.: Registro no INPI, Alvará, Anatel"
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="bureaucracy-status">Status</label>
              <select
                id="bureaucracy-status"
                value={status}
                onChange={(event) => {
                  const next = parseStatus(event.target.value)
                  if (next) setStatus(next)
                }}
                disabled={isSaving}
              >
                {statusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="bureaucracy-due-date">Prazo (opcional)</label>
              <input
                id="bureaucracy-due-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="bureaucracy-description">Observações (opcional)</label>
            <textarea
              id="bureaucracy-description"
              rows={2}
              value={description}
              placeholder="Detalhes do protocolo, órgão responsável ou documentos exigidos..."
              onChange={(event) => setDescription(event.target.value)}
              disabled={isSaving}
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isSaving}
              onClick={handleCancelForm}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : editingStep ? 'Salvar alterações' : 'Adicionar etapa'}
            </button>
          </div>
        </form>
      )}

      {!isFormOpen && error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}

      {steps.length === 0 ? (
        <p className="notice empty-notice">Nenhuma etapa burocrática cadastrada neste projeto.</p>
      ) : visibleSteps.length === 0 ? (
        <p className="notice empty-notice">Nenhuma etapa encontrada para o filtro selecionado.</p>
      ) : (
        <ul className="collaborator-task-list bureaucracy-list">
          {visibleSteps.map((step) => (
            <li
              key={step.id}
              id={highlightedItemId === step.id ? `highlighted-item-${step.id}` : undefined}
              className={highlightedItemId === step.id ? 'is-highlighted' : undefined}
            >
              <div className="collaborator-task-content">
                <div className="collaborator-task-summary">
                  <strong>{step.title}</strong>
                  <span className={`task-status is-${step.status}`}>
                    {getStatusLabel(step.status)}
                  </span>
                </div>
                {step.description && <p>{step.description}</p>}
                {step.due_date && (
                  <time dateTime={step.due_date}>Prazo: {formatDateBR(step.due_date)}</time>
                )}
              </div>

              <div className="bureaucracy-item-actions">
                <label className="visually-hidden" htmlFor={`bureaucracy-step-status-${step.id}`}>
                  Status de {step.title}
                </label>
                <select
                  id={`bureaucracy-step-status-${step.id}`}
                  value={step.status}
                  disabled={isSaving}
                  onChange={(event) => void handleStatusChange(step, event.target.value)}
                >
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={isSaving}
                  onClick={() => openEditForm(step)}
                  aria-label={`Editar etapa: ${step.title}`}
                >
                  Editar
                </button>
                <button
                  className="danger-button"
                  type="button"
                  aria-label={`Excluir etapa: ${step.title}`}
                  disabled={isSaving}
                  onClick={() => {
                    setDeleteError(null)
                    setStepToDelete(step)
                  }}
                >
                  Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas da etapa serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => {
            setIsDiscardConfirmOpen(false)
            closeForm()
          }}
          onClose={() => setIsDiscardConfirmOpen(false)}
        />
      )}

      {stepToDelete && (
        <ConfirmDialog
          title="Excluir etapa burocrática"
          message={
            <>
              Excluir a etapa <strong>{stepToDelete.title}</strong>? Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={deleteError}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            setStepToDelete(null)
            setDeleteError(null)
          }}
        />
      )}
    </section>
  )
}
