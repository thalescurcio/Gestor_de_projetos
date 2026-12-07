import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import readXlsxFile from 'read-excel-file/browser'
import { positionTextItems } from './daily-activity-import'
import { createOcrWorker, recognizePdfPages } from './ocr'

GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export const maximumExpenseDocumentSizeBytes = 50 * 1024 * 1024

export const expenseDocumentExtensions = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.odt',
  '.ods',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.txt',
  '.csv',
  '.xml',
  '.zip'
]

export const expenseDocumentAccept = expenseDocumentExtensions.join(',')

const imageExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tif', '.tiff']
const maximumPdfTextPages = 20
const maximumPdfOcrPages = 10

export type ExpenseDocumentKind = 'boleto' | 'nota' | 'recibo' | 'documento'

export interface ExtractedExpenseDocument {
  /** Total amount read from the document, in BRL. */
  amount: number | null
  /** Issue/due date read from the document, as YYYY-MM-DD. */
  date: string | null
  /** Beneficiary/issuer name read from the document. */
  payee: string | null
  kind: ExpenseDocumentKind
}

export interface ExpenseDocumentText {
  text: string
  /** How the text was obtained; null when the format is attach-only. */
  source: string | null
}

export type ExpenseDocumentProgress = (message: string) => void

export function getFileExtension(fileName: string): string {
  const index = fileName.lastIndexOf('.')
  return index >= 0 ? fileName.slice(index).toLowerCase() : ''
}

/** Returns a pt-BR error message when the file cannot be attached, or null when it can. */
export function validateExpenseDocumentFile(file: File): string | null {
  const extension = getFileExtension(file.name)
  if (!expenseDocumentExtensions.includes(extension)) {
    return `Formato não permitido para "${file.name}". Use PDF, imagem, XML (NF-e), planilha, Word ou texto.`
  }
  if (file.size > maximumExpenseDocumentSizeBytes) {
    return `"${file.name}" excede o limite de 50 MB.`
  }
  return null
}

/**
 * Extracts readable text from an expense document (boleto, nota fiscal, recibo).
 * PDF text layer is preferred; scanned PDFs and images fall back to OCR.
 * Word/legacy formats are attach-only and return empty text.
 */
export async function extractExpenseDocumentText(
  file: File,
  onProgress: ExpenseDocumentProgress
): Promise<ExpenseDocumentText> {
  const extension = getFileExtension(file.name)

  if (extension === '.pdf') return extractPdfText(file, onProgress)

  if (imageExtensions.includes(extension)) {
    onProgress(`Aplicando OCR na imagem "${file.name}"...`)
    const worker = await createOcrWorker(onProgress)
    try {
      const result = await worker.recognize(file)
      return { text: result.data.text, source: 'Imagem (OCR)' }
    } finally {
      await worker.terminate()
    }
  }

  if (extension === '.txt' || extension === '.csv') {
    return { text: await file.text(), source: 'Texto' }
  }

  if (extension === '.xml') {
    const text = await file.text()
    return { text, source: /<nfe/i.test(text) ? 'XML (NF-e)' : 'XML' }
  }

  if (extension === '.xlsx') {
    const sheets = await readXlsxFile(file, { dateFormat: 'YYYY-MM-DD' })
    const text = sheets
      .flatMap((sheet) => sheet.data)
      .map((row) => row.map((cell) => (cell === null ? '' : String(cell))).join('\t'))
      .join('\n')
    return { text, source: 'Planilha (.xlsx)' }
  }

  return { text: '', source: null }
}

async function extractPdfText(
  file: File,
  onProgress: ExpenseDocumentProgress
): Promise<ExpenseDocumentText> {
  const loadingTask = getDocument({ data: await file.arrayBuffer() })
  const document = await loadingTask.promise

  try {
    const textPages: string[] = []
    const lastPage = Math.min(document.numPages, maximumPdfTextPages)
    for (let pageNumber = 1; pageNumber <= lastPage; pageNumber += 1) {
      onProgress(`Lendo texto do PDF: página ${pageNumber} de ${document.numPages}.`)
      const page = await document.getPage(pageNumber)
      const content = await page.getTextContent()
      textPages.push(positionTextItems(content.items))
    }

    const extractedText = textPages.join('\n')
    if (countLetters(extractedText) >= 40) {
      return { text: extractedText, source: 'PDF (texto)' }
    }

    const ocrPages = await recognizePdfPages(document, onProgress, maximumPdfOcrPages)
    const ocrText = ocrPages.join('\n')
    return {
      text: ocrText.trim() !== '' ? ocrText : extractedText,
      source: 'PDF (OCR)'
    }
  } finally {
    await loadingTask.destroy()
  }
}

function countLetters(text: string): number {
  return text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '').length
}

/**
 * Parses the expense fields (amount, date, payee) from text extracted from a
 * boleto bancário, DANFE/NF-e XML, recibo or similar document.
 */
export function parseExpenseDocumentText(text: string): ExtractedExpenseDocument {
  return {
    amount: extractAmount(text),
    date: extractDate(text),
    payee: extractPayee(text),
    kind: detectDocumentKind(text)
  }
}

function detectDocumentKind(text: string): ExpenseDocumentKind {
  if (/<nfe|nota fiscal|danfe|nf-e/i.test(text)) return 'nota'
  if (/recibo/i.test(text)) return 'recibo'
  if (extractBarcode(text) !== null || /boleto|valor do documento|valor cobrado/i.test(text)) {
    return 'boleto'
  }
  return 'documento'
}

function extractBarcode(text: string): string | null {
  const digits = text.replace(/[^0-9]/g, '')
  // Linha digitável de boleto: 47 dígitos (com pontos/espaços removidos).
  const match = text.match(/\d{4,5}(?:\.\d{4,5}){3,4}\s*-?\s*\d{0,2}/)
  if (match && match[0].replace(/\D/g, '').length >= 44) return digits
  return /^\d{47}$/.test(digits.trim()) ? digits.trim() : null
}

const amountLabels = [
  'valor total da nota',
  'total da nota fiscal',
  'total da nota',
  'valor da nota',
  'valor total a pagar',
  'total a pagar',
  'valor a pagar',
  'valor do documento',
  'valor cobrado',
  'total a receber',
  'valor total',
  'total geral',
  'total'
]

const moneyTokenPattern = '(\\d[\\d.,]*)'
const currencyPrefixPattern = '(?:R\\$|RS|R\\s*S)?\\s*'

function extractAmount(text: string): number | null {
  const xmlMatch = text.match(/<vNF>\s*(\d+(?:\.\d{1,2})?)\s*<\/vNF>/i)
  if (xmlMatch?.[1]) {
    const value = parseMoneyToken(xmlMatch[1], 'dot')
    if (value !== null) return value
  }

  for (const label of amountLabels) {
    // The lookbehind avoids matching "total" inside words like "Subtotal".
    // The lazy gap allows the value to sit on the next line (common in boletos/DANFE).
    const pattern = new RegExp(
      `(?<![A-Za-zÀ-ÖØ-öø-ÿ])${escapeRegExp(label)}[^\\d]{0,24}?${currencyPrefixPattern}${moneyTokenPattern}`,
      'iu'
    )
    const match = text.match(pattern)
    if (match?.[1]) {
      const value = parseMoneyToken(match[1])
      if (value !== null) return value
    }
  }

  // Fallback: largest "R$ ..." amount, ignoring lines that describe partial values.
  let largest: number | null = null
  for (const line of text.split(/\r\n|\n|\r/)) {
    if (
      /(subtotal|desconto|juros|multa|acrescimo|acréscimo|valor unit|preco unit|preço unit)/i.test(
        line
      )
    ) {
      continue
    }
    for (const match of line.matchAll(/R\$\s*([\d][\d.,]*)/gi)) {
      const token = match[1]
      if (!token) continue
      const value = parseMoneyToken(token)
      if (value !== null && (largest === null || value > largest)) largest = value
    }
  }
  return largest
}

/** Parses a pt-BR money token ("1.234,56", "1234.56" or "1234"). */
export function parseMoneyToken(token: string, format: 'auto' | 'dot' = 'auto'): number | null {
  const cleaned = token.trim()
  if (!/^\d[\d.,]*$/.test(cleaned)) return null

  let normalized: string
  if (format === 'dot') {
    normalized = cleaned
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, '')
  } else {
    normalized = cleaned
  }

  const value = Number(normalized)
  if (!Number.isFinite(value) || value <= 0 || value > 100_000_000) return null
  return Math.round((value + Number.EPSILON) * 100) / 100
}

const monthNames: Record<string, number> = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12
}

function extractDate(text: string): string | null {
  const xmlMatch = text.match(/<d(?:h)?Emi>\s*(\d{4}-\d{2}-\d{2})/i)
  if (xmlMatch?.[1]) {
    const date = normalizeDateToken(xmlMatch[1])
    if (date) return date
  }

  const labelPatterns = [
    /(?:data de vencimento|vencimento)\s*[:=-]?\s*([^\n\r]{0,40})/i,
    /(?:data de emiss[aã]o|emiss[aã]o|data da nota|data do documento)\s*[:=-]?\s*([^\n\r]{0,40})/i,
    /\bdata\s*[:=-]\s*([^\n\r]{0,40})/i
  ]
  for (const pattern of labelPatterns) {
    const match = text.match(pattern)
    const segment = match?.[1]
    if (segment) {
      const date = findDateInSegment(segment)
      if (date) return date
    }
  }

  return findDateInSegment(text)
}

function findDateInSegment(segment: string): string | null {
  const numeric = segment.match(/\b(\d{4}-\d{2}-\d{2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})\b/)
  if (numeric?.[1]) {
    const date = normalizeDateToken(numeric[1])
    if (date) return date
  }

  const written = segment.match(
    /\b(\d{1,2})\s+(?:de\s+)?([A-Za-zÀ-ÖØ-öø-ÿ]+)(?:\s+de\s+|\s+)(\d{4})\b/i
  )
  if (written?.[1] && written[2] && written[3]) {
    const month = monthNames[normalizeForMatch(written[2])]
    if (month) {
      const date = toIsoDate(Number(written[3]), month, Number(written[1]))
      if (date) return date
    }
  }
  return null
}

/** Normalizes dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy and yyyy-mm-dd tokens to YYYY-MM-DD. */
export function normalizeDateToken(token: string): string | null {
  const isoMatch = token.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (isoMatch?.[1] && isoMatch[2] && isoMatch[3]) {
    return toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]))
  }

  const brMatch = token.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (!brMatch?.[1] || !brMatch[2] || !brMatch[3]) return null

  let year = Number(brMatch[3])
  if (year < 100) year += 2000
  return toIsoDate(year, Number(brMatch[2]), Number(brMatch[1]))
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  const monthText = String(month).padStart(2, '0')
  const dayText = String(day).padStart(2, '0')
  return `${year}-${monthText}-${dayText}`
}

const payeeLabelPatterns = [
  'benefici[aá]rio(?: final)?',
  'cedente',
  'emitente',
  'fornecedor',
  'prestador(?: de servi[cç]o)?',
  'raz[aã]o social'
]

function extractPayee(text: string): string | null {
  const xmlMatch = text.match(/<xNome>\s*([^<]{3,120}?)\s*<\/xNome>/i)
  if (xmlMatch?.[1]) {
    const payee = cleanPayee(xmlMatch[1])
    if (payee) return payee
  }

  for (const labelPattern of payeeLabelPatterns) {
    const pattern = new RegExp(`${labelPattern}\\s*[:=-]?\\s*([^\\n\\r\\t]{2,120})`, 'i')
    const match = text.match(pattern)
    if (match?.[1]) {
      const payee = cleanPayee(match[1])
      if (payee) return payee
    }
  }
  return null
}

function cleanPayee(value: string): string | null {
  let cleaned = value.split(/\s{2,}|\t|\|/)[0] ?? ''
  cleaned = cleaned
    .split(/\b(?:cnpj|cpf)\b/i)[0]
    .replace(/[.,;:]+$/, '')
    .trim()
  if (cleaned.length < 3 || cleaned.length > 100) return null
  if (!/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(cleaned)) return null
  return cleaned
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
