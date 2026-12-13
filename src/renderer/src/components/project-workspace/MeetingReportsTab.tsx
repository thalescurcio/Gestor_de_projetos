import { useMemo, useState } from 'react'
import {
  formatDateBR,
  formatHoursWorked,
  getErrorMessage,
  getTimeRangeDurationHours,
  getTodayIsoDate
} from '../../utils/formatters'
import type {
  DeleteMeetingReportInput,
  MeetingReport,
  MeetingReportInput,
  UpdateMeetingReportInput
} from '../../../../shared/project-workspace'
import { ConfirmDialog } from '../ConfirmDialog'
import { FilterBar } from '../FilterBar'
import { isIsoDateInPeriod, matchesSearchTerm, type PeriodPreset } from '../../utils/period-filter'

interface MeetingReportsTabProps {
  reports: MeetingReport[]
  projectId: number
  isSaving: boolean
  onSave: (input: MeetingReportInput | UpdateMeetingReportInput) => Promise<void>
  onDelete: (input: DeleteMeetingReportInput) => Promise<void>
  highlightedItemId?: number | null
}

export function MeetingReportsTab({
  reports,
  projectId,
  isSaving,
  onSave,
  onDelete,
  highlightedItemId = null
}: MeetingReportsTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingReport, setEditingReport] = useState<MeetingReport | null>(null)
  const [meetingDate, setMeetingDate] = useState(getTodayIsoDate)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [title, setTitle] = useState('')
  const [report, setReport] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [reportToDelete, setReportToDelete] = useState<MeetingReport | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)
  const [meetingSearch, setMeetingSearch] = useState('')
  const [meetingPeriodPreset, setMeetingPeriodPreset] = useState<PeriodPreset>('all')
  const [meetingFilterStartDate, setMeetingFilterStartDate] = useState('')
  const [meetingFilterEndDate, setMeetingFilterEndDate] = useState('')

  const filteredReports = useMemo(() => {
    const today = getTodayIsoDate()
    return reports.filter(
      (item) =>
        isIsoDateInPeriod(
          item.meeting_date,
          meetingPeriodPreset,
          today,
          meetingFilterStartDate,
          meetingFilterEndDate
        ) &&
        matchesSearchTerm(meetingSearch, item.title, item.report, item.start_time, item.end_time)
    )
  }, [reports, meetingPeriodPreset, meetingFilterStartDate, meetingFilterEndDate, meetingSearch])

  const hasActiveMeetingFilters = meetingPeriodPreset !== 'all' || meetingSearch.trim() !== ''

  function clearMeetingFilters(): void {
    setMeetingSearch('')
    setMeetingPeriodPreset('all')
    setMeetingFilterStartDate('')
    setMeetingFilterEndDate('')
  }

  const isFormDirty = editingReport
    ? meetingDate !== editingReport.meeting_date ||
      startTime !== (editingReport.start_time ?? '') ||
      endTime !== (editingReport.end_time ?? '') ||
      title !== editingReport.title ||
      report !== editingReport.report
    : title.trim() !== '' || report.trim() !== '' || startTime !== '' || endTime !== ''

  function closeForm(): void {
    setIsFormOpen(false)
    setEditingReport(null)
    setIsDiscardConfirmOpen(false)
  }

  function handleCancelForm(): void {
    if (isFormDirty) {
      setIsDiscardConfirmOpen(true)
    } else {
      closeForm()
    }
  }

  function openCreateForm(): void {
    setEditingReport(null)
    setMeetingDate(getTodayIsoDate())
    setStartTime('')
    setEndTime('')
    setTitle('')
    setReport('')
    setError(null)
    setIsFormOpen(true)
  }

  function openEditForm(item: MeetingReport): void {
    setEditingReport(item)
    setMeetingDate(item.meeting_date)
    setStartTime(item.start_time ?? '')
    setEndTime(item.end_time ?? '')
    setTitle(item.title)
    setReport(item.report)
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    if (!title.trim()) {
      setError('Informe um título para a reunião.')
      return
    }
    if (!report.trim()) {
      setError('Informe o conteúdo do relatório.')
      return
    }
    if ((startTime === '') !== (endTime === '')) {
      setError('Informe o horário de início e de término da reunião, ou deixe ambos vazios.')
      return
    }
    if (startTime && endTime && getTimeRangeDurationHours(startTime, endTime) === null) {
      setError('O horário de término deve ser posterior ao horário de início.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        meeting_date: meetingDate,
        start_time: startTime || null,
        end_time: endTime || null,
        title: title.trim(),
        report: report.trim()
      }
      await onSave(editingReport ? { ...input, id: editingReport.id } : input)
      setIsFormOpen(false)
      setEditingReport(null)
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar o relatório. Tente novamente.'))
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!reportToDelete) return
    setDeleteError(null)
    try {
      await onDelete({ id: reportToDelete.id, project_id: projectId })
      if (editingReport?.id === reportToDelete.id) {
        setIsFormOpen(false)
        setEditingReport(null)
      }
      setReportToDelete(null)
    } catch (cause) {
      setDeleteError(getErrorMessage(cause, 'Não foi possível excluir o relatório.'))
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="meetings-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="meetings-heading">Relatórios de reuniões</h3>
          <p>Registre a data e os principais pontos de cada reunião.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova reunião
          </button>
        )}
      </div>

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingReport ? 'Editar relatório' : 'Novo relatório de reunião'}</h4>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="meeting-date">Data da reunião</label>
              <input
                id="meeting-date"
                type="date"
                value={meetingDate}
                onChange={(event) => setMeetingDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="meeting-title">Assunto</label>
              <input
                id="meeting-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="meeting-start-time">Horário de início</label>
              <input
                id="meeting-start-time"
                type="time"
                step="60"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="meeting-end-time">Horário de término</label>
              <input
                id="meeting-end-time"
                type="time"
                step="60"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                disabled={isSaving}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="meeting-report">Relatório</label>
            <textarea
              id="meeting-report"
              rows={5}
              value={report}
              onChange={(event) => setReport(event.target.value)}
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
              disabled={isSaving}
              onClick={handleCancelForm}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar relatório'}
            </button>
          </div>
        </form>
      )}

      {reports.length > 0 && (
        <>
          <FilterBar
            idPrefix="meeting-filter"
            periodPreset={meetingPeriodPreset}
            onPeriodPresetChange={setMeetingPeriodPreset}
            customStartDate={meetingFilterStartDate}
            customEndDate={meetingFilterEndDate}
            onCustomStartDateChange={setMeetingFilterStartDate}
            onCustomEndDateChange={setMeetingFilterEndDate}
            search={meetingSearch}
            onSearchChange={setMeetingSearch}
            searchLabel="Buscar reunião"
            searchPlaceholder="Assunto ou conteúdo do relatório"
            onClearFilters={hasActiveMeetingFilters ? clearMeetingFilters : undefined}
          />
          {filteredReports.length > 0 && (
            <p className="filter-summary" role="status">
              {filteredReports.length} {filteredReports.length === 1 ? 'relatório' : 'relatórios'}
              {hasActiveMeetingFilters ? ' no filtro atual' : ''}
            </p>
          )}
        </>
      )}

      {reports.length === 0 ? (
        <p className="notice empty-notice">Nenhum relatório de reunião cadastrado.</p>
      ) : filteredReports.length === 0 ? (
        <p className="notice empty-notice">Nenhum relatório encontrado neste filtro.</p>
      ) : (
        <div className="meeting-report-list">
          {filteredReports.map((item) => (
            <article
              className={
                highlightedItemId === item.id ? 'meeting-report is-highlighted' : 'meeting-report'
              }
              key={item.id}
              id={highlightedItemId === item.id ? `highlighted-item-${item.id}` : undefined}
            >
              <div className="meeting-report-heading">
                <div>
                  <time className="meeting-date" dateTime={item.meeting_date}>
                    {formatDateBR(item.meeting_date)}
                    {item.start_time && item.end_time && (
                      <>
                        {' · '}
                        {item.start_time} às {item.end_time}
                        {getTimeRangeDurationHours(item.start_time, item.end_time) !== null &&
                          ` · ${formatHoursWorked(
                            getTimeRangeDurationHours(item.start_time, item.end_time) ?? 0
                          )}h`}
                      </>
                    )}
                  </time>
                  <h4>{item.title}</h4>
                </div>
                <div className="table-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => openEditForm(item)}
                    disabled={isSaving}
                    aria-label={`Editar relatório: ${item.title}`}
                  >
                    Editar
                  </button>
                  <button
                    className="danger-button"
                    type="button"
                    aria-label={`Excluir relatório: ${item.title}`}
                    onClick={() => {
                      setDeleteError(null)
                      setReportToDelete(item)
                    }}
                    disabled={isSaving}
                  >
                    Excluir
                  </button>
                </div>
              </div>
              <p>{item.report}</p>
            </article>
          ))}
        </div>
      )}

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas do relatório serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => closeForm()}
          onClose={() => setIsDiscardConfirmOpen(false)}
        />
      )}

      {reportToDelete && (
        <ConfirmDialog
          title="Excluir relatório de reunião"
          message={
            <>
              Excluir o relatório <strong>{reportToDelete.title}</strong> de{' '}
              {formatDateBR(reportToDelete.meeting_date)}? Esta ação é irreversível.
            </>
          }
          isBusy={isSaving}
          error={deleteError}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            setReportToDelete(null)
            setDeleteError(null)
          }}
        />
      )}
    </section>
  )
}
