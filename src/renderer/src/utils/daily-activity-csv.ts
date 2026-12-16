import type { DailyActivityImportRow } from '../../../shared/project-workspace'

const maximumActivitiesPerImport = 500

export function parseDailyActivityCsv(content: string): DailyActivityImportRow[] {
  const csv = content.replace(/^\uFEFF/, '')
  if (!csv.trim()) throw new Error('O arquivo CSV está vazio.')

  const headerLine = csv.split(/\r\n|\n|\r/, 1)[0] ?? ''
  const delimiter = detectDelimiter(headerLine)
  const rows = parseRows(csv, delimiter)
  try {
    return parseDailyActivityRows(rows, 'CSV', true)
  } catch (cause) {
    if (!isControlHoursExport(rows)) throw cause
    return parseControlHoursExport(rows)
  }
}

export function parseDailyActivityRows(
  rows: string[][],
  sourceName = 'arquivo',
  requireEqualRowWidth = false
): DailyActivityImportRow[] {
  const headers = rows[0]?.map(normalizeHeader)
  if (!headers) throw new Error(`O arquivo ${sourceName} não contém um cabeçalho.`)

  const dateIndex = findHeader(headers, ['activity_date', 'date', 'data', 'data_da_atividade'])
  const hoursIndex = findHeader(headers, [
    'hours_worked',
    'hours',
    'horas_trabalhadas',
    'horas_realizadas',
    'horas',
    'tempo'
  ])
  const titleIndex = findHeader(headers, [
    'title',
    'titulo',
    'titulo_da_atividade',
    'assunto',
    'resumo'
  ])
  const descriptionIndex = findHeader(headers, [
    'description',
    'descricao',
    'descricao_da_atividade',
    'atividade',
    'atividade_realizada',
    'o_que_foi_feito'
  ])
  if (dateIndex < 0 || hoursIndex < 0 || descriptionIndex < 0) {
    throw new Error(
      `O arquivo ${sourceName} precisa de colunas para data, horas trabalhadas e descrição da atividade.`
    )
  }

  const activities: DailyActivityImportRow[] = []
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index]
    if (row.every((field) => field.trim() === '')) continue
    if (requireEqualRowWidth && row.length !== headers.length) {
      throw new Error(`A linha ${index + 1} tem uma quantidade de colunas diferente do cabeçalho.`)
    }

    const activityDate = normalizeDailyActivityDate(row[dateIndex]?.trim() ?? '')
    const hoursWorked = parseDailyActivityHours(row[hoursIndex] ?? '')
    const description = row[descriptionIndex]?.trim() ?? ''
    const title = titleIndex >= 0 ? (row[titleIndex]?.trim() ?? '') : ''

    if (!activityDate) {
      throw new Error(
        `A data na linha ${index + 1} deve estar no formato AAAA-MM-DD ou DD/MM/AAAA.`
      )
    }
    if (hoursWorked === null || hoursWorked < 0) {
      throw new Error(`As horas na linha ${index + 1} devem ser um número igual ou maior que zero.`)
    }
    if (!description) throw new Error(`A descrição na linha ${index + 1} está vazia.`)
    if (title.length > 200) {
      throw new Error(`O título na linha ${index + 1} excede 200 caracteres.`)
    }

    activities.push({
      activity_date: activityDate,
      title: title || deriveActivityTitle(description),
      description,
      hours_worked: hoursWorked
    })
    if (activities.length > maximumActivitiesPerImport) {
      throw new Error(`O arquivo pode conter no máximo ${maximumActivitiesPerImport} atividades.`)
    }
  }

  if (activities.length === 0) throw new Error(`O arquivo ${sourceName} não contém atividades.`)
  return activities
}

export function deriveActivityTitle(description: string): string {
  const singleLine = description.replace(/\s+/g, ' ').trim()
  if (singleLine.length <= 120) return singleLine

  const truncated = singleLine.slice(0, 120)
  const lastSpace = truncated.lastIndexOf(' ')
  return (lastSpace > 60 ? truncated.slice(0, lastSpace) : truncated).trim()
}

export function normalizeDailyActivityDate(value: string): string | null {
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const localizedDate = value.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})$/)
  const compactLocalizedDate = value.match(/^(\d{2})(\d{2})\/(\d{4})$/)
  const parts = isoDate
    ? [isoDate[1], isoDate[2], isoDate[3]]
    : localizedDate
      ? [localizedDate[3], localizedDate[2].padStart(2, '0'), localizedDate[1].padStart(2, '0')]
      : compactLocalizedDate
        ? [compactLocalizedDate[3], compactLocalizedDate[2], compactLocalizedDate[1]]
        : null
  if (!parts) return null

  const normalized = parts.join('-')
  const parsed = new Date(`${normalized}T00:00:00.000Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === normalized
    ? normalized
    : null
}

export function parseDailyActivityHours(value: string): number | null {
  const hoursText = value
    .trim()
    .replace(/\s*h(?:oras?)?$/i, '')
    .replace(',', '.')
  const fullTime = hoursText.match(/^(\d{1,3}):([0-5]\d):([0-5]\d)$/)
  if (fullTime) {
    return Number(fullTime[1]) + Number(fullTime[2]) / 60 + Number(fullTime[3]) / 3600
  }
  const timeValue = hoursText.match(/^(\d{1,3}):([0-5]\d)$/)
  if (timeValue) return Number(timeValue[1]) + Number(timeValue[2]) / 60

  if (!/^\d+(?:\.\d+)?$/.test(hoursText)) return null
  const hours = Number(hoursText)
  return Number.isFinite(hours) ? hours : null
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commas = 0
  let semicolons = 0
  let inQuotes = false

  for (let index = 0; index < headerLine.length; index += 1) {
    const character = headerLine[index]
    if (character === '"') {
      if (inQuotes && headerLine[index + 1] === '"') {
        index += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (!inQuotes && character === ',') {
      commas += 1
    } else if (!inQuotes && character === ';') {
      semicolons += 1
    }
  }

  return semicolons > commas ? ';' : ','
}

function parseRows(content: string, delimiter: ',' | ';'): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  function finishRow(): void {
    row.push(field)
    if (row.some((cell) => cell.trim() !== '')) rows.push(row)
    row = []
    field = ''
  }

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index]

    if (inQuotes) {
      if (character === '"' && content[index + 1] === '"') {
        field += '"'
        index += 1
      } else if (character === '"') {
        inQuotes = false
      } else {
        field += character
      }
      continue
    }

    if (character === '"') {
      if (field.length > 0) throw new Error(`Aspas inesperadas na linha ${rows.length + 1}.`)
      inQuotes = true
    } else if (character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && content[index + 1] === '\n') index += 1
      finishRow()
    } else {
      field += character
    }
  }

  if (inQuotes) throw new Error('O arquivo CSV contém aspas sem fechamento.')
  if (field.length > 0 || row.length > 0) finishRow()
  return rows
}

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s-]+/g, '_')
}

function findHeader(headers: string[], aliases: string[]): number {
  return headers.findIndex((header) => aliases.includes(header))
}

function isControlHoursExport(rows: string[][]): boolean {
  const content = rows
    .flat()
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return /data\s*\(quando/i.test(content) && /responsavel/i.test(content) && /status/i.test(content)
}

function parseControlHoursExport(rows: string[][]): DailyActivityImportRow[] {
  const datePattern = /\d{4}-\d{2}-\d{2}|\d{1,2}[/. -]\d{1,2}[/. -]\d{4}|\d{4}\/\d{4}/
  const tailPattern =
    /^\s+.+?\s+(?:conclu[ií]d[oa]|em\s+andamento|n[aã]o\s+iniciado|pendente|cancelado)\s+\d{1,3}:\d{2}:\d{2}\s+\d{1,3}:\d{2}:\d{2}\s+(\d+(?:[,.]\d+)?)\s+R\$\s*[\d.,]+\s*$/i
  const activities: DailyActivityImportRow[] = []
  const descriptionLines: string[] = []
  let firstActivityLineIndex = -1
  for (let index = 0; index < rows.length; index += 1) {
    if (/^ATIVIDADE\)?$/i.test(rows[index][0]?.trim() ?? '')) {
      firstActivityLineIndex = index + 1
    }
  }
  if (firstActivityLineIndex < 0) {
    throw new Error(
      'Não foi possível localizar o início das atividades no CSV de controle de horas.'
    )
  }

  for (let index = 0; index < rows.length; index += 1) {
    const line = rows[index][0]?.trim() ?? ''
    if (!line || /^\f+$/.test(line)) continue

    const dateMatch = datePattern.exec(line)
    const tail = dateMatch ? line.slice(dateMatch.index + dateMatch[0].length) : ''
    const tailMatch = tailPattern.exec(tail)
    if (!dateMatch || !tailMatch) {
      if (index >= firstActivityLineIndex) descriptionLines.push(line)
      continue
    }

    const activityDate = normalizeDailyActivityDate(dateMatch[0])
    const hoursWorked = parseDailyActivityHours(tailMatch[1])
    if (!activityDate) {
      throw new Error(`A data na linha ${index + 1} do CSV de controle de horas é inválida.`)
    }
    if (hoursWorked === null || hoursWorked < 0) {
      throw new Error(`As horas na linha ${index + 1} do CSV de controle de horas são inválidas.`)
    }

    const finalDescription = line
      .slice(0, dateMatch.index)
      .replace(/^\s*\d+\s+/, '')
      .trim()
    const description = [...descriptionLines, finalDescription]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    descriptionLines.length = 0
    if (!description) {
      throw new Error(`A descrição na linha ${index + 1} do CSV de controle de horas está vazia.`)
    }

    activities.push({
      activity_date: activityDate,
      title: deriveActivityTitle(description),
      hours_worked: hoursWorked,
      description
    })
    if (activities.length > maximumActivitiesPerImport) {
      throw new Error(`O arquivo pode conter no máximo ${maximumActivitiesPerImport} atividades.`)
    }
  }

  if (activities.length === 0) {
    throw new Error('Não foi possível identificar atividades no CSV de controle de horas.')
  }
  return activities
}
