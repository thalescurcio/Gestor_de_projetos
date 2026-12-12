import { describe, expect, it, vi } from 'vitest'
import { isTransientHttpError, withTransientRetry } from './http-retry'

type FakeAxiosError = Error & {
  isAxiosError?: boolean
  response?: { status: number }
  code?: string
}

function axiosLikeError(status?: number, code?: string): FakeAxiosError {
  const error = new Error('falha de rede') as FakeAxiosError
  error.isAxiosError = true
  if (status !== undefined) error.response = { status }
  if (code !== undefined) error.code = code
  return error
}

describe('isTransientHttpError', () => {
  it('treats 429 and 5xx responses as transient', () => {
    expect(isTransientHttpError(axiosLikeError(429))).toBe(true)
    expect(isTransientHttpError(axiosLikeError(503))).toBe(true)
  })

  it('treats client errors as permanent', () => {
    expect(isTransientHttpError(axiosLikeError(401))).toBe(false)
    expect(isTransientHttpError(axiosLikeError(404))).toBe(false)
    expect(isTransientHttpError(axiosLikeError(422))).toBe(false)
  })

  it('treats network codes as transient and plain errors as permanent', () => {
    expect(isTransientHttpError(axiosLikeError(undefined, 'ECONNRESET'))).toBe(true)
    expect(isTransientHttpError(axiosLikeError(undefined, 'ECONNABORTED'))).toBe(true)
    expect(isTransientHttpError(new Error('outro'))).toBe(false)
    expect(isTransientHttpError('erro')).toBe(false)
  })
})

describe('withTransientRetry', () => {
  it('retries transient failures and eventually succeeds', async () => {
    const operation = vi
      .fn()
      .mockRejectedValueOnce(axiosLikeError(503))
      .mockRejectedValueOnce(axiosLikeError(undefined, 'ECONNRESET'))
      .mockResolvedValue('ok')

    await expect(withTransientRetry(operation, [1, 1])).resolves.toBe('ok')
    expect(operation).toHaveBeenCalledTimes(3)
  })

  it('does not retry permanent failures', async () => {
    const operation = vi.fn().mockRejectedValue(axiosLikeError(401))

    await expect(withTransientRetry(operation, [1, 1])).rejects.toThrow('falha de rede')
    expect(operation).toHaveBeenCalledTimes(1)
  })

  it('throws the last error after exhausting attempts', async () => {
    const operation = vi.fn().mockRejectedValue(axiosLikeError(500))

    await expect(withTransientRetry(operation, [1])).rejects.toThrow('falha de rede')
    expect(operation).toHaveBeenCalledTimes(2)
  })
})
