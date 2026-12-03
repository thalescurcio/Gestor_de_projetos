import { useState } from 'react'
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
  ShippingOption,
  ShippingRequest
} from '../../../../shared/quotation'
import type {
  ProjectExpense,
  ProjectExpenseInput,
  UpdateProjectExpenseInput
} from '../../../../shared/project-workspace'

interface ProjectExpensesTabProps {
  expenses: ProjectExpense[]
  projectId: number
  isSaving: boolean
  selectedProductDraft: ProductSearchResult | null
  onProductDraftDismiss: () => void
  onSave: (input: ProjectExpenseInput | UpdateProjectExpenseInput) => Promise<void>
}

type ExpenseType = ProjectExpenseInput['expense_type']

const initialPackage = {
  origin_cep: '',
  delivery_cep: '',
  package_width_cm: '10',
  package_height_cm: '10',
  package_length_cm: '10',
  package_weight_kg: '0.5'
}

function getProductJustification(product: ProductSearchResult): string {
  return `Oferta selecionada em ${product.store}. Produto: ${formatCurrencyBRL(product.price)}. Link: ${product.link}`
}

function getQuotationJustification(
  product: ProductSearchResult,
  shipping: ShippingOption,
  deliveryCep: string
): string {
  return `Cotação de ${product.store}. Frete estimado via ${shipping.carrier} (${shipping.service_name}) para o CEP ${formatCep(deliveryCep)}. Produto: ${formatCurrencyBRL(product.price)}; frete: ${formatCurrencyBRL(shipping.price)}. Link: ${product.link}`
}

export function ProjectExpensesTab({
  expenses,
  projectId,
  isSaving,
  selectedProductDraft,
  onProductDraftDismiss,
  onSave
}: ProjectExpensesTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(selectedProductDraft !== null)
  const [isQuotationDraft, setIsQuotationDraft] = useState(selectedProductDraft !== null)
  const [editingExpense, setEditingExpense] = useState<ProjectExpense | null>(null)
  const [expenseDate, setExpenseDate] = useState(getTodayIsoDate)
  const [expenseType, setExpenseType] = useState<ExpenseType>('supply')
  const [description, setDescription] = useState(selectedProductDraft?.title ?? '')
  const [justification, setJustification] = useState(
    selectedProductDraft ? getProductJustification(selectedProductDraft) : ''
  )
  const [amount, setAmount] = useState(selectedProductDraft?.price.toFixed(2) ?? '')
  const [thirdPartyName, setThirdPartyName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [packageDetails, setPackageDetails] = useState(initialPackage)
  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([])
  const [selectedShippingId, setSelectedShippingId] = useState<number | null>(null)
  const [hasCalculatedShipping, setHasCalculatedShipping] = useState(false)
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false)
  const [isSavingQuotation, setIsSavingQuotation] = useState(false)
  const [shippingError, setShippingError] = useState<string | null>(null)
  const [quotationError, setQuotationError] = useState<string | null>(null)
  const [savedQuotation, setSavedQuotation] = useState<Quotation | null>(null)

  function resetForm(): void {
    setIsFormOpen(false)
    setEditingExpense(null)
    setExpenseDate(getTodayIsoDate())
    setExpenseType('supply')
    setDescription('')
    setJustification('')
    setAmount('')
    setThirdPartyName('')
    setError(null)
    setIsQuotationDraft(false)
    setPackageDetails(initialPackage)
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setShippingError(null)
    setQuotationError(null)
    setSavedQuotation(null)
    onProductDraftDismiss()
  }

  function openCreateForm(): void {
    resetForm()
    setIsFormOpen(true)
  }

  function openEditForm(expense: ProjectExpense): void {
    resetForm()
    setEditingExpense(expense)
    setIsQuotationDraft(false)
    setExpenseDate(expense.expense_date)
    setExpenseType(expense.expense_type)
    setDescription(expense.description)
    setJustification(expense.justification)
    setAmount(expense.amount.toString())
    setThirdPartyName(expense.third_party_name ?? '')
    setError(null)
    setIsFormOpen(true)
  }

  function updatePackageDetail(field: keyof typeof initialPackage, value: string): void {
    if (!selectedProductDraft) return
    setPackageDetails((current) => ({ ...current, [field]: value }))
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setShippingError(null)
    setQuotationError(null)
    setSavedQuotation(null)
    setAmount(selectedProductDraft.price.toFixed(2))
    setJustification(getProductJustification(selectedProductDraft))
  }

  function selectShippingOption(option: ShippingOption): void {
    if (!selectedProductDraft) return
    setSelectedShippingId(option.service_id)
    setAmount(roundCurrency(selectedProductDraft.price + option.price).toFixed(2))
    setJustification(
      getQuotationJustification(selectedProductDraft, option, packageDetails.delivery_cep)
    )
    setQuotationError(null)
  }

  async function handleCalculateShipping(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedProductDraft) return

    setShippingError(null)
    setQuotationError(null)
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setIsCalculatingShipping(true)
    setSavedQuotation(null)
    setAmount(selectedProductDraft.price.toFixed(2))
    setJustification(getProductJustification(selectedProductDraft))

    const request: ShippingRequest = {
      origin_cep: packageDetails.origin_cep,
      delivery_cep: packageDetails.delivery_cep,
      product_price: selectedProductDraft.price,
      package_width_cm: Number(packageDetails.package_width_cm),
      package_height_cm: Number(packageDetails.package_height_cm),
      package_length_cm: Number(packageDetails.package_length_cm),
      package_weight_kg: Number(packageDetails.package_weight_kg)
    }

    try {
      const options = await window.api.quotations.calculateShipping(request)
      setShippingOptions(options)
      setHasCalculatedShipping(true)
      if (options.length > 0) selectShippingOption(options[0])
    } catch (cause) {
      setShippingError(getErrorMessage(cause, 'Não foi possível calcular o frete.'))
    } finally {
      setIsCalculatingShipping(false)
    }
  }

  async function handleSaveQuotation(): Promise<void> {
    if (!selectedProductDraft || selectedShippingId === null || savedQuotation) return
    const shippingOption = shippingOptions.find(
      (option) => option.service_id === selectedShippingId
    )
    if (!shippingOption) return

    setQuotationError(null)
    setIsSavingQuotation(true)
    try {
      const quotation = await window.api.quotations.create({
        project_id: projectId,
        product_name: selectedProductDraft.title,
        platform: selectedProductDraft.store,
        product_price: selectedProductDraft.price,
        shipping_cost: shippingOption.price,
        delivery_cep: packageDetails.delivery_cep,
        url: selectedProductDraft.link
      })
      setSavedQuotation(quotation)
      setAmount(quotation.total_cost.toFixed(2))
      setJustification(
        getQuotationJustification(selectedProductDraft, shippingOption, packageDetails.delivery_cep)
      )
    } catch (cause) {
      setQuotationError(getErrorMessage(cause, 'Não foi possível salvar a cotação.'))
    } finally {
      setIsSavingQuotation(false)
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    if (selectedProductDraft && !savedQuotation) {
      setError('Calcule o frete e salve a cotação antes de registrar a despesa.')
      return
    }
    const parsedAmount = Number(amount)

    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Informe um valor igual ou maior que zero.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        expense_date: expenseDate,
        expense_type: expenseType,
        description: description.trim(),
        justification: justification.trim(),
        amount: parsedAmount,
        third_party_name: expenseType === 'third_party' ? thirdPartyName.trim() || null : null
      }
      await onSave(editingExpense ? { ...input, id: editingExpense.id } : input)
      resetForm()
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar a despesa. Tente novamente.'))
    }
  }

  const selectedShipping = shippingOptions.find(
    (option) => option.service_id === selectedShippingId
  )

  return (
    <section className="projects-panel" aria-labelledby="expenses-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="expenses-heading">Gastos do projeto</h3>
          <p>Registre insumos e serviços de trabalhadores terceiros.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova despesa
          </button>
        )}
      </div>

      {isFormOpen && selectedProductDraft && (
        <div className="expense-shipping">
          <div className="quotation-draft-notice" role="status">
            <strong>{selectedProductDraft.title}</strong>
            <span>
              {' '}
              · {selectedProductDraft.store} · {formatCurrencyBRL(selectedProductDraft.price)}
            </span>
            <a href={selectedProductDraft.link} target="_blank" rel="noreferrer">
              {' '}
              Ver oferta
            </a>
          </div>
          <div className="panel-heading">
            <h4>Calcular frete para esta despesa</h4>
            <p>
              Informe os CEPs e as dimensões da embalagem. O cálculo é uma estimativa do Melhor
              Envio e pode diferir do valor exibido no checkout da loja.
            </p>
          </div>
          <form className="quotation-shipping-form" onSubmit={handleCalculateShipping}>
            <div className="quotation-shipping-fields">
              <div className="form-field">
                <label htmlFor="expense-shipping-origin-cep">CEP de origem</label>
                <input
                  id="expense-shipping-origin-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.origin_cep}
                  onChange={(event) => updatePackageDetail('origin_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
              <div className="form-field">
                <label htmlFor="expense-shipping-delivery-cep">CEP de entrega</label>
                <input
                  id="expense-shipping-delivery-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.delivery_cep}
                  onChange={(event) => updatePackageDetail('delivery_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
              <div className="form-field">
                <label htmlFor="expense-shipping-weight">Peso (kg)</label>
                <input
                  id="expense-shipping-weight"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={packageDetails.package_weight_kg}
                  onChange={(event) => updatePackageDetail('package_weight_kg', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
              <div className="form-field">
                <label htmlFor="expense-shipping-width">Largura (cm)</label>
                <input
                  id="expense-shipping-width"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_width_cm}
                  onChange={(event) => updatePackageDetail('package_width_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
              <div className="form-field">
                <label htmlFor="expense-shipping-height">Altura (cm)</label>
                <input
                  id="expense-shipping-height"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_height_cm}
                  onChange={(event) => updatePackageDetail('package_height_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
              <div className="form-field">
                <label htmlFor="expense-shipping-length">Comprimento (cm)</label>
                <input
                  id="expense-shipping-length"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_length_cm}
                  onChange={(event) => updatePackageDetail('package_length_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
                />
              </div>
            </div>
            <div className="quotation-shipping-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={isCalculatingShipping || isSavingQuotation || savedQuotation !== null}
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
                    name="expense-shipping-option"
                    value={option.service_id}
                    checked={selectedShippingId === option.service_id}
                    onChange={() => selectShippingOption(option)}
                    disabled={isSavingQuotation || savedQuotation !== null}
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
                  <strong>{formatCurrencyBRL(option.price)}</strong>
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

          {selectedProductDraft && selectedShipping && (
            <div className="quotation-total">
              <span>
                Total estimado: {formatCurrencyBRL(selectedProductDraft.price)} +{' '}
                {formatCurrencyBRL(selectedShipping.price)}
              </span>
              <strong>
                {formatCurrencyBRL(
                  roundCurrency(selectedProductDraft.price + selectedShipping.price)
                )}
              </strong>
              <button
                className="primary-button"
                type="button"
                onClick={() => void handleSaveQuotation()}
                disabled={isSavingQuotation || savedQuotation !== null}
              >
                {isSavingQuotation
                  ? 'Salvando cotação...'
                  : savedQuotation
                    ? 'Cotação salva'
                    : 'Salvar cotação'}
              </button>
            </div>
          )}

          {savedQuotation && (
            <p className="notice" role="status">
              Cotação salva. Revise os dados abaixo e salve a despesa para registrá-la no projeto.
            </p>
          )}
          {quotationError && (
            <p className="notice error-notice" role="alert">
              {quotationError}
            </p>
          )}
        </div>
      )}

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>
            {editingExpense
              ? 'Editar despesa'
              : isQuotationDraft
                ? 'Revisar cotação para despesas'
                : 'Registrar despesa'}
          </h4>
          {isQuotationDraft && (
            <p className="quotation-draft-notice" role="status">
              Revise os dados. O produto e o frete selecionado serão lançados como despesa quando
              você salvar este formulário.
            </p>
          )}
          <div className="workspace-form-grid workspace-form-grid-three">
            <div className="form-field">
              <label htmlFor="expense-date">Data</label>
              <input
                id="expense-date"
                type="date"
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="expense-type">Tipo de gasto</label>
              <select
                id="expense-type"
                value={expenseType}
                onChange={(event) =>
                  setExpenseType(event.target.value === 'third_party' ? 'third_party' : 'supply')
                }
                disabled={isSaving || selectedProductDraft !== null}
              >
                <option value="supply">Insumo</option>
                <option value="third_party">Trabalhador terceiro</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="expense-amount">Valor (R$)</label>
              <input
                id="expense-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          </div>
          {expenseType === 'third_party' && (
            <div className="form-field">
              <label htmlFor="expense-third-party">Nome do terceiro</label>
              <input
                id="expense-third-party"
                type="text"
                value={thirdPartyName}
                onChange={(event) => setThirdPartyName(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="expense-description">Descrição</label>
            <input
              id="expense-description"
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="expense-justification">Função ou justificativa no projeto</label>
            <textarea
              id="expense-justification"
              rows={3}
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              required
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
              onClick={resetForm}
              disabled={isSaving}
            >
              Cancelar
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={
                isSaving ||
                isCalculatingShipping ||
                isSavingQuotation ||
                (selectedProductDraft !== null && !savedQuotation)
              }
            >
              {isSaving
                ? 'Salvando...'
                : selectedProductDraft && !savedQuotation
                  ? 'Salve a cotação para continuar'
                  : 'Salvar despesa'}
            </button>
          </div>
        </form>
      )}

      {expenses.length === 0 ? (
        <p className="notice empty-notice">Nenhuma despesa registrada para este projeto.</p>
      ) : (
        <div className="table-wrapper">
          <table className="workspace-table expenses-table">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Tipo</th>
                <th scope="col">Descrição</th>
                <th scope="col">Função ou justificativa</th>
                <th scope="col">Valor</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>
                    <time dateTime={expense.expense_date}>
                      {formatDateBR(expense.expense_date)}
                    </time>
                  </td>
                  <td>
                    {expense.expense_type === 'supply' ? 'Insumo' : 'Terceiro'}
                    {expense.third_party_name && (
                      <span className="collaborator-email">{expense.third_party_name}</span>
                    )}
                  </td>
                  <td>{expense.description}</td>
                  <td>{expense.justification}</td>
                  <td>{formatCurrencyBRL(expense.amount)}</td>
                  <td>
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => openEditForm(expense)}
                      disabled={isQuotationDraft}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
