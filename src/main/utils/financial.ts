import { roundCurrency } from './validation'

export function calculateTotalPayment(hoursWorked: number, hourlyRateSnapshot: number): number {
  const totalPayment = roundCurrency(hoursWorked * hourlyRateSnapshot)
  if (!Number.isFinite(totalPayment)) {
    throw new Error('O pagamento calculado excede o valor permitido.')
  }
  return totalPayment
}
