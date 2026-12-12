import axios from 'axios'
import type { ShippingOption, ShippingRequest } from '../../shared/quotation'
import { normalizeCep } from '../utils/shipping-validation'
import { asRecord, getNonEmptyString } from '../utils/validation'
import { stripAxiosCredentials, withTransientRetry } from './http-retry'

export async function calculateShippingRates(input: ShippingRequest): Promise<ShippingOption[]> {
  const token = process.env.MELHOR_ENVIO_TOKEN?.trim()
  if (!token) {
    throw new Error('Configure MELHOR_ENVIO_TOKEN no arquivo .env para calcular o frete.')
  }

  const environment = process.env.MELHOR_ENVIO_ENV?.trim() || 'sandbox'
  const baseUrl =
    environment === 'production'
      ? 'https://www.melhorenvio.com.br/api/v2'
      : environment === 'sandbox'
        ? 'https://sandbox.melhorenvio.com.br/api/v2'
        : null

  if (!baseUrl) {
    throw new Error('MELHOR_ENVIO_ENV deve ser "sandbox" ou "production".')
  }

  try {
    const response = await withTransientRetry(() =>
      axios.post<unknown>(
        `${baseUrl}/me/shipment/calculate`,
        {
          from: { postal_code: normalizeCep(input.origin_cep) },
          to: { postal_code: normalizeCep(input.delivery_cep) },
          products: [
            {
              id: 'quotation',
              width: input.package_width_cm,
              height: input.package_height_cm,
              length: input.package_length_cm,
              weight: input.package_weight_kg,
              insurance_value: input.product_price,
              quantity: 1
            }
          ]
        },
        {
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'User-Agent': 'GestorDeProjetos/1.0'
          },
          timeout: 20000
        }
      )
    )

    if (!Array.isArray(response.data)) {
      throw new Error('O Melhor Envio retornou uma resposta de frete inválida.')
    }

    return response.data
      .map(toShippingOption)
      .filter((option): option is ShippingOption => option !== null)
      .sort((left, right) => left.price - right.price)
  } catch (error) {
    if (error instanceof Error && !axios.isAxiosError(error)) throw error
    stripAxiosCredentials(error)
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    throw new Error(
      status === 401
        ? `O Melhor Envio rejeitou o token. Confira se ele pertence ao ambiente "${environment}" e se ainda está válido.`
        : status === 403
          ? 'O token foi reconhecido, mas a conta ou aplicação não tem permissão para calcular fretes.'
          : status === 422
            ? 'O Melhor Envio rejeitou os CEPs ou as dimensões informadas. Confira os dados.'
            : status
              ? `O Melhor Envio não conseguiu calcular o frete (HTTP ${status}). Tente novamente mais tarde.`
              : 'Não foi possível conectar ao Melhor Envio. Verifique a conexão e tente novamente.',
      { cause: error }
    )
  }
}

function toShippingOption(value: unknown): ShippingOption | null {
  const record = asRecord(value)
  if (!record || getNonEmptyString(record.error)) return null

  const company = asRecord(record.company)
  const deliveryRange = asRecord(record.delivery_range)
  const serviceId = parseFiniteNumber(record.id)
  const price = parseFiniteNumber(record.custom_price ?? record.price)
  const deliveryDaysValue = record.delivery_time ?? deliveryRange?.max ?? deliveryRange?.min
  const deliveryDays = parseFiniteNumber(deliveryDaysValue)
  const serviceName = getNonEmptyString(record.name)
  const carrier = getNonEmptyString(company?.name)

  if (
    serviceId === null ||
    !Number.isSafeInteger(serviceId) ||
    serviceId <= 0 ||
    price === null ||
    price < 0 ||
    !serviceName
  ) {
    return null
  }

  return {
    service_id: serviceId,
    service_name: serviceName,
    carrier: carrier ?? 'Transportadora',
    price,
    delivery_days:
      deliveryDays !== null && Number.isSafeInteger(deliveryDays) && deliveryDays >= 0
        ? deliveryDays
        : null
  }
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.trim().length === 0) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
