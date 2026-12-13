import { useMemo, useRef, useState } from 'react'
import { formatFileSize, formatTimestampBR, getErrorMessage } from '../../utils/formatters'
import type {
  AttachProjectReferenceDocumentInput,
  CreateProjectReferenceLinkInput,
  DeleteProjectReferenceInput,
  ProjectReference,
  ProjectReferenceCategory,
  UpdateProjectReferenceInput
} from '../../../../shared/project-workspace'
import {
  groupReferencesByCategory,
  normalizeProjectReferenceCategory,
  projectReferenceCategories,
  projectReferenceCategoryLabels
} from '../../utils/document-references'
import { getFileExtension, maximumExpenseDocumentSizeBytes } from '../../utils/expense-document'
import { ConfirmDialog } from '../ConfirmDialog'

interface ProjectDocumentsTabProps {
  projectId: number
  references: ProjectReference[]
  onAttachDocument: (input: AttachProjectReferenceDocumentInput) => Promise<ProjectReference>
  onAddLink: (input: CreateProjectReferenceLinkInput) => Promise<ProjectReference>
  onDelete: (input: DeleteProjectReferenceInput) => Promise<void>
  onUpdate: (input: UpdateProjectReferenceInput) => Promise<ProjectReference>
  onOpen: (referenceId: number) => Promise<void>
  highlightedItemId?: number | null
}

const documentExtensions = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.odt',
  '.ods',
  '.ppt',
  '.pptx',
  '.odp',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.txt',
  '.csv',
  '.md',
  '.xml',
  '.zip'
]

const documentAccept = documentExtensions.join(',')

function validateDocumentFile(file: File): string | null {
  if (!documentExtensions.includes(getFileExtension(file.name))) {
    return `Formato não permitido para "${file.name}". Use PDF, Word, Excel, PowerPoint, imagem, texto ou XML.`
  }
  if (file.size > maximumExpenseDocumentSizeBytes) {
    return `"${file.name}" excede o limite de 50 MB.`
  }
  return null
}

function getDefaultTitle(fileName: string): string {
  const extension = getFileExtension(fileName)
  return extension ? fileName.slice(0, -extension.length) : fileName
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function ProjectDocumentsTab({
  projectId,
  references,
  onAttachDocument,
  onAddLink,
  onDelete,
  onUpdate,
  onOpen,
  highlightedItemId = null
}: ProjectDocumentsTabProps): React.JSX.Element {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<ProjectReferenceCategory>('desenvolvimento')
  const [description, setDescription] = useState('')
  const [stagedFiles, setStagedFiles] = useState<File[]>([])
  const [isDragOver, setIsDragOver] = useState(false)
  const [isAttaching, setIsAttaching] = useState(false)
  const [linkTitle, setLinkTitle] = useState('')
  const [linkCategory, setLinkCategory] = useState<ProjectReferenceCategory>('desenvolvimento')
  const [linkDescription, setLinkDescription] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [isAddingLink, setIsAddingLink] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProjectReferenceCategory>('all')
  const [error, setError] = useState<string | null>(null)
  const [referenceToDelete, setReferenceToDelete] = useState<ProjectReference | null>(null)
  const [editingReference, setEditingReference] = useState<ProjectReference | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editCategory, setEditCategory] = useState<ProjectReferenceCategory>('desenvolvimento')
  const [editDescription, setEditDescription] = useState('')
  const [editUrl, setEditUrl] = useState('')
  const [editError, setEditError] = useState<string | null>(null)
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  function openEditReference(reference: ProjectReference): void {
    setEditingReference(reference)
    setEditTitle(reference.title)
    setEditCategory(normalizeProjectReferenceCategory(reference.category))
    setEditDescription(reference.description ?? '')
    setEditUrl(reference.url ?? '')
    setEditError(null)
  }

  function renderCategoryListbox(
    id: string,
    label: string,
    value: ProjectReferenceCategory,
    onChange: (value: ProjectReferenceCategory) => void,
    disabled: boolean
  ): React.JSX.Element {
    return (
      <div className="form-field">
        <label htmlFor={id}>{label}</label>
        <select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value as ProjectReferenceCategory)}
          disabled={disabled}
        >
          {projectReferenceCategories.map((categoryOption) => (
            <option key={categoryOption} value={categoryOption}>
              {projectReferenceCategoryLabels[categoryOption]}
            </option>
          ))}
        </select>
      </div>
    )
  }

  async function handleSaveReferenceEdit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!editingReference) return
    setEditError(null)
    if (!editTitle.trim()) {
      setEditError('Informe um título para a referência.')
      return
    }
    setIsSavingEdit(true)
    try {
      await onUpdate({
        id: editingReference.id,
        project_id: projectId,
        category: editCategory,
        title: editTitle,
        description: editDescription.trim(),
        url: editingReference.kind === 'link' ? editUrl : null
      })
      setEditingReference(null)
    } catch (cause) {
      setEditError(getErrorMessage(cause, 'Não foi possível salvar a referência.'))
    } finally {
      setIsSavingEdit(false)
    }
  }
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDeletingReference, setIsDeletingReference] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const filteredReferences = useMemo(() => {
    const term = normalizeSearchText(searchTerm.trim())
    return references.filter((reference) => {
      if (
        categoryFilter !== 'all' &&
        normalizeProjectReferenceCategory(reference.category) !== categoryFilter
      )
        return false
      if (!term) return true
      return normalizeSearchText(
        `${reference.title} ${reference.description ?? ''} ${reference.original_name ?? ''} ${
          reference.url ?? ''
        } ${projectReferenceCategoryLabels[normalizeProjectReferenceCategory(reference.category)]}`
      ).includes(term)
    })
  }, [references, searchTerm, categoryFilter])

  const groupedReferences = useMemo(
    () => groupReferencesByCategory(filteredReferences),
    [filteredReferences]
  )

  function handleStagedFiles(files: File[]): void {
    setError(null)
    const accepted: File[] = []
    const rejectedMessages: string[] = []
    for (const file of files) {
      const validationError = validateDocumentFile(file)
      if (validationError) rejectedMessages.push(validationError)
      else accepted.push(file)
    }
    if (rejectedMessages.length > 0) setError(rejectedMessages.join(' '))
    if (accepted.length > 0) setStagedFiles((current) => [...current, ...accepted])
  }

  function removeStagedFile(index: number): void {
    setStagedFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
  }

  function getStagedFileTitle(file: File): string {
    if (stagedFiles.length === 1 && title.trim() !== '') return title.trim()
    return getDefaultTitle(file.name)
  }

  async function handleAttachDocuments(): Promise<void> {
    if (stagedFiles.length === 0 || isAttaching) return

    setError(null)
    setIsAttaching(true)
    const failedFiles: File[] = []
    const failedNames: string[] = []
    try {
      for (const file of stagedFiles) {
        try {
          const sourcePath = window.api.getPathForFile(file)
          if (sourcePath === '') throw new Error('caminho do arquivo não disponível')
          await onAttachDocument({
            project_id: projectId,
            category,
            title: getStagedFileTitle(file),
            description: description.trim(),
            source_path: sourcePath
          })
        } catch {
          failedFiles.push(file)
          failedNames.push(file.name)
        }
      }

      setStagedFiles(failedFiles)
      if (failedFiles.length === 0) {
        setTitle('')
        setDescription('')
      } else {
        setError(
          `Não foi possível anexar: ${failedNames.join(', ')}. Confira os arquivos e tente novamente.`
        )
      }
    } finally {
      setIsAttaching(false)
    }
  }

  async function handleAddLink(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    if (linkTitle.trim() === '') {
      setError('Informe um título para o link.')
      return
    }
    if (linkUrl.trim() === '') {
      setError('Informe a URL do link.')
      return
    }

    setIsAddingLink(true)
    try {
      await onAddLink({
        project_id: projectId,
        category: linkCategory,
        title: linkTitle.trim(),
        description: linkDescription.trim(),
        url: linkUrl.trim()
      })
      setLinkTitle('')
      setLinkDescription('')
      setLinkUrl('')
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível adicionar o link.'))
    } finally {
      setIsAddingLink(false)
    }
  }

  async function handleOpenReference(reference: ProjectReference): Promise<void> {
    setError(null)
    try {
      await onOpen(reference.id)
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível abrir o documento.'))
    }
  }

  async function handleConfirmDeleteReference(): Promise<void> {
    if (!referenceToDelete) return
    setDeleteError(null)
    setIsDeletingReference(true)
    try {
      await onDelete({ id: referenceToDelete.id, project_id: projectId })
      setReferenceToDelete(null)
    } catch (cause) {
      setDeleteError(getErrorMessage(cause, 'Não foi possível remover o documento.'))
    } finally {
      setIsDeletingReference(false)
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="documents-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="documents-heading">Documentos do projeto</h3>
          <p>Arquivos e links importantes deste projeto, em um só lugar.</p>
        </div>
      </div>

      <div className="workspace-form project-documents-form">
        <div className="form-field">
          <label htmlFor="project-document-title">Título do documento (opcional)</label>
          <input
            id="project-document-title"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex.: Contrato, manual, planilha de custos — padrão: nome do arquivo"
            disabled={isAttaching}
          />
        </div>
        {renderCategoryListbox(
          'project-document-category',
          'Categoria',
          category,
          setCategory,
          isAttaching
        )}
        <div className="form-field">
          <label htmlFor="project-document-description">Descrição do documento (opcional)</label>
          <textarea
            id="project-document-description"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Ex.: Petição de restauração do depósito INPI nº BR 10 2022 026425 2"
            disabled={isAttaching}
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
          <span id="project-document-file-label" className="expense-document-label">
            Arquivo(s)
          </span>
          <div className="expense-document-picker">
            <button
              className="secondary-button"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAttaching}
            >
              Selecionar arquivo(s)
            </button>
            <span>
              ou arraste e solte aqui · PDF, Word, Excel, PowerPoint, imagem, texto ou XML (máx. 50
              MB).
            </span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={documentAccept}
            aria-labelledby="project-document-file-label"
            className="expense-document-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              handleStagedFiles(files)
            }}
            disabled={isAttaching}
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
                      disabled={isAttaching}
                    >
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="workspace-form-actions">
          <button
            className="primary-button"
            type="button"
            onClick={() => void handleAttachDocuments()}
            disabled={stagedFiles.length === 0 || isAttaching}
          >
            {isAttaching ? 'Adicionando...' : 'Adicionar documento(s)'}
          </button>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <form className="workspace-form project-documents-form" onSubmit={handleAddLink}>
        <h4>Adicionar link importante</h4>
        <div className="workspace-form-grid">
          <div className="form-field">
            <label htmlFor="project-document-link-title">Título do link</label>
            <input
              id="project-document-link-title"
              type="text"
              value={linkTitle}
              onChange={(event) => setLinkTitle(event.target.value)}
              placeholder="Ex.: Pasta do projeto no Drive"
              required
              disabled={isAddingLink}
            />
          </div>
          <div className="form-field">
            <label htmlFor="project-document-link-url">URL</label>
            <input
              id="project-document-link-url"
              type="url"
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
              placeholder="https://..."
              required
              disabled={isAddingLink}
            />
          </div>
          <div className="form-field">
            <label htmlFor="project-document-link-description">Descrição (opcional)</label>
            <input
              id="project-document-link-description"
              type="text"
              value={linkDescription}
              onChange={(event) => setLinkDescription(event.target.value)}
              placeholder="Ex.: Pasta compartilhada do projeto"
              disabled={isAddingLink}
            />
          </div>
          {renderCategoryListbox(
            'project-document-link-category',
            'Categoria',
            linkCategory,
            setLinkCategory,
            isAddingLink
          )}
        </div>
        <div className="workspace-form-actions">
          <button className="secondary-button" type="submit" disabled={isAddingLink}>
            {isAddingLink ? 'Adicionando...' : 'Adicionar link'}
          </button>
        </div>
      </form>

      {editingReference && (
        <form className="workspace-form project-documents-form" onSubmit={handleSaveReferenceEdit}>
          <h4>Editar referência</h4>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="project-document-edit-title">Título</label>
              <input
                id="project-document-edit-title"
                type="text"
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                required
                disabled={isSavingEdit}
              />
            </div>
            {editingReference.kind === 'link' && (
              <div className="form-field">
                <label htmlFor="project-document-edit-url">URL</label>
                <input
                  id="project-document-edit-url"
                  type="url"
                  value={editUrl}
                  onChange={(event) => setEditUrl(event.target.value)}
                  required
                  disabled={isSavingEdit}
                />
              </div>
            )}
            {renderCategoryListbox(
              'project-document-edit-category',
              'Categoria',
              editCategory,
              setEditCategory,
              isSavingEdit
            )}
            <div className="form-field">
              <label htmlFor="project-document-edit-description">
                Descrição do documento (opcional)
              </label>
              <textarea
                id="project-document-edit-description"
                rows={3}
                value={editDescription}
                onChange={(event) => setEditDescription(event.target.value)}
                placeholder="Descreva o que é este documento..."
                disabled={isSavingEdit}
              />
            </div>
          </div>
          {editError && (
            <p className="form-error" role="alert">
              {editError}
            </p>
          )}
          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isSavingEdit}
              onClick={() => setEditingReference(null)}
            >
              Cancelar edição
            </button>
            <button className="primary-button" type="submit" disabled={isSavingEdit}>
              {isSavingEdit ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </form>
      )}

      {references.length > 0 && (
        <div className="workspace-form-grid project-documents-filters">
          <div className="form-field">
            <label htmlFor="project-document-search">Buscar documento</label>
            <input
              id="project-document-search"
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Filtrar por título, descrição, nome do arquivo ou URL..."
            />
          </div>
          <div className="form-field">
            <label htmlFor="project-document-category-filter">Categoria</label>
            <select
              id="project-document-category-filter"
              value={categoryFilter}
              onChange={(event) => {
                const value = event.target.value
                if (
                  value === 'all' ||
                  projectReferenceCategories.includes(value as ProjectReferenceCategory)
                ) {
                  setCategoryFilter(value as 'all' | ProjectReferenceCategory)
                }
              }}
            >
              <option value="all">Todas as categorias</option>
              {projectReferenceCategories.map((categoryOption) => (
                <option key={categoryOption} value={categoryOption}>
                  {projectReferenceCategoryLabels[categoryOption]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {references.length === 0 ? (
        <p className="notice empty-notice">Nenhum documento adicionado a este projeto ainda.</p>
      ) : filteredReferences.length === 0 ? (
        <p className="notice empty-notice">Nenhum documento encontrado para esta busca.</p>
      ) : (
        <div className="project-documents-groups">
          {groupedReferences.map((group) => (
            <section key={group.category} aria-label={group.label}>
              <h4 className="project-documents-group-heading">
                {group.label}
                <span>
                  {' · '}
                  {group.references.length}{' '}
                  {group.references.length === 1 ? 'documento' : 'documentos'}
                </span>
              </h4>
              <ul className="document-list project-documents-list">
                {group.references.map((reference) => (
                  <li
                    key={reference.id}
                    id={
                      highlightedItemId === reference.id
                        ? `highlighted-item-${reference.id}`
                        : undefined
                    }
                    className={highlightedItemId === reference.id ? 'is-highlighted' : undefined}
                  >
                    <div>
                      <strong>{reference.title}</strong>
                      <span>
                        {reference.kind === 'link' ? 'Link' : 'Documento'} · {group.label}
                        {reference.kind === 'document' && reference.original_name
                          ? ` · ${reference.original_name}`
                          : ''}
                        {reference.kind === 'link' && reference.url ? ` · ${reference.url}` : ''} ·{' '}
                        {formatTimestampBR(reference.created_at)}
                        {reference.file_size !== null
                          ? ` · ${formatFileSize(reference.file_size)}`
                          : ''}
                      </span>
                      {reference.description && (
                        <span className="document-description">{reference.description}</span>
                      )}
                    </div>
                    <div className="document-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void handleOpenReference(reference)}
                        aria-label={`Abrir: ${reference.title}`}
                      >
                        Abrir
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        aria-label={`Editar: ${reference.title}`}
                        onClick={() => openEditReference(reference)}
                      >
                        Editar
                      </button>
                      <button
                        className="danger-button"
                        type="button"
                        aria-label={`Remover: ${reference.title}`}
                        onClick={() => {
                          setDeleteError(null)
                          setReferenceToDelete(reference)
                        }}
                      >
                        Remover
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <p className="notice project-documents-footnote">
        Documentos adicionados somente a esta aba ficam guardados no projeto e não são vinculados a
        despesas, atividades ou colaboradores.
      </p>

      {referenceToDelete && (
        <ConfirmDialog
          title="Remover documento"
          message={
            <>
              Remover <strong>{referenceToDelete.title}</strong>? Se for um arquivo, ele será
              removido permanentemente. Esta ação é irreversível.
            </>
          }
          confirmLabel="Remover"
          busyLabel="Removendo..."
          isBusy={isDeletingReference}
          error={deleteError}
          onConfirm={handleConfirmDeleteReference}
          onClose={() => {
            setReferenceToDelete(null)
            setDeleteError(null)
          }}
        />
      )}
    </section>
  )
}
