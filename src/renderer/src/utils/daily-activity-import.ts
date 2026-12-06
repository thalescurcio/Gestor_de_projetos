import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import readXlsxFile from 'read-excel-file/browser'
import { createWorker, OEM } from 'tesseract.js'
import {
  normalizeDailyActivityDate,
  parseDailyActivityCsv,
  parseDailyActivityHours,
  parseDailyActivityRows
} from './daily-activity-csv'
import type { DailyActivityImportRow } from '../../../shared/project-workspace'

const maximumActivitiesPerImport = 500
const maximumPdfPages = 50

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type DailyActivityImportSource = 'CSV' | 'Excel (.xlsx)' | 'PDF (texto)' | 'PDF (OCR)'

export interface ParsedDailyActivityFile {
  activities: DailyActivityImportRow[]
  source: DailyActivityImportSource
  detectedCollaboratorName: string | null
}

export type DailyActivityImportProgress = (message: string) => void

export async function parseDailyActivityFile(
  file: File,
  onProgress: DailyActivityImportProgress
): Promise<ParsedDailyActivityFile> {
  const extension = file.name.split('.').pop()?.toLowerCase()

  if (extension === 'csv') {
    return {
      activities: parseDailyActivityCsv(await file.text()),
      source: 'CSV',
      detectedCollaboratorName: null
    }
  }

  if (extension === 'xlsx') {
    const sheets = await readXlsxFile(file, { dateFormat: 'YYYY-MM-DD' })
    const firstSheet = sheets[0]
    if (!firstSheet) throw new Error('A planilha não contém abas para importar.')

    const rows = firstSheet.data.map((row) => row.map(cellToText))
    return {
      activities: parseDailyActivityRows(rows, 'Excel'),
      source: 'Excel (.xlsx)',
      detectedCollaboratorName: null
    }
  }

  if (extension === 'pdf') return parseDailyActivityPdf(file, onProgress)

  throw new Error('Formato não suportado. Selecione um arquivo CSV, XLSX ou PDF.')
}

async function parseDailyActivityPdf(
  file: File,
  onProgress: DailyActivityImportProgress
): Promise<ParsedDailyActivityFile> {
  const loadingTask = getDocument({ data: await file.arrayBuffer() })
  const document = await loadingTask.promise

  try {
    if (document.numPages > maximumPdfPages) {
      throw new Error(`O PDF pode ter no máximo ${maximumPdfPages} páginas.`)
    }

    const textPages: string[] = []
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      onProgress(`Lendo texto do PDF: página ${pageNumber} de ${document.numPages}.`)
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      textPages.push(positionTextItems(content.items))
    }

    const extractedText = textPages.join('\n')
    let textParseError: Error | null = null
    try {
      const activities = parseDailyActivityPdfText(extractedText)
      if (activities.length > 0) {
        return {
          activities,
          source: 'PDF (texto)',
          detectedCollaboratorName: detectCollaboratorName(extractedText)
        }
      }
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause
      textParseError = cause
    }

    const ocrPages = await recognizePdfPages(document, onProgress)
    const ocrText = ocrPages.join('\n')
    let activities: DailyActivityImportRow[]
    try {
      activities = parseDailyActivityPdfText(ocrText)
    } catch (cause) {
      if (cause instanceof Error && textParseError) {
        throw new Error(
          `${cause.message} A extração direta também falhou: ${textParseError.message}`,
          { cause }
        )
      }
      throw cause
    }
    if (activities.length === 0) {
      throw new Error(
        'Não foi possível identificar as colunas de data, horas e atividade no PDF. Confira se ele contém uma tabela legível.'
      )
    }

    return {
      activities,
      source: 'PDF (OCR)',
      detectedCollaboratorName:
        detectCollaboratorName(ocrText) ?? detectCollaboratorName(extractedText)
    }
  } finally {
    await loadingTask.destroy()
  }
}

async function recognizePdfPages(
  document: Awaited<ReturnType<typeof getDocument>['promise']>,
  onProgress: DailyActivityImportProgress
): Promise<string[]> {
  const workerBaseUrl = new URL('./ocr/', window.location.href)
  const worker = await createWorker('por', OEM.LSTM_ONLY, {
    workerPath: new URL('worker.min.js', workerBaseUrl).toString(),
    corePath: new URL('core/tesseract-core-simd-lstm.wasm.js', workerBaseUrl).toString(),
    langPath: new URL('lang/', workerBaseUrl).toString(),
    workerBlobURL: false,
    gzip: true,
    logger: ({ status, progress }) => {
      if (status === 'recognizing text' && Number.isFinite(progress)) {
        onProgress(`Reconhecendo texto: ${Math.round(progress * 100)}%.`)
      }
    }
  })

  try {
    const pages: string[] = []
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      onProgress(`Aplicando OCR: página ${pageNumber} de ${document.numPages}.`)
      const page = await document.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = window.document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Não foi possível preparar a página do PDF para OCR.')

      try {
        await page.render({ canvas, canvasContext: context, viewport }).promise
        const result = await worker.recognize(canvas)
        pages.push(result.data.text)
      } finally {
        canvas.width = 0
        canvas.height = 0
      }
    }
    return pages
  } finally {
    await worker.terminate()
  }
}

export function parseDailyActivityPdfText(text: string): DailyActivityImportRow[] {
  const lines = text
    .split(/\r\n|\n|\r/)
    .map((line) => splitPdfCells(line))
    .filter((cells) => cells.some((cell) => cell.trim() !== ''))
  const headerIndex = lines.findIndex(isActivityHeader)
  const header = headerIndex >= 0 ? lines[headerIndex].map(normalizePdfHeader) : []
  const dateColumn = header.findIndex((cell) => /^(data|date)$/.test(cell))
  const descriptionColumn = header.findIndex((cell) =>
    /(atividade|descricao|description|tarefa|servico)/.test(cell)
  )
  const hoursColumn = findHoursColumn(header)
  const activities: DailyActivityImportRow[] = []
  let current: { date: string; description: string[]; hours: number | null; line: number } | null =
    null

  function finishCurrent(): void {
    if (!current) return
    if (current.hours === null || current.description.join(' ').trim() === '') {
      throw new Error(`Não foi possível ler completamente a atividade na linha ${current.line}.`)
    }
    activities.push({
      activity_date: current.date,
      hours_worked: current.hours,
      description: current.description.join(' ').trim()
    })
    current = null
  }

  for (let lineIndex = Math.max(headerIndex + 1, 0); lineIndex < lines.length; lineIndex += 1) {
    const cells = lines[lineIndex]
    const dateCell = extractPdfDate(cells)
    const inlineMatch = dateCell ? null : parseInlinePdfRow(cells.join(' '))
    const rowCells = dateCell?.cells ?? cells

    if (inlineMatch) {
      finishCurrent()
      activities.push(inlineMatch)
      continue
    }

    if (dateCell) {
      finishCurrent()
      current = { date: dateCell.date, description: [], hours: null, line: lineIndex + 1 }
      appendPdfCells(current, rowCells, {
        dateColumn: dateColumn >= 0 ? dateColumn : dateCell.index,
        descriptionColumn:
          descriptionColumn >= 0
            ? descriptionColumn
            : dateCell.embedded
              ? dateCell.index
              : descriptionColumn,
        hoursColumn
      })
      continue
    }

    if (current) {
      appendPdfCells(current, cells, {
        dateColumn,
        descriptionColumn,
        hoursColumn
      })
    }
  }
  finishCurrent()

  if (activities.length > maximumActivitiesPerImport) {
    throw new Error(`O PDF pode conter no máximo ${maximumActivitiesPerImport} atividades.`)
  }
  return activities
}

function extractPdfDate(
  cells: string[]
): { date: string; index: number; embedded: boolean; cells: string[] } | null {
  for (let index = 0; index < cells.length; index += 1) {
    const cell = cells[index].trim()
    const exactDate = normalizeDailyActivityDate(cell)
    if (exactDate) return { date: exactDate, index, embedded: false, cells }

    const match = cell.match(/\d{4}-\d{2}-\d{2}|\d{1,2}[/. -]\d{1,2}[/. -]\d{4}/)
    const embeddedDate = match ? normalizeDailyActivityDate(match[0]) : null
    if (match && embeddedDate) {
      const cleanedCells = [...cells]
      cleanedCells[index] = cell.replace(match[0], ' ').replace(/\s+/g, ' ').trim()
      return { date: embeddedDate, index, embedded: true, cells: cleanedCells }
    }
  }
  return null
}

function appendPdfCells(
  activity: { description: string[]; hours: number | null },
  cells: string[],
  columns: { dateColumn: number; descriptionColumn: number; hoursColumn: number }
): void {
  const { dateColumn, descriptionColumn, hoursColumn } = columns
  let hourIndex = hoursColumn
  if (hourIndex < 0) {
    for (let index = cells.length - 1; index > dateColumn; index -= 1) {
      if (parseDailyActivityHours(cells[index]) !== null) {
        hourIndex = index
        break
      }
    }
  }
  if (hourIndex >= 0) {
    const hours = cells[hourIndex] ? parseDailyActivityHours(cells[hourIndex]) : null
    if (hours !== null) activity.hours = hours
  }

  const preferredDescription = descriptionColumn >= 0 ? (cells[descriptionColumn] ?? '') : ''
  const description = isActivityDescription(preferredDescription)
    ? preferredDescription.trim()
    : (cells
        .filter(isActivityDescription)
        .sort((first, second) => second.length - first.length)[0]
        ?.trim() ?? '')
  if (description) activity.description.push(description)
}

function isActivityDescription(value: string): boolean {
  const candidate = value.trim()
  if (candidate.length < 4) return false
  if (normalizeDailyActivityDate(candidate) || parseDailyActivityHours(candidate) !== null) {
    return false
  }
  if (/^\d{1,3}:\d{2}:\d{2}$/.test(candidate) || /R\$\s*[\d.,]+/i.test(candidate)) return false
  if (/^(concluido|em andamento|pendente|cancelado)$/i.test(candidate)) return false
  if (/^\d+(?:[.,]\d+)?$/.test(candidate)) return false
  if (
    /^[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ .'-]*$/.test(candidate) &&
    candidate.length <= 30 &&
    candidate.split(/\s+/).length <= 3
  ) {
    return false
  }
  return true
}

function parseInlinePdfRow(line: string): DailyActivityImportRow | null {
  const match = line.match(
    /^\s*(\d{1,4}[/. -]\d{1,2}[/. -]\d{1,4})\s+(.+?)\s+(\d{1,3}(?:[.,]\d+)?|\d{1,3}:[0-5]\d)\s*(?:h|horas?)?\s*$/i
  )
  if (!match) return null

  const activityDate = normalizeDailyActivityDate(match[1])
  const hours = parseDailyActivityHours(match[3])
  const description = match[2].trim()
  if (!activityDate || hours === null || !description) return null
  return { activity_date: activityDate, hours_worked: hours, description }
}

function isActivityHeader(cells: string[]): boolean {
  const normalized = cells.map(normalizePdfHeader)
  return (
    normalized.some((cell) => /^(data|date)$/.test(cell)) &&
    normalized.some((cell) => /(atividade|descricao|description|tarefa|servico)/.test(cell)) &&
    normalized.some(hasHoursHeader)
  )
}

function findHoursColumn(headers: string[]): number {
  const workedHoursColumn = headers.findIndex(
    (cell) => hasHoursHeader(cell) && /(trabalhad|realizad|apontad|executad)/.test(cell)
  )
  return workedHoursColumn >= 0 ? workedHoursColumn : headers.findIndex(hasHoursHeader)
}

function hasHoursHeader(value: string): boolean {
  return /(^|_)horas?(_|$)/.test(value)
}

function splitPdfCells(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed) return []
  return (trimmed.includes('\t') ? trimmed.split('\t') : trimmed.split(/\s{2,}/)).map((cell) =>
    cell.trim()
  )
}

function normalizePdfHeader(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '_')
}

function positionTextItems(items: unknown[]): string {
  const positionedItems: { text: string; x: number; y: number; width: number }[] = []
  for (const item of items) {
    if (isPositionedTextItem(item) && item.str.trim() !== '') {
      positionedItems.push({
        text: item.str.trim(),
        x: item.transform[4],
        y: item.transform[5],
        width: item.width
      })
    }
  }

  const lines: { y: number; items: typeof positionedItems }[] = []
  for (const item of positionedItems.sort(
    (first, second) => second.y - first.y || first.x - second.x
  )) {
    let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 2)
    if (!line) {
      line = { y: item.y, items: [] }
      lines.push(line)
    }
    line.items.push(item)
  }

  return lines
    .sort((first, second) => second.y - first.y)
    .map((line) => {
      const sorted = line.items.sort((first, second) => first.x - second.x)
      let output = ''
      let previous: (typeof sorted)[number] | null = null
      for (const item of sorted) {
        const gap = previous ? item.x - (previous.x + previous.width) : 0
        output += `${previous ? (gap > 24 ? '\t' : ' ') : ''}${item.text}`
        previous = item
      }
      return output
    })
    .join('\n')
}

function isPositionedTextItem(
  value: unknown
): value is { str: string; transform: number[]; width: number } {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.str === 'string' &&
    typeof candidate.width === 'number' &&
    Array.isArray(candidate.transform) &&
    candidate.transform.length >= 6 &&
    candidate.transform.every((part) => typeof part === 'number')
  )
}

function detectCollaboratorName(text: string): string | null {
  const labeledName = text.match(
    /(?:colaborador(?:a)?|funcion[aá]rio(?:a)?|respons[aá]vel|membro)\s*[:-]\s*([^\r\n\t]+)/i
  )
  if (labeledName?.[1]) return cleanCollaboratorName(labeledName[1])

  const titleName = text.match(/(?:horas|atividades)\s*[-–—:]\s*([^\r\n]+)/i)
  if (titleName?.[1]) return cleanCollaboratorName(titleName[1])

  const nameCounts = new Map<string, number>()
  for (const cell of text.split(/\r\n|\n|\r/).flatMap(splitPdfCells)) {
    const candidate = cell.trim()
    if (!/^[A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ .'-]{2,}$/.test(candidate)) continue
    if (candidate.split(/\s+/).length < 2) continue
    if (/^(EM ANDAMENTO|CONCLUIDO|PENDENTE|CANCELADO|HORAS TRABALHADAS)$/.test(candidate)) {
      continue
    }
    nameCounts.set(candidate, (nameCounts.get(candidate) ?? 0) + 1)
  }

  const repeatedName = [...nameCounts.entries()].sort((first, second) => second[1] - first[1])[0]
  return repeatedName && repeatedName[1] > 1 ? cleanCollaboratorName(repeatedName[0]) : null
}

function cleanCollaboratorName(value: string): string | null {
  const name = value
    .split(/\s{2,}|\t|\|/)[0]
    .trim()
    .replace(/[.,;:]+$/, '')
  return name.length > 1 ? name : null
}

function cellToText(value: string | number | boolean | Date | null): string {
  if (value instanceof Date) {
    const year = value.getFullYear()
    const month = String(value.getMonth() + 1).padStart(2, '0')
    const day = String(value.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  return value === null ? '' : String(value)
}
