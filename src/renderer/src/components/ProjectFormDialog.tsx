import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type {
  CreateProjectInput,
  Project,
  ProjectStatus,
  UpdateProjectInput
} from '../../../shared/project'

interface ProjectFormDialogProps {
  isSaving: boolean
  project?: Project
  onClose: () => void
  onSave: (input: CreateProjectInput | UpdateProjectInput) => Promise<void>
}

const projectStatuses: ProjectStatus[] = ['Ativo', 'Pausado', 'Concluído']

function isProjectStatus(value: string): value is ProjectStatus {
  return projectStatuses.some((projectStatus) => projectStatus === value)
}

function getInitialStatus(status: string | undefined): ProjectStatus | '' {
  switch (status) {
    case undefined:
      return 'Ativo'
    case 'Ativo':
    case 'active':
      return 'Ativo'
    case 'Pausado':
    case 'paused':
      return 'Pausado'
    case 'Concluído':
    case 'completed':
      return 'Concluído'
    default:
      return ''
  }
}

export function ProjectFormDialog({
  isSaving,
  project,
  onClose,
  onSave
}: ProjectFormDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [status, setStatus] = useState<ProjectStatus | ''>(getInitialStatus(project?.status))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('input, select, textarea')?.focus()

    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Informe o nome do projeto.')
      return
    }

    if (!isProjectStatus(status)) {
      setError('Selecione um status válido para o projeto.')
      return
    }

    try {
      const input = { name: name.trim(), description: description.trim(), status }
      await onSave(project ? { ...input, id: project.id } : input)
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o projeto. Tente novamente.'
      )
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="project-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) onClose()
      }}
    >
      <form className="project-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="project-dialog-title">{project ? 'Editar Projeto' : 'Novo Projeto'}</h2>
            <p>
              {project
                ? 'Atualize os dados do projeto.'
                : 'Preencha os dados para adicionar um projeto à lista.'}
            </p>
          </div>
          <button
            className="dialog-close-button"
            type="button"
            onClick={onClose}
            disabled={isSaving}
          >
            Fechar
          </button>
        </header>

        <div className="form-fields">
          <div className="form-field">
            <label htmlFor="project-name">Nome</label>
            <input
              id="project-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="project-description">Descrição</label>
            <textarea
              id="project-description"
              name="description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="project-status">Status</label>
            <select
              id="project-status"
              name="status"
              required
              value={status}
              onChange={(event) => {
                if (isProjectStatus(event.target.value)) setStatus(event.target.value)
              }}
              disabled={isSaving}
            >
              {status === '' && (
                <option value="" disabled>
                  Selecione um status
                </option>
              )}
              {projectStatuses.map((projectStatus) => (
                <option key={projectStatus} value={projectStatus}>
                  {projectStatus}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isSaving}>
            Cancelar
          </button>
          <button className="primary-button project-save-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Salvando...' : 'Salvar'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
