import Database from 'better-sqlite3'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const userDataPath = vi.hoisted(() => ({ value: '' }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      ipcHandlers.set(channel, handler)
    }
  },
  app: {
    getPath: (): string => userDataPath.value
  },
  dialog: {
    showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> => ({
      canceled: true,
      filePaths: []
    })
  },
  shell: {
    openPath: async (): Promise<string> => '',
    openExternal: async (): Promise<void> => undefined
  }
}))

import { registerProjectReferenceHandlers } from './references'

const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );

  CREATE TABLE project_references (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN ('document', 'link')),
    title        TEXT NOT NULL,
    url          TEXT,
    storage_path TEXT,
    original_name TEXT,
    mime_type    TEXT,
    file_size    INTEGER,
    created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`

function insertProject(db: Database.Database): number {
  return Number(db.prepare("INSERT INTO projects (name) VALUES ('Projeto')").run().lastInsertRowid)
}

function getHandler(channel: string): (...args: unknown[]) => unknown {
  const handler = ipcHandlers.get(channel)
  if (!handler) throw new Error(`Handler ${channel} não registrado.`)
  return handler
}

describe('project references handlers', () => {
  let db: Database.Database
  let tempDir: string
  let projectId: number

  beforeAll(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'gestor-references-test-'))
    userDataPath.value = tempDir
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
    tempDir = mkdtempSync(join(tmpdir(), 'gestor-references-test-'))
    userDataPath.value = tempDir
  })

  beforeEach(() => {
    ipcHandlers.clear()
    db = new Database(':memory:')
    db.exec(SCHEMA)
    registerProjectReferenceHandlers(db)
    projectId = insertProject(db)
  })

  it('adds and lists a link reference', async () => {
    const created = (await getHandler('references:add-link')(
      {},
      { project_id: projectId, title: 'Pasta do projeto', url: 'https://example.com/pasta' }
    )) as { id: number; kind: string; title: string }

    expect(created.kind).toBe('link')
    expect(created.title).toBe('Pasta do projeto')

    const listed = (await getHandler('references:list')({}, projectId)) as Array<{
      title: string
    }>
    expect(listed).toHaveLength(1)
    expect(listed[0]?.title).toBe('Pasta do projeto')
  })

  it('rejects a link with a non-http URL', () => {
    expect(() =>
      getHandler('references:add-link')(
        {},
        { project_id: projectId, title: 'X', url: 'javascript:alert(1)' }
      )
    ).toThrow()
  })

  it('attaches a document file by copying it into the project storage', async () => {
    const sourcePath = join(tempDir, 'contrato.pdf')
    writeFileSync(sourcePath, '%PDF-conteudo-de-teste')

    const created = (await getHandler('references:attach-document')(
      {},
      {
        project_id: projectId,
        title: 'Contrato social',
        source_path: sourcePath
      }
    )) as { id: number; kind: string; original_name: string; file_size: number }

    expect(created.kind).toBe('document')
    expect(created.original_name).toBe('contrato.pdf')
    expect(created.file_size).toBeGreaterThan(0)

    const row = db
      .prepare<[number], { storage_path: string }>(
        'SELECT storage_path FROM project_references WHERE id = ?'
      )
      .get(created.id)
    expect(row).toBeDefined()
    expect(existsSync(join(tempDir, row!.storage_path))).toBe(true)
  })

  it('rejects attaching with a relative path', async () => {
    await expect(
      getHandler('references:attach-document')(
        {},
        {
          project_id: projectId,
          title: 'Relativo',
          source_path: 'documentos/contrato.pdf'
        }
      ) as Promise<unknown>
    ).rejects.toThrow('caminho')
  })

  it('deletes the record and the stored file', async () => {
    const sourcePath = join(tempDir, 'manual.txt')
    writeFileSync(sourcePath, 'conteudo')

    const created = (await getHandler('references:attach-document')(
      {},
      {
        project_id: projectId,
        title: 'Manual',
        source_path: sourcePath
      }
    )) as { id: number }

    const storedPath = db
      .prepare<[number], { storage_path: string }>(
        'SELECT storage_path FROM project_references WHERE id = ?'
      )
      .get(created.id)!.storage_path
    expect(existsSync(join(tempDir, storedPath))).toBe(true)

    await getHandler('references:delete')({}, { id: created.id, project_id: projectId })

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_references WHERE id = ?').get(created.id)
    ).toEqual({ n: 0 })
    expect(existsSync(join(tempDir, storedPath))).toBe(false)
  })

  it('does not delete a reference from another project', async () => {
    const otherProjectId = insertProject(db)
    const created = (await getHandler('references:add-link')(
      {},
      {
        project_id: projectId,
        title: 'Link do projeto A',
        url: 'https://example.com/a'
      }
    )) as { id: number }

    await expect(
      getHandler('references:delete')(
        {},
        { id: created.id, project_id: otherProjectId }
      ) as Promise<unknown>
    ).rejects.toThrow('não foi encontrada')
  })

  it('updates a link title and url', async () => {
    const created = (await getHandler('references:add-link')(
      {},
      {
        project_id: projectId,
        title: 'Link antigo',
        url: 'https://example.com/antigo'
      }
    )) as { id: number }

    const updated = getHandler('references:update')(
      {},
      {
        id: created.id,
        project_id: projectId,
        title: 'Link novo',
        url: 'https://example.com/novo'
      }
    ) as { title: string; url: string | null }

    expect(updated.title).toBe('Link novo')
    expect(updated.url).toBe('https://example.com/novo')
  })

  it('rejects updates with invalid url, empty title or wrong project', async () => {
    const created = (await getHandler('references:add-link')(
      {},
      {
        project_id: projectId,
        title: 'Link protegido',
        url: 'https://example.com/ok'
      }
    )) as { id: number }

    expect(() =>
      getHandler('references:update')(
        {},
        {
          id: created.id,
          project_id: projectId,
          title: 'Link',
          url: 'não-é-url'
        }
      )
    ).toThrow('URL válida')
    expect(() =>
      getHandler('references:update')(
        {},
        {
          id: created.id,
          project_id: projectId,
          title: '  ',
          url: 'https://example.com/ok'
        }
      )
    ).toThrow('título')
    expect(() =>
      getHandler('references:update')(
        {},
        {
          id: created.id,
          project_id: projectId + 999,
          title: 'Link',
          url: 'https://example.com/ok'
        }
      )
    ).toThrow('não foi encontrado')
  })
})
