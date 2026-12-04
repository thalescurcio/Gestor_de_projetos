import { describe, expect, it } from 'vitest'
import { normalizeCep, requireCep, validateShippingRequest } from './shipping-validation'

const validRequest = {
  origin_cep: '01001-000',
  delivery_cep: '20040-010',
  product_price: 125.5,
  package_width_cm: 10,
  package_height_cm: 20,
  package_length_cm: 30,
  package_weight_kg: 1.5
}

describe('normalizeCep', () => {
  it('removes the hyphen from a formatted CEP', () => {
    expect(normalizeCep('12345-678')).toBe('12345678')
  })
})

describe('requireCep', () => {
  it.each(['01001-000', '01001000'])('accepts a valid CEP: %s', (value) => {
    expect(requireCep(value)).toBe(value)
  })

  it.each(['0100-100', '01001-00A', '1234567', null])('rejects an invalid CEP: %s', (value) => {
    expect(() => requireCep(value)).toThrow('Informe um CEP válido com 8 dígitos.')
  })
})

describe('validateShippingRequest', () => {
  it('accepts valid shipping data', () => {
    expect(validateShippingRequest(validRequest)).toEqual(validRequest)
  })

  it('accepts a zero product price when package dimensions are positive', () => {
    expect(validateShippingRequest({ ...validRequest, product_price: 0 }).product_price).toBe(0)
  })

  it.each([
    ['a null request', null],
    ['a null product price', { ...validRequest, product_price: null }],
    ['a negative product price', { ...validRequest, product_price: -1 }],
    ['a null width', { ...validRequest, package_width_cm: null }],
    ['a zero length', { ...validRequest, package_length_cm: 0 }],
    ['a zero weight', { ...validRequest, package_weight_kg: 0 }],
    ['a negative weight', { ...validRequest, package_weight_kg: -1 }],
    ['a null origin CEP', { ...validRequest, origin_cep: null }],
    ['an invalid origin CEP', { ...validRequest, origin_cep: '1234' }]
  ])('rejects %s', (_description, input) => {
    expect(() => validateShippingRequest(input)).toThrow()
  })
})
