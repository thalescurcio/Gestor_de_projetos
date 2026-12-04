import type { ShippingRequest } from '../../shared/quotation'
import { asRecord } from './validation'

export function validateShippingRequest(value: unknown): ShippingRequest {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados para cálculo do frete são inválidos.')

  return {
    origin_cep: requireCep(input.origin_cep),
    delivery_cep: requireCep(input.delivery_cep),
    product_price: requireAmount(input.product_price, 'preço do produto'),
    package_width_cm: requirePositiveNumber(input.package_width_cm, 'largura'),
    package_height_cm: requirePositiveNumber(input.package_height_cm, 'altura'),
    package_length_cm: requirePositiveNumber(input.package_length_cm, 'comprimento'),
    package_weight_kg: requirePositiveNumber(input.package_weight_kg, 'peso')
  }
}

export function requireCep(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{5}-?\d{3}$/.test(value.trim())) {
    throw new Error('Informe um CEP válido com 8 dígitos.')
  }
  return value.trim()
}

export function normalizeCep(value: string): string {
  return value.replace(/\D/g, '')
}

function requireAmount(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`O ${label} deve ser um valor igual ou maior que zero.`)
  }
  return value
}

function requirePositiveNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Informe um valor válido para ${label}.`)
  }
  return value
}
