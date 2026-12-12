import type { ReactNode } from 'react'
import { FilterBar } from '../FilterBar'
import type { ActivityPeriodPreset, ActivitySortDirection } from '../../utils/daily-activity-filter'

interface DailyActivityFilterBarProps {
  idPrefix: string
  periodPreset: ActivityPeriodPreset
  onPeriodPresetChange: (preset: ActivityPeriodPreset) => void
  customStartDate: string
  customEndDate: string
  onCustomStartDateChange: (value: string) => void
  onCustomEndDateChange: (value: string) => void
  search: string
  onSearchChange: (value: string) => void
  sortDirection: ActivitySortDirection
  onSortDirectionChange: (direction: ActivitySortDirection) => void
  onClearFilters?: () => void
  children?: ReactNode
}

export function DailyActivityFilterBar({
  idPrefix,
  periodPreset,
  onPeriodPresetChange,
  customStartDate,
  customEndDate,
  onCustomStartDateChange,
  onCustomEndDateChange,
  search,
  onSearchChange,
  sortDirection,
  onSortDirectionChange,
  onClearFilters,
  children
}: DailyActivityFilterBarProps): React.JSX.Element {
  return (
    <FilterBar
      idPrefix={idPrefix}
      periodPreset={periodPreset}
      onPeriodPresetChange={onPeriodPresetChange}
      customStartDate={customStartDate}
      customEndDate={customEndDate}
      onCustomStartDateChange={onCustomStartDateChange}
      onCustomEndDateChange={onCustomEndDateChange}
      search={search}
      onSearchChange={onSearchChange}
      searchLabel="Buscar atividade"
      searchPlaceholder="Descrição ou colaborador"
      sortDirection={sortDirection}
      onSortDirectionChange={onSortDirectionChange}
      onClearFilters={onClearFilters}
    >
      {children}
    </FilterBar>
  )
}
