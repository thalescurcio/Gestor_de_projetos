import { describe, expect, it } from 'vitest'
import { calculateTotalPayment } from './financial'

describe('calculateTotalPayment', () => {
  it('returns zero when no hours were worked', () => {
    expect(calculateTotalPayment(0, 40)).toBe(0)
  })

  it('calculates and rounds payment for fractional hours', () => {
    expect(calculateTotalPayment(1.5, 33.33)).toBe(50)
  })

  it('rounds payment to cents', () => {
    expect(calculateTotalPayment(1.333, 12.34)).toBe(16.45)
  })

  it('rejects a payment that overflows the numeric range', () => {
    expect(() => calculateTotalPayment(Number.MAX_VALUE, 2)).toThrow(
      'O pagamento calculado excede o valor permitido.'
    )
  })
})
