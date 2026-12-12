import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Quotation, QuotationStatus, UpdateQuotationInput } from '../../../../shared/quotation'
import { formatCurrencyBRL, getErrorMessage, roundCurrency } from '../../utils/formatters'

interface QuotationEditDialogProps {
  quotation: Quotation
  isSaving: boolean
  onClose: () => void
  onSave: (input: UpdateQuotationInput) => Promise<void>
}

const statusOptions: { value: QuotationStatus; label: string }[] = [
  { value: 'quoted', label: 'Cotada' },
  { value: 'ordered', label: 'Pedida' },
  { value: 'received', label: 'Recebida' }
]

function isQuotationStatus(value: string): value is QuotationStatus {
  return statusOptions.some((option) => option.value === value)
}

export function QuotationEditDialog({
  quotation,
  isSaving,
  onClose,
  onSave
}: QuotationEditDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [productName, setProductName] = useState(quotation.product_name)
  const [platform, setPlatform] = useState(quotation.platform)
  const [productPrice, setProductPrice] = useState(quotation.product_price.toString())
  const [shippingCost, setShippingCost] = useState(quotation.shipping_cost.toString())
  const [deliveryCep, setDeliveryCep] = useState(quotation.delivery_cep)
  const [url, setUrl] = useState(quotation.url)
  const [status, setStatus] = useState<QuotationStatus>(quotation.status)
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

  const parsedProductPrice = Number(productPrice)
  const parsedShippingCost = Number(shippingCost)
  const totalPreview =
    Number.isFinite(parsedProductPrice) && Number.isFinite(parsedShippingCost)
      ? roundCurrency(parsedProductPrice + parsedShippingCost)
      : null

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    if (!productName.trim()) {
      setError('Informe o nome do produto.')
      return
    }
    if (!platform.trim()) {
      setError('Informe a loja.')
      return
    }
    if (!Number.isFinite(parsedProductPrice) || parsedProductPrice < 0) {
      setError('Informe um preço do produto igual ou maior que zero.')
      return
    }
    if (!Number.isFinite(parsedShippingCost) || parsedShippingCost < 0) {
      setError('Informe um valor de frete igual ou maior que zero.')
      return
    }
    if (!deliveryCep.trim()) {
      setError('Informe o CEP de entrega.')
      return
    }
    if (!url.trim()) {
      setError('Informe a URL do produto.')
      return
    }

    try {
      await onSave({
        id: quotation.id,
        project_id: quotation.project_id,
        product_name: productName.trim(),
        platform: platform.trim(),
        product_price: parsedProductPrice,
        shipping_cost: parsedShippingCost,
        delivery_cep: deliveryCep.trim(),
        url: url.trim(),
        status
      })
      onClose()
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar a cotação. Tente novamente.'))
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="quotation-edit-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) onClose()
      }}
    >
      <form className="project-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="quotation-edit-dialog-title">Editar cotação</h2>
            <p>Atualize produto, preços e status da cotação.</p>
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
            <label htmlFor="quotation-edit-product-name">Produto</label>
            <input
              id="quotation-edit-product-name"
              type="text"
              value={productName}
              onChange={(event) => setProductName(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-platform">Loja</label>
            <input
              id="quotation-edit-platform"
              type="text"
              value={platform}
              onChange={(event) => setPlatform(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-product-price">Preço do produto (R$)</label>
            <input
              id="quotation-edit-product-price"
              type="number"
              min="0"
              step="0.01"
              value={productPrice}
              onChange={(event) => setProductPrice(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-shipping-cost">Frete (R$)</label>
            <input
              id="quotation-edit-shipping-cost"
              type="number"
              min="0"
              step="0.01"
              value={shippingCost}
              onChange={(event) => setShippingCost(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-delivery-cep">CEP de entrega</label>
            <input
              id="quotation-edit-delivery-cep"
              type="text"
              value={deliveryCep}
              onChange={(event) => setDeliveryCep(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-url">URL do produto</label>
            <input
              id="quotation-edit-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="quotation-edit-status">Status</label>
            <select
              id="quotation-edit-status"
              value={status}
              onChange={(event) => {
                if (isQuotationStatus(event.target.value)) setStatus(event.target.value)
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
          {totalPreview !== null && (
            <p role="status">
              Total estimado: <strong>{formatCurrencyBRL(totalPreview)}</strong>
            </p>
          )}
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
            {isSaving ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
