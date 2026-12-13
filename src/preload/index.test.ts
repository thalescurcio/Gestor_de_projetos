import { beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  api: null as unknown,
  invoke: vi.fn()
}))

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: (key: string, value: unknown): void => {
      if (key === 'api') holder.api = value
    }
  },
  ipcRenderer: {
    invoke: holder.invoke
  },
  webUtils: {
    getPathForFile: (): string => 'arquivo.pdf'
  }
}))

import type { AppApi } from '../shared/project'

Object.defineProperty(process, 'contextIsolated', {
  value: true,
  configurable: true
})

await import('./index')

const api = holder.api as AppApi

describe('preload api guards', () => {
  beforeEach(() => {
    holder.invoke.mockReset()
  })

  it('rejects malformed project list responses', async () => {
    holder.invoke.mockResolvedValue([{ id: 'nao-e-numero' }])

    await expect(api.projects.list()).rejects.toThrow('inválid')
  })

  it('accepts a well-formed empty global search result', async () => {
    holder.invoke.mockResolvedValue({
      projects: [],
      documents: [],
      expenses: [],
      bureaucraticSteps: [],
      meetings: [],
      activities: [],
      collaborators: [],
      tasks: [],
      events: [],
      quotations: [],
      references: []
    })

    await expect(api.globalSearch('motor')).resolves.toMatchObject({ projects: [] })
  })

  it('rejects malformed api settings status responses', async () => {
    holder.invoke.mockResolvedValue({
      serpApi: { configured: true, valid: true },
      melhorEnvio: { configured: false, valid: null },
      mercadoLivre: { configured: false, valid: null }
    })

    await expect(api.settings.getStatus()).rejects.toThrow('inválida')
  })
})
