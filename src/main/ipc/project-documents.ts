import { app, dialog, ipcMain, shell } from 'electron'
import type Database from 'better-sqlite3'
import { copyFile, mkdir, stat, unlink } from 'node:fs/promises'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ProjectDocument, UploadProjectDocumentInput } from '../../shared/project-workspace'

interface ProjectDocumentRow extends ProjectDocument {
  storage_path: string
}

interface ProjectDocumentListRow extends ProjectDocument {
  collaborator_name: string | null
}

export function registerProjectDocumentHandlers(database: Database.Database): void {
  ipcMain.handle('project-documents:list', (_event, projectId: unknown): ProjectDocument[] => {
    if (!isPositiveId(projectId)) {
      throw new Error('O identificador do projeto é inválido.')
    }

    return database
      .prepare<[number], ProjectDocumentListRow>(
        `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
                d.daily_activity_id, d.original_name, d.mime_type, d.file_size, d.uploaded_at
         FROM project_documents d
         LEFT JOIN collaborators c ON c.id = d.collaborator_id
         WHERE d.project_id = ?
         ORDER BY d.uploaded_at DESC, d.id DESC`
      )
      .all(projectId)
  })

  ipcMain.handle(
    'project-documents:upload',
    async (_event, value: unknown): Promise<ProjectDocument | null> => {
      if (!isUploadProjectDocumentInput(value)) {
        throw new Error('Os dados do documento são inválidos.')
      }

      const relatedCollaboratorId = validateDocumentRelations(database, value)
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        title: 'Selecionar documento do projeto'
      })

      if (result.canceled || result.filePaths.length === 0) return null

      const sourcePath = result.filePaths[0]
      const sourceStats = await stat(sourcePath)
      if (!sourceStats.isFile()) {
        throw new Error('O item selecionado não é um arquivo.')
      }

      const userDataPath = app.getPath('userData')
      const projectDirectory = join(userDataPath, 'project-documents', String(value.project_id))
      const originalName = basename(sourcePath)
      const fileExtension = extname(originalName).toLowerCase()
      const storagePath = join(
        'project-documents',
        String(value.project_id),
        `${randomUUID()}${fileExtension}`
      )
      const destinationPath = resolve(userDataPath, storagePath)

      await mkdir(projectDirectory, { recursive: true })
      await copyFile(sourcePath, destinationPath)

      try {
        const insertResult = database
          .prepare<[number, number | null, number | null, string, string, string, number]>(
            `INSERT INTO project_documents
               (project_id, collaborator_id, daily_activity_id, original_name,
                storage_path, mime_type, file_size)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            value.project_id,
            relatedCollaboratorId,
            value.daily_activity_id,
            originalName,
            storagePath,
            getMimeType(fileExtension),
            sourceStats.size
          )

        return getProjectDocument(database, Number(insertResult.lastInsertRowid))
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
  )

  ipcMain.handle('project-documents:open', async (_event, documentId: unknown): Promise<void> => {
    if (!isPositiveId(documentId)) {
      throw new Error('O identificador do documento é inválido.')
    }

    const document = database
      .prepare<[number], ProjectDocumentRow>(
        `SELECT id, project_id, collaborator_id, daily_activity_id,
                original_name, storage_path, mime_type, file_size, uploaded_at
         FROM project_documents WHERE id = ?`
      )
      .get(documentId)

    if (!document) throw new Error('O documento não foi encontrado.')

    const userDataPath = app.getPath('userData')
    const storageRoot = resolve(userDataPath, 'project-documents')
    const filePath = resolve(userDataPath, document.storage_path)
    const pathFromStorageRoot = relative(storageRoot, filePath)

    if (
      pathFromStorageRoot === '' ||
      pathFromStorageRoot.startsWith(`..${sep}`) ||
      pathFromStorageRoot === '..' ||
      resolve(filePath) !== filePath
    ) {
      throw new Error('O caminho salvo para o documento não é válido.')
    }

    const openError = await shell.openPath(filePath)
    if (openError) throw new Error(`Não foi possível abrir o documento: ${openError}`)
  })
}

function isUploadProjectDocumentInput(value: unknown): value is UploadProjectDocumentInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    isPositiveId(input.project_id) &&
    (input.collaborator_id === null || isPositiveId(input.collaborator_id)) &&
    (input.daily_activity_id === null || isPositiveId(input.daily_activity_id))
  )
}

function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function validateDocumentRelations(
  database: Database.Database,
  input: UploadProjectDocumentInput
): number | null {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(input.project_id)
  if (!project) throw new Error('O projeto não foi encontrado.')

  if (input.collaborator_id !== null) {
    const assignment = database
      .prepare<[number, number], { collaborator_id: number }>(
        `SELECT collaborator_id FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .get(input.project_id, input.collaborator_id)
    if (!assignment) throw new Error('Associe o colaborador ao projeto antes de enviar documentos.')
  }

  if (input.daily_activity_id === null) return input.collaborator_id

  const activity = database
    .prepare<[number, number], { collaborator_id: number | null }>(
      `SELECT collaborator_id FROM daily_activities
       WHERE id = ? AND project_id = ?`
    )
    .get(input.daily_activity_id, input.project_id)
  if (!activity) throw new Error('O registro diário não pertence a este projeto.')
  if (
    activity.collaborator_id !== null &&
    input.collaborator_id !== null &&
    activity.collaborator_id !== input.collaborator_id
  ) {
    throw new Error('O colaborador selecionado não corresponde ao registro diário.')
  }

  const collaboratorId = input.collaborator_id ?? activity.collaborator_id
  if (collaboratorId !== null) {
    const assignment = database
      .prepare<[number, number], { collaborator_id: number }>(
        `SELECT collaborator_id FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .get(input.project_id, collaboratorId)
    if (!assignment) throw new Error('O colaborador do registro não está associado ao projeto.')
  }

  return collaboratorId
}

function getProjectDocument(database: Database.Database, documentId: number): ProjectDocument {
  const document = database
    .prepare<[number], ProjectDocument>(
      `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
              d.daily_activity_id, d.original_name, d.mime_type, d.file_size, d.uploaded_at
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
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.txt': 'text/plain'
  }
  return types[extension] ?? 'application/octet-stream'
}

function getErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'erro desconhecido'
}
