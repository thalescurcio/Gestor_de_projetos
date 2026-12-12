import { useEffect, useMemo, useState } from 'react'
import {
  formatCep,
  formatCurrencyBRL,
  formatDateBR,
  getErrorMessage,
  getTodayIsoDate,
  roundCurrency
} from '../../utils/formatters'
import type {
  ProductSearchResult,
  Quotation,
  QuotationStatus,
  UpdateQuotationInput
} from '../../../../shared/quotation'
import { QuotationEditDialog } from './QuotationEditDialog'
import { ConfirmDialog } from '../ConfirmDialog'
import { FilterBar } from '../FilterBar'
import { isIsoDateInPeriod, matchesSearchTerm, type PeriodPreset } from '../../utils/period-filter'

const quotationStatusOptions: { value: QuotationStatus; label: string }[] = [
  { value: 'quoted', label: 'Cotada' },
  { value: 'ordered', label: 'Pedida' },
  { value: 'received', label: 'Recebida' }
]

function isQuotationStatus(value: string): value is QuotationStatus {
  return quotationStatusOptions.some((option) => option.value === value)
}

interface PartQuotationsTabProps {
  projectId: number
  onProductSelected: (product: ProductSearchResult) => void
  highlightedItemId?: number | null
}

export function PartQuotationsTab({
  projectId,
  onProductSelected,
  highlightedItemId = null
}: PartQuotationsTabProps): React.JSX.Element {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoadingQuotations, setIsLoadingQuotations] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoadAttempt, setHistoryLoadAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [products, setProducts] = useState<ProductSearchResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [isDeletingId, setIsDeletingId] = useState<number | null>(null)
  const [quotationToDelete, setQuotationToDelete] = useState<Quotation | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [quotationToEdit, setQuotationToEdit] = useState<Quotation | null>(null)
  const [isSavingQuotationEdit, setIsSavingQuotationEdit] = useState(false)
  const [isUpdatingStatusId, setIsUpdatingStatusId] = useState<number | null>(null)
  const [quotationUpdateError, setQuotationUpdateError] = useState<string | null>(null)
  const [quotationSearch, setQuotationSearch] = useState('')
  const [quotationPeriodPreset, setQuotationPeriodPreset] = useState<PeriodPreset>('all')
  const [quotationFilterStartDate, setQuotationFilterStartDate] = useState('')
  const [quotationFilterEndDate, setQuotationFilterEndDate] = useState('')

  const filteredQuotations = useMemo(() => {
    const today = getTodayIsoDate()
    return quotations.filter(
      (quotation) =>
        isIsoDateInPeriod(
          quotation.created_at.slice(0, 10),
          quotationPeriodPreset,
          today,
          quotationFilterStartDate,
          quotationFilterEndDate
        ) &&
        matchesSearchTerm(
          quotationSearch,
          quotation.product_name,
          quotation.platform,
          quotation.delivery_cep
        )
    )
  }, [
    quotations,
    quotationPeriodPreset,
    quotationFilterStartDate,
    quotationFilterEndDate,
    quotationSearch
  ])

  const filteredQuotationsTotal = useMemo(
    () =>
      roundCurrency(
        filteredQuotations.reduce((total, quotation) => total + quotation.total_cost, 0)
      ),
    [filteredQuotations]
  )

  const hasActiveQuotationFilters = quotationPeriodPreset !== 'all' || quotationSearch.trim() !== ''

  function clearQuotationFilters(): void {
    setQuotationSearch('')
    setQuotationPeriodPreset('all')
    setQuotationFilterStartDate('')
    setQuotationFilterEndDate('')
  }
  const [searchError, setSearchError] = useState<string | null>(null)
  const [productLink, setProductLink] = useState('')
  const [linkedProduct, setLinkedProduct] = useState<ProductSearchResult | null>(null)
  const [isLookingUpLink, setIsLookingUpLink] = useState(false)
  const [linkError, setLinkError] = useState<string | null>(null)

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
            getErrorMessage(cause, 'Não foi possível carregar as cotações deste projeto.')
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

  async function handleSearch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSearchError(null)
    setHasSearched(true)
    setProducts([])
    setIsSearching(true)

    try {
      const results = await window.api.quotations.searchProducts(query.trim())
      setProducts([...results].sort((first, second) => first.price - second.price))
    } catch (cause) {
      setSearchError(getErrorMessage(cause, 'Não foi possível buscar os produtos.'))
      setProducts([])
    } finally {
      setIsSearching(false)
    }
  }

  async function handleLookupLink(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setLinkError(null)
    setLinkedProduct(null)
    setIsLookingUpLink(true)

    try {
      setLinkedProduct(await window.api.quotations.lookupMercadoLivreProduct(productLink.trim()))
    } catch (cause) {
      setLinkError(getErrorMessage(cause, 'Não foi possível consultar este link.'))
    } finally {
      setIsLookingUpLink(false)
    }
  }

  async function handleConfirmDeleteQuotation(): Promise<void> {
    if (!quotationToDelete) return

    setDeleteError(null)
    setIsDeletingId(quotationToDelete.id)
    try {
      await window.api.quotations.delete({ id: quotationToDelete.id, project_id: projectId })
      setQuotations((current) => current.filter((item) => item.id !== quotationToDelete.id))
      setQuotationToDelete(null)
    } catch (cause) {
      setDeleteError(getErrorMessage(cause, 'Não foi possível excluir a cotação.'))
    } finally {
      setIsDeletingId(null)
    }
  }

  async function handleSaveQuotationEdit(input: UpdateQuotationInput): Promise<void> {
    setIsSavingQuotationEdit(true)
    try {
      const updated = await window.api.quotations.update(input)
      setQuotations((current) => current.map((item) => (item.id === updated.id ? updated : item)))
    } finally {
      setIsSavingQuotationEdit(false)
    }
  }

  async function handleQuotationStatusChange(
    quotation: Quotation,
    status: QuotationStatus
  ): Promise<void> {
    setQuotationUpdateError(null)
    setIsUpdatingStatusId(quotation.id)
    try {
      const updated = await window.api.quotations.update({
        id: quotation.id,
        project_id: projectId,
        product_name: quotation.product_name,
        platform: quotation.platform,
        product_price: quotation.product_price,
        shipping_cost: quotation.shipping_cost,
        delivery_cep: quotation.delivery_cep,
        url: quotation.url,
        status
      })
      setQuotations((current) => current.map((item) => (item.id === updated.id ? updated : item)))
    } catch (cause) {
      setQuotationUpdateError(getErrorMessage(cause, 'Não foi possível atualizar o status.'))
    } finally {
      setIsUpdatingStatusId(null)
    }
  }

  return (
    <div className="quotation-sections">
      <section className="projects-panel" aria-labelledby="quotation-search-heading">
        <div className="panel-heading">
          <h3 id="quotation-search-heading">Buscar peças e comparar preços</h3>
          <p>
            Compare ofertas de diferentes lojas. Ao selecionar uma oferta, ela será preenchida em
            Despesas, onde você poderá calcular o frete usando CEPs e dimensões da embalagem.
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
                setSearchError(null)
              }}
              placeholder="Ex.: Arduino Uno"
              minLength={2}
              maxLength={150}
              required
              disabled={isSearching}
            />
          </div>
          <button className="primary-button" type="submit" disabled={isSearching}>
            {isSearching ? 'Buscando...' : 'Buscar preços'}
          </button>
        </form>

        <form className="quotation-link-form" onSubmit={handleLookupLink}>
          <div className="form-field">
            <label htmlFor="quotation-product-link">Ou cole o link do anúncio</label>
            <input
              id="quotation-product-link"
              type="url"
              inputMode="url"
              value={productLink}
              onChange={(event) => {
                setProductLink(event.target.value)
                setLinkedProduct(null)
                setLinkError(null)
              }}
              placeholder="https://www.mercadolivre.com.br/..."
              maxLength={2048}
              aria-describedby="quotation-product-link-help"
              required
              disabled={isLookingUpLink}
            />
          </div>
          <button className="secondary-button" type="submit" disabled={isLookingUpLink}>
            {isLookingUpLink ? 'Consultando link...' : 'Buscar link'}
          </button>
          <span id="quotation-product-link-help" className="quotation-link-help">
            Consulta o preço atual e, em links de catálogo, carrega a oferta principal.
          </span>
        </form>

        {linkError && (
          <p className="notice error-notice quotation-link-error" role="alert">
            {linkError}
          </p>
        )}

        {linkedProduct && (
          <ol className="quotation-product-list" aria-label="Oferta encontrada pelo link">
            <li className="quotation-product">
              <div className="quotation-product-info">
                <a href={linkedProduct.link} target="_blank" rel="noreferrer">
                  {linkedProduct.title}
                </a>
                <span>{linkedProduct.store} · Preço consultado na API</span>
              </div>
              <strong>{formatCurrencyBRL(linkedProduct.price)}</strong>
              <button
                className="secondary-button"
                type="button"
                onClick={() => onProductSelected(linkedProduct)}
              >
                Usar em despesas
              </button>
            </li>
          </ol>
        )}

        {searchError && (
          <p className="notice error-notice" role="alert">
            {searchError}
          </p>
        )}

        {products.length > 0 && (
          <ol className="quotation-product-list" aria-label="Produtos ordenados por preço">
            {products.map((product, index) => (
              <li className="quotation-product" key={`${product.link}-${product.price}-${index}`}>
                <div className="quotation-product-info">
                  <a href={product.link} target="_blank" rel="noreferrer">
                    {product.title}
                  </a>
                  <span>{product.store}</span>
                </div>
                <strong>{formatCurrencyBRL(product.price)}</strong>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onProductSelected(product)}
                >
                  Usar em despesas
                </button>
              </li>
            ))}
          </ol>
        )}

        {hasSearched && !isSearching && !searchError && products.length === 0 && (
          <p className="notice empty-notice">Nenhum produto encontrado para esta busca.</p>
        )}
      </section>

      <section className="projects-panel" aria-labelledby="saved-quotations-heading">
        <div className="panel-heading">
          <h3 id="saved-quotations-heading">Cotações salvas no projeto</h3>
        </div>
        {quotationUpdateError && (
          <p className="notice error-notice" role="alert">
            {quotationUpdateError}
          </p>
        )}
        {quotations.length > 0 && !isLoadingQuotations && !historyError && (
          <>
            <FilterBar
              idPrefix="quotation-history-filter"
              periodPreset={quotationPeriodPreset}
              onPeriodPresetChange={setQuotationPeriodPreset}
              customStartDate={quotationFilterStartDate}
              customEndDate={quotationFilterEndDate}
              onCustomStartDateChange={setQuotationFilterStartDate}
              onCustomEndDateChange={setQuotationFilterEndDate}
              search={quotationSearch}
              onSearchChange={setQuotationSearch}
              searchLabel="Buscar cotação"
              searchPlaceholder="Produto, loja ou CEP"
              onClearFilters={hasActiveQuotationFilters ? clearQuotationFilters : undefined}
            />
            {filteredQuotations.length > 0 && (
              <p className="filter-summary" role="status">
                {filteredQuotations.length}{' '}
                {filteredQuotations.length === 1 ? 'cotação' : 'cotações'} ·{' '}
                {formatCurrencyBRL(filteredQuotationsTotal)}
                {hasActiveQuotationFilters ? ' no filtro atual' : ''}
              </p>
            )}
          </>
        )}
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
        ) : filteredQuotations.length === 0 ? (
          <p className="notice empty-notice">Nenhuma cotação encontrada neste filtro.</p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table quotations-table">
              <thead>
                <tr>
                  <th scope="col">Cotação</th>
                  <th scope="col">Data</th>
                  <th scope="col">Loja</th>
                  <th scope="col">Preço do produto</th>
                  <th scope="col">Frete</th>
                  <th scope="col">Total</th>
                  <th scope="col">CEP</th>
                  <th scope="col">Status</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredQuotations.map((quotation) => (
                  <tr
                    key={quotation.id}
                    id={
                      highlightedItemId === quotation.id
                        ? `highlighted-item-${quotation.id}`
                        : undefined
                    }
                    className={highlightedItemId === quotation.id ? 'is-highlighted' : undefined}
                  >
                    <th scope="row">
                      <a href={quotation.url} target="_blank" rel="noreferrer">
                        {quotation.product_name}
                      </a>
                    </th>
                    <td>
                      <time dateTime={quotation.created_at}>
                        {formatDateBR(quotation.created_at.slice(0, 10))}
                      </time>
                    </td>
                    <td>{quotation.platform}</td>
                    <td>{formatCurrencyBRL(quotation.product_price)}</td>
                    <td>{formatCurrencyBRL(quotation.shipping_cost)}</td>
                    <td>
                      <strong>{formatCurrencyBRL(quotation.total_cost)}</strong>
                    </td>
                    <td>{formatCep(quotation.delivery_cep)}</td>
                    <td>
                      <select
                        aria-label={`Status da cotação ${quotation.product_name}`}
                        value={quotation.status}
                        disabled={isUpdatingStatusId === quotation.id || isDeletingId !== null}
                        onChange={(event) => {
                          const value = event.target.value
                          if (isQuotationStatus(value)) {
                            void handleQuotationStatusChange(quotation, value)
                          }
                        }}
                      >
                        {quotationStatusOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="secondary-button"
                          type="button"
                          aria-label={`Editar cotação: ${quotation.product_name}`}
                          onClick={() => setQuotationToEdit(quotation)}
                          disabled={isDeletingId !== null}
                        >
                          Editar
                        </button>
                        <button
                          className="danger-button"
                          type="button"
                          aria-label={`Excluir cotação: ${quotation.product_name}`}
                          onClick={() => {
                            setDeleteError(null)
                            setQuotationToDelete(quotation)
                          }}
                          disabled={isDeletingId !== null}
                        >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {quotationToEdit && (
        <QuotationEditDialog
          key={quotationToEdit.id}
          quotation={quotationToEdit}
          isSaving={isSavingQuotationEdit}
          onClose={() => setQuotationToEdit(null)}
          onSave={handleSaveQuotationEdit}
        />
      )}

      {quotationToDelete && (
        <ConfirmDialog
          title="Excluir cotação"
          message={
            <>
              Excluir a cotação de <strong>{quotationToDelete.product_name}</strong>? Esta ação é
              irreversível.
            </>
          }
          isBusy={isDeletingId !== null}
          error={deleteError}
          onConfirm={handleConfirmDeleteQuotation}
          onClose={() => {
            setQuotationToDelete(null)
            setDeleteError(null)
          }}
        />
      )}
    </div>
  )
}
