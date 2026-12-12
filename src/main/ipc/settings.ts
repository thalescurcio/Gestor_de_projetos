import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import axios from 'axios'
import { app, ipcMain } from 'electron'
import type { ApiSettingsStatus } from '../../shared/settings'
import { asRecord } from '../utils/validation'

const serpApiKeyEnv = 'SERPAPI_KEY'
const melhorEnvioTokenEnv = 'MELHOR_ENVIO_TOKEN'
const melhorEnvioEnvironmentEnv = 'MELHOR_ENVIO_ENV'
const mercadoLivreTokenEnv = 'MERCADOLIVRE_ACCESS_TOKEN'

export function getEnvFilePath(): string {
  return app.isPackaged ? join(app.getPath('userData'), '.env') : join(app.getAppPath(), '.env')
}

export function registerSettingsHandlers(): void {
  ipcMain.handle('settings:get-api-status', async (): Promise<ApiSettingsStatus> => {
    return buildApiSettingsStatus(true)
  })

  ipcMain.handle(
    'settings:save-api-keys',
    async (_event, value: unknown): Promise<ApiSettingsStatus> => {
      const updates = validateSaveApiKeysInput(value)
      persistEnvUpdates(updates)
      return buildApiSettingsStatus(false)
    }
  )
}

async function buildApiSettingsStatus(checkLive: boolean): Promise<ApiSettingsStatus> {
  const serpApiKey = process.env.SERPAPI_KEY?.trim() ?? ''
  const melhorEnvioToken = process.env.MELHOR_ENVIO_TOKEN?.trim() ?? ''
  const melhorEnvioEnvironment = process.env.MELHOR_ENVIO_ENV?.trim() || 'sandbox'
  const mercadoLivreToken = process.env.MERCADOLIVRE_ACCESS_TOKEN?.trim() ?? ''

  const [serpApiValid, melhorEnvioValid, mercadoLivreValid] = checkLive
    ? await Promise.all([
        serpApiKey ? checkSerpApiKey(serpApiKey) : Promise.resolve(null),
        melhorEnvioToken
          ? checkMelhorEnvioToken(melhorEnvioToken, melhorEnvioEnvironment)
          : Promise.resolve(null),
        mercadoLivreToken ? checkMercadoLivreToken(mercadoLivreToken) : Promise.resolve(null)
      ])
    : [null, null, null]

  return {
    serpApi: { configured: serpApiKey !== '', valid: serpApiValid },
    melhorEnvio: {
      configured: melhorEnvioToken !== '',
      valid: melhorEnvioValid,
      environment: melhorEnvioEnvironment
    },
    mercadoLivre: { configured: mercadoLivreToken !== '', valid: mercadoLivreValid }
  }
}

async function checkSerpApiKey(apiKey: string): Promise<boolean | null> {
  try {
    const response = await axios.get<unknown>('https://serpapi.com/account.json', {
      params: { api_key: apiKey },
      timeout: 10000,
      validateStatus: () => true
    })
    if (response.status === 401 || response.status === 403) return false
    if (response.status < 200 || response.status >= 300) return null
    const data = response.data as Record<string, unknown> | null
    return (
      typeof data === 'object' && data !== null && ('account_id' in data || 'account_email' in data)
    )
  } catch {
    return null
  }
}

async function checkMelhorEnvioToken(token: string, environment: string): Promise<boolean | null> {
  const baseUrl =
    environment === 'production'
      ? 'https://www.melhorenvio.com.br/api/v2'
      : environment === 'sandbox'
        ? 'https://sandbox.melhorenvio.com.br/api/v2'
        : null
  if (!baseUrl) return false

  try {
    const response = await axios.get<unknown>(`${baseUrl}/me`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'GestorDeProjetos/1.0'
      },
      timeout: 10000,
      validateStatus: () => true
    })
    if (response.status >= 200 && response.status < 300) return true
    if (response.status === 401 || response.status === 403) return false
    return null
  } catch {
    return null
  }
}

async function checkMercadoLivreToken(token: string): Promise<boolean | null> {
  try {
    const response = await axios.get<unknown>('https://api.mercadolibre.com/users/me', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${token}`
      },
      timeout: 10000,
      validateStatus: () => true
    })
    if (response.status >= 200 && response.status < 300) return true
    if (response.status === 401 || response.status === 403) return false
    return null
  } catch {
    return null
  }
}

function validateSaveApiKeysInput(value: unknown): Record<string, string> {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados de configuração são inválidos.')

  const updates: Record<string, string> = {}
  const serpApiKey = normalizeOptionalKey(input.serpApiKey, 'chave da SerpApi')
  if (serpApiKey !== null) updates[serpApiKeyEnv] = serpApiKey

  const melhorEnvioToken = normalizeOptionalKey(input.melhorEnvioToken, 'token do Melhor Envio')
  if (melhorEnvioToken !== null) updates[melhorEnvioTokenEnv] = melhorEnvioToken

  const mercadoLivreToken = normalizeOptionalKey(input.mercadoLivreToken, 'token do Mercado Livre')
  if (mercadoLivreToken !== null) updates[mercadoLivreTokenEnv] = mercadoLivreToken

  if (input.melhorEnvioEnvironment !== undefined) {
    if (
      input.melhorEnvioEnvironment !== 'sandbox' &&
      input.melhorEnvioEnvironment !== 'production'
    ) {
      throw new Error('O ambiente do Melhor Envio deve ser "sandbox" ou "production".')
    }
    updates[melhorEnvioEnvironmentEnv] = input.melhorEnvioEnvironment
  }

  return updates
}

function normalizeOptionalKey(value: unknown, label: string): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new Error(`A ${label} é inválida.`)
  const trimmed = value.trim()
  if (trimmed === '') return null
  if (/\s/.test(trimmed) || trimmed.length > 500) {
    throw new Error(`A ${label} não pode conter espaços e deve ter no máximo 500 caracteres.`)
  }
  return trimmed
}

function persistEnvUpdates(updates: Record<string, string>): void {
  const entries = Object.entries(updates)
  if (entries.length === 0) return

  const envPath = getEnvFilePath()
  const existingContent = existsSync(envPath) ? readFileSync(envPath, 'utf-8') : ''
  const lines = existingContent === '' ? [] : existingContent.replace(/\r\n/g, '\n').split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()

  const appliedKeys = new Set<string>()
  const updatedLines = lines.map((line) => {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(line.trim())
    if (!match) return line
    const key = match[1]
    if (!(key in updates) || appliedKeys.has(key)) return line
    appliedKeys.add(key)
    return `${key}=${updates[key]}`
  })

  for (const [key, value] of entries) {
    if (!appliedKeys.has(key)) {
      updatedLines.push(`${key}=${value}`)
    }
  }

  const temporaryPath = `${envPath}.tmp`
  writeFileSync(temporaryPath, `${updatedLines.join('\n')}\n`, 'utf-8')
  renameSync(temporaryPath, envPath)

  for (const [key, value] of entries) {
    process.env[key] = value
  }
}
