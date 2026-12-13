import { app, dialog, ipcMain, shell } from 'electron'
import type Database from 'better-sqlite3'
import { copyFile, mkdir, realpath, stat, unlink } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  AttachProjectDocumentInput,
  ProjectDocument,
  UploadProjectDocumentInput
} from '../../shared/project-workspace'
import { assertCollaboratorAssigned, assertProjectExists } from '../db/assertions'
import { asRecord, getErrorMessage, isPositiveId } from '../utils/validation'

interface ProjectDocumentRow extends ProjectDocument {
  storage_path: string
}

interface ProjectDocumentListRow extends ProjectDocument {
  collaborator_name: string | null
}

const allowedExtensions = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.odt',
  '.ods',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.tif',
  '.tiff',
  '.txt',
  '.csv',
  '.xml',
  '.zip'
]

const maximumFileSizeBytes = 50 * 1024 * 1024

export function registerProjectDocumentHandlers(database: Database.Database): void {
  ipcMain.handle('project-documents:list', (_event, projectId: unknown): ProjectDocument[] => {
    if (!isPositiveId(projectId)) {
      throw new Error('O identificador do projeto é inválido.')
    }

    assertProjectExists(database, projectId)
    return database
      .prepare<[number], ProjectDocumentListRow>(
        `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
                d.daily_activity_id, d.expense_id, d.correction_id, d.original_name,
                d.mime_type, d.file_size, d.uploaded_at
         FROM project_documents d
         LEFT JOIN collaborators c ON c.id = d.collaborator_id
         WHERE d.project_id = ?
         ORDER BY d.uploaded_at DESC, d.id DESC
         LIMIT 2000`
      )
      .all(projectId)
  })

  ipcMain.handle(
    'project-documents:list-by-expense',
    (_event, value: unknown): ProjectDocument[] => {
      const input = asRecord(value)
      if (!input || !isPositiveId(input.project_id) || !isPositiveId(input.expense_id)) {
        throw new Error('Os identificadores são inválidos.')
      }

      assertProjectExists(database, input.project_id as number)
      return database
        .prepare<[number, number], ProjectDocumentListRow>(
          `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
                  d.daily_activity_id, d.expense_id, d.correction_id, d.original_name,
                  d.mime_type, d.file_size, d.uploaded_at
           FROM project_documents d
           LEFT JOIN collaborators c ON c.id = d.collaborator_id
           WHERE d.expense_id = ? AND d.project_id = ?
           ORDER BY d.uploaded_at ASC, d.id ASC
           LIMIT 2000`
        )
        .all(input.expense_id as number, input.project_id as number)
    }
  )

  ipcMain.handle(
    'project-documents:list-by-correction',
    (_event, value: unknown): ProjectDocument[] => {
      const input = asRecord(value)
      if (!input || !isPositiveId(input.project_id) || !isPositiveId(input.correction_id)) {
        throw new Error('Os identificadores são inválidos.')
      }

      assertProjectExists(database, input.project_id as number)
      return database
        .prepare<[number, number], ProjectDocumentListRow>(
          `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
                  d.daily_activity_id, d.expense_id, d.correction_id, d.original_name,
                  d.mime_type, d.file_size, d.uploaded_at
           FROM project_documents d
           LEFT JOIN collaborators c ON c.id = d.collaborator_id
           WHERE d.correction_id = ? AND d.project_id = ?
           ORDER BY d.uploaded_at ASC, d.id ASC
           LIMIT 2000`
        )
        .all(input.correction_id as number, input.project_id as number)
    }
  )

  ipcMain.handle(
    'project-documents:upload',
    async (_event, value: unknown): Promise<ProjectDocument[]> => {
      if (!isUploadProjectDocumentInput(value)) {
        throw new Error('Os dados do documento são inválidos.')
      }

      assertProjectExists(database, value.project_id)
      assertCollaboratorAssigned(database, value.project_id, value.collaborator_id)

      if (value.daily_activity_id !== null) {
        assertDailyActivityBelongsToProject(database, value.project_id, value.daily_activity_id)
      }

      if (value.expense_id !== null) {
        assertExpenseBelongsToProject(database, value.project_id, value.expense_id)
      }

      if ((value.correction_id ?? null) !== null) {
        assertCorrectionBelongsToProject(database, value.project_id, value.correction_id as number)
      }

      const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        title: 'Selecionar comprovantes ou documentos',
        filters: [
          {
            name: 'Documentos e Imagens',
            extensions: allowedExtensions.map((extension) => extension.slice(1))
          }
        ]
      })

      if (result.canceled || result.filePaths.length === 0) return []

      const stored: Array<{ document: ProjectDocument; destinationPath: string }> = []
      try {
        for (const filePath of result.filePaths) {
          stored.push(await storeProjectDocumentWithPath(database, filePath, value))
        }
      } catch (cause) {
        for (const { document, destinationPath } of stored) {
          database
            .prepare<[number, number]>(
              'DELETE FROM project_documents WHERE id = ? AND project_id = ?'
            )
            .run(document.id, value.project_id)
          try {
            await unlink(destinationPath)
          } catch (error) {
            console.error(
              `Falha ao remover a cópia do upload após erro (${destinationPath}):`,
              error
            )
          }
        }
        throw cause
      }

      return stored.map(({ document }) => document)
    }
  )

  ipcMain.handle(
    'project-documents:attach',
    async (_event, value: unknown): Promise<ProjectDocument> => {
      if (!isAttachProjectDocumentInput(value)) {
        throw new Error('Os dados do anexo são inválidos.')
      }
      if (!isAbsolute(value.source_path)) {
        throw new Error('O caminho do arquivo a anexar é inválido.')
      }

      assertProjectExists(database, value.project_id)
      const expenseId = value.expense_id ?? null
      const correctionId = value.correction_id ?? null
      if ((expenseId === null) === (correctionId === null)) {
        throw new Error('Informe uma despesa ou um registro de correção para anexar o arquivo.')
      }
      if (expenseId !== null) {
        assertExpenseBelongsToProject(database, value.project_id, expenseId)
      }
      if (correctionId !== null) {
        assertCorrectionBelongsToProject(database, value.project_id, correctionId)
      }

      return storeProjectDocument(database, value.source_path, {
        project_id: value.project_id,
        collaborator_id: null,
        daily_activity_id: null,
        expense_id: expenseId,
        correction_id: correctionId
      })
    }
  )

  ipcMain.handle('project-documents:delete', async (_event, value: unknown): Promise<void> => {
    const input = asRecord(value)
    if (!input || !isPositiveId(input.id) || !isPositiveId(input.project_id)) {
      throw new Error('Os dados do documento são inválidos.')
    }

    const document = database
      .prepare<[number, number], ProjectDocumentRow>(
        `SELECT id, project_id, collaborator_id, NULL AS collaborator_name,
                  daily_activity_id, expense_id, correction_id, original_name, storage_path,
                  mime_type, file_size, uploaded_at
           FROM project_documents WHERE id = ? AND project_id = ?`
      )
      .get(input.id as number, input.project_id as number)

    if (!document) throw new Error('O documento não foi encontrado neste projeto.')

    const userDataPath = app.getPath('userData')
    const filePath = resolve(userDataPath, document.storage_path)
    const storageRoot = resolve(userDataPath, 'project-documents')
    const pathFromRoot = relative(storageRoot, filePath)

    if (
      pathFromRoot === '' ||
      isAbsolute(pathFromRoot) ||
      pathFromRoot.startsWith(`..${sep}`) ||
      pathFromRoot === '..'
    ) {
      throw new Error('O caminho do documento não é válido.')
    }

    const realFilePath = await resolveStoredDocumentPath(userDataPath, document.storage_path)
    if (realFilePath === null && (await storedFileExists(filePath))) {
      throw new Error('O caminho do documento não é válido.')
    }

    database
      .prepare<[number, number]>('DELETE FROM project_documents WHERE id = ? AND project_id = ?')
      .run(input.id as number, input.project_id as number)

    if (realFilePath !== null) {
      try {
        await unlink(realFilePath)
      } catch (error) {
        console.error(`Não foi possível remover o arquivo do documento ${filePath}:`, error)
      }
    }
  })

  ipcMain.handle('project-documents:open', async (_event, documentId: unknown): Promise<void> => {
    if (!isPositiveId(documentId)) {
      throw new Error('O identificador do documento é inválido.')
    }

    const document = database
      .prepare<[number], ProjectDocumentRow>(
        `SELECT id, project_id, collaborator_id, NULL AS collaborator_name,
                daily_activity_id, expense_id, correction_id, original_name, storage_path,
                mime_type, file_size, uploaded_at
         FROM project_documents WHERE id = ?`
      )
      .get(documentId)

    if (!document) throw new Error('O documento não foi encontrado.')

    const userDataPath = app.getPath('userData')
    const realFilePath = await resolveStoredDocumentPath(userDataPath, document.storage_path)
    if (realFilePath === null) {
      throw new Error('O caminho salvo para o documento não é válido.')
    }

    const openError = await shell.openPath(realFilePath)
    if (openError) throw new Error(`Não foi possível abrir o documento: ${openError}`)
  })
}

async function resolveStoredDocumentPath(
  userDataPath: string,
  storagePath: string
): Promise<string | null> {
  const filePath = resolve(userDataPath, storagePath)
  const storageRoot = resolve(userDataPath, 'project-documents')
  try {
    const [realFilePath, realStorageRoot] = await Promise.all([
      realpath(filePath),
      realpath(storageRoot)
    ])
    const pathFromRoot = relative(realStorageRoot, realFilePath)
    if (
      pathFromRoot === '' ||
      isAbsolute(pathFromRoot) ||
      pathFromRoot.startsWith(`..${sep}`) ||
      pathFromRoot === '..'
    ) {
      return null
    }
    return realFilePath
  } catch {
    return null
  }
}

async function storedFileExists(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile()
  } catch {
    return false
  }
}

function assertDailyActivityBelongsToProject(
  database: Database.Database,
  projectId: number,
  dailyActivityId: number
): void {
  const activity = database
    .prepare<[number, number], { id: number }>(
      'SELECT id FROM daily_activities WHERE id = ? AND project_id = ?'
    )
    .get(dailyActivityId, projectId)
  if (!activity) throw new Error('A atividade selecionada não pertence a este projeto.')
}

function assertCorrectionBelongsToProject(
  database: Database.Database,
  projectId: number,
  correctionId: number
): void {
  const record = database
    .prepare<[number, number], { id: number }>(
      'SELECT id FROM correction_records WHERE id = ? AND project_id = ?'
    )
    .get(correctionId, projectId)
  if (!record) throw new Error('O registro de correção não foi encontrado neste projeto.')
}

function assertExpenseBelongsToProject(
  database: Database.Database,
  projectId: number,
  expenseId: number
): void {
  const expense = database
    .prepare<[number, number], { id: number }>(
      'SELECT id FROM project_expenses WHERE id = ? AND project_id = ?'
    )
    .get(expenseId, projectId)
  if (!expense) throw new Error('A despesa não foi encontrada neste projeto.')
}

async function storeProjectDocument(
  database: Database.Database,
  sourcePath: string,
  input: UploadProjectDocumentInput
): Promise<ProjectDocument> {
  const { document } = await storeProjectDocumentWithPath(database, sourcePath, input)
  return document
}

async function storeProjectDocumentWithPath(
  database: Database.Database,
  sourcePath: string,
  input: UploadProjectDocumentInput
): Promise<{ document: ProjectDocument; destinationPath: string }> {
  const fileExtension = extname(basename(sourcePath)).toLowerCase()

  if (!allowedExtensions.includes(fileExtension)) {
    throw new Error(
      `Tipo de arquivo não permitido (${fileExtension}). Use PDF, Word, Excel, imagens, texto ou XML.`
    )
  }

  const sourceStats = await stat(sourcePath)
  if (!sourceStats.isFile()) {
    throw new Error('O item selecionado não é um arquivo.')
  }

  if (sourceStats.size > maximumFileSizeBytes) {
    throw new Error('O arquivo excede o limite de 50 MB.')
  }

  const userDataPath = app.getPath('userData')
  const projectDirectory = join(userDataPath, 'project-documents', String(input.project_id))
  const originalName = basename(sourcePath)
  const storagePath = join(
    'project-documents',
    String(input.project_id),
    `${randomUUID()}${fileExtension}`
  )
  const destinationPath = resolve(userDataPath, storagePath)

  await mkdir(projectDirectory, { recursive: true })
  await copyFile(sourcePath, destinationPath)

  try {
    const insertResult = database
      .prepare<
        [
          number,
          number | null,
          number | null,
          number | null,
          number | null,
          string,
          string,
          string,
          number
        ]
      >(
        `INSERT INTO project_documents
           (project_id, collaborator_id, daily_activity_id, expense_id, correction_id,
            original_name, storage_path, mime_type, file_size)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.collaborator_id,
        input.daily_activity_id,
        input.expense_id,
        input.correction_id ?? null,
        originalName,
        storagePath,
        getMimeType(fileExtension),
        sourceStats.size
      )

    return {
      document: getProjectDocument(database, Number(insertResult.lastInsertRowid)),
      destinationPath
    }
  } catch (cause) {
    try {
      await unlink(destinationPath)
    } catch (cleanupCause) {
      throw new Error(
        `Não foi possível registrar o documento (${getErrorMessage(cause)}) nem remover a cópia temporária (${getErrorMessage(cleanupCause)}).`,
        { cause: cleanupCause }
      )
    }
    throw cause
  }
}

function isOptionalPositiveId(value: unknown): boolean {
  return value === undefined || value === null || isPositiveId(value)
}

function isAttachProjectDocumentInput(value: unknown): value is AttachProjectDocumentInput {
  const input = asRecord(value)
  if (!input) return false

  return (
    isPositiveId(input.project_id) &&
    isOptionalPositiveId(input.expense_id) &&
    isOptionalPositiveId(input.correction_id) &&
    typeof input.source_path === 'string' &&
    input.source_path.trim() !== ''
  )
}

function isUploadProjectDocumentInput(value: unknown): value is UploadProjectDocumentInput {
  const input = asRecord(value)
  if (!input) return false

  return (
    isPositiveId(input.project_id) &&
    isOptionalPositiveId(input.collaborator_id) &&
    isOptionalPositiveId(input.daily_activity_id) &&
    isOptionalPositiveId(input.expense_id) &&
    isOptionalPositiveId(input.correction_id)
  )
}

function getProjectDocument(database: Database.Database, documentId: number): ProjectDocument {
  const document = database
    .prepare<[number], ProjectDocument>(
      `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
              d.daily_activity_id, d.expense_id, d.correction_id, d.original_name,
              d.mime_type, d.file_size, d.uploaded_at
       FROM project_documents d
       LEFT JOIN collaborators c ON c.id = d.collaborator_id
       WHERE d.id = ?`
    )
    .get(documentId)
  if (!document) throw new Error('Não foi possível recuperar os metadados do documento.')
  return document
}

function getMimeType(extension: string): string {
  const types: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.odt': 'application/vnd.oasis.opendocument.text',
    '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.tif': 'image/tiff',
    '.tiff': 'image/tiff',
    '.txt': 'text/plain',
    '.csv': 'text/csv',
    '.xml': 'application/xml',
    '.zip': 'application/zip'
  }
  return types[extension] ?? 'application/octet-stream'
}
