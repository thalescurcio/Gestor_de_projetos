import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { ApiServiceStatus, ApiSettingsStatus } from '../../../shared/settings'
import { getErrorMessage } from '../utils/formatters'

interface ApiSettingsDialogProps {
  onClose: () => void
}

function formatServiceStatus(service: ApiServiceStatus): string {
  if (!service.configured) return 'Não configurada'
  if (service.valid === true) return 'Válida'
  if (service.valid === false) return 'Inválida'
  return 'Não verificada'
}

export function ApiSettingsDialog({ onClose }: ApiSettingsDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState<ApiSettingsStatus | null>(null)
  const [isLoadingStatus, setIsLoadingStatus] = useState(true)
  const [isChecking, setIsChecking] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [serpApiKey, setSerpApiKey] = useState('')
  const [melhorEnvioToken, setMelhorEnvioToken] = useState('')
  const [mercadoLivreToken, setMercadoLivreToken] = useState('')
  const [environment, setEnvironment] = useState<'sandbox' | 'production'>('sandbox')
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('input, select, textarea')?.focus()

    let isActive = true
    window.api.settings
      .getStatus()
      .then((loadedStatus) => {
        if (!isActive) return
        setStatus(loadedStatus)
        setEnvironment(
          loadedStatus.melhorEnvio.environment === 'production' ? 'production' : 'sandbox'
        )
      })
      .catch((cause: unknown) => {
        if (isActive) {
          setError(getErrorMessage(cause, 'Não foi possível verificar as conexões.'))
        }
      })
      .finally(() => {
        if (isActive) setIsLoadingStatus(false)
      })

    return () => {
      isActive = false
      if (dialog.open) dialog.close()
    }
  }, [])

  async function handleCheckConnections(): Promise<void> {
    setIsChecking(true)
    setError(null)
    try {
      const refreshedStatus = await window.api.settings.getStatus()
      setStatus(refreshedStatus)
      setEnvironment(
        refreshedStatus.melhorEnvio.environment === 'production' ? 'production' : 'sandbox'
      )
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível verificar as conexões.'))
    } finally {
      setIsChecking(false)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    setSuccessMessage(null)
    setIsSaving(true)
    try {
      const updatedStatus = await window.api.settings.saveKeys({
        ...(serpApiKey.trim() !== '' ? { serpApiKey: serpApiKey.trim() } : {}),
        ...(melhorEnvioToken.trim() !== '' ? { melhorEnvioToken: melhorEnvioToken.trim() } : {}),
        ...(mercadoLivreToken.trim() !== '' ? { mercadoLivreToken: mercadoLivreToken.trim() } : {}),
        melhorEnvioEnvironment: environment
      })
      setStatus(updatedStatus)
      setSerpApiKey('')
      setMelhorEnvioToken('')
      setMercadoLivreToken('')
      setSuccessMessage(
        'Configurações salvas. Clique em “Verificar conexões” para testar as chaves.'
      )
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar as configurações.'))
    } finally {
      setIsSaving(false)
    }
  }

  const isBusy = isSaving || isChecking

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="api-settings-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isBusy) onClose()
      }}
    >
      <form className="project-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="api-settings-dialog-title">Configurações de APIs</h2>
            <p>Chaves de busca de produtos e cálculo de frete usadas pelo aplicativo.</p>
          </div>
          <button className="dialog-close-button" type="button" onClick={onClose} disabled={isBusy}>
            Fechar
          </button>
        </header>

        {isLoadingStatus ? (
          <p className="notice" role="status">
            Verificando conexões...
          </p>
        ) : (
          status && (
            <div className="form-fields" aria-label="Status das conexões">
              <p>
                <strong>SerpApi (busca de produtos):</strong> {formatServiceStatus(status.serpApi)}
              </p>
              <p>
                <strong>Melhor Envio (frete):</strong> {formatServiceStatus(status.melhorEnvio)} ·
                ambiente {status.melhorEnvio.environment}
              </p>
              <p>
                <strong>Mercado Livre:</strong> {formatServiceStatus(status.mercadoLivre)}
              </p>
            </div>
          )
        )}

        <div className="form-fields">
          <div className="form-field">
            <label htmlFor="settings-serpapi-key">Chave da SerpApi</label>
            <input
              id="settings-serpapi-key"
              type="password"
              value={serpApiKey}
              onChange={(event) => setSerpApiKey(event.target.value)}
              placeholder={status?.serpApi.configured ? 'Chave atual salva — vazio mantém' : ''}
              autoComplete="off"
              disabled={isBusy}
            />
          </div>
          <div className="form-field">
            <label htmlFor="settings-melhor-envio-token">Token do Melhor Envio</label>
            <input
              id="settings-melhor-envio-token"
              type="password"
              value={melhorEnvioToken}
              onChange={(event) => setMelhorEnvioToken(event.target.value)}
              placeholder={status?.melhorEnvio.configured ? 'Token atual salvo — vazio mantém' : ''}
              autoComplete="off"
              disabled={isBusy}
            />
          </div>
          <div className="form-field">
            <label htmlFor="settings-melhor-envio-environment">Ambiente do Melhor Envio</label>
            <select
              id="settings-melhor-envio-environment"
              value={environment}
              onChange={(event) =>
                setEnvironment(event.target.value === 'production' ? 'production' : 'sandbox')
              }
              disabled={isBusy}
            >
              <option value="sandbox">Sandbox (testes)</option>
              <option value="production">Produção</option>
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="settings-mercadolivre-token">Token do Mercado Livre (opcional)</label>
            <input
              id="settings-mercadolivre-token"
              type="password"
              value={mercadoLivreToken}
              onChange={(event) => setMercadoLivreToken(event.target.value)}
              placeholder={
                status?.mercadoLivre.configured ? 'Token atual salvo — vazio mantém' : ''
              }
              autoComplete="off"
              disabled={isBusy}
            />
            <p>
              Necessário apenas para calcular o frete de anúncios do Mercado Livre; a busca de
              produtos funciona sem token.
            </p>
          </div>
        </div>

        {successMessage && (
          <p className="notice" role="status">
            {successMessage}
          </p>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button
            className="secondary-button"
            type="button"
            onClick={() => void handleCheckConnections()}
            disabled={isBusy || isLoadingStatus}
          >
            {isChecking ? 'Verificando...' : 'Verificar conexões'}
          </button>
          <button className="secondary-button" type="button" onClick={onClose} disabled={isBusy}>
            Cancelar
          </button>
          <button className="primary-button" type="submit" disabled={isBusy || isLoadingStatus}>
            {isSaving ? 'Salvando...' : 'Salvar configurações'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
