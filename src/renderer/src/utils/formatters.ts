const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short'
})
const hoursFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })

export function formatCurrencyBRL(value: number): string {
  return currencyFormatter.format(value)
}

export function formatHoursWorked(value: number): string {
  return hoursFormatter.format(value)
}

export function formatIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function getTodayIsoDate(): string {
  return formatIsoDate(new Date())
}

export function parseTimeToMinutes(value: string | null | undefined): number | null {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return null
  const [hours, minutes] = value.split(':').map(Number)
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

export function getTimeRangeDurationHours(startTime: string, endTime: string): number | null {
  const start = parseTimeToMinutes(startTime)
  const end = parseTimeToMinutes(endTime)
  if (start === null || end === null || end <= start) return null
  return roundCurrency((end - start) / 60)
}

export function formatDateBR(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function formatTimestampBR(value: string): string {
  const isoCandidate = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(' ', 'T')}Z`
    : value
  const parsed = new Date(isoCandidate)
  return Number.isNaN(parsed.getTime()) ? value : dateTimeFormatter.format(parsed)
}

export function formatCep(value: string): string {
  const digits = value.replace(/\D/g, '')
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : value
}

export function formatFileSize(fileSize: number): string {
  if (fileSize < 1024) return `${fileSize} bytes`
  if (fileSize < 1024 * 1024) return `${(fileSize / 1024).toFixed(1)} KB`
  return `${(fileSize / (1024 * 1024)).toFixed(1)} MB`
}

export function formatProjectStatus(status: string): string {
  switch (status) {
    case 'active':
    case 'Ativo':
      return 'Ativo'
    case 'paused':
    case 'Pausado':
      return 'Pausado'
    case 'completed':
    case 'Concluído':
      return 'Concluído'
    default:
      return status
  }
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function getErrorMessage(cause: unknown, fallback: string): string {
  if (!(cause instanceof Error)) return fallback
  const ipcError = cause.message.match(/^Error invoking remote method '[^']+': Error: ([\s\S]*)$/)
  return ipcError?.[1] ?? cause.message
}
