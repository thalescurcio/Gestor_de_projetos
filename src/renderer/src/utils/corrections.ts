import type { CorrectionRecord } from '../../../shared/project-workspace'

export function compareCorrectionsByDateTime(
  first: CorrectionRecord,
  second: CorrectionRecord
): number {
  return (
    second.correction_date.localeCompare(first.correction_date) ||
    (second.correction_time ?? '').localeCompare(first.correction_time ?? '') ||
    second.id - first.id
  )
}

export function sortCorrectionsByDateTime(records: CorrectionRecord[]): CorrectionRecord[] {
  return [...records].sort(compareCorrectionsByDateTime)
}

export interface CorrectionDateGroup {
  date: string
  records: CorrectionRecord[]
}

/** Groups corrections by date (newest first); within each date, by time descending. */
export function groupCorrectionsByDate(records: CorrectionRecord[]): CorrectionDateGroup[] {
  const groupsByDate = new Map<string, CorrectionRecord[]>()
  for (const record of sortCorrectionsByDateTime(records)) {
    const group = groupsByDate.get(record.correction_date) ?? []
    group.push(record)
    groupsByDate.set(record.correction_date, group)
  }
  return Array.from(groupsByDate, ([date, groupRecords]) => ({ date, records: groupRecords })).sort(
    (first, second) => second.date.localeCompare(first.date)
  )
}
