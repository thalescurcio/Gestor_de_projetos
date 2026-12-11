import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'

interface CollaboratorFormDialogProps {
  collaborator?: Collaborator
  isSaving: boolean
  onClose: () => void
  onSave: (input: CreateCollaboratorInput | UpdateCollaboratorInput) => Promise<void>
}

export function CollaboratorFormDialog({
  collaborator,
  isSaving,
  onClose,
  onSave
}: CollaboratorFormDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(collaborator?.name ?? '')
  const [email, setEmail] = useState(collaborator?.email ?? '')
  const [role, setRole] = useState(collaborator?.role ?? '')
  const [hourlyRate, setHourlyRate] = useState(collaborator?.default_hourly_rate.toString() ?? '0')
  const [isActive, setIsActive] = useState(collaborator?.is_active ?? true)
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

    const trimmedName = name.trim()
    const trimmedEmail = email.trim()
    const trimmedRole = role.trim()

    if (!trimmedName) {
      setError('Informe o nome do colaborador.')
      return
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Informe um e-mail válido para o colaborador.')
      return
    }
    if (!trimmedRole) {
      setError('Informe a função do colaborador.')
      return
    }

    const parsedHourlyRate = Number(hourlyRate)
    if (!Number.isFinite(parsedHourlyRate) || parsedHourlyRate < 0) {
      setError('Informe um valor por hora igual ou maior que zero.')
      return
    }

    try {
      const input = {
        name: trimmedName,
        email: trimmedEmail,
        role: trimmedRole,
        default_hourly_rate: parsedHourlyRate,
        is_active: isActive
      }

      await onSave(collaborator ? { ...input, id: collaborator.id } : input)
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o colaborador. Tente novamente.'
      )
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog collaborator-dialog"
      aria-labelledby="collaborator-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) onClose()
      }}
    >
      <form className="project-form collaborator-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="collaborator-dialog-title">
              {collaborator ? 'Editar Colaborador' : 'Novo Colaborador'}
            </h2>
            <p>
              {collaborator
                ? 'Atualize os dados do colaborador.'
                : 'Preencha os dados para adicionar um colaborador.'}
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
            <label htmlFor="collaborator-name">Nome</label>
            <input
              id="collaborator-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-email">E-mail</label>
            <input
              id="collaborator-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-role">Função</label>
            <input
              id="collaborator-role"
              name="role"
              type="text"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-hourly-rate">Valor/Hora</label>
            <input
              id="collaborator-hourly-rate"
              name="default_hourly_rate"
              type="number"
              min="0"
              step="0.01"
              value={hourlyRate}
              onChange={(event) => setHourlyRate(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-status">Status</label>
            <select
              id="collaborator-status"
              name="is_active"
              value={isActive ? 'active' : 'inactive'}
              onChange={(event) => setIsActive(event.target.value === 'active')}
              disabled={isSaving}
            >
              <option value="active">Ativo</option>
              <option value="inactive">Inativo</option>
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
          <button className="primary-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Salvando...' : 'Salvar'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
