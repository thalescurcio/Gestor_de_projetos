import { useCallback, useMemo, useRef, useState } from 'react'
import {
  formatDateBR,
  formatFileSize,
  getErrorMessage,
  getTodayIsoDate
} from '../../utils/formatters'
import type {
  AttachProjectDocumentInput,
  CorrectionRecord,
  CorrectionRecordInput,
  CorrectionStage,
  DeleteCorrectionRecordInput,
  DeleteProjectDocumentInput,
  ProjectDocument,
  UpdateCorrectionRecordInput,
  UploadProjectDocumentInput
} from '../../../../shared/project-workspace'
import { getFileExtension, maximumExpenseDocumentSizeBytes } from '../../utils/expense-document'
import { groupCorrectionsByDate } from '../../utils/corrections'
import { ConfirmDialog } from '../ConfirmDialog'
import { FilterBar } from '../FilterBar'
import { isIsoDateInPeriod, matchesSearchTerm, type PeriodPreset } from '../../utils/period-filter'

interface ProjectCorrectionsTabProps {
  corrections: CorrectionRecord[]
  documents: ProjectDocument[]
  projectId: number
  isSaving: boolean
  isUploading: boolean
  onSave: (input: CorrectionRecordInput | UpdateCorrectionRecordInput) => Promise<CorrectionRecord>
  onDelete: (input: DeleteCorrectionRecordInput) => Promise<void>
  onUploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  onAttachDocument: (input: AttachProjectDocumentInput) => Promise<ProjectDocument>
  onOpenDocument: (documentId: number) => Promise<void>
  onDeleteDocument: (input: DeleteProjectDocumentInput) => Promise<void>
  highlightedItemId?: number | null
}

const correctionStageLabels: Record<CorrectionStage, string> = {
  identificada: 'Identificada',
  em_correcao: 'Em correção',
  validada: 'Validada',
  concluida: 'Concluída'
}

const correctionStages = Object.keys(correctionStageLabels) as CorrectionStage[]

const attachmentExtensions = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.txt',
  '.csv',
  '.xml',
  '.zip'
]

const attachmentAccept = attachmentExtensions.join(',')

function validateAttachmentFile(file: File): string | null {
  if (!attachmentExtensions.includes(getFileExtension(file.name))) {
    return `Formato não permitido para "${file.name}". Use imagem (print), PDF, Word, Excel ou texto.`
  }
  if (file.size > maximumExpenseDocumentSizeBytes) {
    return `"${file.name}" excede o limite de 50 MB.`
  }
  return null
}

export function ProjectCorrectionsTab({
  corrections,
  documents,
  projectId,
  isSaving,
  isUploading,
  onSave,
  onDelete,
  onUploadDocument,
  onAttachDocument,
  onOpenDocument,
  onDeleteDocument,
  highlightedItemId = null
}: ProjectCorrectionsTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<CorrectionRecord | null>(null)
  const [correctionDate, setCorrectionDate] = useState(getTodayIsoDate)
  const [correctionTime, setCorrectionTime] = useState('')
  const [stage, setStage] = useState<CorrectionStage>('identificada')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [attachmentsNotice, setAttachmentsNotice] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [recordToDelete, setRecordToDelete] = useState<CorrectionRecord | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)

  const [search, setSearch] = useState('')
  const [stageFilter, setStageFilter] = useState<'all' | CorrectionStage>('all')
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all')
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')

  const [expandedRecordId, setExpandedRecordId] = useState<number | null>(highlightedItemId)
  const [recordDocuments, setRecordDocuments] = useState<ProjectDocument[]>([])
  const [isLoadingDocuments, setIsLoadingDocuments] = useState(false)
  const [documentsError, setDocumentsError] = useState<string | null>(null)
  const [documentToDelete, setDocumentToDelete] = useState<ProjectDocument | null>(null)
  const [documentDeleteError, setDocumentDeleteError] = useState<string | null>(null)
  const [isDeletingDocument, setIsDeletingDocument] = useState(false)
  const documentsRequestRef = useRef(0)

  const attachmentCountByCorrectionId = useMemo(() => {
    const counts = new Map<number, number>()
    for (const document of documents) {
      if (document.correction_id !== null) {
        counts.set(document.correction_id, (counts.get(document.correction_id) ?? 0) + 1)
      }
    }
    return counts
  }, [documents])

  const filteredCorrections = useMemo(() => {
    const today = getTodayIsoDate()
    return corrections.filter(
      (record) =>
        (stageFilter === 'all' || record.stage === stageFilter) &&
        isIsoDateInPeriod(
          record.correction_date,
          periodPreset,
          today,
          filterStartDate,
          filterEndDate
        ) &&
        matchesSearchTerm(search, record.title, record.description, record.correction_time)
    )
  }, [corrections, stageFilter, periodPreset, filterStartDate, filterEndDate, search])

  const groupedCorrections = useMemo(
    () => groupCorrectionsByDate(filteredCorrections),
    [filteredCorrections]
  )

  const hasActiveFilters = stageFilter !== 'all' || periodPreset !== 'all' || search.trim() !== ''

  function clearFilters(): void {
    setSearch('')
    setStageFilter('all')
    setPeriodPreset('all')
    setFilterStartDate('')
    setFilterEndDate('')
  }

  const isFormDirty = editingRecord
    ? correctionDate !== editingRecord.correction_date ||
      correctionTime !== (editingRecord.correction_time ?? '') ||
      stage !== editingRecord.stage ||
      title !== editingRecord.title ||
      description !== editingRecord.description ||
      stagedFiles.length > 0
    : title.trim() !== '' ||
      description.trim() !== '' ||
      correctionTime !== '' ||
      stagedFiles.length > 0

  function resetForm(): void {
    setIsFormOpen(false)
    setEditingRecord(null)
    setIsDiscardConfirmOpen(false)
    setCorrectionDate(getTodayIsoDate())
    setCorrectionTime('')
    setStage('identificada')
    setTitle('')
    setDescription('')
    setStagedFiles([])
    setError(null)
    setAttachmentsNotice(null)
    setIsDragOver(false)
  }

  function closeForm(): void {
    if (isFormDirty) {
      setIsDiscardConfirmOpen(true)
      return
    }
    resetForm()
  }

  function openCreateForm(): void {
    resetForm()
    setIsFormOpen(true)
  }

  function openEditForm(record: CorrectionRecord): void {
    setEditingRecord(record)
    setCorrectionDate(record.correction_date)
    setCorrectionTime(record.correction_time ?? '')
    setStage(record.stage)
    setTitle(record.title)
    setDescription(record.description)
    setStagedFiles([])
    setError(null)
    setAttachmentsNotice(null)
    setIsFormOpen(true)
  }

  function handleStagedFiles(files: File[]): void {
    setError(null)
    const accepted: File[] = []
    const rejectedMessages: string[] = []
    for (const file of files) {
      const validationError = validateAttachmentFile(file)
      if (validationError) rejectedMessages.push(validationError)
      else accepted.push(file)
    }
    if (rejectedMessages.length > 0) setError(rejectedMessages.join(' '))
    if (accepted.length > 0) setStagedFiles((current) => [...current, ...accepted])
  }

  function removeStagedFile(index: number): void {
    setStagedFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    setAttachmentsNotice(null)

    if (!title.trim()) {
      setError('Informe um título para a correção.')
      return
    }
    if (!description.trim()) {
      setError('Descreva a correção realizada.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        correction_date: correctionDate,
        correction_time: correctionTime || null,
        stage,
        title: title.trim(),
        description: description.trim()
      }
      const savedRecord = await onSave(editingRecord ? { ...input, id: editingRecord.id } : input)

      const failedFiles: File[] = []
      for (const file of stagedFiles) {
        try {
          const sourcePath = window.api.getPathForFile(file)
          if (sourcePath === '') throw new Error('caminho do arquivo não disponível')
          await onAttachDocument({
            project_id: projectId,
            expense_id: null,
            correction_id: savedRecord.id,
            source_path: sourcePath
          })
        } catch {
          failedFiles.push(file)
        }
      }

      if (failedFiles.length > 0) {
        openEditForm(savedRecord)
        setStagedFiles(failedFiles)
        setAttachmentsNotice(
          `Registro salvo, mas não foi possível anexar: ${failedFiles
            .map((file) => file.name)
            .join(
              ', '
            )}. Os arquivos foram mantidos no formulário — salve novamente para anexá-los.`
        )
      } else {
        resetForm()
      }
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar o registro de correção.'))
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!recordToDelete) return
    setDeleteError(null)
    try {
      await onDelete({ id: recordToDelete.id, project_id: projectId })
      if (editingRecord?.id === recordToDelete.id) resetForm()
      if (expandedRecordId === recordToDelete.id) setExpandedRecordId(null)
      setRecordToDelete(null)
    } catch (cause) {
      setDeleteError(getErrorMessage(cause, 'Não foi possível excluir o registro de correção.'))
    }
  }

  const loadRecordDocuments = useCallback(
    async (correctionId: number): Promise<void> => {
      const requestId = ++documentsRequestRef.current
      try {
        const loaded = await window.api.projectWorkspace.documents.listByCorrection(
          projectId,
          correctionId
        )
        if (documentsRequestRef.current !== requestId) return
        setRecordDocuments(
          [...loaded].sort(
            (first, second) =>
              second.uploaded_at.localeCompare(first.uploaded_at) || second.id - first.id
          )
        )
      } finally {
        if (documentsRequestRef.current === requestId) {
          setIsLoadingDocuments(false)
        }
      }
    },
    [projectId]
  )

  async function toggleRecordDocuments(record: CorrectionRecord): Promise<void> {
    setDocumentsError(null)
    if (expandedRecordId === record.id) {
      documentsRequestRef.current += 1
      setExpandedRecordId(null)
      setRecordDocuments([])
      setIsLoadingDocuments(false)
      return
    }
    setExpandedRecordId(record.id)
    setRecordDocuments([])
    setIsLoadingDocuments(true)
    try {
      await loadRecordDocuments(record.id)
    } catch (cause) {
      setDocumentsError(
        getErrorMessage(cause, 'Não foi possível carregar os prints e documentos desta correção.')
      )
    }
  }

  async function handleUploadForRecord(record: CorrectionRecord): Promise<void> {
    setDocumentsError(null)
    setIsLoadingDocuments(true)
    try {
      await onUploadDocument({
        project_id: projectId,
        collaborator_id: null,
        daily_activity_id: null,
        expense_id: null,
        correction_id: record.id
      })
      await loadRecordDocuments(record.id)
    } catch (cause) {
      setDocumentsError(
        getErrorMessage(cause, 'Não foi possível enviar o print ou documento da correção.')
      )
    } finally {
      setIsLoadingDocuments(false)
    }
  }

  async function handleOpenDocument(documentId: number): Promise<void> {
    setDocumentsError(null)
    try {
      await onOpenDocument(documentId)
    } catch (cause) {
      setDocumentsError(getErrorMessage(cause, 'Não foi possível abrir o arquivo da correção.'))
    }
  }

  async function handleConfirmDeleteDocument(): Promise<void> {
    if (!documentToDelete) return
    setDocumentDeleteError(null)
    setIsDeletingDocument(true)
    try {
      await onDeleteDocument({ id: documentToDelete.id, project_id: projectId })
      setRecordDocuments((current) => current.filter((item) => item.id !== documentToDelete.id))
      setDocumentToDelete(null)
    } catch (cause) {
      setDocumentDeleteError(
        getErrorMessage(cause, 'Não foi possível remover o arquivo da correção.')
      )
    } finally {
      setIsDeletingDocument(false)
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="corrections-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="corrections-heading">Correções do programa</h3>
          <p>
            Registre correções do próprio aplicativo, com data, horário e etapa, e anexe prints e
            documentos de cada correção.
          </p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova correção
          </button>
        )}
      </div>

      {attachmentsNotice && !isFormOpen && (
        <p className="notice" role="status">
          {attachmentsNotice}
        </p>
      )}

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingRecord ? 'Editar correção' : 'Nova correção'}</h4>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="correction-date">Data</label>
              <input
                id="correction-date"
                type="date"
                value={correctionDate}
                onChange={(event) => setCorrectionDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="correction-time">Horário (opcional)</label>
              <input
                id="correction-time"
                type="time"
                step="60"
                value={correctionTime}
                onChange={(event) => setCorrectionTime(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="correction-stage">Etapa</label>
              <select
                id="correction-stage"
                value={stage}
                onChange={(event) => setStage(event.target.value as CorrectionStage)}
                disabled={isSaving}
              >
                {correctionStages.map((stageOption) => (
                  <option key={stageOption} value={stageOption}>
                    {correctionStageLabels[stageOption]}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="correction-title">Título da correção</label>
              <input
                id="correction-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Ex.: Botões de editar/excluir desalinhados"
                required
                disabled={isSaving}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="correction-description">Descrição da correção</label>
            <textarea
              id="correction-description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Descreva o problema encontrado e a correção aplicada..."
              required
              disabled={isSaving}
            />
          </div>
          <div
            className={`form-field expense-document-field${isDragOver ? ' is-drag-over' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setIsDragOver(true)
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(event) => {
              event.preventDefault()
              setIsDragOver(false)
              handleStagedFiles(Array.from(event.dataTransfer.files))
            }}
          >
            <span id="correction-attachment-label" className="expense-document-label">
              Prints e documentos (opcional)
            </span>
            <div className="expense-document-picker">
              <button
                className="secondary-button"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSaving}
              >
                Selecionar arquivo(s)
              </button>
              <span>
                ou arraste e solte aqui · prints, imagens, PDF ou documento sobre a correção (máx.
                50 MB por arquivo).
              </span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={attachmentAccept}
              aria-labelledby="correction-attachment-label"
              className="expense-document-input"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                handleStagedFiles(files)
              }}
              disabled={isSaving}
            />
            {stagedFiles.length > 0 && (
              <ul className="document-list expense-staged-documents">
                {stagedFiles.map((file, index) => (
                  <li key={`${file.name}-${file.size}-${index}`}>
                    <div>
                      <strong>{file.name}</strong>
                      <span>{formatFileSize(file.size)}</span>
                    </div>
                    <div className="document-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => removeStagedFile(index)}
                        disabled={isSaving}
                      >
                        Remover
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {attachmentsNotice && (
            <p className="notice error-notice" role="alert">
              {attachmentsNotice}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isSaving}
              onClick={closeForm}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar correção'}
            </button>
          </div>
        </form>
      )}

      {corrections.length > 0 && (
        <>
          <FilterBar
            idPrefix="correction-filter"
            periodPreset={periodPreset}
            onPeriodPresetChange={setPeriodPreset}
            customStartDate={filterStartDate}
            customEndDate={filterEndDate}
            onCustomStartDateChange={setFilterStartDate}
            onCustomEndDateChange={setFilterEndDate}
            search={search}
            onSearchChange={setSearch}
            searchLabel="Buscar correção"
            searchPlaceholder="Título ou descrição da correção"
            onClearFilters={hasActiveFilters ? clearFilters : undefined}
          >
            <div className="form-field">
              <label htmlFor="correction-filter-stage">Etapa</label>
              <select
                id="correction-filter-stage"
                value={stageFilter}
                onChange={(event) => {
                  const value = event.target.value
                  if (value === 'all' || correctionStages.includes(value as CorrectionStage)) {
                    setStageFilter(value as 'all' | CorrectionStage)
                  }
                }}
              >
                <option value="all">Todas as etapas</option>
                {correctionStages.map((stageOption) => (
                  <option key={stageOption} value={stageOption}>
                    {correctionStageLabels[stageOption]}
                  </option>
                ))}
              </select>
            </div>
          </FilterBar>
          {filteredCorrections.length > 0 && (
            <p className="filter-summary" role="status">
              {filteredCorrections.length}{' '}
              {filteredCorrections.length === 1 ? 'correção' : 'correções'}
              {hasActiveFilters ? ' no filtro atual' : ''}
            </p>
          )}
        </>
      )}

      {corrections.length === 0 ? (
        <p className="notice empty-notice">
          Nenhuma correção registrada neste projeto ainda. Use “Nova correção” para registrar a
          primeira, com prints e documentos anexados.
        </p>
      ) : filteredCorrections.length === 0 ? (
        <p className="notice empty-notice">Nenhuma correção encontrada neste filtro.</p>
      ) : (
        <div className="correction-groups">
          {groupedCorrections.map((group) => (
            <section key={group.date} aria-label={`Correções de ${formatDateBR(group.date)}`}>
              <h4 className="correction-date-heading">
                {formatDateBR(group.date)}
                <span>
                  {' · '}
                  {group.records.length} {group.records.length === 1 ? 'correção' : 'correções'}
                </span>
              </h4>
              <div className="meeting-report-list">
                {group.records.map((record) => {
                  const attachmentCount = attachmentCountByCorrectionId.get(record.id) ?? 0
                  const isExpanded = expandedRecordId === record.id
                  return (
                    <article
                      className={
                        highlightedItemId === record.id
                          ? 'meeting-report is-highlighted'
                          : 'meeting-report'
                      }
                      key={record.id}
                      id={
                        highlightedItemId === record.id
                          ? `highlighted-item-${record.id}`
                          : undefined
                      }
                    >
                      <div className="meeting-report-heading">
                        <div>
                          <time className="meeting-date" dateTime={record.correction_date}>
                            {formatDateBR(record.correction_date)}
                            {record.correction_time ? ` · ${record.correction_time}` : ''}
                          </time>
                          <h4>{record.title}</h4>
                        </div>
                        <div className="correction-heading-actions">
                          <span className={`correction-stage is-${record.stage}`}>
                            {correctionStageLabels[record.stage]}
                          </span>
                          <div className="table-actions">
                            <button
                              className="secondary-button"
                              type="button"
                              onClick={() => openEditForm(record)}
                              disabled={isSaving}
                              aria-label={`Editar correção: ${record.title}`}
                            >
                              Editar
                            </button>
                            <button
                              className="danger-button"
                              type="button"
                              aria-label={`Excluir correção: ${record.title}`}
                              onClick={() => {
                                setDeleteError(null)
                                setRecordToDelete(record)
                              }}
                              disabled={isSaving}
                            >
                              Excluir
                            </button>
                          </div>
                        </div>
                      </div>
                      <p>{record.description}</p>
                      <div className="correction-attachments-toggle">
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => void toggleRecordDocuments(record)}
                          aria-expanded={isExpanded}
                          aria-label={`${
                            isExpanded ? 'Ocultar' : 'Ver'
                          } prints e documentos de ${record.title}`}
                        >
                          {isExpanded
                            ? 'Ocultar prints e documentos'
                            : `Prints e documentos (${attachmentCount})`}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="expense-documents correction-documents">
                          <div className="expense-documents-header">
                            <p className="notice">
                              Prints e documentos vinculados a esta correção.
                            </p>
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() => void handleUploadForRecord(record)}
                              disabled={isUploading || isLoadingDocuments}
                            >
                              {isUploading ? 'Enviando...' : 'Anexar print/documento'}
                            </button>
                          </div>
                          {documentsError && (
                            <p className="notice error-notice" role="alert">
                              {documentsError}
                            </p>
                          )}
                          {isLoadingDocuments ? (
                            <p className="notice">Carregando prints e documentos...</p>
                          ) : recordDocuments.length === 0 ? (
                            <p className="notice empty-notice">
                              Nenhum print ou documento anexado a esta correção ainda.
                            </p>
                          ) : (
                            <ul className="document-list">
                              {recordDocuments.map((document) => (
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
                                      onClick={() => void handleOpenDocument(document.id)}
                                      aria-label={`Abrir arquivo: ${document.original_name}`}
                                    >
                                      Abrir
                                    </button>
                                    <button
                                      className="danger-button"
                                      type="button"
                                      aria-label={`Remover arquivo: ${document.original_name}`}
                                      onClick={() => {
                                        setDocumentDeleteError(null)
                                        setDocumentToDelete(document)
                                      }}
                                      disabled={isUploading}
                                    >
                                      Remover
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas do registro de correção serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => resetForm()}
          onClose={() => setIsDiscardConfirmOpen(false)}
        />
      )}

      {recordToDelete && (
        <ConfirmDialog
          title="Excluir registro de correção"
          message={
            <>
              Excluir a correção <strong>{recordToDelete.title}</strong> de{' '}
              {formatDateBR(recordToDelete.correction_date)}? Os prints e documentos vinculados
              serão mantidos no projeto, apenas desvinculados. Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={deleteError}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            setRecordToDelete(null)
            setDeleteError(null)
          }}
        />
      )}

      {documentToDelete && (
        <ConfirmDialog
          title="Remover print/documento"
          message={
            <>
              Remover o arquivo <strong>{documentToDelete.original_name}</strong> desta correção?
              Ele será removido permanentemente. Esta ação é irreversível.
            </>
          }
          confirmLabel="Remover"
          busyLabel="Removendo..."
          isBusy={isDeletingDocument}
          error={documentDeleteError}
          onConfirm={handleConfirmDeleteDocument}
          onClose={() => {
            setDocumentToDelete(null)
            setDocumentDeleteError(null)
          }}
        />
      )}
    </section>
  )
}
