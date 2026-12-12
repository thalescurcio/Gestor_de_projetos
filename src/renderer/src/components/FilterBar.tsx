import type { ReactNode } from 'react'
import {
  periodPresetLabels,
  periodPresets,
  type FilterSortDirection,
  type PeriodPreset
} from '../utils/period-filter'

export interface FilterBarProps {
  idPrefix: string
  periodPreset?: PeriodPreset
  onPeriodPresetChange?: (preset: PeriodPreset) => void
  customStartDate?: string
  customEndDate?: string
  onCustomStartDateChange?: (value: string) => void
  onCustomEndDateChange?: (value: string) => void
  search?: string
  onSearchChange?: (value: string) => void
  searchLabel?: string
  searchPlaceholder?: string
  sortDirection?: FilterSortDirection
  onSortDirectionChange?: (direction: FilterSortDirection) => void
  onClearFilters?: () => void
  children?: ReactNode
}

export function FilterBar({
  idPrefix,
  periodPreset,
  onPeriodPresetChange,
  customStartDate = '',
  customEndDate = '',
  onCustomStartDateChange,
  onCustomEndDateChange,
  search,
  onSearchChange,
  searchLabel = 'Buscar',
  searchPlaceholder,
  sortDirection,
  onSortDirectionChange,
  onClearFilters,
  children
}: FilterBarProps): React.JSX.Element {
  return (
    <div className="daily-activity-filter-bar">
      <div className="daily-activity-filter-fields">
        {children}
        {periodPreset !== undefined && onPeriodPresetChange && (
          <div className="form-field">
            <label htmlFor={`${idPrefix}-period`}>Período</label>
            <select
              id={`${idPrefix}-period`}
              value={periodPreset}
              onChange={(event) => {
                const value = event.target.value
                if (periodPresets.includes(value as PeriodPreset)) {
                  onPeriodPresetChange(value as PeriodPreset)
                }
              }}
            >
              {periodPresets.map((preset) => (
                <option key={preset} value={preset}>
                  {periodPresetLabels[preset]}
                </option>
              ))}
            </select>
          </div>
        )}
        {periodPreset === 'custom' && onCustomStartDateChange && onCustomEndDateChange && (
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
        {onSearchChange && (
          <div className="form-field">
            <label htmlFor={`${idPrefix}-search`}>{searchLabel}</label>
            <input
              id={`${idPrefix}-search`}
              type="search"
              value={search ?? ''}
              placeholder={searchPlaceholder}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </div>
        )}
        {sortDirection !== undefined && onSortDirectionChange && (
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
        )}
      </div>
      {onClearFilters && (
        <button className="secondary-button" type="button" onClick={onClearFilters}>
          Limpar filtros
        </button>
      )}
    </div>
  )
}
