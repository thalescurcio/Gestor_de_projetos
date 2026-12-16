import { useMemo, useState } from 'react'
import {
  formatDateBR,
  formatCurrencyBRL,
  formatFileSize,
  formatHoursWorked,
  getErrorMessage,
  getTimeRangeDurationHours,
  getTodayIsoDate
} from '../../utils/formatters'
import type {
  ProjectCollaborator,
  DailyActivity,
  DailyActivityInput,
  DeleteDailyActivityInput,
  DeleteProjectDocumentInput,
  ProjectDocument,
  UpdateDailyActivityInput,
  UploadProjectDocumentInput
} from '../../../../shared/project-workspace'
import { ConfirmDialog } from '../ConfirmDialog'
import {
  filterDailyActivities,
  sortDailyActivitiesByDate,
  summarizeDailyActivities,
  type ActivityPeriodPreset,
  type ActivitySortDirection
} from '../../utils/daily-activity-filter'
import { DailyActivityFilterBar } from './DailyActivityFilterBar'
import { downloadCsv } from '../../utils/csv-export'

interface DailyLogTabProps {
  projectId: number
  team: ProjectCollaborator[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  isSaving: boolean
  isUploading: boolean
  onSave: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onDeleteActivity: (input: DeleteDailyActivityInput) => Promise<void>
  onUploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  onOpenDocument: (documentId: number) => Promise<void>
  onDeleteDocument: (input: DeleteProjectDocumentInput) => Promise<void>
  highlightedActivityId?: number | null
  highlightedDocumentId?: number | null
}

export function DailyLogTab({
  projectId,
  team,
  activities,
  documents,
  isSaving,
  isUploading,
  onSave,
  onDeleteActivity,
  onUploadDocument,
  onOpenDocument,
  onDeleteDocument,
  highlightedActivityId = null,
  highlightedDocumentId = null
}: DailyLogTabProps): React.JSX.Element {
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [activityDate, setActivityDate] = useState(getTodayIsoDate)
  const [activityTitle, setActivityTitle] = useState('')
  const [activityDescription, setActivityDescription] = useState('')
  const [activityHoursWorked, setActivityHoursWorked] = useState('0')
  const [activityStartTime, setActivityStartTime] = useState('')
  const [activityEndTime, setActivityEndTime] = useState('')
  const [activityCollaboratorId, setActivityCollaboratorId] = useState<number | null>(null)
  const [filterCollaboratorId, setFilterCollaboratorId] = useState('')
  const [filterPeriodPreset, setFilterPeriodPreset] = useState<ActivityPeriodPreset>('all')
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')
  const [filterSearch, setFilterSearch] = useState('')
  const [filterSortDirection, setFilterSortDirection] = useState<ActivitySortDirection>('desc')
  const [documentCollaboratorId, setDocumentCollaboratorId] = useState('')
  const [documentActivityId, setDocumentActivityId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [documentError, setDocumentError] = useState<string | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)
  const [activityToDelete, setActivityToDelete] = useState<DailyActivity | null>(null)
  const [activityDeleteError, setActivityDeleteError] = useState<string | null>(null)
  const [documentToDelete, setDocumentToDelete] = useState<ProjectDocument | null>(null)
  const [documentDeleteError, setDocumentDeleteError] = useState<string | null>(null)

  const filteredActivities = useMemo(
    () =>
      filterDailyActivities(activities, {
        collaboratorId: filterCollaboratorId === '' ? 'all' : Number(filterCollaboratorId),
        periodPreset: filterPeriodPreset,
        customStartDate: filterStartDate,
        customEndDate: filterEndDate,
        search: filterSearch,
        sortDirection: filterSortDirection
      }),
    [
      activities,
      filterCollaboratorId,
      filterPeriodPreset,
      filterStartDate,
      filterEndDate,
      filterSearch,
      filterSortDirection
    ]
  )

  const filteredSummary = useMemo(
    () => summarizeDailyActivities(filteredActivities),
    [filteredActivities]
  )

  const activitiesByDateDescending = useMemo(
    () => sortDailyActivitiesByDate(activities, 'desc'),
    [activities]
  )

  const documentActivityOptions = useMemo(() => {
    if (documentCollaboratorId === '') return activitiesByDateDescending
    const collaboratorId = Number(documentCollaboratorId)
    return activitiesByDateDescending.filter(
      (activity) => activity.collaborator_id === collaboratorId
    )
  }, [activitiesByDateDescending, documentCollaboratorId])

  function handleDocumentCollaboratorChange(value: string): void {
    setDocumentCollaboratorId(value)
    if (value !== '' && documentActivityId !== '') {
      const selectedActivity = activitiesByDateDescending.find(
        (activity) => activity.id === Number(documentActivityId)
      )
      if (selectedActivity && selectedActivity.collaborator_id !== Number(value)) {
        setDocumentActivityId('')
      }
    }
  }

  const hasActiveFilters =
    filterCollaboratorId !== '' ||
    filterPeriodPreset !== 'all' ||
    filterSearch.trim() !== '' ||
    filterSortDirection !== 'desc'

  function clearActivityFilters(): void {
    setFilterCollaboratorId('')
    setFilterPeriodPreset('all')
    setFilterStartDate('')
    setFilterEndDate('')
    setFilterSearch('')
    setFilterSortDirection('desc')
  }

  const isEditingDirty =
    editingActivity !== null &&
    (activityDate !== editingActivity.activity_date ||
      activityStartTime !== (editingActivity.start_time ?? '') ||
      activityEndTime !== (editingActivity.end_time ?? '') ||
      activityTitle !== editingActivity.title ||
      activityDescription !== editingActivity.description ||
      Number(activityHoursWorked) !== editingActivity.hours_worked ||
      activityCollaboratorId !== editingActivity.collaborator_id)

  function handleCancelEdit(): void {
    if (isEditingDirty) {
      setIsDiscardConfirmOpen(true)
    } else {
      resetForm()
    }
  }

  function resetForm(): void {
    setEditingActivity(null)
    setActivityDate(getTodayIsoDate())
    setActivityTitle('')
    setActivityDescription('')
    setActivityHoursWorked('0')
    setActivityStartTime('')
    setActivityEndTime('')
    setActivityCollaboratorId(null)
    setError(null)
  }

  function openEditForm(activity: DailyActivity): void {
    setEditingActivity(activity)
    setActivityDate(activity.activity_date)
    setActivityTitle(activity.title)
    setActivityDescription(activity.description)
    setActivityHoursWorked(activity.hours_worked.toString())
    setActivityStartTime(activity.start_time ?? '')
    setActivityEndTime(activity.end_time ?? '')
    setActivityCollaboratorId(activity.collaborator_id)
    setError(null)
  }

  function handleActivityStartTimeChange(value: string): void {
    setActivityStartTime(value)
    const duration = getTimeRangeDurationHours(value, activityEndTime)
    if (duration !== null) setActivityHoursWorked(String(duration))
  }

  function handleActivityEndTimeChange(value: string): void {
    setActivityEndTime(value)
    const duration = getTimeRangeDurationHours(activityStartTime, value)
    if (duration !== null) setActivityHoursWorked(String(duration))
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    if (!activityTitle.trim()) {
      setError('Informe o título da atividade.')
      return
    }
    if (!activityDescription.trim()) {
      setError('Descreva o que foi feito nesta data.')
      return
    }
    if ((activityStartTime === '') !== (activityEndTime === '')) {
      setError('Informe o horário de início e de término, ou deixe ambos vazios.')
      return
    }
    if (
      activityStartTime &&
      activityEndTime &&
      getTimeRangeDurationHours(activityStartTime, activityEndTime) === null
    ) {
      setError('O horário de término deve ser posterior ao horário de início.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        collaborator_id: activityCollaboratorId,
        activity_date: activityDate,
        start_time: activityStartTime || null,
        end_time: activityEndTime || null,
        title: activityTitle.trim(),
        description: activityDescription.trim(),
        hours_worked: Number(activityHoursWorked)
      }
      await onSave(editingActivity ? { ...input, id: editingActivity.id } : input)
      resetForm()
    } catch (cause) {
      setError(
        getErrorMessage(cause, 'Não foi possível salvar o registro diário. Tente novamente.')
      )
    }
  }

  function handleExportActivities(): void {
    downloadCsv(`atividades-projeto-${projectId}.csv`, [
      ['Data', 'Início', 'Fim', 'Colaborador', 'Título', 'Horas trabalhadas', 'Valor', 'Descrição'],
      ...filteredActivities.map((activity) => [
        activity.activity_date,
        activity.start_time ?? '',
        activity.end_time ?? '',
        activity.collaborator_name ?? 'Projeto',
        activity.title,
        formatHoursWorked(activity.hours_worked),
        activity.total_payment.toFixed(2).replace('.', ','),
        activity.description
      ])
    ])
  }

  async function handleUpload(): Promise<void> {
    setDocumentError(null)
    try {
      const input: UploadProjectDocumentInput = {
        project_id: projectId,
        collaborator_id: documentCollaboratorId === '' ? null : Number(documentCollaboratorId),
        daily_activity_id: documentActivityId === '' ? null : Number(documentActivityId),
        expense_id: null,
        correction_id: null
      }
      await onUploadDocument(input)
    } catch (cause) {
      setDocumentError(
        getErrorMessage(cause, 'Não foi possível enviar o documento. Tente novamente.')
      )
    }
  }

  async function handleOpenDocument(documentId: number): Promise<void> {
    setDocumentError(null)
    try {
      await onOpenDocument(documentId)
    } catch (cause) {
      setDocumentError(getErrorMessage(cause, 'Não foi possível abrir o documento selecionado.'))
    }
  }

  async function handleConfirmDeleteActivity(): Promise<void> {
    if (!activityToDelete) return
    setActivityDeleteError(null)
    try {
      await onDeleteActivity({ id: activityToDelete.id, project_id: projectId })
      if (editingActivity?.id === activityToDelete.id) resetForm()
      setActivityToDelete(null)
    } catch (cause) {
      setActivityDeleteError(getErrorMessage(cause, 'Não foi possível excluir o registro diário.'))
    }
  }

  async function handleConfirmDeleteDocument(): Promise<void> {
    if (!documentToDelete) return
    setDocumentDeleteError(null)
    try {
      await onDeleteDocument({ id: documentToDelete.id, project_id: projectId })
      setDocumentToDelete(null)
    } catch (cause) {
      setDocumentDeleteError(getErrorMessage(cause, 'Não foi possível excluir o documento.'))
    }
  }

  const hasMissingEditingCollaborator =
    editingActivity !== null &&
    editingActivity.collaborator_id !== null &&
    !team.some((collaborator) => collaborator.id === editingActivity.collaborator_id)

  return (
    <div className="daily-log-sections">
      <section className="projects-panel" aria-labelledby="daily-log-heading">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h3 id="daily-log-heading">Diário do projeto</h3>
            <p>Consulte o que foi feito em cada data e por cada colaborador.</p>
          </div>
          <button
            className="secondary-button"
            type="button"
            disabled={filteredActivities.length === 0}
            onClick={handleExportActivities}
          >
            Exportar CSV
          </button>
        </div>

        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingActivity ? 'Editar registro' : 'Registrar atividade'}</h4>
          <div className="workspace-form-grid workspace-form-grid-three">
            <div className="form-field">
              <label htmlFor="activity-date">Data</label>
              <input
                id="activity-date"
                type="date"
                value={activityDate}
                onChange={(event) => setActivityDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="activity-collaborator">Colaborador</label>
              <select
                id="activity-collaborator"
                value={activityCollaboratorId ?? ''}
                onChange={(event) =>
                  setActivityCollaboratorId(
                    event.target.value === '' ? null : Number(event.target.value)
                  )
                }
                disabled={isSaving}
              >
                <option value="">Atividade geral do projeto</option>
                {hasMissingEditingCollaborator && editingActivity.collaborator_id !== null && (
                  <option value={editingActivity.collaborator_id}>
                    {editingActivity.collaborator_name ?? 'Colaborador anterior'}
                  </option>
                )}
                {team.map((collaborator) => (
                  <option key={collaborator.id} value={collaborator.id}>
                    {collaborator.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="activity-hours-worked">Horas trabalhadas</label>
              <input
                id="activity-hours-worked"
                type="number"
                min="0"
                step="0.01"
                value={activityHoursWorked}
                onChange={(event) => setActivityHoursWorked(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="activity-start-time">Horário de início (opcional)</label>
              <input
                id="activity-start-time"
                type="time"
                step="60"
                value={activityStartTime}
                onChange={(event) => handleActivityStartTimeChange(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="activity-end-time">Horário de término (opcional)</label>
              <input
                id="activity-end-time"
                type="time"
                step="60"
                value={activityEndTime}
                onChange={(event) => handleActivityEndTimeChange(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>
          <p className="form-hint">
            Com início e término preenchidos, as horas trabalhadas são calculadas automaticamente e
            horários iguais de colaboradores contam uma única vez no total de horas do projeto.
          </p>
          <div className="form-field">
            <label htmlFor="activity-title">Título da atividade</label>
            <input
              id="activity-title"
              type="text"
              maxLength={200}
              value={activityTitle}
              onChange={(event) => setActivityTitle(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="activity-description">O que foi feito</label>
            <textarea
              id="activity-description"
              rows={4}
              value={activityDescription}
              onChange={(event) => setActivityDescription(event.target.value)}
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
            {editingActivity && (
              <button
                className="secondary-button"
                type="button"
                disabled={isSaving}
                onClick={handleCancelEdit}
              >
                Cancelar edição
              </button>
            )}
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving
                ? 'Salvando...'
                : editingActivity
                  ? 'Salvar alterações'
                  : 'Registrar atividade'}
            </button>
          </div>
        </form>

        <DailyActivityFilterBar
          idPrefix="daily-log-filter"
          periodPreset={filterPeriodPreset}
          onPeriodPresetChange={setFilterPeriodPreset}
          customStartDate={filterStartDate}
          customEndDate={filterEndDate}
          onCustomStartDateChange={setFilterStartDate}
          onCustomEndDateChange={setFilterEndDate}
          search={filterSearch}
          onSearchChange={setFilterSearch}
          sortDirection={filterSortDirection}
          onSortDirectionChange={setFilterSortDirection}
          onClearFilters={hasActiveFilters ? clearActivityFilters : undefined}
        >
          <div className="form-field">
            <label htmlFor="activity-filter">Colaborador</label>
            <select
              id="activity-filter"
              value={filterCollaboratorId}
              onChange={(event) => setFilterCollaboratorId(event.target.value)}
            >
              <option value="">Toda a equipe</option>
              {team.map((collaborator) => (
                <option key={collaborator.id} value={collaborator.id}>
                  {collaborator.name}
                </option>
              ))}
            </select>
          </div>
        </DailyActivityFilterBar>

        {filteredActivities.length > 0 && (
          <p className="activity-filter-summary" role="status">
            {filteredSummary.count} {filteredSummary.count === 1 ? 'atividade' : 'atividades'} ·{' '}
            {formatHoursWorked(filteredSummary.totalHours)}h ·{' '}
            {formatCurrencyBRL(filteredSummary.totalPayment)}
            {hasActiveFilters ? ' no filtro atual' : ' no diário'}
          </p>
        )}

        {filteredActivities.length === 0 ? (
          <p className="notice empty-notice">
            {activities.length === 0
              ? 'Nenhuma atividade registrada neste projeto.'
              : 'Nenhuma atividade encontrada neste filtro. Ajuste o período, o colaborador ou a busca.'}
          </p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Título</th>
                  <th scope="col">Horas / pagamento</th>
                  <th scope="col">O que foi feito</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivities.map((activity) => (
                  <tr
                    key={activity.id}
                    id={
                      highlightedActivityId === activity.id
                        ? `highlighted-item-${activity.id}`
                        : undefined
                    }
                    className={highlightedActivityId === activity.id ? 'is-highlighted' : undefined}
                  >
                    <td>
                      <time dateTime={activity.activity_date}>
                        {formatDateBR(activity.activity_date)}
                      </time>
                      {activity.start_time && activity.end_time && (
                        <span className="collaborator-email">
                          {activity.start_time}–{activity.end_time}
                        </span>
                      )}
                    </td>
                    <td>{activity.collaborator_name ?? 'Projeto'}</td>
                    <td className="activity-title">{activity.title}</td>
                    <td>
                      {formatHoursWorked(activity.hours_worked)}h -{' '}
                      {formatCurrencyBRL(activity.total_payment)}
                    </td>
                    <td className="activity-description">{activity.description}</td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="secondary-button"
                          type="button"
                          onClick={() => openEditForm(activity)}
                          disabled={isSaving}
                          aria-label={`Editar atividade de ${formatDateBR(activity.activity_date)}`}
                        >
                          Editar
                        </button>
                        <button
                          className="danger-button"
                          type="button"
                          aria-label={`Excluir atividade de ${formatDateBR(activity.activity_date)}`}
                          onClick={() => {
                            setActivityDeleteError(null)
                            setActivityToDelete(activity)
                          }}
                          disabled={isSaving}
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

      <section className="projects-panel" aria-labelledby="documents-heading">
        <div className="panel-heading">
          <h3 id="documents-heading">Documentos do projeto</h3>
          <p>Os arquivos são copiados para a pasta local de dados do aplicativo.</p>
        </div>
        <div className="document-upload-controls">
          <div className="form-field">
            <label htmlFor="document-collaborator">Vincular ao colaborador</label>
            <select
              id="document-collaborator"
              value={documentCollaboratorId}
              onChange={(event) => handleDocumentCollaboratorChange(event.target.value)}
              disabled={isUploading}
            >
              <option value="">Sem colaborador específico</option>
              {team.map((collaborator) => (
                <option key={collaborator.id} value={collaborator.id}>
                  {collaborator.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="document-activity">Vincular à atividade</label>
            <select
              id="document-activity"
              value={documentActivityId}
              onChange={(event) => setDocumentActivityId(event.target.value)}
              disabled={isUploading}
            >
              <option value="">Sem atividade específica</option>
              {documentActivityOptions.map((activity) => (
                <option key={activity.id} value={activity.id}>
                  {formatDateBR(activity.activity_date)} — {activity.collaborator_name ?? 'Projeto'}{' '}
                  — {activity.title}
                </option>
              ))}
            </select>
          </div>
          <button
            className="primary-button"
            type="button"
            disabled={isUploading}
            onClick={handleUpload}
          >
            {isUploading ? 'Enviando...' : 'Selecionar e enviar documento'}
          </button>
        </div>
        {documentError && (
          <p className="notice error-notice" role="alert">
            {documentError}
          </p>
        )}
        {documents.length === 0 ? (
          <p className="notice empty-notice">Nenhum documento enviado para este projeto.</p>
        ) : (
          <ul className="document-list">
            {documents.map((document) => (
              <li
                key={document.id}
                id={
                  highlightedDocumentId === document.id
                    ? `highlighted-item-${document.id}`
                    : undefined
                }
                className={highlightedDocumentId === document.id ? 'is-highlighted' : undefined}
              >
                <div>
                  <strong>{document.original_name}</strong>
                  <span>
                    {document.collaborator_name
                      ? `De ${document.collaborator_name}`
                      : 'Documento do projeto'}{' '}
                    ·{' '}
                    {document.expense_id !== null
                      ? 'Comprovante de despesa'
                      : document.correction_id !== null
                        ? 'Print/documento de correção'
                        : document.daily_activity_id !== null
                          ? 'Documento de atividade'
                          : 'Sem vínculo específico'}{' '}
                    · {formatFileSize(document.file_size)}
                  </span>
                </div>
                <div className="table-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => handleOpenDocument(document.id)}
                    aria-label={`Abrir documento: ${document.original_name}`}
                  >
                    Abrir
                  </button>
                  <button
                    className="danger-button"
                    type="button"
                    aria-label={`Excluir documento: ${document.original_name}`}
                    onClick={() => {
                      setDocumentDeleteError(null)
                      setDocumentToDelete(document)
                    }}
                    disabled={isUploading}
                  >
                    Excluir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas da atividade serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => {
            setIsDiscardConfirmOpen(false)
            resetForm()
          }}
          onClose={() => setIsDiscardConfirmOpen(false)}
        />
      )}

      {activityToDelete && (
        <ConfirmDialog
          title="Excluir atividade"
          message={
            <>
              Excluir a atividade de <strong>{formatDateBR(activityToDelete.activity_date)}</strong>{' '}
              ({activityToDelete.description})? As horas e o pagamento dela sairão dos totais.
              Documentos vinculados a ela serão mantidos no projeto, apenas desvinculados. Esta ação
              é irreversível.
            </>
          }
          isBusy={isSaving}
          error={activityDeleteError}
          onConfirm={handleConfirmDeleteActivity}
          onClose={() => {
            setActivityToDelete(null)
            setActivityDeleteError(null)
          }}
        />
      )}

      {documentToDelete && (
        <ConfirmDialog
          title="Excluir documento"
          message={
            <>
              Excluir o arquivo <strong>{documentToDelete.original_name}</strong>? O arquivo será
              removido permanentemente. Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={documentDeleteError}
          onConfirm={handleConfirmDeleteDocument}
          onClose={() => {
            setDocumentToDelete(null)
            setDocumentDeleteError(null)
          }}
        />
      )}
    </div>
  )
}
