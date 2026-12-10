import { useMemo, useState } from 'react'
import {
  formatDateBR,
  formatCurrencyBRL,
  formatFileSize,
  formatHoursWorked,
  getErrorMessage,
  getTodayIsoDate
} from '../../utils/formatters'
import type {
  ProjectCollaborator,
  DailyActivity,
  DailyActivityInput,
  ProjectDocument,
  UpdateDailyActivityInput,
  UploadProjectDocumentInput
} from '../../../../shared/project-workspace'
import {
  filterDailyActivities,
  sortDailyActivitiesByDate,
  summarizeDailyActivities,
  type ActivityPeriodPreset,
  type ActivitySortDirection
} from '../../utils/daily-activity-filter'
import { DailyActivityFilterBar } from './DailyActivityFilterBar'

interface DailyLogTabProps {
  projectId: number
  team: ProjectCollaborator[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  isSaving: boolean
  isUploading: boolean
  onSave: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onUploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  onOpenDocument: (documentId: number) => Promise<void>
}

export function DailyLogTab({
  projectId,
  team,
  activities,
  documents,
  isSaving,
  isUploading,
  onSave,
  onUploadDocument,
  onOpenDocument
}: DailyLogTabProps): React.JSX.Element {
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [activityDate, setActivityDate] = useState(getTodayIsoDate)
  const [activityDescription, setActivityDescription] = useState('')
  const [activityHoursWorked, setActivityHoursWorked] = useState('0')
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

  function resetForm(): void {
    setEditingActivity(null)
    setActivityDate(getTodayIsoDate())
    setActivityDescription('')
    setActivityHoursWorked('0')
    setActivityCollaboratorId(null)
    setError(null)
  }

  function openEditForm(activity: DailyActivity): void {
    setEditingActivity(activity)
    setActivityDate(activity.activity_date)
    setActivityDescription(activity.description)
    setActivityHoursWorked(activity.hours_worked.toString())
    setActivityCollaboratorId(activity.collaborator_id)
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    try {
      const input = {
        project_id: projectId,
        collaborator_id: activityCollaboratorId,
        activity_date: activityDate,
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

  async function handleUpload(): Promise<void> {
    setDocumentError(null)
    try {
      const input: UploadProjectDocumentInput = {
        project_id: projectId,
        collaborator_id: documentCollaboratorId === '' ? null : Number(documentCollaboratorId),
        daily_activity_id: documentActivityId === '' ? null : Number(documentActivityId),
        expense_id: null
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
                onClick={resetForm}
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
            <table className="workspace-table daily-activities-table">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Colaborador</th>
                  <th scope="col">Horas / pagamento</th>
                  <th scope="col">O que foi feito</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivities.map((activity) => (
                  <tr key={activity.id}>
                    <td>
                      <time dateTime={activity.activity_date}>
                        {formatDateBR(activity.activity_date)}
                      </time>
                    </td>
                    <td>{activity.collaborator_name ?? 'Projeto'}</td>
                    <td>
                      {formatHoursWorked(activity.hours_worked)}h -{' '}
                      {formatCurrencyBRL(activity.total_payment)}
                    </td>
                    <td className="activity-description">{activity.description}</td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => openEditForm(activity)}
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
              onChange={(event) => setDocumentCollaboratorId(event.target.value)}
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
              {activitiesByDateDescending.map((activity) => (
                <option key={activity.id} value={activity.id}>
                  {formatDateBR(activity.activity_date)} — {activity.description.slice(0, 60)}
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
              <li key={document.id}>
                <div>
                  <strong>{document.original_name}</strong>
                  <span>
                    {document.collaborator_name
                      ? `De ${document.collaborator_name}`
                      : 'Documento do projeto'}{' '}
                    · {formatFileSize(document.file_size)}
                  </span>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => handleOpenDocument(document.id)}
                >
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
