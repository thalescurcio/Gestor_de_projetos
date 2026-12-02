import { useState } from 'react'
import type {
  MeetingReport,
  MeetingReportInput,
  UpdateMeetingReportInput
} from '../../../../shared/project-workspace'

interface MeetingReportsTabProps {
  reports: MeetingReport[]
  projectId: number
  isSaving: boolean
  onSave: (input: MeetingReportInput | UpdateMeetingReportInput) => Promise<void>
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function MeetingReportsTab({
  reports,
  projectId,
  isSaving,
  onSave
}: MeetingReportsTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingReport, setEditingReport] = useState<MeetingReport | null>(null)
  const [meetingDate, setMeetingDate] = useState(getToday)
  const [title, setTitle] = useState('')
  const [report, setReport] = useState('')
  const [error, setError] = useState<string | null>(null)

  function openCreateForm(): void {
    setEditingReport(null)
    setMeetingDate(getToday())
    setTitle('')
    setReport('')
    setError(null)
    setIsFormOpen(true)
  }

  function openEditForm(item: MeetingReport): void {
    setEditingReport(item)
    setMeetingDate(item.meeting_date)
    setTitle(item.title)
    setReport(item.report)
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    try {
      const input = {
        project_id: projectId,
        meeting_date: meetingDate,
        title: title.trim(),
        report: report.trim()
      }
      await onSave(editingReport ? { ...input, id: editingReport.id } : input)
      setIsFormOpen(false)
      setEditingReport(null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o relatório. Tente novamente.'
      )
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
              onClick={() => setIsFormOpen(false)}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar relatório'}
            </button>
          </div>
        </form>
      )}

      {reports.length === 0 ? (
        <p className="notice empty-notice">Nenhum relatório de reunião cadastrado.</p>
      ) : (
        <div className="meeting-report-list">
          {reports.map((item) => (
            <article className="meeting-report" key={item.id}>
              <div className="meeting-report-heading">
                <div>
                  <time className="meeting-date" dateTime={item.meeting_date}>
                    {formatDate(item.meeting_date)}
                  </time>
                  <h4>{item.title}</h4>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openEditForm(item)}
                >
                  Editar
                </button>
              </div>
              <p>{item.report}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
