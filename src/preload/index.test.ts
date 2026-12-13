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

  it('keeps legacy references without a category and defaults them to development', async () => {
    holder.invoke.mockResolvedValue([
      {
        id: 1,
        project_id: 1,
        kind: 'document',
        title: 'Petição antiga',
        description: '',
        url: null,
        original_name: 'peticao.pdf',
        mime_type: 'application/pdf',
        file_size: 42,
        created_at: '2026-01-10 09:00:00'
      },
      {
        id: 2,
        project_id: 1,
        kind: 'link',
        category: 'categoria-desconhecida',
        title: 'Link antigo',
        description: '',
        url: 'https://example.com/antigo',
        original_name: null,
        mime_type: null,
        file_size: null,
        created_at: '2026-01-10 09:00:00'
      }
    ])

    const references = await api.projectWorkspace.references.list(1)

    expect(references).toHaveLength(2)
    expect(references.map((reference) => reference.category)).toEqual([
      'desenvolvimento',
      'desenvolvimento'
    ])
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
