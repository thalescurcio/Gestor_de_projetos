import type { ReactNode } from 'react'
import {
  activityPeriodPresetLabels,
  activityPeriodPresets,
  type ActivityPeriodPreset,
  type ActivitySortDirection
} from '../../utils/daily-activity-filter'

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
    <div className="daily-activity-filter-bar">
      <div className="daily-activity-filter-fields">
        {children}
        <div className="form-field">
          <label htmlFor={`${idPrefix}-period`}>Período</label>
          <select
            id={`${idPrefix}-period`}
            value={periodPreset}
            onChange={(event) => {
              const value = event.target.value
              if (activityPeriodPresets.includes(value as ActivityPeriodPreset)) {
                onPeriodPresetChange(value as ActivityPeriodPreset)
              }
            }}
          >
            {activityPeriodPresets.map((preset) => (
              <option key={preset} value={preset}>
                {activityPeriodPresetLabels[preset]}
              </option>
            ))}
          </select>
        </div>
        {periodPreset === 'custom' && (
          <>
            <div className="form-field">
              <label htmlFor={`${idPrefix}-start-date`}>De</label>
              <input
                id={`${idPrefix}-start-date`}
                type="date"
                value={customStartDate}
                onChange={(event) => onCustomStartDateChange(event.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor={`${idPrefix}-end-date`}>Até</label>
              <input
                id={`${idPrefix}-end-date`}
                type="date"
                value={customEndDate}
                onChange={(event) => onCustomEndDateChange(event.target.value)}
              />
            </div>
          </>
        )}
        <div className="form-field">
          <label htmlFor={`${idPrefix}-search`}>Buscar atividade</label>
          <input
            id={`${idPrefix}-search`}
            type="search"
            value={search}
            placeholder="Descrição ou colaborador"
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor={`${idPrefix}-sort`}>Ordem</label>
          <select
            id={`${idPrefix}-sort`}
            value={sortDirection}
            onChange={(event) => {
              const value = event.target.value
              if (value === 'desc' || value === 'asc') {
                onSortDirectionChange(value)
              }
            }}
          >
            <option value="desc">Data: mais recentes primeiro</option>
            <option value="asc">Data: mais antigas primeiro</option>
          </select>
        </div>
      </div>
      {onClearFilters && (
        <button className="secondary-button" type="button" onClick={onClearFilters}>
          Limpar filtros
        </button>
      )}
    </div>
  )
}
