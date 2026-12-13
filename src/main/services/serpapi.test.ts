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

import { searchProducts } from './serpapi'

const mockedGet = vi.mocked(axios.get)

describe('searchProducts', () => {
  let previousKey: string | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    previousKey = process.env.SERPAPI_KEY
    process.env.SERPAPI_KEY = 'chave-secreta-de-teste'
  })

  afterEach(() => {
    if (previousKey === undefined) delete process.env.SERPAPI_KEY
    else process.env.SERPAPI_KEY = previousKey
  })

  it('maps, filters and sorts shopping results by price', async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      data: {
        shopping_results: [
          {
            title: 'Motor caro',
            source: 'Loja A',
            link: 'https://example.com/caro',
            extracted_price: 150
          },
          { title: 'Sem preço', source: 'Loja B', link: 'https://example.com/sem' },
          {
            title: 'Motor barato',
            source: 'Loja C',
            link: 'https://example.com/barato',
            price: 'R$ 90,00'
          }
        ]
      }
    })

    const products = await searchProducts('motor')

    expect(products.map((product) => product.title)).toEqual(['Motor barato', 'Motor caro'])
    expect(products[0]?.price).toBe(90)
  })

  it('sanitizes the api key out of provider errors', async () => {
    mockedGet.mockResolvedValue({
      status: 200,
      data: { error: 'Invalid API key chave-secreta-de-teste provided' }
    })

    await expect(searchProducts('motor')).rejects.toThrow('chave ocultada')
    await expect(searchProducts('motor')).rejects.not.toThrow('chave-secreta-de-teste')
  })

  it('requires the api key to be configured', async () => {
    delete process.env.SERPAPI_KEY

    await expect(searchProducts('motor')).rejects.toThrow('Configure SERPAPI_KEY')
    expect(mockedGet).not.toHaveBeenCalled()
  })
})
