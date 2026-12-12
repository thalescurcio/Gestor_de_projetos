import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import axios from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  tempDir: ''
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      holder.handlers.set(channel, handler)
    }
  },
  app: {
    isPackaged: false,
    getAppPath: (): string => holder.tempDir,
    getPath: (): string => holder.tempDir
  }
}))

vi.mock('axios', () => ({
  default: {
    get: vi.fn()
  }
}))

import { registerSettingsHandlers } from './settings'

const mockedGet = vi.mocked(axios.get)
const envKeys = [
  'SERPAPI_KEY',
  'MELHOR_ENVIO_TOKEN',
  'MELHOR_ENVIO_ENV',
  'MERCADOLIVRE_ACCESS_TOKEN'
] as const

describe('settings IPC', () => {
  let tempDir: string
  let savedEnv: Partial<Record<(typeof envKeys)[number], string | undefined>>

  beforeEach(() => {
    holder.handlers.clear()
    tempDir = mkdtempSync(join(tmpdir(), 'gestor-settings-test-'))
    holder.tempDir = tempDir
    savedEnv = {}
    for (const key of envKeys) {
      savedEnv[key] = process.env[key]
      delete process.env[key]
    }

    mockedGet.mockImplementation(async (url: unknown) => {
      const target = String(url)
      if (target.includes('serpapi.com')) {
        return { status: 200, data: { account_id: 'acc-1' } }
      }
      if (target.includes('mercadolibre.com')) {
        return { status: 401, data: {} }
      }
      return { status: 200, data: {} }
    })

    registerSettingsHandlers()
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
    for (const key of envKeys) {
      const previous = savedEnv[key]
      if (previous === undefined) delete process.env[key]
      else process.env[key] = previous
    }
  })

  function getStatusHandler(): (...args: unknown[]) => unknown {
    const handler = holder.handlers.get('settings:get-api-status')
    if (!handler) throw new Error('O handler de status não foi registrado.')
    return handler
  }

  function saveKeysHandler(): (...args: unknown[]) => unknown {
    const handler = holder.handlers.get('settings:save-api-keys')
    if (!handler) throw new Error('O handler de salvar chaves não foi registrado.')
    return handler
  }

  it('reports configured services and live validity', async () => {
    process.env.SERPAPI_KEY = 'serp-ok'
    process.env.MELHOR_ENVIO_TOKEN = 'me-ok'
    process.env.MELHOR_ENVIO_ENV = 'production'
    process.env.MERCADOLIVRE_ACCESS_TOKEN = 'ml-invalido'

    const status = (await getStatusHandler()({})) as {
      serpApi: { configured: boolean; valid: boolean | null }
      melhorEnvio: { configured: boolean; valid: boolean | null; environment: string }
      mercadoLivre: { configured: boolean; valid: boolean | null }
    }

    expect(status.serpApi).toEqual({ configured: true, valid: true })
    expect(status.melhorEnvio).toEqual({
      configured: true,
      valid: true,
      environment: 'production'
    })
    expect(status.mercadoLivre).toEqual({ configured: true, valid: false })
  })

  it('reports unconfigured services without calling the APIs', async () => {
    const status = (await getStatusHandler()({})) as {
      serpApi: { configured: boolean; valid: boolean | null }
    }

    expect(status.serpApi).toEqual({ configured: false, valid: null })
    expect(mockedGet).not.toHaveBeenCalled()
  })

  it('persists new keys preserving unrelated env lines and keeps empty fields', () => {
    writeFileSync(join(tempDir, '.env'), 'FOO=manter\nSERPAPI_KEY=antiga\n', 'utf-8')
    process.env.SERPAPI_KEY = 'antiga'

    saveKeysHandler()(
      {},
      {
        serpApiKey: '   ',
        melhorEnvioToken: '  novo-token  ',
        melhorEnvioEnvironment: 'production'
      }
    )

    const content = readFileSync(join(tempDir, '.env'), 'utf-8')
    expect(content).toContain('FOO=manter')
    expect(content).toContain('SERPAPI_KEY=antiga')
    expect(content).toContain('MELHOR_ENVIO_TOKEN=novo-token')
    expect(content).toContain('MELHOR_ENVIO_ENV=production')
    expect(process.env.MELHOR_ENVIO_TOKEN).toBe('novo-token')
    expect(process.env.SERPAPI_KEY).toBe('antiga')
    expect(existsSync(join(tempDir, '.env.tmp'))).toBe(false)
  })

  it('rejects invalid environment and keys containing spaces', async () => {
    await expect(
      saveKeysHandler()({}, { melhorEnvioEnvironment: 'staging' }) as Promise<unknown>
    ).rejects.toThrow('ambiente')
    await expect(
      saveKeysHandler()({}, { serpApiKey: 'chave com espaco' }) as Promise<unknown>
    ).rejects.toThrow('espaços')
  })
})
