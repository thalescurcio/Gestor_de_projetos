import { describe, expect, it } from 'vitest'
import type { CorrectionRecord } from '../../../shared/project-workspace'
import { groupCorrectionsByDate, sortCorrectionsByDateTime } from './corrections'

function makeRecord(overrides: Partial<CorrectionRecord>): CorrectionRecord {
  return {
    id: 1,
    project_id: 1,
    correction_date: '2026-01-10',
    stage: 'identificada',
    title: 'Correção',
    description: 'Descrição da correção',
    created_at: '2026-01-10 09:00:00',
    updated_at: '2026-01-10 09:00:00',
    ...overrides,
    correction_time: overrides.correction_time ?? null
  }
}

describe('sortCorrectionsByDateTime', () => {
  it('orders by date desc, then time desc, with untimed records last on the same date', () => {
    const records = [
      makeRecord({ id: 1, correction_date: '2026-01-10', correction_time: null }),
      makeRecord({ id: 2, correction_date: '2026-01-10', correction_time: '09:30' }),
      makeRecord({ id: 3, correction_date: '2026-01-11', correction_time: '08:00' }),
      makeRecord({ id: 4, correction_date: '2026-01-10', correction_time: '14:00' })
    ]

    expect(sortCorrectionsByDateTime(records).map((record) => record.id)).toEqual([3, 4, 2, 1])
  })

  it('does not mutate the input array', () => {
    const records = [
      makeRecord({ id: 1, correction_date: '2026-01-10' }),
      makeRecord({ id: 2, correction_date: '2026-01-11' })
    ]
    sortCorrectionsByDateTime(records)
    expect(records.map((record) => record.id)).toEqual([1, 2])
  })
})

describe('groupCorrectionsByDate', () => {
  it('groups records by date, newest date first and newest time first inside the group', () => {
    const records = [
      makeRecord({ id: 1, correction_date: '2026-01-10', correction_time: '09:30' }),
      makeRecord({ id: 2, correction_date: '2026-01-11', correction_time: '08:00' }),
      makeRecord({ id: 3, correction_date: '2026-01-10', correction_time: '14:00' })
    ]

    const groups = groupCorrectionsByDate(records)

    expect(groups.map((group) => group.date)).toEqual(['2026-01-11', '2026-01-10'])
    expect(groups[1]?.records.map((record) => record.id)).toEqual([3, 1])
  })

  it('returns no groups for an empty list', () => {
    expect(groupCorrectionsByDate([])).toEqual([])
  })
})
