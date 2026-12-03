import axios from 'axios'
import type { ProductSearchResult } from '../../shared/quotation'

export async function searchProducts(query: string): Promise<ProductSearchResult[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim()
  if (!apiKey) {
    throw new Error('Configure SERPAPI_KEY no arquivo .env para buscar produtos.')
  }

  try {
    const response = await axios.get<unknown>('https://serpapi.com/search.json', {
      params: {
        engine: 'google_shopping',
        q: query,
        gl: 'br',
        hl: 'pt',
        api_key: apiKey
      },
      timeout: 15000,
      validateStatus: () => true
    })

    const data = asRecord(response.data)
    const apiError = getNonEmptyString(data?.error)
    if (apiError) {
      throw new Error(`A SerpApi recusou a busca: ${sanitizeError(apiError, apiKey)}`)
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `A SerpApi respondeu com HTTP ${response.status}. Verifique a chave, o plano e tente novamente.`
      )
    }

    if (!Array.isArray(data?.shopping_results)) {
      throw new Error(
        'A SerpApi respondeu, mas não enviou resultados do Google Shopping. Confira o acesso à API e tente novamente.'
      )
    }

    const rawResults = data.shopping_results
    if (rawResults.length === 0) return []

    const products = rawResults
      .map(toProductSearchResult)
      .filter((product): product is ProductSearchResult => product !== null)
      .sort((left, right) => left.price - right.price)
      .slice(0, 30)

    if (products.length === 0) {
      throw new Error(
        'A SerpApi encontrou ofertas, mas os dados vieram sem preço ou link reconhecível. Tente outro termo ou verifique o formato da resposta.'
      )
    }

    return products
  } catch (error) {
    if (error instanceof Error && !axios.isAxiosError(error)) throw error
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    const responseData = axios.isAxiosError(error) ? asRecord(error.response?.data) : null
    const apiError = getNonEmptyString(responseData?.error)

    if (apiError) {
      throw new Error(`A SerpApi recusou a busca: ${sanitizeError(apiError, apiKey)}`, {
        cause: error
      })
    }

    throw new Error(
      status
        ? `Não foi possível processar a resposta da SerpApi (HTTP ${status}). Verifique a chave e o acesso ao Google Shopping.`
        : 'Não foi possível conectar à SerpApi. Verifique a conexão e tente novamente.',
      { cause: error }
    )
  }
}

function toProductSearchResult(value: unknown): ProductSearchResult | null {
  const record = asRecord(value)
  if (!record) return null

  const title = getNonEmptyString(record.title) ?? getNonEmptyString(record.name)
  const store =
    getNonEmptyString(record.source) ??
    getNonEmptyString(record.seller) ??
    getNonEmptyString(record.merchant) ??
    'Loja não informada'
  const link = getHttpUrl(record.link) ?? getHttpUrl(record.product_link)
  const price = parsePrice(record.extracted_price) ?? parsePrice(record.price)
  const thumbnail = getHttpUrl(record.thumbnail)

  if (!title || !link || price === null) {
    return null
  }

  return { title, price, link, store, thumbnail }
}

function parsePrice(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null
  }
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (trimmed.includes('-')) return null
  const normalized = trimmed.replace(/[^\d.,]/g, '')
  if (!/\d/.test(normalized)) return null

  const lastComma = normalized.lastIndexOf(',')
  const lastDot = normalized.lastIndexOf('.')
  let numeric = normalized

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.'
    const groupingSeparator = decimalSeparator === ',' ? '.' : ','
    numeric = normalized.split(groupingSeparator).join('')
    if (decimalSeparator === ',') numeric = numeric.replace(',', '.')
  } else if (lastComma >= 0 || lastDot >= 0) {
    const separatorIndex = lastComma >= 0 ? lastComma : lastDot
    const decimalDigits = normalized.length - separatorIndex - 1
    if (decimalDigits === 1 || decimalDigits === 2) {
      numeric = normalized.slice(0, separatorIndex).replace(/[.,]/g, '')
      numeric += `.${normalized.slice(separatorIndex + 1)}`
    } else {
      numeric = normalized.replace(/[.,]/g, '')
    }
  }

  const price = Number(numeric)
  return Number.isFinite(price) && price >= 0 ? price : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function getNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function sanitizeError(message: string, apiKey: string): string {
  return message
    .replaceAll(apiKey, '[chave ocultada]')
    .replace(/api_key=[^&\s]+/gi, 'api_key=[ocultada]')
    .slice(0, 300)
}

function getHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null

  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}
