import axios from 'axios'

const transientErrorCodes = new Set([
  'ECONNABORTED',
  'ETIMEDOUT',
  'ECONNRESET',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN'
])

export function stripAxiosCredentials(error: unknown): unknown {
  if (axios.isAxiosError(error)) {
    Reflect.deleteProperty(error, 'config')
    Reflect.deleteProperty(error, 'request')
  }
  return error
}

export function isTransientHttpError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false
  const status = error.response?.status
  if (status !== undefined) return status === 429 || status >= 500
  return error.code !== undefined && transientErrorCodes.has(error.code)
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds)
  })
}

export async function withTransientRetry<T>(
  operation: () => Promise<T>,
  delaysMs: number[] = [500, 1500]
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= delaysMs.length; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      lastError = error
      if (attempt >= delaysMs.length || !isTransientHttpError(error)) {
        throw error
      }
      await delay(delaysMs[attempt])
    }
  }
  throw lastError
}
