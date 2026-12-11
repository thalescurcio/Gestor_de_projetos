import { Fragment, useRef, useState } from 'react'
import {
  formatCep,
  formatCurrencyBRL,
  formatDateBR,
  formatFileSize,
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
  AttachProjectDocumentInput,
  DeleteProjectDocumentInput,
  DeleteProjectExpenseInput,
  ProjectDocument,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateProjectExpenseInput,
  UploadProjectDocumentInput
} from '../../../../shared/project-workspace'
import {
  expenseDocumentAccept,
  extractExpenseDocumentText,
  parseExpenseDocumentText,
  validateExpenseDocumentFile,
  type ExtractedExpenseDocument
} from '../../utils/expense-document'
import { ConfirmDialog } from '../ConfirmDialog'

interface ProjectExpensesTabProps {
  expenses: ProjectExpense[]
  projectId: number
  isSaving: boolean
  selectedProductDraft: ProductSearchResult | null
  onProductDraftDismiss: () => void
  onUploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  onAttachDocument: (input: AttachProjectDocumentInput) => Promise<ProjectDocument>
  onDeleteDocument: (input: DeleteProjectDocumentInput) => Promise<void>
  onSave: (input: ProjectExpenseInput | UpdateProjectExpenseInput) => Promise<ProjectExpense>
  onDeleteExpense: (input: DeleteProjectExpenseInput) => Promise<void>
}

const expenseDocumentKindLabels: Record<ExtractedExpenseDocument['kind'], string> = {
  boleto: 'Boleto',
  nota: 'Nota fiscal',
  recibo: 'Recibo',
  documento: 'Documento'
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

function isMercadoLivreProduct(product: ProductSearchResult): boolean {
  const store = product.store.toLowerCase()
  if (store.includes('mercado livre') || store.includes('mercadolivre')) return true

  try {
    const hostname = new URL(product.link).hostname.toLowerCase()
    return (
      hostname === 'mercadolivre.com.br' ||
      hostname.endsWith('.mercadolivre.com.br') ||
      hostname === 'mercadolivre.com' ||
      hostname.endsWith('.mercadolivre.com') ||
      hostname === 'mercadolibre.com' ||
      hostname.endsWith('.mercadolibre.com')
    )
  } catch {
    return false
  }
}

export function ProjectExpensesTab({
  expenses,
  projectId,
  isSaving,
  selectedProductDraft,
  onProductDraftDismiss,
  onUploadDocument,
  onAttachDocument,
  onDeleteDocument,
  onSave,
  onDeleteExpense
}: ProjectExpensesTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(selectedProductDraft !== null)
  const [isQuotationDraft, setIsQuotationDraft] = useState(selectedProductDraft !== null)
  const [editingExpense, setEditingExpense] = useState<ProjectExpense | null>(null)
  const [expenseDate, setExpenseDate] = useState(getTodayIsoDate)
  const [expenseType, setExpenseType] = useState<ExpenseType>('supply')
  const [description, setDescription] = useState(selectedProductDraft?.title ?? '')
  const [productTitle, setProductTitle] = useState(selectedProductDraft?.title ?? '')
  const [productPrice, setProductPrice] = useState(selectedProductDraft?.price ?? 0)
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
  const [expandedExpenseId, setExpandedExpenseId] = useState<number | null>(null)
  const [expenseDocuments, setExpenseDocuments] = useState<ProjectDocument[]>([])
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(false)
  const [isUploadingDocument, setIsUploadingDocument] = useState(false)
  const [documentsError, setDocumentsError] = useState<string | null>(null)
  const [expenseToDelete, setExpenseToDelete] = useState<ProjectExpense | null>(null)
  const [expenseDeleteError, setExpenseDeleteError] = useState<string | null>(null)
  const [documentToDelete, setDocumentToDelete] = useState<ProjectDocument | null>(null)
  const [documentDeleteError, setDocumentDeleteError] = useState<string | null>(null)
  const [isDeletingDocument, setIsDeletingDocument] = useState(false)
  const [discardAction, setDiscardAction] = useState<{
    message: string
    action: () => void
  } | null>(null)
  const [stagedDocuments, setStagedDocuments] = useState<File[]>([])
  const [isReadingDocument, setIsReadingDocument] = useState(false)
  const [documentProgress, setDocumentProgress] = useState<string | null>(null)
  const [documentNotice, setDocumentNotice] = useState<string | null>(null)
  const [documentError, setDocumentError] = useState<string | null>(null)
  const [isDragOverDocument, setIsDragOverDocument] = useState(false)
  const [attachmentsNotice, setAttachmentsNotice] = useState<string | null>(null)
  const expenseDocumentInputRef = useRef<HTMLInputElement>(null)
  const activeProductDraft = selectedProductDraft
    ? { ...selectedProductDraft, title: productTitle, price: productPrice }
    : null
  const usesMercadoLivre =
    selectedProductDraft !== null && isMercadoLivreProduct(selectedProductDraft)

  const isExpenseFormDirty = editingExpense
    ? expenseDate !== editingExpense.expense_date ||
      expenseType !== editingExpense.expense_type ||
      description !== editingExpense.description ||
      justification !== editingExpense.justification ||
      Number(amount) !== editingExpense.amount ||
      (thirdPartyName.trim() || null) !== editingExpense.third_party_name ||
      stagedDocuments.length > 0
    : description.trim() !== '' ||
      justification.trim() !== '' ||
      amount.trim() !== '' ||
      stagedDocuments.length > 0 ||
      savedQuotation !== null

  function requestDiscard(message: string, action: () => void): void {
    if (!isExpenseFormDirty) {
      action()
      return
    }
    setDiscardAction({ message, action })
  }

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
    setStagedDocuments([])
    setIsReadingDocument(false)
    setDocumentProgress(null)
    setDocumentNotice(null)
    setDocumentError(null)
    setIsDragOverDocument(false)
    setAttachmentsNotice(null)
    onProductDraftDismiss()
  }

  function openCreateForm(): void {
    requestDiscard(
      'As alterações não salvas do formulário atual serão descartadas, incluindo arquivos anexados ainda não salvos.',
      () => {
        resetForm()
        setIsFormOpen(true)
      }
    )
  }

  function openEditForm(expense: ProjectExpense): void {
    if (isFormOpen && isExpenseFormDirty && !editingExpense) {
      setDiscardAction({
        message:
          'As alterações não salvas do formulário atual serão descartadas, incluindo arquivos anexados ainda não salvos.',
        action: () => applyEditForm(expense)
      })
      return
    }
    applyEditForm(expense)
  }

  function applyEditForm(expense: ProjectExpense): void {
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

  async function loadExpenseDocuments(expenseId: number): Promise<void> {
    const documents = await window.api.projectWorkspace.documents.listByExpense(
      projectId,
      expenseId
    )
    setExpenseDocuments(documents)
  }

  async function toggleExpenseDocuments(expense: ProjectExpense): Promise<void> {
    setDocumentsError(null)
    if (expandedExpenseId === expense.id) {
      setExpandedExpenseId(null)
      setExpenseDocuments([])
      return
    }

    setExpandedExpenseId(expense.id)
    setExpenseDocuments([])
    setIsLoadingDocuments(true)
    try {
      await loadExpenseDocuments(expense.id)
    } catch (cause) {
      setDocumentsError(
        getErrorMessage(cause, 'Não foi possível carregar os comprovantes desta despesa.')
      )
    } finally {
      setIsLoadingDocuments(false)
    }
  }

  async function handleUploadExpenseDocument(expenseId: number): Promise<void> {
    setDocumentsError(null)
    setIsUploadingDocument(true)
    try {
      await onUploadDocument({
        project_id: projectId,
        collaborator_id: null,
        daily_activity_id: null,
        expense_id: expenseId
      })
      await loadExpenseDocuments(expenseId)
    } catch (cause) {
      setDocumentsError(getErrorMessage(cause, 'Não foi possível enviar o comprovante.'))
    } finally {
      setIsUploadingDocument(false)
    }
  }

  async function handleConfirmDeleteExpenseDocument(): Promise<void> {
    if (!documentToDelete) return
    setDocumentDeleteError(null)
    setIsDeletingDocument(true)
    try {
      await onDeleteDocument({ id: documentToDelete.id, project_id: projectId })
      setExpenseDocuments((current) => current.filter((item) => item.id !== documentToDelete.id))
      setDocumentToDelete(null)
    } catch (cause) {
      setDocumentDeleteError(getErrorMessage(cause, 'Não foi possível remover o comprovante.'))
    } finally {
      setIsDeletingDocument(false)
    }
  }

  async function handleConfirmDeleteExpense(): Promise<void> {
    if (!expenseToDelete) return
    setExpenseDeleteError(null)
    try {
      await onDeleteExpense({ id: expenseToDelete.id, project_id: projectId })
      if (editingExpense?.id === expenseToDelete.id) resetForm()
      if (expandedExpenseId === expenseToDelete.id) setExpandedExpenseId(null)
      setExpenseToDelete(null)
    } catch (cause) {
      setExpenseDeleteError(getErrorMessage(cause, 'Não foi possível excluir a despesa.'))
    }
  }

  async function handleOpenExpenseDocument(documentId: number): Promise<void> {
    setDocumentsError(null)
    try {
      await window.api.projectWorkspace.documents.open(documentId)
    } catch (cause) {
      setDocumentsError(getErrorMessage(cause, 'Não foi possível abrir o comprovante.'))
    }
  }

  async function handleStagedExpenseDocuments(files: File[]): Promise<void> {
    if (files.length === 0) return

    setDocumentNotice(null)
    setDocumentError(null)
    const accepted: File[] = []
    const rejectedMessages: string[] = []
    for (const file of files) {
      const validationError = validateExpenseDocumentFile(file)
      if (validationError) rejectedMessages.push(validationError)
      else accepted.push(file)
    }
    if (rejectedMessages.length > 0) setDocumentError(rejectedMessages.join(' '))
    if (accepted.length === 0) return

    setStagedDocuments((current) => [...current, ...accepted])
    await readExpenseDocumentValues(accepted[0])
  }

  async function readExpenseDocumentValues(file: File): Promise<void> {
    setIsReadingDocument(true)
    setDocumentProgress(`Lendo "${file.name}"...`)
    try {
      const { text, source } = await extractExpenseDocumentText(file, setDocumentProgress)
      if (source === null) {
        setDocumentNotice(
          `Arquivo "${file.name}" será anexado à despesa. Este formato não permite leitura automática de valores — preencha os campos manualmente.`
        )
        return
      }

      const parsed = parseExpenseDocumentText(text)
      applyExtractedExpenseValues(parsed)
      setDocumentNotice(buildDocumentReadNotice(file.name, source, parsed))
    } catch (cause) {
      setDocumentError(
        `${getErrorMessage(cause, 'Não foi possível ler o documento.')} O arquivo será anexado mesmo assim — preencha os campos manualmente.`
      )
    } finally {
      setIsReadingDocument(false)
      setDocumentProgress(null)
    }
  }

  function applyExtractedExpenseValues(parsed: ExtractedExpenseDocument): void {
    if (parsed.amount !== null) setAmount(parsed.amount.toFixed(2))
    if (parsed.date !== null) setExpenseDate(parsed.date)
    if (parsed.payee !== null) {
      if (description.trim() === '') setDescription(parsed.payee)
      if (expenseType === 'third_party' && thirdPartyName.trim() === '') {
        setThirdPartyName(parsed.payee)
      }
    }
  }

  function buildDocumentReadNotice(
    fileName: string,
    source: string,
    parsed: ExtractedExpenseDocument
  ): string {
    const foundFields: string[] = []
    if (parsed.amount !== null) foundFields.push(`valor ${formatCurrencyBRL(parsed.amount)}`)
    if (parsed.date !== null) foundFields.push(`data ${formatDateBR(parsed.date)}`)
    if (parsed.payee !== null) foundFields.push(`beneficiário ${parsed.payee}`)

    if (foundFields.length === 0) {
      return `Não foi possível identificar valores em "${fileName}". O arquivo será anexado à despesa — preencha os campos manualmente.`
    }
    return `${expenseDocumentKindLabels[parsed.kind]} lido de "${fileName}" (${source}): ${foundFields.join(' · ')}. Confira os campos antes de salvar.`
  }

  function removeStagedExpenseDocument(index: number): void {
    setStagedDocuments((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  function updatePackageDetail(field: keyof typeof initialPackage, value: string): void {
    if (!activeProductDraft) return
    setPackageDetails((current) => ({ ...current, [field]: value }))
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setShippingError(null)
    setQuotationError(null)
    setSavedQuotation(null)
    setAmount(activeProductDraft.price.toFixed(2))
    setJustification(getProductJustification(activeProductDraft))
  }

  function selectShippingOption(
    option: ShippingOption,
    product: ProductSearchResult | null = activeProductDraft
  ): void {
    if (!product) return
    setSelectedShippingId(option.service_id)
    setAmount(roundCurrency(product.price + option.price).toFixed(2))
    setJustification(getQuotationJustification(product, option, packageDetails.delivery_cep))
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
    const product = activeProductDraft ?? selectedProductDraft
    setAmount(product.price.toFixed(2))
    setJustification(getProductJustification(product))

    try {
      let options: ShippingOption[]
      let productForQuote = product
      if (usesMercadoLivre) {
        const quote = await window.api.quotations.calculateMercadoLivreShipping({
          url: product.link,
          delivery_cep: packageDetails.delivery_cep
        })
        productForQuote = {
          ...product,
          title: quote.product_title,
          price: quote.product_price
        }
        setProductTitle(quote.product_title)
        setProductPrice(quote.product_price)
        setDescription(quote.product_title)
        setAmount(quote.product_price.toFixed(2))
        setJustification(getProductJustification(productForQuote))
        options = quote.options
      } else {
        const request: ShippingRequest = {
          origin_cep: packageDetails.origin_cep,
          delivery_cep: packageDetails.delivery_cep,
          product_price: product.price,
          package_width_cm: Number(packageDetails.package_width_cm),
          package_height_cm: Number(packageDetails.package_height_cm),
          package_length_cm: Number(packageDetails.package_length_cm),
          package_weight_kg: Number(packageDetails.package_weight_kg)
        }
        options = await window.api.quotations.calculateShipping(request)
      }

      setShippingOptions(options)
      setHasCalculatedShipping(true)
      if (options.length > 0) selectShippingOption(options[0], productForQuote)
    } catch (cause) {
      setShippingError(getErrorMessage(cause, 'Não foi possível calcular o frete.'))
    } finally {
      setIsCalculatingShipping(false)
    }
  }

  async function handleSaveQuotation(): Promise<void> {
    if (!activeProductDraft || selectedShippingId === null || savedQuotation) return
    const shippingOption = shippingOptions.find(
      (option) => option.service_id === selectedShippingId
    )
    if (!shippingOption) return

    setQuotationError(null)
    setIsSavingQuotation(true)
    try {
      const quotation = await window.api.quotations.create({
        project_id: projectId,
        product_name: activeProductDraft.title,
        platform: activeProductDraft.store,
        product_price: activeProductDraft.price,
        shipping_cost: shippingOption.price,
        delivery_cep: packageDetails.delivery_cep,
        url: activeProductDraft.link
      })
      setSavedQuotation(quotation)
      setAmount(quotation.total_cost.toFixed(2))
      setJustification(
        getQuotationJustification(activeProductDraft, shippingOption, packageDetails.delivery_cep)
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
    if (!description.trim()) {
      setError('Informe a descrição da despesa.')
      return
    }
    if (!justification.trim()) {
      setError('Informe a justificativa da despesa.')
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
      const savedExpense = await onSave(
        editingExpense ? { ...input, id: editingExpense.id } : input
      )
      const failedAttachments: string[] = []
      for (const file of stagedDocuments) {
        try {
          const sourcePath = window.api.getPathForFile(file)
          if (sourcePath === '') throw new Error('caminho do arquivo não disponível')
          await onAttachDocument({
            project_id: projectId,
            expense_id: savedExpense.id,
            source_path: sourcePath
          })
        } catch {
          failedAttachments.push(file.name)
        }
      }
      resetForm()
      if (failedAttachments.length > 0) {
        setAttachmentsNotice(
          `Despesa salva, mas não foi possível anexar: ${failedAttachments.join(', ')}. Abra "Ver comprovantes" na despesa para tentar novamente.`
        )
      }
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

      {attachmentsNotice && (
        <p className="notice error-notice" role="alert">
          {attachmentsNotice}
        </p>
      )}

      {isFormOpen && selectedProductDraft && (
        <div className="expense-shipping">
          <div className="quotation-draft-notice" role="status">
            <strong>{activeProductDraft?.title ?? selectedProductDraft.title}</strong>
            <span>
              {' '}
              · {selectedProductDraft.store} ·{' '}
              {formatCurrencyBRL(activeProductDraft?.price ?? selectedProductDraft.price)}
            </span>
            <a href={selectedProductDraft.link} target="_blank" rel="noreferrer">
              {' '}
              Ver oferta
            </a>
          </div>
          <div className="panel-heading">
            <h4>Calcular frete para esta despesa</h4>
            <p>
              {usesMercadoLivre
                ? 'O Mercado Livre consulta o preço atual do anúncio e as opções de Mercado Envios para o CEP informado.'
                : 'Informe os CEPs e as dimensões da embalagem. O cálculo é uma estimativa do Melhor Envio e pode diferir do valor exibido no checkout da loja.'}
            </p>
          </div>
          <form className="quotation-shipping-form" onSubmit={handleCalculateShipping}>
            <div className="quotation-shipping-fields">
              {!usesMercadoLivre && (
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
              )}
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
              {!usesMercadoLivre && (
                <>
                  <div className="form-field">
                    <label htmlFor="expense-shipping-weight">Peso (kg)</label>
                    <input
                      id="expense-shipping-weight"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={packageDetails.package_weight_kg}
                      onChange={(event) =>
                        updatePackageDetail('package_weight_kg', event.target.value)
                      }
                      required
                      disabled={
                        isCalculatingShipping || isSavingQuotation || savedQuotation !== null
                      }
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
                      onChange={(event) =>
                        updatePackageDetail('package_width_cm', event.target.value)
                      }
                      required
                      disabled={
                        isCalculatingShipping || isSavingQuotation || savedQuotation !== null
                      }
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
                      onChange={(event) =>
                        updatePackageDetail('package_height_cm', event.target.value)
                      }
                      required
                      disabled={
                        isCalculatingShipping || isSavingQuotation || savedQuotation !== null
                      }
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
                      onChange={(event) =>
                        updatePackageDetail('package_length_cm', event.target.value)
                      }
                      required
                      disabled={
                        isCalculatingShipping || isSavingQuotation || savedQuotation !== null
                      }
                    />
                  </div>
                </>
              )}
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

          {activeProductDraft && selectedShipping && (
            <div className="quotation-total">
              <span>
                Total estimado: {formatCurrencyBRL(activeProductDraft.price)} +{' '}
                {formatCurrencyBRL(selectedShipping.price)}
              </span>
              <strong>
                {formatCurrencyBRL(
                  roundCurrency(activeProductDraft.price + selectedShipping.price)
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
          <div
            className={`form-field expense-document-field${isDragOverDocument ? ' is-drag-over' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setIsDragOverDocument(true)
            }}
            onDragLeave={() => setIsDragOverDocument(false)}
            onDrop={(event) => {
              event.preventDefault()
              setIsDragOverDocument(false)
              void handleStagedExpenseDocuments(Array.from(event.dataTransfer.files))
            }}
          >
            <span id="expense-document-label" className="expense-document-label">
              Documento (boleto ou nota)
            </span>
            <div className="expense-document-picker">
              <button
                className="secondary-button"
                type="button"
                onClick={() => expenseDocumentInputRef.current?.click()}
                disabled={isSaving || isReadingDocument}
              >
                Selecionar arquivo(s)
              </button>
              <span>
                ou arraste e solte aqui · PDF, imagem, XML (NF-e), planilha, Word ou texto (máx. 50
                MB). Os valores lidos do documento preenchem o formulário.
              </span>
            </div>
            <input
              ref={expenseDocumentInputRef}
              type="file"
              multiple
              accept={expenseDocumentAccept}
              aria-labelledby="expense-document-label"
              className="expense-document-input"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                void handleStagedExpenseDocuments(files)
              }}
              disabled={isSaving || isReadingDocument}
            />
            {isReadingDocument && (
              <p className="notice" role="status">
                {documentProgress ?? 'Lendo documento...'}
              </p>
            )}
            {!isReadingDocument && documentNotice && (
              <p className="notice" role="status">
                {documentNotice}
              </p>
            )}
            {documentError && (
              <p className="form-error" role="alert">
                {documentError}
              </p>
            )}
            {stagedDocuments.length > 0 && (
              <ul className="document-list expense-staged-documents">
                {stagedDocuments.map((file, index) => (
                  <li key={`${file.name}-${file.size}-${index}`}>
                    <div>
                      <strong>{file.name}</strong>
                      <span>{formatFileSize(file.size)}</span>
                    </div>
                    <div className="document-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => removeStagedExpenseDocument(index)}
                        disabled={isSaving || isReadingDocument}
                      >
                        Remover
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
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
              onClick={() =>
                requestDiscard(
                  'As alterações não salvas serão descartadas, incluindo arquivos anexados ainda não salvos.',
                  resetForm
                )
              }
              disabled={isSaving}
            >
              Cancelar
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={
                isSaving ||
                isReadingDocument ||
                isCalculatingShipping ||
                isSavingQuotation ||
                (selectedProductDraft !== null && !savedQuotation)
              }
            >
              {isSaving
                ? 'Salvando...'
                : isReadingDocument
                  ? 'Lendo documento...'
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
                <th scope="col">Comprovantes</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <Fragment key={expense.id}>
                  <tr>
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
                        onClick={() => void toggleExpenseDocuments(expense)}
                        aria-expanded={expandedExpenseId === expense.id}
                        aria-label={`${
                          expandedExpenseId === expense.id ? 'Ocultar' : 'Ver'
                        } comprovantes de ${expense.description}`}
                      >
                        {expandedExpenseId === expense.id ? 'Ocultar' : 'Ver comprovantes'}
                      </button>
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => openEditForm(expense)}
                          disabled={isQuotationDraft || isSaving}
                          aria-label={`Editar despesa: ${expense.description}`}
                        >
                          Editar
                        </button>
                        <button
                          className="danger-button"
                          type="button"
                          aria-label={`Excluir despesa: ${expense.description}`}
                          onClick={() => {
                            setExpenseDeleteError(null)
                            setExpenseToDelete(expense)
                          }}
                          disabled={isSaving}
                        >
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                  {expandedExpenseId === expense.id && (
                    <tr className="expense-docs-row">
                      <td colSpan={7}>
                        <div className="expense-documents">
                          <div className="expense-documents-header">
                            <p className="notice">
                              Comprovantes vinculados a esta despesa. Formatos aceitos: PDF,
                              imagens, XML (NF-e), planilhas e documentos do Word/Excel.
                            </p>
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() => void handleUploadExpenseDocument(expense.id)}
                              disabled={isUploadingDocument}
                            >
                              {isUploadingDocument ? 'Enviando...' : 'Anexar comprovante'}
                            </button>
                          </div>
                          {documentsError && (
                            <p className="notice error-notice" role="alert">
                              {documentsError}
                            </p>
                          )}
                          {isLoadingDocuments ? (
                            <p className="notice">Carregando comprovantes...</p>
                          ) : expenseDocuments.length === 0 ? (
                            <p className="notice empty-notice">
                              Nenhum comprovante anexado a esta despesa.
                            </p>
                          ) : (
                            <ul className="document-list">
                              {expenseDocuments.map((document) => (
                                <li key={document.id}>
                                  <div>
                                    <strong>{document.original_name}</strong>
                                    <span>
                                      {formatDateBR(document.uploaded_at.slice(0, 10))} ·{' '}
                                      {formatFileSize(document.file_size)}
                                    </span>
                                  </div>
                                  <div className="document-actions">
                                    <button
                                      className="secondary-button"
                                      type="button"
                                      onClick={() => void handleOpenExpenseDocument(document.id)}
                                      aria-label={`Abrir comprovante: ${document.original_name}`}
                                    >
                                      Abrir
                                    </button>
                                    <button
                                      className="secondary-button"
                                      type="button"
                                      onClick={() => {
                                        setDocumentDeleteError(null)
                                        setDocumentToDelete(document)
                                      }}
                                    >
                                      Remover
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {discardAction && (
        <ConfirmDialog
          title="Descartar alterações?"
          message={discardAction.message}
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => {
            const action = discardAction.action
            setDiscardAction(null)
            action()
          }}
          onClose={() => setDiscardAction(null)}
        />
      )}

      {expenseToDelete && (
        <ConfirmDialog
          title="Excluir despesa"
          message={
            <>
              Excluir a despesa <strong>{expenseToDelete.description}</strong> (
              {formatCurrencyBRL(expenseToDelete.amount)})? Os comprovantes vinculados serão
              mantidos, apenas desvinculados desta despesa. Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={expenseDeleteError}
          onConfirm={handleConfirmDeleteExpense}
          onClose={() => {
            setExpenseToDelete(null)
            setExpenseDeleteError(null)
          }}
        />
      )}

      {documentToDelete && (
        <ConfirmDialog
          title="Remover comprovante"
          message={
            <>
              Remover o arquivo <strong>{documentToDelete.original_name}</strong>? O arquivo será
              removido permanentemente. Esta ação é irreversível.
            </>
          }
          confirmLabel="Remover"
          busyLabel="Removendo..."
          isBusy={isDeletingDocument}
          error={documentDeleteError}
          onConfirm={handleConfirmDeleteExpenseDocument}
          onClose={() => {
            setDocumentToDelete(null)
            setDocumentDeleteError(null)
          }}
        />
      )}
    </section>
  )
}
