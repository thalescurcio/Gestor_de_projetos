import axios from 'axios'
import type { ProductSearchResult } from '../../shared/quotation'

interface SerpApiResponse {
  shopping_results?: unknown
  error?: unknown
}

export async function searchProducts(query: string): Promise<ProductSearchResult[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim()
  if (!apiKey) {
    throw new Error('Configure SERPAPI_KEY no arquivo .env para buscar produtos.')
  }

  try {
    const response = await axios.get<SerpApiResponse>('https://serpapi.com/search.json', {
      params: {
        engine: 'google_shopping',
        q: query,
        gl: 'br',
        hl: 'pt',
        api_key: apiKey
      },
      timeout: 15000
    })

    if (!Array.isArray(response.data.shopping_results)) {
      throw new Error('A SerpApi não retornou resultados de produtos válidos.')
    }

    return response.data.shopping_results
      .map(toProductSearchResult)
      .filter((product): product is ProductSearchResult => product !== null)
      .sort((left, right) => left.price - right.price)
      .slice(0, 30)
  } catch (error) {
    if (error instanceof Error && !axios.isAxiosError(error)) throw error
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    throw new Error(
      status
        ? `A busca na SerpApi falhou (HTTP ${status}). Verifique a chave e tente novamente.`
        : 'Não foi possível conectar à SerpApi. Verifique a conexão e tente novamente.',
      { cause: error }
    )
  }
}

function toProductSearchResult(value: unknown): ProductSearchResult | null {
  const record = asRecord(value)
  if (!record) return null

  const title = getNonEmptyString(record.title)
  const store = getNonEmptyString(record.source)
  const link = getHttpsUrl(record.link)
  const price = typeof record.extracted_price === 'number' ? record.extracted_price : null
  const thumbnail = getHttpsUrl(record.thumbnail)

  if (!title || !store || !link || price === null || !Number.isFinite(price) || price < 0) {
    return null
  }

  return { title, price, link, store, thumbnail }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function getNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function getHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null

  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}
