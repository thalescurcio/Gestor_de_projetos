import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('axios', () => ({
  default: {
    get: vi.fn(),
    isAxiosError: (error: unknown): boolean =>
      typeof error === 'object' &&
      error !== null &&
      (error as { isAxiosError?: boolean }).isAxiosError === true
  }
}))

import { calculateMercadoLivreShipping, searchMercadoLivreProduct } from './mercadolivre'

const mockedGet = vi.mocked(axios.get)

function itemData(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Motor 24V',
    price: 100,
    status: 'active',
    permalink: 'https://www.mercadolivre.com.br/item?wid=MLB123456789',
    secure_thumbnail: 'https://img.example.com/motor.png',
    ...overrides
  }
}

describe('mercadolivre service', () => {
  let previousToken: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    previousToken = process.env.MERCADOLIVRE_ACCESS_TOKEN
    delete process.env.MERCADOLIVRE_ACCESS_TOKEN
  })

  afterEach(() => {
    if (previousToken === undefined) delete process.env.MERCADOLIVRE_ACCESS_TOKEN
    else process.env.MERCADOLIVRE_ACCESS_TOKEN = previousToken
  })

  it('searches a product from a direct item URL without token', async () => {
    mockedGet.mockResolvedValue({ data: itemData() })

    const product = await searchMercadoLivreProduct(
      'https://www.mercadolivre.com.br/MLB-123456789-motor-24v'
    )

    expect(product).toMatchObject({
      title: 'Motor 24V',
      price: 100,
      store: 'Mercado Livre'
    })
  })

  it('resolves a catalog URL through the buy box winner', async () => {
    mockedGet.mockImplementation(async (url: unknown) => {
      const target = String(url)
      if (target.includes('/products/')) {
        return { data: { buy_box_winner: { item_id: 'MLB-111222333' } } }
      }
      return { data: itemData({ title: 'Oferta do catálogo' }) }
    })

    const product = await searchMercadoLivreProduct(
      'https://www.mercadolivre.com.br/p/MLB987654321'
    )

    expect(product.title).toBe('Oferta do catálogo')
  })

  it('rejects paused listings', async () => {
    mockedGet.mockResolvedValue({ data: itemData({ status: 'paused' }) })

    await expect(
      searchMercadoLivreProduct('https://www.mercadolivre.com.br/item?wid=MLB123456789')
    ).rejects.toThrow('não está ativo')
  })

  it('requires a token for shipping quotes and returns sorted options with one', async () => {
    await expect(
      calculateMercadoLivreShipping({
        url: 'https://www.mercadolivre.com.br/item?wid=MLB123456789',
        delivery_cep: '20040-020'
      })
    ).rejects.toThrow('Configure MERCADOLIVRE_ACCESS_TOKEN')

    process.env.MERCADOLIVRE_ACCESS_TOKEN = 'ml-token'
    mockedGet.mockImplementation(async (url: unknown) => {
      const target = String(url)
      if (target.includes('/shipping_options')) {
        return {
          data: {
            options: [
              { id: 2, name: 'Expresso', cost: 30, estimated_delivery_time: { shipping: 2 } },
              { id: 1, name: 'Econômico', cost: 20 }
            ]
          }
        }
      }
      return { data: itemData() }
    })

    const quote = await calculateMercadoLivreShipping({
      url: 'https://www.mercadolivre.com.br/item?wid=MLB123456789',
      delivery_cep: '20040-020'
    })

    expect(quote.product_title).toBe('Motor 24V')
    expect(quote.options.map((option) => option.service_id)).toEqual([1, 2])
    expect(quote.options[0]?.carrier).toBe('Mercado Envios')
  })
})
