import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  userDataPath: '',
  dialogFilePaths: [] as string[]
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
    showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> =>
      holder.dialogFilePaths.length === 0
        ? { canceled: true, filePaths: [] }
        : { canceled: false, filePaths: holder.dialogFilePaths }
  },
  shell: {
    openPath: async (): Promise<string> => ''
  }
}))

import { registerProjectDocumentHandlers } from './project-documents'

function sql(filename: string): string {
  return readFileSync(join(__dirname, '../db/migrations', filename), 'utf-8')
}

describe('project documents IPC', () => {
  let database: Database.Database
  let userDataPath: string
  let documentId: number
  let documentStoragePath: string

  beforeEach(() => {
    holder.handlers.clear()
    holder.dialogFilePaths = []
    userDataPath = mkdtempSync(join(tmpdir(), 'gestor-docs-test-'))
    holder.userDataPath = userDataPath

    database = new Database(':memory:')
    database.pragma('foreign_keys = ON')
    for (const name of [
      '001_init.sql',
      '002_collaborators.sql',
      '003_project_workspace.sql',
      '010_expense_documents.sql',
      '020_correction_records.sql'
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

  function uploadHandler(): (...args: unknown[]) => unknown {
    const handler = holder.handlers.get('project-documents:upload')
    if (!handler) throw new Error('O handler de upload não foi registrado.')
    return handler
  }

  function createSourceFile(name: string): string {
    const sourceDirectory = join(userDataPath, 'sources')
    mkdirSync(sourceDirectory, { recursive: true })
    const sourcePath = join(sourceDirectory, name)
    writeFileSync(sourcePath, `conteudo-${name}`)
    return sourcePath
  }

  it('stores every selected file on multi-upload', async () => {
    holder.dialogFilePaths = [createSourceFile('nota.pdf'), createSourceFile('recibo.txt')]

    const uploaded = (await uploadHandler()(
      {},
      {
        project_id: 1,
        collaborator_id: null,
        daily_activity_id: null,
        expense_id: null
      }
    )) as Array<{ original_name: string }>

    expect(uploaded.map((document) => document.original_name)).toEqual(['nota.pdf', 'recibo.txt'])
    expect(
      database
        .prepare(
          'SELECT COUNT(*) AS count FROM project_documents WHERE project_id = 1 AND original_name IN (?, ?)'
        )
        .get('nota.pdf', 'recibo.txt')
    ).toEqual({ count: 2 })
    expect(readdirSync(join(userDataPath, 'project-documents', '1'))).toHaveLength(2)
  })

  it('rolls back stored files when a later selected file is invalid', async () => {
    holder.dialogFilePaths = [createSourceFile('valido.pdf'), createSourceFile('invalido.exe')]

    await expect(
      uploadHandler()(
        {},
        {
          project_id: 1,
          collaborator_id: null,
          daily_activity_id: null,
          expense_id: null
        }
      )
    ).rejects.toThrow('não permitido')

    expect(
      database
        .prepare('SELECT COUNT(*) AS count FROM project_documents WHERE original_name = ?')
        .get('valido.pdf')
    ).toEqual({ count: 0 })
    expect(readdirSync(join(userDataPath, 'project-documents', '1'))).toEqual([])
  })

  it('rejects links to unassigned collaborators and activities from another project', async () => {
    database
      .prepare(
        "INSERT INTO collaborators (id, name, email, role, default_hourly_rate, is_active) VALUES (5, 'Ana Souza', 'ana@exemplo.com', 'Técnica', 50, 1)"
      )
      .run()
    const activityResult = database
      .prepare(
        `INSERT INTO daily_activities (project_id, collaborator_id, activity_date, description)
         VALUES (1, 5, '2026-01-05', 'Atividade da Ana')`
      )
      .run()
    const activityId = Number(activityResult.lastInsertRowid)

    await expect(
      uploadHandler()(
        {},
        {
          project_id: 1,
          collaborator_id: 5,
          daily_activity_id: null,
          expense_id: null
        }
      )
    ).rejects.toThrow('Associe o colaborador ao projeto')

    await expect(
      uploadHandler()(
        {},
        {
          project_id: 2,
          collaborator_id: null,
          daily_activity_id: activityId,
          expense_id: null
        }
      )
    ).rejects.toThrow('não pertence a este projeto')
  })

  it('accepts links to an assigned collaborator and their project activity', async () => {
    database
      .prepare(
        "INSERT INTO collaborators (id, name, email, role, default_hourly_rate, is_active) VALUES (5, 'Ana Souza', 'ana@exemplo.com', 'Técnica', 50, 1)"
      )
      .run()
    database
      .prepare('INSERT INTO project_collaborators (project_id, collaborator_id) VALUES (1, 5)')
      .run()
    const activityResult = database
      .prepare(
        `INSERT INTO daily_activities (project_id, collaborator_id, activity_date, description)
         VALUES (1, 5, '2026-01-05', 'Atividade da Ana')`
      )
      .run()

    holder.dialogFilePaths = [createSourceFile('comprovante-ana.pdf')]
    const uploaded = (await uploadHandler()(
      {},
      {
        project_id: 1,
        collaborator_id: 5,
        daily_activity_id: Number(activityResult.lastInsertRowid),
        expense_id: null
      }
    )) as Array<{ collaborator_id: number | null; daily_activity_id: number | null }>

    expect(uploaded).toHaveLength(1)
    expect(uploaded[0]?.collaborator_id).toBe(5)
    expect(uploaded[0]?.daily_activity_id).toBe(Number(activityResult.lastInsertRowid))
  })

  it('rejects opening a document whose stored file is a symlink escaping storage', async () => {
    const outsidePath = join(userDataPath, 'segredo-fora-do-storage.txt')
    writeFileSync(outsidePath, 'segredo')
    const linkPath = join(userDataPath, 'project-documents', 'link.pdf')
    try {
      symlinkSync(outsidePath, linkPath)
    } catch {
      // Symlink creation may be unavailable on this host; nothing to assert.
      return
    }

    const inserted = database
      .prepare(
        `INSERT INTO project_documents
           (project_id, original_name, storage_path, mime_type, file_size)
         VALUES (1, 'link.pdf', 'project-documents/link.pdf', 'application/pdf', 7)`
      )
      .run()
    const linkedDocumentId = Number(inserted.lastInsertRowid)

    const openHandler = holder.handlers.get('project-documents:open')
    if (!openHandler) throw new Error('O handler de abertura não foi registrado.')
    await expect(openHandler({}, linkedDocumentId)).rejects.toThrow('não é válido')
  })

  it('uploads a print linked to a correction record and lists it by correction', async () => {
    const correctionResult = database
      .prepare(
        `INSERT INTO correction_records
           (project_id, correction_date, correction_time, stage, title, description)
         VALUES (1, '2026-01-12', '15:30', 'em_correcao', 'Botão desalinhado', 'Print do problema')`
      )
      .run()
    const correctionId = Number(correctionResult.lastInsertRowid)

    holder.dialogFilePaths = [createSourceFile('print-tela.png')]
    const uploaded = (await uploadHandler()(
      {},
      {
        project_id: 1,
        collaborator_id: null,
        daily_activity_id: null,
        expense_id: null,
        correction_id: correctionId
      }
    )) as Array<{ original_name: string; correction_id: number | null }>

    expect(uploaded).toHaveLength(1)
    expect(uploaded[0]?.correction_id).toBe(correctionId)

    const listByCorrection = holder.handlers.get('project-documents:list-by-correction')
    if (!listByCorrection) throw new Error('O handler list-by-correction não foi registrado.')
    const listed = listByCorrection({}, { project_id: 1, correction_id: correctionId }) as Array<{
      original_name: string
    }>
    expect(listed.map((document) => document.original_name)).toEqual(['print-tela.png'])

    await expect(
      uploadHandler()(
        {},
        {
          project_id: 2,
          collaborator_id: null,
          daily_activity_id: null,
          expense_id: null,
          correction_id: correctionId
        }
      )
    ).rejects.toThrow('não foi encontrado neste projeto')
  })
})
