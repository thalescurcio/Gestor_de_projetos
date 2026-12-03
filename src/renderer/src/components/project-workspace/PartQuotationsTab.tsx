import { useEffect, useState } from 'react'
import type {
  ProductSearchResult,
  Quotation,
  ShippingOption,
  ShippingRequest
} from '../../../../shared/quotation'
import type { ProjectExpenseInput } from '../../../../shared/project-workspace'

interface PartQuotationsTabProps {
  projectId: number
  onQuotationSaved: (draft: ProjectExpenseInput) => void
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

const initialPackage = {
  origin_cep: '',
  delivery_cep: '',
  package_width_cm: '10',
  package_height_cm: '10',
  package_length_cm: '10',
  package_weight_kg: '0.5'
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

export function PartQuotationsTab({
  projectId,
  onQuotationSaved
}: PartQuotationsTabProps): React.JSX.Element {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoadingQuotations, setIsLoadingQuotations] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoadAttempt, setHistoryLoadAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [products, setProducts] = useState<ProductSearchResult[]>([])
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null)
  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([])
  const [selectedShippingId, setSelectedShippingId] = useState<number | null>(null)
  const [hasCalculatedShipping, setHasCalculatedShipping] = useState(false)
  const [packageDetails, setPackageDetails] = useState(initialPackage)
  const [isSearching, setIsSearching] = useState(false)
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeletingId, setIsDeletingId] = useState<number | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [shippingError, setShippingError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    window.api.quotations
      .list(projectId)
      .then((items) => {
        if (isMounted) setQuotations(items)
      })
      .catch((cause: unknown) => {
        if (isMounted) {
          setHistoryError(
            cause instanceof Error
              ? cause.message
              : 'Não foi possível carregar as cotações deste projeto.'
          )
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingQuotations(false)
      })

    return () => {
      isMounted = false
    }
  }, [projectId, historyLoadAttempt])

  function retryLoadingQuotations(): void {
    setHistoryError(null)
    setIsLoadingQuotations(true)
    setHistoryLoadAttempt((attempt) => attempt + 1)
  }

  function updatePackageDetail(field: keyof typeof initialPackage, value: string): void {
    setPackageDetails((current) => ({ ...current, [field]: value }))
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setShippingError(null)
  }

  async function handleSearch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSearchError(null)
    setShippingError(null)
    setSaveError(null)
    setHasSearched(true)
    setSelectedProduct(null)
    setProducts([])
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setIsSearching(true)

    try {
      setProducts(await window.api.quotations.searchProducts(query.trim()))
    } catch (cause) {
      setSearchError(
        cause instanceof Error ? cause.message : 'Não foi possível buscar os produtos.'
      )
      setProducts([])
    } finally {
      setIsSearching(false)
    }
  }

  async function handleCalculateShipping(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedProduct) return

    setShippingError(null)
    setSaveError(null)
    setIsCalculatingShipping(true)
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)

    const request: ShippingRequest = {
      origin_cep: packageDetails.origin_cep,
      delivery_cep: packageDetails.delivery_cep,
      product_price: selectedProduct.price,
      package_width_cm: Number(packageDetails.package_width_cm),
      package_height_cm: Number(packageDetails.package_height_cm),
      package_length_cm: Number(packageDetails.package_length_cm),
      package_weight_kg: Number(packageDetails.package_weight_kg)
    }

    try {
      const options = await window.api.quotations.calculateShipping(request)
      setShippingOptions(options)
      setHasCalculatedShipping(true)
      if (options.length > 0) setSelectedShippingId(options[0].service_id)
    } catch (cause) {
      setShippingError(
        cause instanceof Error ? cause.message : 'Não foi possível calcular o frete.'
      )
    } finally {
      setIsCalculatingShipping(false)
    }
  }

  async function handleSaveQuotation(): Promise<void> {
    if (!selectedProduct || selectedShippingId === null) return
    const shippingOption = shippingOptions.find(
      (option) => option.service_id === selectedShippingId
    )
    if (!shippingOption) return

    setSaveError(null)
    setIsSaving(true)

    let expenseDraft: ProjectExpenseInput | null = null

    try {
      const quotation = await window.api.quotations.create({
        project_id: projectId,
        product_name: selectedProduct.title,
        platform: selectedProduct.store,
        product_price: selectedProduct.price,
        shipping_cost: shippingOption.price,
        delivery_cep: packageDetails.delivery_cep,
        url: selectedProduct.link
      })
      setQuotations((current) => [quotation, ...current])
      expenseDraft = {
        project_id: projectId,
        expense_date: getToday(),
        expense_type: 'supply',
        description: selectedProduct.title,
        justification: `Cotação de ${selectedProduct.store}. Frete estimado via ${shippingOption.carrier} (${shippingOption.service_name}) para o CEP ${packageDetails.delivery_cep}. Produto: ${currencyFormatter.format(quotation.product_price)}; frete: ${currencyFormatter.format(quotation.shipping_cost)}. Link: ${quotation.url}`,
        amount: quotation.total_cost,
        third_party_name: null
      }
      setSelectedProduct(null)
      setShippingOptions([])
      setSelectedShippingId(null)
      setHasCalculatedShipping(false)
      setProducts([])
      setQuery('')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Não foi possível salvar a cotação.')
    } finally {
      setIsSaving(false)
    }

    if (expenseDraft) onQuotationSaved(expenseDraft)
  }

  async function handleDeleteQuotation(quotation: Quotation): Promise<void> {
    if (!window.confirm(`Excluir a cotação de "${quotation.product_name}"?`)) return

    setHistoryError(null)
    setIsDeletingId(quotation.id)
    try {
      await window.api.quotations.delete({ id: quotation.id, project_id: projectId })
      setQuotations((current) => current.filter((item) => item.id !== quotation.id))
    } catch (cause) {
      setHistoryError(
        cause instanceof Error ? cause.message : 'Não foi possível excluir a cotação.'
      )
    } finally {
      setIsDeletingId(null)
    }
  }

  const selectedShipping = shippingOptions.find(
    (option) => option.service_id === selectedShippingId
  )
  const estimatedTotal =
    selectedProduct && selectedShipping
      ? Math.round((selectedProduct.price + selectedShipping.price + Number.EPSILON) * 100) / 100
      : null

  return (
    <div className="quotation-sections">
      <section className="projects-panel" aria-labelledby="quotation-search-heading">
        <div className="panel-heading">
          <h3 id="quotation-search-heading">Buscar peças e comparar preços</h3>
          <p>
            Compare ofertas de diferentes lojas. O frete é estimado pelo Melhor Envio usando os CEPs
            e as dimensões informadas, independentemente do e-commerce.
          </p>
        </div>

        <form className="quotation-search-form" onSubmit={handleSearch}>
          <div className="form-field">
            <label htmlFor="quotation-product-search">Produto</label>
            <input
              id="quotation-product-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setHasSearched(false)
                setProducts([])
                setSelectedProduct(null)
                setShippingOptions([])
                setSelectedShippingId(null)
                setHasCalculatedShipping(false)
                setSearchError(null)
                setShippingError(null)
              }}
              placeholder="Ex.: Arduino Uno"
              minLength={2}
              maxLength={150}
              required
              disabled={isSearching || isCalculatingShipping || isSaving}
            />
          </div>
          <button
            className="primary-button"
            type="submit"
            disabled={isSearching || isCalculatingShipping || isSaving}
          >
            {isSearching ? 'Buscando...' : 'Buscar preços'}
          </button>
        </form>

        {searchError && (
          <p className="notice error-notice" role="alert">
            {searchError}
          </p>
        )}

        {products.length > 0 && (
          <ol className="quotation-product-list" aria-label="Produtos ordenados por preço">
            {products.map((product) => (
              <li
                className={
                  selectedProduct?.link === product.link ? 'quotation-product is-selected' : ''
                }
                key={`${product.link}-${product.price}`}
              >
                <div className="quotation-product-info">
                  <a href={product.link} target="_blank" rel="noreferrer">
                    {product.title}
                  </a>
                  <span>{product.store}</span>
                </div>
                <strong>{currencyFormatter.format(product.price)}</strong>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={isCalculatingShipping || isSaving}
                  onClick={() => {
                    setSelectedProduct(product)
                    setShippingOptions([])
                    setSelectedShippingId(null)
                    setHasCalculatedShipping(false)
                    setShippingError(null)
                    setSaveError(null)
                  }}
                  aria-pressed={selectedProduct?.link === product.link}
                >
                  {selectedProduct?.link === product.link ? 'Selecionado' : 'Selecionar'}
                </button>
              </li>
            ))}
          </ol>
        )}

        {hasSearched && !isSearching && !searchError && products.length === 0 && (
          <p className="notice empty-notice">Nenhum produto encontrado para esta busca.</p>
        )}
      </section>

      {selectedProduct && (
        <section className="projects-panel" aria-labelledby="quotation-shipping-heading">
          <div className="panel-heading">
            <h3 id="quotation-shipping-heading">Calcular frete</h3>
            <p>
              Produto selecionado: <strong>{selectedProduct.title}</strong> —{' '}
              {currencyFormatter.format(selectedProduct.price)}
            </p>
            <p className="quotation-shipping-disclaimer">
              Estimativa logística; o frete final do checkout pode variar conforme a loja e o
              endereço de origem do vendedor.
            </p>
          </div>

          <form className="quotation-shipping-form" onSubmit={handleCalculateShipping}>
            <div className="quotation-shipping-fields">
              <div className="form-field">
                <label htmlFor="quotation-origin-cep">CEP de origem</label>
                <input
                  id="quotation-origin-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.origin_cep}
                  onChange={(event) => updatePackageDetail('origin_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-delivery-cep">CEP de entrega</label>
                <input
                  id="quotation-delivery-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.delivery_cep}
                  onChange={(event) => updatePackageDetail('delivery_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-weight">Peso (kg)</label>
                <input
                  id="quotation-package-weight"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={packageDetails.package_weight_kg}
                  onChange={(event) => updatePackageDetail('package_weight_kg', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-width">Largura (cm)</label>
                <input
                  id="quotation-package-width"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_width_cm}
                  onChange={(event) => updatePackageDetail('package_width_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-height">Altura (cm)</label>
                <input
                  id="quotation-package-height"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_height_cm}
                  onChange={(event) => updatePackageDetail('package_height_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-length">Comprimento (cm)</label>
                <input
                  id="quotation-package-length"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_length_cm}
                  onChange={(event) => updatePackageDetail('package_length_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
            </div>
            <div className="quotation-shipping-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={isCalculatingShipping || isSaving}
              >
                {isCalculatingShipping ? 'Calculando frete...' : 'Calcular opções de frete'}
              </button>
            </div>
          </form>

          {shippingError && (
            <p className="notice error-notice" role="alert">
              {shippingError}
            </p>
          )}

          {shippingOptions.length > 0 && (
            <fieldset className="quotation-shipping-options">
              <legend>Escolha uma opção de entrega</legend>
              {shippingOptions.map((option) => (
                <label className="quotation-shipping-option" key={option.service_id}>
                  <input
                    type="radio"
                    name="quotation-shipping-option"
                    value={option.service_id}
                    checked={selectedShippingId === option.service_id}
                    onChange={() => setSelectedShippingId(option.service_id)}
                  />
                  <span>
                    <strong>
                      {option.carrier} · {option.service_name}
                    </strong>
                    {option.delivery_days !== null && (
                      <span>
                        Prazo estimado: {option.delivery_days}{' '}
                        {option.delivery_days === 1 ? 'dia útil' : 'dias úteis'}
                      </span>
                    )}
                  </span>
                  <strong>{currencyFormatter.format(option.price)}</strong>
                </label>
              ))}
            </fieldset>
          )}

          {shippingOptions.length === 0 && !isCalculatingShipping && !shippingError && (
            <p className="notice">
              {hasCalculatedShipping
                ? 'Nenhuma opção de frete foi encontrada para os dados informados.'
                : 'Preencha os dados da embalagem para consultar o frete.'}
            </p>
          )}

          {selectedProduct && selectedShipping && estimatedTotal !== null && (
            <div className="quotation-total">
              <span>
                Total estimado: {currencyFormatter.format(selectedProduct.price)} +{' '}
                {currencyFormatter.format(selectedShipping.price)}
              </span>
              <strong>{currencyFormatter.format(estimatedTotal)}</strong>
              <button
                className="primary-button"
                type="button"
                onClick={() => void handleSaveQuotation()}
                disabled={isSaving}
              >
                {isSaving ? 'Salvando cotação...' : 'Salvar cotação e revisar em Despesas'}
              </button>
            </div>
          )}

          {saveError && (
            <p className="notice error-notice" role="alert">
              {saveError}
            </p>
          )}
        </section>
      )}

      <section className="projects-panel" aria-labelledby="saved-quotations-heading">
        <div className="panel-heading">
          <h3 id="saved-quotations-heading">Cotações salvas no projeto</h3>
        </div>
        {isLoadingQuotations ? (
          <p className="notice" role="status">
            Carregando cotações...
          </p>
        ) : historyError ? (
          <div className="quotation-history-error">
            <p className="notice error-notice" role="alert">
              {historyError}
            </p>
            <button className="secondary-button" type="button" onClick={retryLoadingQuotations}>
              Tentar novamente
            </button>
          </div>
        ) : quotations.length === 0 ? (
          <p className="notice empty-notice">Nenhuma cotação salva neste projeto.</p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table quotations-table">
              <thead>
                <tr>
                  <th scope="col">Cotação</th>
                  <th scope="col">Loja</th>
                  <th scope="col">Preço do produto</th>
                  <th scope="col">Frete</th>
                  <th scope="col">Total</th>
                  <th scope="col">CEP</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {quotations.map((quotation) => (
                  <tr key={quotation.id}>
                    <th scope="row">
                      <a href={quotation.url} target="_blank" rel="noreferrer">
                        {quotation.product_name}
                      </a>
                    </th>
                    <td>{quotation.platform}</td>
                    <td>{currencyFormatter.format(quotation.product_price)}</td>
                    <td>{currencyFormatter.format(quotation.shipping_cost)}</td>
                    <td>
                      <strong>{currencyFormatter.format(quotation.total_cost)}</strong>
                    </td>
                    <td>{quotation.delivery_cep}</td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void handleDeleteQuotation(quotation)}
                        disabled={isDeletingId !== null}
                      >
                        {isDeletingId === quotation.id ? 'Excluindo...' : 'Excluir'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
