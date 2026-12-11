import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

interface ConfirmDialogProps {
  title: string
  message: ReactNode
  confirmLabel?: string
  busyLabel?: string
  isBusy: boolean
  error: string | null
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Excluir',
  busyLabel = 'Excluindo...',
  isBusy,
  error,
  onConfirm,
  onClose
}: ConfirmDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = `confirm-dialog-title-${useId().replace(/:/g, '')}`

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
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!isBusy) onClose()
      }}
    >
      <div className="project-form">
        <header className="dialog-header">
          <div>
            <h2 id={titleId}>{title}</h2>
          </div>
          <button className="dialog-close-button" type="button" onClick={onClose} disabled={isBusy}>
            Fechar
          </button>
        </header>

        <div className="delete-project-warning">
          <p>{message}</p>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isBusy}>
            Cancelar
          </button>
          <button
            className="danger-button"
            type="button"
            onClick={() => void onConfirm()}
            disabled={isBusy}
          >
            {isBusy ? busyLabel : confirmLabel}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
