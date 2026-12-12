import { describe, expect, it } from 'vitest'
import { toCsv } from './csv-export'

describe('toCsv', () => {
  it('joins cells with semicolons and lines with CRLF, prefixed by a BOM', () => {
    expect(
      toCsv([
        ['Data', 'Valor'],
        ['2026-01-10', '100,00']
      ])
    ).toBe('\uFEFFData;Valor\r\n2026-01-10;100,00')
  })

  it('escapes semicolons, quotes and newlines inside cells', () => {
    expect(toCsv([['a;b', 'disse "oi"', 'linha1\nlinha2']])).toBe(
      '\uFEFF"a;b";"disse ""oi""";"linha1\nlinha2"'
    )
  })

  it('returns only the BOM for no rows', () => {
    expect(toCsv([])).toBe('\uFEFF')
  })
})
