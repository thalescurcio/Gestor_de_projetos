import { describe, expect, it } from 'vitest'
import { isIsoDateInPeriod, matchesSearchTerm, normalizeSearchText } from './period-filter'

describe('normalizeSearchText', () => {
  it('trims, lowercases and removes accents', () => {
    expect(normalizeSearchText('  Revisão TÉCNICA  ')).toBe('revisao tecnica')
    expect(normalizeSearchText('Açúcar')).toBe('acucar')
  })
})

describe('matchesSearchTerm', () => {
  it('matches a normalized term in any of the provided values', () => {
    expect(matchesSearchTerm('revisao', 'Revisão do laudo', null)).toBe(true)
    expect(matchesSearchTerm('ANA', 'Bruno', 'Ana Souza')).toBe(true)
    expect(matchesSearchTerm('xyz', 'Revisão')).toBe(false)
  })

  it('matches everything when the search term is empty', () => {
    expect(matchesSearchTerm('', 'qualquer')).toBe(true)
    expect(matchesSearchTerm('   ', null, undefined)).toBe(true)
  })
})

describe('isIsoDateInPeriod', () => {
  it('applies the standard presets', () => {
    expect(isIsoDateInPeriod('2026-12-10', 'today', '2026-12-10')).toBe(true)
    expect(isIsoDateInPeriod('2026-12-09', 'today', '2026-12-10')).toBe(false)
    expect(isIsoDateInPeriod('2026-12-05', 'last7Days', '2026-12-10')).toBe(true)
    expect(isIsoDateInPeriod('2026-12-03', 'last7Days', '2026-12-10')).toBe(false)
    expect(isIsoDateInPeriod('2020-01-01', 'all', '2026-12-10')).toBe(true)
  })

  it('applies a custom range with a single bound', () => {
    expect(isIsoDateInPeriod('2026-06-15', 'custom', '2026-12-10', '2026-06-01', '')).toBe(true)
    expect(isIsoDateInPeriod('2026-05-31', 'custom', '2026-12-10', '2026-06-01', '')).toBe(false)
  })
})
