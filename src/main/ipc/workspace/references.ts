import { app, dialog, ipcMain, shell } from 'electron'
import type Database from 'better-sqlite3'
import { copyFile, mkdir, realpath, stat, unlink } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  AttachProjectReferenceDocumentInput,
  CreateProjectReferenceDocumentInput,
  CreateProjectReferenceLinkInput,
  DeleteProjectReferenceInput,
  ProjectReference,
  ProjectReferenceCategory,
  UpdateProjectReferenceInput
} from '../../../shared/project-workspace'
import { assertProjectExists } from '../../db/assertions'
import {
  asRecord,
  getErrorMessage,
  isPositiveId,
  parseHttpUrl,
  requireId
} from '../../utils/validation'

const allowedExtensions = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.odt',
  '.ods',
  '.ppt',
  '.pptx',
  '.odp',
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
  '.md',
  '.xml',
  '.zip'
]

const maximumFileSizeBytes = 50 * 1024 * 1024

interface ProjectReferenceRow extends ProjectReference {
  storage_path: string | null
}

export function registerProjectReferenceHandlers(database: Database.Database): void {
  ipcMain.handle('references:list', (_event, projectId: unknown): ProjectReference[] => {
    const id = requireId(projectId, 'projeto')
    assertProjectExists(database, id)
    return database
      .prepare<[number], ProjectReference>(
        `SELECT id, project_id, kind, category, title, description, url, original_name,
                mime_type, file_size, created_at
         FROM project_references
         WHERE project_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 2000`
      )
      .all(id)
      .map((reference) => ({
        ...reference,
        category: normalizeReferenceCategory(reference.category)
      }))
  })

  ipcMain.handle('references:add-link', (_event, value: unknown): ProjectReference => {
    if (!isCreateProjectReferenceLinkInput(value)) {
      throw new Error('Os dados do link são inválidos.')
    }

    const title = value.title.trim()
    if (!title) throw new Error('Informe um título para o link.')
    const description = normalizeReferenceDescription(value.description ?? '')
    const category = normalizeReferenceCategory(value.category)

    const safeUrl = parseHttpUrl(value.url)
    if (!safeUrl) throw new Error('Informe uma URL válida (http ou https).')

    assertProjectExists(database, value.project_id)

    const result = database
      .prepare<[number, string, string, string, string]>(
        `INSERT INTO project_references (project_id, kind, category, title, description, url)
         VALUES (?, 'link', ?, ?, ?, ?)`
      )
      .run(value.project_id, category, title, description, safeUrl)

    return getReference(database, Number(result.lastInsertRowid))
  })

  ipcMain.handle(
    'references:upload-document',
    async (_event, value: unknown): Promise<ProjectReference | null> => {
      if (!isCreateProjectReferenceDocumentInput(value)) {
        throw new Error('Os dados do documento são inválidos.')
      }

      const title = value.title.trim()
      if (!title) throw new Error('Informe um título para o documento.')
      const description = normalizeReferenceDescription(value.description ?? '')
      const category = normalizeReferenceCategory(value.category)

      assertProjectExists(database, value.project_id)

      const dialogResult = await dialog.showOpenDialog({
        properties: ['openFile'],
        title: 'Selecionar documento do projeto',
        filters: [
          {
            name: 'Documentos e Imagens',
            extensions: allowedExtensions.map((extension) => extension.slice(1))
          }
        ]
      })

      if (dialogResult.canceled || dialogResult.filePaths.length === 0) return null

      return storeReferenceDocument(
        database,
        dialogResult.filePaths[0],
        value.project_id,
        category,
        title,
        description
      )
    }
  )

  ipcMain.handle(
    'references:attach-document',
    async (_event, value: unknown): Promise<ProjectReference> => {
      if (!isAttachProjectReferenceDocumentInput(value)) {
        throw new Error('Os dados do documento são inválidos.')
      }
      if (!isAbsolute(value.source_path)) {
        throw new Error('O caminho do arquivo a anexar é inválido.')
      }

      const title = value.title.trim()
      if (!title) throw new Error('Informe um título para o documento.')
      const description = normalizeReferenceDescription(value.description ?? '')
      const category = normalizeReferenceCategory(value.category)

      assertProjectExists(database, value.project_id)
      return storeReferenceDocument(
        database,
        value.source_path,
        value.project_id,
        category,
        title,
        description
      )
    }
  )

  ipcMain.handle('references:update', (_event, value: unknown): ProjectReference => {
    if (!isUpdateProjectReferenceInput(value)) {
      throw new Error('Os dados da referência são inválidos.')
    }

    const title = value.title.trim()
    if (!title) throw new Error('Informe um título para a referência.')
    if (title.length > 200) {
      throw new Error('O título da referência excede o limite de 200 caracteres.')
    }
    const description = normalizeReferenceDescription(value.description ?? '')
    const category = normalizeReferenceCategory(value.category)

    assertProjectExists(database, value.project_id)

    const existing = database
      .prepare<[number, number], { kind: ProjectReference['kind'] }>(
        'SELECT kind FROM project_references WHERE id = ? AND project_id = ?'
      )
      .get(value.id, value.project_id)
    if (!existing) throw new Error('A referência não foi encontrada neste projeto.')

    if (existing.kind === 'link') {
      const safeUrl = parseHttpUrl(value.url ?? '')
      if (!safeUrl) throw new Error('Informe uma URL válida (http ou https).')
      database
        .prepare<[string, string, string, string, number, number]>(
          `UPDATE project_references
           SET category = ?, title = ?, description = ?, url = ?
           WHERE id = ? AND project_id = ?`
        )
        .run(category, title, description, safeUrl, value.id, value.project_id)
    } else {
      database
        .prepare<[string, string, string, number, number]>(
          `UPDATE project_references
           SET category = ?, title = ?, description = ? WHERE id = ? AND project_id = ?`
        )
        .run(category, title, description, value.id, value.project_id)
    }

    return getReference(database, value.id)
  })

  ipcMain.handle('references:delete', async (_event, value: unknown): Promise<void> => {
    if (!isDeleteProjectReferenceInput(value)) {
      throw new Error('Os dados da referência são inválidos.')
    }

    const ref = database
      .prepare<[number, number], ProjectReferenceRow>(
        `SELECT id, project_id, kind, category, title, description, url, original_name,
                storage_path, mime_type, file_size, created_at
         FROM project_references WHERE id = ? AND project_id = ?`
      )
      .get(value.id, value.project_id)

    if (!ref) throw new Error('A referência não foi encontrada neste projeto.')

    let realFilePath: string | null = null
    if (ref.kind === 'document' && ref.storage_path) {
      const userDataPath = app.getPath('userData')
      realFilePath = await resolveStoredReferencePath(userDataPath, ref.storage_path)
      if (
        realFilePath === null &&
        (await storedReferenceFileExists(userDataPath, ref.storage_path))
      ) {
        throw new Error('O caminho do documento não é válido.')
      }
    }

    database
      .prepare<[number, number]>('DELETE FROM project_references WHERE id = ? AND project_id = ?')
      .run(value.id, value.project_id)

    if (realFilePath !== null) {
      try {
        await unlink(realFilePath)
      } catch (error) {
        console.error(
          `Não foi possível remover o arquivo da referência ${ref.storage_path}:`,
          error
        )
      }
    }
  })

  ipcMain.handle('references:open', async (_event, referenceId: unknown): Promise<void> => {
    if (!isPositiveId(referenceId)) {
      throw new Error('O identificador da referência é inválido.')
    }

    const ref = database
      .prepare<[number], ProjectReferenceRow>(
        `SELECT id, project_id, kind, category, title, description, url, original_name,
                storage_path, mime_type, file_size, created_at
         FROM project_references WHERE id = ?`
      )
      .get(referenceId)

    if (!ref) throw new Error('A referência não foi encontrada.')

    if (ref.kind === 'link') {
      const safeUrl = parseHttpUrl(ref.url)
      if (!safeUrl) throw new Error('O link salvo não é uma URL válida.')
      void shell.openExternal(safeUrl)
      return
    }

    if (!ref.storage_path) throw new Error('O caminho do documento não está registrado.')

    const userDataPath = app.getPath('userData')
    const realFilePath = await resolveStoredReferencePath(userDataPath, ref.storage_path)
    if (realFilePath === null) {
      throw new Error('O caminho salvo para o documento não é válido.')
    }

    const openError = await shell.openPath(realFilePath)
    if (openError) throw new Error(`Não foi possível abrir o documento: ${openError}`)
  })
}

async function resolveStoredReferencePath(
  userDataPath: string,
  storagePath: string
): Promise<string | null> {
  const filePath = resolve(userDataPath, storagePath)
  const storageRoot = resolve(userDataPath, 'project-references')
  try {
    const [realFilePath, realStorageRoot] = await Promise.all([
      realpath(filePath),
      realpath(storageRoot)
    ])
    const rel = relative(realStorageRoot, realFilePath)
    if (rel === '' || isAbsolute(rel) || rel.startsWith(`..${sep}`) || rel === '..') {
      return null
    }
    return realFilePath
  } catch {
    return null
  }
}

async function storedReferenceFileExists(
  userDataPath: string,
  storagePath: string
): Promise<boolean> {
  try {
    return (await stat(resolve(userDataPath, storagePath))).isFile()
  } catch {
    return false
  }
}

async function storeReferenceDocument(
  database: Database.Database,
  sourcePath: string,
  projectId: number,
  category: ProjectReferenceCategory,
  title: string,
  description: string
): Promise<ProjectReference> {
  const fileExtension = extname(basename(sourcePath)).toLowerCase()

  if (!allowedExtensions.includes(fileExtension)) {
    throw new Error(
      `Tipo de arquivo não permitido (${fileExtension}). Use PDF, Word, Excel, PowerPoint, imagens ou texto.`
    )
  }

  const sourceStats = await stat(sourcePath)
  if (!sourceStats.isFile()) throw new Error('O item selecionado não é um arquivo.')
  if (sourceStats.size > maximumFileSizeBytes) {
    throw new Error('O arquivo excede o limite de 50 MB.')
  }

  const userDataPath = app.getPath('userData')
  const storageDir = join(userDataPath, 'project-references', String(projectId))
  const originalName = basename(sourcePath)
  const storagePath = join(
    'project-references',
    String(projectId),
    `${randomUUID()}${fileExtension}`
  )
  const destinationPath = resolve(userDataPath, storagePath)

  await mkdir(storageDir, { recursive: true })
  await copyFile(sourcePath, destinationPath)

  try {
    const result = database
      .prepare<[number, string, string, string, string, string, string, number]>(
        `INSERT INTO project_references
           (project_id, kind, category, title, description, original_name, storage_path,
            mime_type, file_size)
         VALUES (?, 'document', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        projectId,
        category,
        title,
        description,
        originalName,
        storagePath,
        getMimeType(fileExtension),
        sourceStats.size
      )

    return getReference(database, Number(result.lastInsertRowid))
  } catch (cause) {
    try {
      await unlink(destinationPath)
    } catch (cleanupError) {
      console.error(
        `Falha ao remover a cópia do documento após erro (${destinationPath}):`,
        cleanupError
      )
    }
    throw new Error(`Não foi possível registrar o documento: ${getErrorMessage(cause)}`, {
      cause
    })
  }
}

function isOptionalDescription(value: unknown): boolean {
  return value === undefined || typeof value === 'string'
}

const referenceCategories: ProjectReferenceCategory[] = ['burocratico', 'desenvolvimento', 'design']

function isReferenceCategory(value: unknown): value is ProjectReferenceCategory {
  return (
    typeof value === 'string' && referenceCategories.includes(value as ProjectReferenceCategory)
  )
}

function isOptionalCategory(value: unknown): boolean {
  return value === undefined || isReferenceCategory(value)
}

function normalizeReferenceCategory(value: unknown): ProjectReferenceCategory {
  if (value === undefined || value === null) return 'desenvolvimento'
  if (isReferenceCategory(value)) return value
  throw new Error('Selecione uma categoria válida para o documento.')
}

function normalizeReferenceDescription(value: string): string {
  const description = value.trim()
  if (description.length > 2000) {
    throw new Error('A descrição da referência excede o limite de 2000 caracteres.')
  }
  return description
}

function isCreateProjectReferenceLinkInput(
  value: unknown
): value is CreateProjectReferenceLinkInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.project_id) &&
    isOptionalCategory(input.category) &&
    typeof input.title === 'string' &&
    isOptionalDescription(input.description) &&
    typeof input.url === 'string'
  )
}

function isCreateProjectReferenceDocumentInput(
  value: unknown
): value is CreateProjectReferenceDocumentInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.project_id) &&
    isOptionalCategory(input.category) &&
    typeof input.title === 'string' &&
    isOptionalDescription(input.description)
  )
}

function isAttachProjectReferenceDocumentInput(
  value: unknown
): value is AttachProjectReferenceDocumentInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.project_id) &&
    isOptionalCategory(input.category) &&
    typeof input.title === 'string' &&
    isOptionalDescription(input.description) &&
    typeof input.source_path === 'string' &&
    input.source_path.trim() !== ''
  )
}

function isUpdateProjectReferenceInput(value: unknown): value is UpdateProjectReferenceInput {
  const input = asRecord(value)
  return (
    input !== null &&
    isPositiveId(input.id) &&
    isPositiveId(input.project_id) &&
    isOptionalCategory(input.category) &&
    typeof input.title === 'string' &&
    isOptionalDescription(input.description) &&
    (input.url === null || typeof input.url === 'string')
  )
}

function isDeleteProjectReferenceInput(value: unknown): value is DeleteProjectReferenceInput {
  const input = asRecord(value)
  return input !== null && isPositiveId(input.id) && isPositiveId(input.project_id)
}

function getReference(database: Database.Database, id: number): ProjectReference {
  const ref = database
    .prepare<[number], ProjectReference>(
      `SELECT id, project_id, kind, category, title, description, url, original_name,
              mime_type, file_size, created_at
       FROM project_references WHERE id = ?`
    )
    .get(id)
  if (!ref) throw new Error('Não foi possível recuperar a referência criada.')
  return { ...ref, category: normalizeReferenceCategory(ref.category) }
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
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.odp': 'application/vnd.oasis.opendocument.presentation',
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
    '.md': 'text/markdown',
    '.xml': 'application/xml',
    '.zip': 'application/zip'
  }
  return types[extension] ?? 'application/octet-stream'
}
