import { describe, expect, it } from 'vitest'
import { deriveActivityTitle, parseDailyActivityCsv } from './daily-activity-csv'

describe('parseDailyActivityCsv', () => {
  it('parses quoted comma-delimited activity descriptions and a UTF-8 BOM', () => {
    expect(
      parseDailyActivityCsv(
        '\uFEFFactivity_date,hours_worked,description\r\n2025-10-17,2,"Ajustes, laudo e impressão"'
      )
    ).toEqual([
      {
        activity_date: '2025-10-17',
        title: 'Ajustes, laudo e impressão',
        hours_worked: 2,
        description: 'Ajustes, laudo e impressão'
      }
    ])
  })

  it('accepts Portuguese headers and semicolon-delimited decimal commas', () => {
    expect(
      parseDailyActivityCsv('data;horas;descrição\n2026-02-14;1,28;Atividade importada')
    ).toEqual([
      {
        activity_date: '2026-02-14',
        title: 'Atividade importada',
        hours_worked: 1.28,
        description: 'Atividade importada'
      }
    ])
  })

  it('uses an explicit title column when the file provides one', () => {
    expect(
      parseDailyActivityCsv(
        'data;titulo;descrição;horas\n2026-02-14;Revisão final;Ajustes no laudo e impressão;1,28'
      )
    ).toEqual([
      {
        activity_date: '2026-02-14',
        title: 'Revisão final',
        hours_worked: 1.28,
        description: 'Ajustes no laudo e impressão'
      }
    ])
  })

  it('normalizes Brazilian dates and hours entered as hours and minutes', () => {
    expect(
      parseDailyActivityCsv('data;horas;descrição\n17/10/2025;2:30;Atividade importada')
    ).toEqual([
      {
        activity_date: '2025-10-17',
        title: 'Atividade importada',
        hours_worked: 2.5,
        description: 'Atividade importada'
      }
    ])
  })

  it('imports wrapped rows from the legacy hours-control CSV layout', () => {
    const lines = [
      'HORAS',
      'DATA (QUANDO',
      'TRABALHADAS',
      'STATUS (NÃO INICIADO, EM ANDAMENTO OU CONCLUÍDO)',
      'ID ATIVIDADE RESPONSÁVEL HORAS PLANEJADAS',
      'ATIVIDADE)',
      'ATIVIDADE)',
      'LIGAÇÃO DO CIRCUITO: descrição inicial,',
      'continuação da descrição.',
      '3    sensores e alimentação externa. 12/10/2025 PESSOA DE TESTE CONCLUÍDO 00:30:00 00:30:00 0,50 R$ 20,00',
      'AJUSTE DO CIRCUITO: solda dos resistores.',
      '4    placa e conexões. 0511/2025 PESSOA DE TESTE CONCLUÍDO 01:00:00 04:00:00 4,00 R$ 160,00'
    ]

    expect(parseDailyActivityCsv(lines.map((line) => `"${line}"`).join('\n'))).toEqual([
      {
        activity_date: '2025-10-12',
        title:
          'LIGAÇÃO DO CIRCUITO: descrição inicial, continuação da descrição. sensores e alimentação externa.',
        hours_worked: 0.5,
        description:
          'LIGAÇÃO DO CIRCUITO: descrição inicial, continuação da descrição. sensores e alimentação externa.'
      },
      {
        activity_date: '2025-11-05',
        title: 'AJUSTE DO CIRCUITO: solda dos resistores. placa e conexões.',
        hours_worked: 4,
        description: 'AJUSTE DO CIRCUITO: solda dos resistores. placa e conexões.'
      }
    ])
  })

  it('rejects invalid dates, empty descriptions, and unclosed quotes', () => {
    expect(() => parseDailyActivityCsv('date,hours,description\n2025-02-30,1,Registro')).toThrow(
      'A data na linha 2'
    )
    expect(() => parseDailyActivityCsv('date,hours,description\n2025-02-28,1,   ')).toThrow(
      'A descrição na linha 2 está vazia.'
    )
    expect(() => parseDailyActivityCsv('date,hours,description\n2025-02-28,1,"Registro')).toThrow(
      'aspas sem fechamento'
    )
    expect(() =>
      parseDailyActivityCsv(`date,titulo,horas,description\n2025-02-28,${'a'.repeat(201)},1,Rotina`)
    ).toThrow('O título na linha 2 excede 200 caracteres.')
  })

  it('rejects files that exceed the activity import limit', () => {
    const rows = Array.from({ length: 501 }, (_, index) => {
      const day = String((index % 28) + 1).padStart(2, '0')
      return `2026-01-${day},1,Atividade ${index + 1}`
    })
    expect(() =>
      parseDailyActivityCsv(`activity_date,hours_worked,description\n${rows.join('\n')}`)
    ).toThrow('no máximo 500 atividades')
  })
})

describe('deriveActivityTitle', () => {
  it('keeps short descriptions untouched', () => {
    expect(deriveActivityTitle('  Ajuste   do laudo ')).toBe('Ajuste do laudo')
  })

  it('truncates long descriptions on a word boundary', () => {
    const description = `${'palavra '.repeat(30)}fim`
    const title = deriveActivityTitle(description)

    expect(title.length).toBeLessThanOrEqual(120)
    expect(title.endsWith(' ')).toBe(false)
    expect(description.startsWith(title)).toBe(true)
  })
})
