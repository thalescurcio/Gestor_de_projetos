import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('axios', () => ({
  default: {
    post: vi.fn(),
    isAxiosError: (error: unknown): boolean =>
      typeof error === 'object' &&
      error !== null &&
      (error as { isAxiosError?: boolean }).isAxiosError === true
  }
}))

import { calculateShippingRates } from './melhor-envio'
import type { ShippingRequest } from '../../shared/quotation'

const mockedPost = vi.mocked(axios.post)

const shippingRequest: ShippingRequest = {
  origin_cep: '01001-000',
  delivery_cep: '20040-020',
  product_price: 100,
  package_width_cm: 10,
  package_height_cm: 10,
  package_length_cm: 10,
  package_weight_kg: 1
}

describe('calculateShippingRates', () => {
  let previousToken: string | undefined
  let previousEnvironment: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    previousToken = process.env.MELHOR_ENVIO_TOKEN
    previousEnvironment = process.env.MELHOR_ENVIO_ENV
    process.env.MELHOR_ENVIO_TOKEN = 'token-secreto'
    delete process.env.MELHOR_ENVIO_ENV
  })

  afterEach(() => {
    if (previousToken === undefined) delete process.env.MELHOR_ENVIO_TOKEN
    else process.env.MELHOR_ENVIO_TOKEN = previousToken
    if (previousEnvironment === undefined) delete process.env.MELHOR_ENVIO_ENV
    else process.env.MELHOR_ENVIO_ENV = previousEnvironment
  })

  it('maps valid options and drops invalid ones', async () => {
    mockedPost.mockResolvedValue({
      data: [
        {
          id: 2,
          name: 'Expresso',
          company: { name: 'Transportadora B' },
          custom_price: 30,
          delivery_time: 3
        },
        { name: 'Sem id', custom_price: 10 },
        {
          id: 1,
          name: 'Econômico',
          company: { name: 'Transportadora A' },
          custom_price: 20,
          delivery_time: 7
        }
      ]
    })

    const options = await calculateShippingRates(shippingRequest)

    expect(options.map((option) => option.service_id)).toEqual([1, 2])
    expect(options[0]?.carrier).toBe('Transportadora A')
  })

  it('requires the token to be configured', async () => {
    delete process.env.MELHOR_ENVIO_TOKEN

    await expect(calculateShippingRates(shippingRequest)).rejects.toThrow(
      'Configure MELHOR_ENVIO_TOKEN'
    )
    expect(mockedPost).not.toHaveBeenCalled()
  })

  it('maps 401 to a token message without leaking request config in the cause', async () => {
    const axiosError = Object.assign(new Error('Request failed'), {
      isAxiosError: true,
      response: { status: 401 },
      config: { headers: { Authorization: 'Bearer token-secreto' } }
    })
    mockedPost.mockRejectedValue(axiosError)

    const thrown = await calculateShippingRates(shippingRequest).catch((error: unknown) => error)
    expect(thrown).toBeInstanceOf(Error)
    expect((thrown as Error).message).toContain('rejeitou o token')
    const cause = (thrown as Error & { cause?: unknown }).cause as Record<string, unknown>
    expect(cause).not.toHaveProperty('config')
  })
})
