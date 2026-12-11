import { useEffect, useRef } from 'react'
import type { Project } from '../../../shared/project'

interface DeleteProjectDialogProps {
  project: Project
  isDeleting: boolean
  error: string | null
  onConfirm: () => Promise<void>
  onClose: () => void
}

const deletedItems = [
  'Despesas e comprovantes anexados',
  'Atividades do diário e pagamentos registrados',
  'Relatórios de reunião',
  'Eventos da agenda',
  'Etapas burocráticas',
  'Vínculos e tarefas da equipe',
  'Cotações de peças',
  'Documentos, links e arquivos anexados do projeto'
]

export function DeleteProjectDialog({
  project,
  isDeleting,
  error,
  onConfirm,
  onClose
}: DeleteProjectDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('.dialog-actions .secondary-button')?.focus()

    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="delete-project-dialog-title"
      aria-describedby="delete-project-dialog-warning"
      onCancel={(event) => {
        event.preventDefault()
        if (!isDeleting) onClose()
      }}
    >
      <div className="project-form">
        <header className="dialog-header">
          <div>
            <h2 id="delete-project-dialog-title">Excluir Projeto</h2>
            <p>
              Tem certeza que deseja excluir o projeto <strong>{project.name}</strong>?
            </p>
          </div>
          <button
            className="dialog-close-button"
            type="button"
            onClick={onClose}
            disabled={isDeleting}
          >
            Fechar
          </button>
        </header>

        <div id="delete-project-dialog-warning" className="delete-project-warning">
          <p>Todos os dados abaixo serão apagados permanentemente:</p>
          <ul>
            {deletedItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>
            <strong>Esta ação é irreversível.</strong>
          </p>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancelar
          </button>
          <button
            className="danger-button"
            type="button"
            onClick={() => void onConfirm()}
            disabled={isDeleting}
          >
            {isDeleting ? 'Excluindo...' : 'Excluir Projeto'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
