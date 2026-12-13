import { describe, expect, it } from 'vitest'
import type { ProjectEvent } from '../../../shared/project-workspace'
import { getEventTiming, groupEventsByTiming } from './agenda'

const NOW = new Date('2026-01-12T10:30:00')

function makeEvent(overrides: Partial<ProjectEvent>): ProjectEvent {
  return {
    id: 1,
    project_id: 1,
    title: 'Evento',
    description: '',
    event_date: '2026-01-12',
    event_time: '09:00',
    event_type: 'prazo',
    created_at: '2026-01-01 09:00:00',
    ...overrides
  }
}

describe('getEventTiming', () => {
  it('classifies past dates as already held', () => {
    expect(getEventTiming(makeEvent({ event_date: '2026-01-11', event_time: '23:59' }), NOW)).toBe(
      'past'
    )
  })

  it('classifies future dates as upcoming', () => {
    expect(getEventTiming(makeEvent({ event_date: '2026-01-13', event_time: '00:00' }), NOW)).toBe(
      'upcoming'
    )
  })

  it('classifies events from earlier today as currently happening', () => {
    expect(getEventTiming(makeEvent({ event_time: '09:00' }), NOW)).toBe('current')
    expect(getEventTiming(makeEvent({ event_time: '10:30' }), NOW)).toBe('current')
  })

  it('classifies later events today as upcoming', () => {
    expect(getEventTiming(makeEvent({ event_time: '14:00' }), NOW)).toBe('upcoming')
  })
})

describe('groupEventsByTiming', () => {
  it('separates events and orders upcoming ascending and past descending', () => {
    const groups = groupEventsByTiming(
      [
        makeEvent({ id: 1, event_date: '2026-01-10', event_time: '09:00' }),
        makeEvent({ id: 2, event_date: '2026-01-12', event_time: '09:00' }),
        makeEvent({ id: 3, event_date: '2026-01-13', event_time: '09:00' }),
        makeEvent({ id: 4, event_date: '2026-01-11', event_time: '09:00' }),
        makeEvent({ id: 5, event_date: '2026-01-12', event_time: '16:00' }),
        makeEvent({ id: 6, event_date: '2026-01-14', event_time: '09:00' })
      ],
      NOW
    )

    expect(groups.current.map((event) => event.id)).toEqual([2])
    expect(groups.upcoming.map((event) => event.id)).toEqual([5, 3, 6])
    expect(groups.past.map((event) => event.id)).toEqual([4, 1])
  })
})
