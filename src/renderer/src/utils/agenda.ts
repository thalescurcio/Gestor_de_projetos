import type { ProjectEvent } from '../../../shared/project-workspace'
import { formatIsoDate } from './formatters'

export type EventTiming = 'current' | 'upcoming' | 'past'

export const eventTimingLabels: Record<EventTiming, string> = {
  current: 'Acontecendo agora',
  upcoming: 'Próximo',
  past: 'Já realizado'
}

/**
 * Classifies an event against `now`. Events only carry a start time, so an
 * event from earlier today counts as currently happening until the day ends.
 */
export function getEventTiming(
  event: Pick<ProjectEvent, 'event_date' | 'event_time'>,
  now: Date = new Date()
): EventTiming {
  const today = formatIsoDate(now)
  if (event.event_date < today) return 'past'
  if (event.event_date > today) return 'upcoming'
  const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return event.event_time <= nowTime ? 'current' : 'upcoming'
}

export interface EventsByTiming {
  current: ProjectEvent[]
  upcoming: ProjectEvent[]
  past: ProjectEvent[]
}

function compareByDateTimeAscending(first: ProjectEvent, second: ProjectEvent): number {
  return (
    first.event_date.localeCompare(second.event_date) ||
    first.event_time.localeCompare(second.event_time) ||
    first.id - second.id
  )
}

export function groupEventsByTiming(
  events: ProjectEvent[],
  now: Date = new Date()
): EventsByTiming {
  const groups: EventsByTiming = { current: [], upcoming: [], past: [] }
  for (const event of events) {
    groups[getEventTiming(event, now)].push(event)
  }
  groups.current.sort(compareByDateTimeAscending)
  groups.upcoming.sort(compareByDateTimeAscending)
  groups.past.sort((first, second) => compareByDateTimeAscending(second, first))
  return groups
}
