import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  DeleteProjectEventInput,
  ProjectEvent,
  ProjectEventInput,
  ProjectEventType,
  UpdateProjectEventInput
} from '../../../../shared/project-workspace'
import {
  formatDateBR,
  formatIsoDate,
  getErrorMessage,
  getTodayIsoDate
} from '../../utils/formatters'
import {
  eventTimingLabels,
  getEventTiming,
  groupEventsByTiming,
  type EventTiming
} from '../../utils/agenda'
import { ConfirmDialog } from '../ConfirmDialog'

interface ProjectAgendaTabProps {
  projectId: number
  events: ProjectEvent[]
  isSaving: boolean
  onCreate: (input: ProjectEventInput) => Promise<void>
  onUpdate: (input: UpdateProjectEventInput) => Promise<void>
  onDelete: (input: DeleteProjectEventInput) => Promise<void>
  initialSelectedDate?: string | null
  highlightedItemId?: number | null
}

function getEventTypeLabel(type: ProjectEventType): string {
  return eventTypeOptions.find((option) => option.value === type)?.label ?? type
}

const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const eventTypeOptions: { value: ProjectEventType; label: string }[] = [
  { value: 'reuniao', label: 'Reunião' },
  { value: 'prazo', label: 'Prazo' },
  { value: 'entrega', label: 'Entrega' }
]
const monthFormatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
const accessibleDateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' })

export function ProjectAgendaTab({
  projectId,
  events,
  isSaving,
  onCreate,
  onUpdate,
  onDelete,
  initialSelectedDate = null,
  highlightedItemId = null
}: ProjectAgendaTabProps): React.JSX.Element {
  const [selectedDate, setSelectedDate] = useState(initialSelectedDate ?? getTodayIsoDate)
  const [currentMonth, setCurrentMonth] = useState(() => {
    const baseDate = initialSelectedDate ? new Date(`${initialSelectedDate}T00:00:00`) : new Date()
    return new Date(baseDate.getFullYear(), baseDate.getMonth(), 1)
  })
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<ProjectEvent | null>(null)
  const [eventTitle, setEventTitle] = useState('')
  const [eventDescription, setEventDescription] = useState('')
  const [eventDate, setEventDate] = useState(selectedDate)
  const [eventTime, setEventTime] = useState('09:00')
  const [eventType, setEventType] = useState<ProjectEventType>('reuniao')
  const [error, setError] = useState<string | null>(null)
  const [eventToDelete, setEventToDelete] = useState<ProjectEvent | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false)
  const dayButtonRefs = useRef(new Map<string, HTMLButtonElement | null>())
  const shouldFocusSelectedDay = useRef(false)

  useEffect(() => {
    if (!shouldFocusSelectedDay.current) return
    shouldFocusSelectedDay.current = false
    dayButtonRefs.current.get(selectedDate)?.focus()
  }, [selectedDate])

  function handleCalendarKeyDown(event: React.KeyboardEvent<HTMLDivElement>): void {
    const nextDate = new Date(`${selectedDate}T00:00:00`)
    if (event.key === 'ArrowRight') nextDate.setDate(nextDate.getDate() + 1)
    else if (event.key === 'ArrowLeft') nextDate.setDate(nextDate.getDate() - 1)
    else if (event.key === 'ArrowDown') nextDate.setDate(nextDate.getDate() + 7)
    else if (event.key === 'ArrowUp') nextDate.setDate(nextDate.getDate() - 7)
    else if (event.key === 'Home') nextDate.setDate(nextDate.getDate() - nextDate.getDay())
    else if (event.key === 'End') nextDate.setDate(nextDate.getDate() + (6 - nextDate.getDay()))
    else return

    event.preventDefault()
    shouldFocusSelectedDay.current = true
    selectDate(nextDate)
  }

  const isFormDirty = editingEvent
    ? eventTitle !== editingEvent.title ||
      eventDescription !== editingEvent.description ||
      eventDate !== editingEvent.event_date ||
      eventTime !== editingEvent.event_time ||
      eventType !== editingEvent.event_type
    : eventTitle.trim() !== '' || eventDescription.trim() !== ''

  function handleCancelForm(): void {
    if (isFormDirty) {
      setIsDiscardConfirmOpen(true)
    } else {
      setIsFormOpen(false)
      setEditingEvent(null)
      setError(null)
    }
  }

  const eventsByDate = useMemo(() => {
    const groupedEvents = new Map<string, ProjectEvent[]>()
    events.forEach((event) => {
      const dateEvents = groupedEvents.get(event.event_date) ?? []
      dateEvents.push(event)
      groupedEvents.set(event.event_date, dateEvents)
    })
    return groupedEvents
  }, [events])

  const calendarDays = useMemo(() => {
    const monthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1)
    const gridStart = new Date(
      monthStart.getFullYear(),
      monthStart.getMonth(),
      monthStart.getDate() - monthStart.getDay()
    )
    return Array.from(
      { length: 42 },
      (_, index) =>
        new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index)
    )
  }, [currentMonth])

  const selectedEvents = eventsByDate.get(selectedDate) ?? []
  const today = getTodayIsoDate()

  const eventsByTiming = useMemo(() => groupEventsByTiming(events, new Date()), [events])

  const timingSections: { timing: EventTiming; heading: string; items: ProjectEvent[] }[] = [
    { timing: 'current', heading: 'Acontecendo agora', items: eventsByTiming.current },
    {
      timing: 'upcoming',
      heading: 'Próximos eventos',
      items: eventsByTiming.upcoming.slice(0, 5)
    },
    { timing: 'past', heading: 'Já realizados', items: eventsByTiming.past.slice(0, 5) }
  ]

  function changeMonth(offset: number): void {
    setCurrentMonth((month) => new Date(month.getFullYear(), month.getMonth() + offset, 1))
  }

  function selectDate(date: Date): void {
    const dateValue = formatIsoDate(date)
    setSelectedDate(dateValue)
    if (
      date.getMonth() !== currentMonth.getMonth() ||
      date.getFullYear() !== currentMonth.getFullYear()
    ) {
      setCurrentMonth(new Date(date.getFullYear(), date.getMonth(), 1))
    }
  }

  function openEditForm(eventItem: ProjectEvent): void {
    setEditingEvent(eventItem)
    setEventTitle(eventItem.title)
    setEventDescription(eventItem.description)
    setEventDate(eventItem.event_date)
    setEventTime(eventItem.event_time)
    setEventType(eventItem.event_type)
    setError(null)
    setIsFormOpen(true)
  }

  function openCreateForm(): void {
    setEditingEvent(null)
    setEventTitle('')
    setEventDescription('')
    setEventDate(selectedDate)
    setEventTime('09:00')
    setEventType('reuniao')
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    if (!eventTitle.trim()) {
      setError('Informe o título do evento.')
      return
    }
    try {
      const input = {
        project_id: projectId,
        title: eventTitle.trim(),
        description: eventDescription.trim(),
        event_date: eventDate,
        event_time: eventTime,
        event_type: eventType
      }
      if (editingEvent) {
        await onUpdate({ ...input, id: editingEvent.id })
      } else {
        await onCreate(input)
      }
      setSelectedDate(eventDate)
      setCurrentMonth(new Date(`${eventDate}T00:00:00`))
      setIsFormOpen(false)
      setEditingEvent(null)
    } catch (cause) {
      setError(getErrorMessage(cause, 'Não foi possível salvar o evento. Tente novamente.'))
    }
  }

  async function handleConfirmDelete(): Promise<void> {
    if (!eventToDelete) return
    setDeleteError(null)
    try {
      await onDelete({ id: eventToDelete.id, project_id: projectId })
      if (editingEvent?.id === eventToDelete.id) {
        setIsFormOpen(false)
        setEditingEvent(null)
      }
      setEventToDelete(null)
    } catch (cause) {
      setDeleteError(getErrorMessage(cause, 'Não foi possível excluir o evento. Tente novamente.'))
    }
  }

  function handleEventTypeChange(value: string): void {
    const option = eventTypeOptions.find((item) => item.value === value)
    if (!option) {
      setError('Selecione um tipo de evento válido.')
      return
    }
    setError(null)
    setEventType(option.value)
  }

  return (
    <div className="project-agenda-sections">
      <section className="projects-panel" aria-labelledby="project-agenda-heading">
        <div className="panel-heading workspace-panel-heading agenda-panel-heading">
          <div>
            <h3 id="project-agenda-heading">Agenda do projeto</h3>
            <p>Selecione um dia para consultar os eventos programados.</p>
          </div>
          <div className="agenda-month-controls">
            <button
              className="secondary-button"
              type="button"
              aria-label="Mês anterior"
              onClick={() => changeMonth(-1)}
            >
              Anterior
            </button>
            <time
              className="agenda-month-label"
              dateTime={`${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`}
            >
              {monthFormatter.format(currentMonth)}
            </time>
            <button
              className="secondary-button"
              type="button"
              aria-label="Próximo mês"
              onClick={() => changeMonth(1)}
            >
              Próximo
            </button>
          </div>
        </div>

        <div className="agenda-weekdays" aria-hidden="true">
          {weekdays.map((weekday) => (
            <span className="agenda-weekday" key={weekday}>
              {weekday}
            </span>
          ))}
        </div>
        <div
          className="agenda-calendar-grid"
          role="group"
          aria-label="Dias do mês"
          onKeyDown={handleCalendarKeyDown}
        >
          {calendarDays.map((date) => {
            const dateValue = formatIsoDate(date)
            const dayEvents = eventsByDate.get(dateValue) ?? []
            const isCurrentMonth = date.getMonth() === currentMonth.getMonth()
            const dayClassName = [
              'agenda-day',
              isCurrentMonth ? '' : 'is-outside-month',
              selectedDate === dateValue ? 'is-selected' : ''
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <button
                ref={(element) => {
                  if (element) dayButtonRefs.current.set(dateValue, element)
                  else dayButtonRefs.current.delete(dateValue)
                }}
                className={dayClassName}
                key={dateValue}
                type="button"
                tabIndex={selectedDate === dateValue ? 0 : -1}
                aria-label={`${accessibleDateFormatter.format(date)}${
                  dayEvents.length > 0
                    ? `, ${dayEvents.length} ${dayEvents.length === 1 ? 'evento' : 'eventos'}`
                    : ''
                }`}
                aria-pressed={selectedDate === dateValue}
                aria-current={dateValue === today ? 'date' : undefined}
                onClick={() => selectDate(date)}
              >
                <span className="agenda-day-number">{date.getDate()}</span>
                <span className="agenda-day-dots" aria-hidden="true">
                  {dayEvents.slice(0, 3).map((item) => (
                    <span className={`agenda-event-dot is-${item.event_type}`} key={item.id} />
                  ))}
                  {dayEvents.length > 3 && (
                    <span className="agenda-day-overflow">+{dayEvents.length - 3}</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>

        {timingSections
          .filter((section) => section.items.length > 0)
          .map((section) => (
            <div className="agenda-upcoming" key={section.timing}>
              <h4>
                {section.heading}
                <span className="agenda-events-section-count">
                  {' · '}
                  {section.items.length}{' '}
                  {section.timing === 'past'
                    ? section.items.length === 1
                      ? 'realizado'
                      : 'realizados'
                    : section.items.length === 1
                      ? 'evento'
                      : 'eventos'}
                </span>
              </h4>
              <ul className="agenda-upcoming-list">
                {section.items.map((event) => (
                  <li key={event.id}>
                    <button
                      type="button"
                      className="agenda-upcoming-item"
                      aria-label={`Ver eventos de ${formatDateBR(event.event_date)}: ${event.title}`}
                      onClick={() => selectDate(new Date(`${event.event_date}T00:00:00`))}
                    >
                      <span className="agenda-upcoming-date">
                        {formatDateBR(event.event_date)} · {event.event_time}
                      </span>
                      <span className="agenda-upcoming-title">{event.title}</span>
                      <span className={`agenda-event-type is-${event.event_type}`}>
                        {getEventTypeLabel(event.event_type)}
                      </span>
                      <span className={`agenda-event-status is-${section.timing}`}>
                        {eventTimingLabels[section.timing]}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </section>

      <section className="projects-panel" aria-labelledby="agenda-events-heading">
        <div className="panel-heading workspace-panel-heading agenda-panel-heading">
          <div>
            <h3 id="agenda-events-heading">Eventos de {formatDateBR(selectedDate)}</h3>
            <p>Eventos do dia em ordem de horário.</p>
          </div>
          {!isFormOpen && (
            <button className="primary-button" type="button" onClick={openCreateForm}>
              Adicionar evento
            </button>
          )}
        </div>

        {isFormOpen && (
          <form className="workspace-form" onSubmit={handleSubmit}>
            <h4>{editingEvent ? 'Editar evento' : 'Novo evento'}</h4>
            <div className="workspace-form-grid workspace-form-grid-three">
              <div className="form-field">
                <label htmlFor="agenda-event-date">Data</label>
                <input
                  id="agenda-event-date"
                  type="date"
                  value={eventDate}
                  onChange={(change) => setEventDate(change.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="agenda-event-time">Horário</label>
                <input
                  id="agenda-event-time"
                  type="time"
                  value={eventTime}
                  onChange={(change) => setEventTime(change.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="agenda-event-type">Tipo</label>
                <select
                  id="agenda-event-type"
                  value={eventType}
                  onChange={(change) => handleEventTypeChange(change.target.value)}
                  disabled={isSaving}
                >
                  {eventTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="agenda-event-title">Título</label>
              <input
                id="agenda-event-title"
                type="text"
                value={eventTitle}
                onChange={(change) => setEventTitle(change.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="agenda-event-description">Descrição</label>
              <textarea
                id="agenda-event-description"
                rows={3}
                value={eventDescription}
                onChange={(change) => setEventDescription(change.target.value)}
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
                {isSaving ? 'Salvando...' : editingEvent ? 'Salvar alterações' : 'Salvar evento'}
              </button>
            </div>
          </form>
        )}

        {!isFormOpen && error && (
          <p className="notice error-notice" role="alert">
            {error}
          </p>
        )}

        {selectedEvents.length === 0 ? (
          <p className="notice empty-notice">Nenhum evento neste dia.</p>
        ) : (
          <div className="agenda-event-list">
            {selectedEvents.map((item) => (
              <article
                className={
                  highlightedItemId === item.id ? 'agenda-event is-highlighted' : 'agenda-event'
                }
                key={item.id}
                id={highlightedItemId === item.id ? `highlighted-item-${item.id}` : undefined}
              >
                <div className="agenda-event-time">
                  <time dateTime={`${item.event_date}T${item.event_time}`}>{item.event_time}</time>
                  <span className={`agenda-event-type is-${item.event_type}`}>
                    {getEventTypeLabel(item.event_type)}
                  </span>
                  <span className={`agenda-event-status is-${getEventTiming(item, new Date())}`}>
                    {eventTimingLabels[getEventTiming(item, new Date())]}
                  </span>
                </div>
                <div className="agenda-event-content">
                  <h4>{item.title}</h4>
                  {item.description && <p>{item.description}</p>}
                </div>
                <div className="table-actions">
                  <button
                    className="secondary-button"
                    type="button"
                    aria-label={`Editar evento: ${item.title}`}
                    disabled={isSaving}
                    onClick={() => openEditForm(item)}
                  >
                    Editar
                  </button>
                  <button
                    className="secondary-button agenda-delete-button"
                    type="button"
                    aria-label={`Excluir evento: ${item.title}`}
                    disabled={isSaving}
                    onClick={() => {
                      setDeleteError(null)
                      setEventToDelete(item)
                    }}
                  >
                    Excluir
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {isDiscardConfirmOpen && (
        <ConfirmDialog
          title="Descartar alterações?"
          message="As alterações não salvas do evento serão perdidas."
          confirmLabel="Descartar"
          busyLabel="Descartando..."
          isBusy={false}
          error={null}
          onConfirm={async () => {
            setIsDiscardConfirmOpen(false)
            setIsFormOpen(false)
            setEditingEvent(null)
            setError(null)
          }}
          onClose={() => setIsDiscardConfirmOpen(false)}
        />
      )}

      {eventToDelete && (
        <ConfirmDialog
          title="Excluir evento"
          message={
            <>
              Excluir o evento <strong>{eventToDelete.title}</strong> de{' '}
              {formatDateBR(eventToDelete.event_date)} às {eventToDelete.event_time}? Esta ação é
              irreversível.
            </>
          }
          isBusy={isSaving}
          error={deleteError}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            setEventToDelete(null)
            setDeleteError(null)
          }}
        />
      )}
    </div>
  )
}
