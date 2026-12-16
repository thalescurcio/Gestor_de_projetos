import { describe, expect, it } from 'vitest'
import { parseDailyActivityPdfText } from './daily-activity-import'

describe('parseDailyActivityPdfText', () => {
  it('extracts table rows and normalizes dates and hour formats', () => {
    expect(
      parseDailyActivityPdfText(
        [
          'Data\tAtividade\tHoras trabalhadas',
          '17/10/2025\tRevisão do projeto\t1,28',
          '2025-10-18\tAjuste de desenho\t02:30'
        ].join('\n')
      )
    ).toEqual([
      {
        activity_date: '2025-10-17',
        title: 'Revisão do projeto',
        hours_worked: 1.28,
        description: 'Revisão do projeto'
      },
      {
        activity_date: '2025-10-18',
        title: 'Ajuste de desenho',
        hours_worked: 2.5,
        description: 'Ajuste de desenho'
      }
    ])
  })

  it('joins wrapped activity descriptions before returning the row', () => {
    expect(
      parseDailyActivityPdfText(
        [
          'Data\tAtividade\tHoras trabalhadas',
          '17/10/2025\tInspeção inicial\t1,50',
          'e conferência de medidas'
        ].join('\n')
      )
    ).toEqual([
      {
        activity_date: '2025-10-17',
        title: 'Inspeção inicial e conferência de medidas',
        hours_worked: 1.5,
        description: 'Inspeção inicial e conferência de medidas'
      }
    ])
  })

  it('uses the worked-hours column instead of planned hours', () => {
    expect(
      parseDailyActivityPdfText(
        [
          'Data\tAtividade\tHoras previstas\tHoras trabalhadas',
          '17/10/2025\tInspeção da peça\t8,00\t1,25'
        ].join('\n')
      )
    ).toEqual([
      {
        activity_date: '2025-10-17',
        title: 'Inspeção da peça',
        hours_worked: 1.25,
        description: 'Inspeção da peça'
      }
    ])
  })

  it('extracts dates embedded in text and ignores status and payment columns', () => {
    expect(
      parseDailyActivityPdfText(
        [
          '14\tESP32 para com o Broker MQTT e leitura do Software a partir desse broker 25/10/2025\tDANILO HENRIQUE\tCONCLUÍDO\t04:00:00\t04:00:00\t4,00\tR$ 160,00'
        ].join('\n')
      )
    ).toEqual([
      {
        activity_date: '2025-10-25',
        title: 'ESP32 para com o Broker MQTT e leitura do Software a partir desse broker',
        hours_worked: 4,
        description: 'ESP32 para com o Broker MQTT e leitura do Software a partir desse broker'
      }
    ])
  })
})
