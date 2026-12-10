import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  userDataPath: ''
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      holder.handlers.set(channel, handler)
    }
  },
  app: {
    getPath: (): string => holder.userDataPath
  },
  dialog: {
    showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> => ({
      canceled: true,
      filePaths: []
    })
  },
  shell: {
    openPath: async (): Promise<string> => ''
  }
}))

import { registerProjectDocumentHandlers } from './project-documents'

function sql(filename: string): string {
  return readFileSync(join(__dirname, '../db/migrations', filename), 'utf-8')
}

describe('project documents delete IPC', () => {
  let database: Database.Database
  let userDataPath: string
  let documentId: number
  let documentStoragePath: string

  beforeEach(() => {
    holder.handlers.clear()
    userDataPath = mkdtempSync(join(tmpdir(), 'gestor-docs-test-'))
    holder.userDataPath = userDataPath

    database = new Database(':memory:')
    database.pragma('foreign_keys = ON')
    for (const name of [
      '001_init.sql',
      '002_collaborators.sql',
      '003_project_workspace.sql',
      '010_expense_documents.sql'
    ]) {
      database.exec(sql(name))
    }

    database
      .prepare(
        "INSERT INTO projects (id, name, status) VALUES (1, 'Projeto 1', 'Ativo'), (2, 'Projeto 2', 'Ativo')"
      )
      .run()

    documentStoragePath = join('project-documents', 'comprovante.pdf')
    mkdirSync(join(userDataPath, 'project-documents'), { recursive: true })
    writeFileSync(join(userDataPath, documentStoragePath), 'conteudo-pdf')

    const result = database
      .prepare<[number, string]>(
        `INSERT INTO project_documents
           (project_id, original_name, storage_path, mime_type, file_size)
         VALUES (?, 'comprovante.pdf', ?, 'application/pdf', 12)`
      )
      .run(1, documentStoragePath)
    documentId = Number(result.lastInsertRowid)

    registerProjectDocumentHandlers(database)
  })

  afterEach(() => {
    database.close()
    rmSync(userDataPath, { recursive: true, force: true })
  })

  function deleteHandler(): (...args: unknown[]) => unknown {
    const handler = holder.handlers.get('project-documents:delete')
    if (!handler) throw new Error('O handler de exclusão de documentos não foi registrado.')
    return handler
  }

  it('deletes the row and removes the stored file', async () => {
    await deleteHandler()({}, { id: documentId, project_id: 1 })

    expect(
      database
        .prepare<[number], { id: number }>('SELECT id FROM project_documents WHERE id = ?')
        .get(documentId)
    ).toBeUndefined()
    expect(existsSync(join(userDataPath, documentStoragePath))).toBe(false)
  })

  it('rejects deleting a document from another project and keeps row and file', async () => {
    await expect(deleteHandler()({}, { id: documentId, project_id: 2 })).rejects.toThrow(
      'não foi encontrado neste projeto'
    )

    expect(
      database
        .prepare<[number], { id: number }>('SELECT id FROM project_documents WHERE id = ?')
        .get(documentId)
    ).toEqual({ id: documentId })
    expect(existsSync(join(userDataPath, documentStoragePath))).toBe(true)
  })

  it('rejects invalid payloads', async () => {
    await expect(deleteHandler()({}, { id: 'x', project_id: 1 })).rejects.toThrow('inválidos')
    await expect(deleteHandler()({}, null)).rejects.toThrow('inválidos')
  })
})
