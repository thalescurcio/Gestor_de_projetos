import { describe, expect, it } from 'vitest'
import type { DailyActivity } from '../../../shared/project-workspace'
import {
  filterDailyActivities,
  getActivityPeriodRange,
  sortDailyActivitiesByDate,
  summarizeDailyActivities
} from './daily-activity-filter'

function makeActivity(overrides: Partial<DailyActivity>): DailyActivity {
  return {
    id: 1,
    project_id: 1,
    collaborator_id: 10,
    collaborator_name: 'Ana Souza',
    activity_date: '2026-12-01',
    title: 'Atividade',
    description: 'Atividade',
    hours_worked: 2,
    hourly_rate_snapshot: 50,
    total_payment: 100,
    created_at: '2026-12-01 09:00:00',
    updated_at: '2026-12-01 09:00:00',
    ...overrides,
    start_time: overrides.start_time ?? null,
    end_time: overrides.end_time ?? null
  }
}

const activities: DailyActivity[] = [
  makeActivity({ id: 1, activity_date: '2026-11-20', description: 'Revisão do laudo' }),
  makeActivity({
    id: 2,
    activity_date: '2026-12-10',
    description: 'Instalação do sensor',
    collaborator_id: 20,
    collaborator_name: 'Bruno Lima',
    hours_worked: 4,
    total_payment: 200
  }),
  makeActivity({ id: 3, activity_date: '2026-12-10', description: 'Ajuste de desenho técnico' }),
  makeActivity({
    id: 4,
    activity_date: '2026-12-05',
    description: 'Inspeção inicial',
    collaborator_id: null,
    collaborator_name: null,
    hours_worked: 1,
    total_payment: 0
  }),
  makeActivity({ id: 5, activity_date: '2026-12-09', description: 'Revisão final do relatório' })
]

describe('sortDailyActivitiesByDate', () => {
  it('sorts by date descending with id as tie-breaker by default', () => {
    expect(sortDailyActivitiesByDate(activities).map((a) => a.id)).toEqual([3, 2, 5, 4, 1])
  })

  it('sorts by date ascending when requested', () => {
    expect(sortDailyActivitiesByDate(activities, 'asc').map((a) => a.id)).toEqual([1, 4, 5, 2, 3])
  })

  it('does not mutate the input array', () => {
    const input = [...activities]
    sortDailyActivitiesByDate(input)
    expect(input.map((a) => a.id)).toEqual([1, 2, 3, 4, 5])
  })
})

describe('getActivityPeriodRange', () => {
  it('returns an unbounded range for all dates', () => {
    expect(getActivityPeriodRange('all', '2026-12-10')).toEqual({ startDate: null, endDate: null })
  })

  it('returns today only for the today preset', () => {
    expect(getActivityPeriodRange('today', '2026-12-10')).toEqual({
      startDate: '2026-12-10',
      endDate: '2026-12-10'
    })
  })

  it('returns the last 7 and 30 days inclusive', () => {
    expect(getActivityPeriodRange('last7Days', '2026-12-10')).toEqual({
      startDate: '2026-12-04',
      endDate: '2026-12-10'
    })
    expect(getActivityPeriodRange('last30Days', '2026-12-10')).toEqual({
      startDate: '2026-11-11',
      endDate: '2026-12-10'
    })
  })

  it('returns the full current month for this month', () => {
    expect(getActivityPeriodRange('thisMonth', '2026-12-10')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31'
    })
  })

  it('normalizes a reversed custom range and ignores invalid bounds', () => {
    expect(getActivityPeriodRange('custom', '2026-12-10', '2026-12-09', '2026-12-01')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-09'
    })
    expect(getActivityPeriodRange('custom', '2026-12-10', '2026-13-40', '')).toEqual({
      startDate: null,
      endDate: null
    })
  })
})

describe('filterDailyActivities', () => {
  const today = '2026-12-10'

  it('returns every activity sorted by date descending by default', () => {
    expect(filterDailyActivities(activities, { today }).map((a) => a.id)).toEqual([3, 2, 5, 4, 1])
  })

  it('filters by collaborator when an id is given', () => {
    expect(
      filterDailyActivities(activities, { today, collaboratorId: 20 }).map((a) => a.id)
    ).toEqual([2])
    expect(filterDailyActivities(activities, { today, collaboratorId: 'all' })).toHaveLength(5)
  })

  it('applies the standard period presets', () => {
    expect(
      filterDailyActivities(activities, { today, periodPreset: 'today' }).map((a) => a.id)
    ).toEqual([3, 2])
    expect(
      filterDailyActivities(activities, { today, periodPreset: 'last7Days' }).map((a) => a.id)
    ).toEqual([3, 2, 5, 4])
    expect(
      filterDailyActivities(activities, { today, periodPreset: 'thisMonth' }).map((a) => a.id)
    ).toEqual([3, 2, 5, 4])
    expect(
      filterDailyActivities(activities, { today, periodPreset: 'last30Days' }).map((a) => a.id)
    ).toEqual([3, 2, 5, 4, 1])
  })

  it('applies a custom period in ascending order', () => {
    expect(
      filterDailyActivities(activities, {
        today,
        periodPreset: 'custom',
        customStartDate: '2026-12-05',
        customEndDate: '2026-12-09',
        sortDirection: 'asc'
      }).map((a) => a.id)
    ).toEqual([4, 5])
  })

  it('matches the search ignoring accents and case, in description or collaborator name', () => {
    expect(
      filterDailyActivities(activities, { today, search: 'revisao' }).map((a) => a.id)
    ).toEqual([5, 1])
    expect(filterDailyActivities(activities, { today, search: 'BRUNO' }).map((a) => a.id)).toEqual([
      2
    ])
  })

  it('matches the search in the activity title', () => {
    const withTitledActivity = [
      ...activities,
      makeActivity({ id: 6, title: 'Orçamento aprovado', description: 'Sem detalhes adicionais' })
    ]

    expect(
      filterDailyActivities(withTitledActivity, { today, search: 'orcamento' }).map((a) => a.id)
    ).toEqual([6])
  })

  it('combines collaborator, period and search filters', () => {
    expect(
      filterDailyActivities(activities, {
        today,
        collaboratorId: 10,
        periodPreset: 'thisMonth',
        search: 'revisão'
      }).map((a) => a.id)
    ).toEqual([5])
  })
})

describe('summarizeDailyActivities', () => {
  it('totals count, hours and payment of the filtered activities', () => {
    expect(
      summarizeDailyActivities(filterDailyActivities(activities, { today: '2026-12-10' }))
    ).toEqual({ count: 5, totalHours: 11, totalPayment: 500 })
    expect(summarizeDailyActivities([])).toEqual({ count: 0, totalHours: 0, totalPayment: 0 })
  })
})
