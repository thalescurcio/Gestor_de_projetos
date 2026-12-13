import axios from 'axios'
import type {
  MercadoLivreShippingQuote,
  MercadoLivreShippingRequest,
  ProductSearchResult,
  ShippingOption
} from '../../shared/quotation'
import { normalizeCep } from '../utils/shipping-validation'
import { asRecord, getNonEmptyString, parseHttpUrl } from '../utils/validation'
import { stripAxiosCredentials, withTransientRetry } from './http-retry'

const apiBaseUrl = 'https://api.mercadolibre.com'

interface MercadoLivreListing {
  title: string
  price: number
  thumbnail: string | null
  permalink: string | null
}

const overallDeadlineMs = 45000

function remainingTimeout(deadlineAt: number): number {
  const remaining = deadlineAt - Date.now()
  if (remaining <= 1000) {
    throw new Error('O tempo limite para consultar o Mercado Livre foi excedido. Tente novamente.')
  }
  return Math.min(20000, remaining)
}

export async function searchMercadoLivreProduct(url: string): Promise<ProductSearchResult> {
  const token = getOptionalAccessToken()
  const deadlineAt = Date.now() + overallDeadlineMs
  const parsedUrl = parseMercadoLivreUrl(url)
  const itemId = await resolveItemId(parsedUrl, token, deadlineAt)
  const listing = await getListing(itemId, token, deadlineAt)
  const permalink = listing.permalink ?? (parsedUrl.productId ? null : parsedUrl.url)
  if (!permalink) {
    throw new Error(
      'O Mercado Livre não retornou o link direto da oferta principal. Abra uma oferta de vendedor e tente novamente.'
    )
  }

  return {
    title: listing.title,
    price: listing.price,
    link: permalink,
    store: 'Mercado Livre',
    thumbnail: listing.thumbnail
  }
}

export async function calculateMercadoLivreShipping(
  input: MercadoLivreShippingRequest
): Promise<MercadoLivreShippingQuote> {
  const token = getAccessToken()
  const deadlineAt = Date.now() + overallDeadlineMs
  const itemId = await resolveItemId(parseMercadoLivreUrl(input.url), token, deadlineAt)
  const listing = await getListing(itemId, token, deadlineAt)
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' }

  let shippingResponse: { data: unknown }
  try {
    shippingResponse = await withTransientRetry(() =>
      axios.get<unknown>(`${apiBaseUrl}/items/${itemId}/shipping_options`, {
        headers,
        params: { zip_code: normalizeCep(input.delivery_cep), quantity: 1 },
        timeout: remainingTimeout(deadlineAt)
      })
    )
  } catch (error) {
    throw toMercadoLivreError(error, 'frete')
  }

  const shippingData = asRecord(shippingResponse.data)
  if (!Array.isArray(shippingData?.options)) {
    throw new Error('O Mercado Livre retornou uma resposta de frete inválida.')
  }

  return {
    product_title: listing.title,
    product_price: listing.price,
    options: shippingData.options
      .map(toShippingOption)
      .filter((option): option is ShippingOption => option !== null)
      .sort((left, right) => left.price - right.price)
  }
}

function getAccessToken(): string {
  const token = getOptionalAccessToken()
  if (!token) {
    throw new Error(
      'Configure MERCADOLIVRE_ACCESS_TOKEN no arquivo .env com um token OAuth válido de uma conta vendedora.'
    )
  }

  return token
}

function getOptionalAccessToken(): string | null {
  return process.env.MERCADOLIVRE_ACCESS_TOKEN?.trim() || null
}

interface ParsedMercadoLivreUrl {
  itemId: string | null
  productId: string | null
  url: string
}

function parseMercadoLivreUrl(value: string): ParsedMercadoLivreUrl {
  const safeUrl = parseHttpUrl(value)
  if (!safeUrl) {
    throw new Error('Informe um link HTTP ou HTTPS válido do Mercado Livre.')
  }
  const url = new URL(safeUrl)
  if (!isMercadoLivreHost(url.hostname)) {
    throw new Error('O link informado não é de um anúncio do Mercado Livre.')
  }

  const productId = url.pathname.match(/\/p\/(MLB\d+)(?:[-/]|$)/i)?.[1]?.toUpperCase() ?? null
  const queryItemId =
    parseItemId(url.searchParams.get('item_id')) ?? parseItemId(url.searchParams.get('wid'))
  const pathItemDigits = url.pathname.match(/MLB-?(\d{6,})(?:[-/]|$)/i)?.[1]
  const itemId = queryItemId ?? (productId ? null : pathItemDigits ? `MLB${pathItemDigits}` : null)

  if (!itemId && !productId) {
    throw new Error(
      'Não foi possível identificar o código do anúncio ou catálogo nesse link do Mercado Livre.'
    )
  }

  return { itemId, productId, url: safeUrl }
}

function parseItemId(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const match = value.match(/^MLB-?(\d{6,})$/i)
  return match ? `MLB${match[1]}` : null
}

async function resolveItemId(
  parsedUrl: ParsedMercadoLivreUrl,
  token: string | null,
  deadlineAt: number
): Promise<string> {
  if (parsedUrl.itemId) return parsedUrl.itemId
  if (!parsedUrl.productId) {
    throw new Error('Não foi possível identificar uma oferta neste link do Mercado Livre.')
  }

  const product = asRecord(
    await getApiData(`${apiBaseUrl}/products/${parsedUrl.productId}`, token, 'produto', deadlineAt)
  )
  const buyBoxWinner = asRecord(product?.buy_box_winner)
  const itemId = parseItemId(
    typeof buyBoxWinner?.item_id === 'string' ? buyBoxWinner.item_id : null
  )

  if (!itemId) {
    throw new Error(
      'O catálogo do Mercado Livre não possui uma oferta principal disponível para consulta.'
    )
  }

  return itemId
}

async function getListing(
  itemId: string,
  token: string | null,
  deadlineAt: number
): Promise<MercadoLivreListing> {
  const item = asRecord(
    await getApiData(`${apiBaseUrl}/items/${itemId}`, token, 'anúncio', deadlineAt)
  )
  const title = getNonEmptyString(item?.title)
  const price = parseFiniteNumber(item?.price)
  if (!item || !title || price === null || price < 0) {
    throw new Error('O Mercado Livre retornou dados inválidos para este anúncio.')
  }
  if (item.status !== 'active') {
    throw new Error('Este anúncio do Mercado Livre não está ativo.')
  }

  return {
    title,
    price,
    thumbnail: parseHttpUrl(item.secure_thumbnail) ?? parseHttpUrl(item.thumbnail) ?? null,
    permalink: getMercadoLivrePermalink(item.permalink)
  }
}

async function getApiData(
  url: string,
  token: string | null,
  resource: ApiResource,
  deadlineAt: number
): Promise<unknown> {
  try {
    const response = await withTransientRetry(() =>
      axios.get<unknown>(url, {
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        timeout: remainingTimeout(deadlineAt)
      })
    )
    return response.data
  } catch (error) {
    throw toMercadoLivreError(error, resource, token !== null)
  }
}

type ApiResource = 'anúncio' | 'frete' | 'produto'

function toMercadoLivreError(error: unknown, resource: ApiResource, hasAccessToken = true): Error {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error
      ? error
      : new Error('Erro inesperado ao consultar o Mercado Livre.')
  }

  const status = error.response?.status
  const message =
    status === 401
      ? hasAccessToken
        ? 'O token do Mercado Livre expirou ou é inválido. Atualize MERCADOLIVRE_ACCESS_TOKEN no arquivo .env.'
        : 'O Mercado Livre exige autenticação para consultar este recurso. Configure MERCADOLIVRE_ACCESS_TOKEN no arquivo .env.'
      : status === 403
        ? hasAccessToken
          ? 'A conta ou aplicação não tem permissão para consultar este recurso.'
          : 'O Mercado Livre bloqueou a consulta sem autenticação. Configure MERCADOLIVRE_ACCESS_TOKEN no arquivo .env.'
        : status === 404
          ? `O ${resource} não foi encontrado ou não está disponível no Mercado Livre.`
          : status === 400 && resource === 'frete'
            ? 'O Mercado Livre rejeitou o CEP de entrega ou os dados do anúncio.'
            : status === 429
              ? 'O limite de consultas do Mercado Livre foi atingido. Aguarde e tente novamente.'
              : status
                ? `Não foi possível consultar o ${resource} no Mercado Livre (HTTP ${status}). Tente novamente mais tarde.`
                : 'Não foi possível conectar ao Mercado Livre. Verifique a conexão e tente novamente.'

  return new Error(message, { cause: stripAxiosCredentials(error) })
}

function getMercadoLivrePermalink(value: unknown): string | null {
  const safeUrl = parseHttpUrl(value)
  if (!safeUrl) return null

  const url = new URL(safeUrl)
  return isMercadoLivreHost(url.hostname) ? safeUrl : null
}

function isMercadoLivreHost(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return (
    host === 'mercadolivre.com.br' ||
    host.endsWith('.mercadolivre.com.br') ||
    host === 'mercadolivre.com' ||
    host.endsWith('.mercadolivre.com') ||
    host === 'mercadolibre.com' ||
    host.endsWith('.mercadolibre.com')
  )
}

function toShippingOption(value: unknown): ShippingOption | null {
  const record = asRecord(value)
  if (!record) return null

  const id = parseFiniteNumber(record.id)
  const price = parseFiniteNumber(record.cost ?? record.list_cost)
  const serviceName = getNonEmptyString(record.name)

  if (
    id === null ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    price === null ||
    price < 0 ||
    !serviceName
  ) {
    return null
  }

  return {
    service_id: id,
    service_name: serviceName,
    carrier: 'Mercado Envios',
    price,
    delivery_days: getDeliveryDays(record)
  }
}

function getDeliveryDays(record: Record<string, unknown>): number | null {
  const estimate = asRecord(record.estimated_delivery_time)
  const candidates = [record.delivery_time, estimate?.shipping, estimate?.handling, estimate?.time]

  for (const candidate of candidates) {
    const days = parseFiniteNumber(candidate)
    if (days !== null && Number.isSafeInteger(days) && days >= 0) return days
  }

  return null
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.trim().length === 0) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
