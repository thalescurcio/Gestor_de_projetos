import { ZipArchive } from 'archiver'
import { app, dialog, ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { createWriteStream } from 'node:fs'
import { copyFile, mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve } from 'node:path'

const ATTACHMENT_DIRECTORIES = ['project-documents', 'project-references'] as const

export function registerBackupHandlers(database: Database.Database): void {
  ipcMain.handle('app:backup-database', async (): Promise<boolean> => {
    const result = await dialog.showSaveDialog({
      title: 'Salvar backup completo',
      defaultPath: `backup_gestor_${getLocalTimestamp()}.zip`,
      filters: [{ name: 'Arquivo ZIP', extensions: ['zip'] }]
    })

    if (result.canceled || !result.filePath) return false

    const userDataPath = app.getPath('userData')
    const destinationPath = resolve(result.filePath)
    validateBackupDestination(userDataPath, destinationPath)

    await createBackupArchive(database, userDataPath, destinationPath)
    return true
  })
}

/** Creates a consistent ZIP backup with the SQLite snapshot and attachment folders. */
export async function createBackupArchive(
  database: Database.Database,
  userDataPath: string,
  destinationPath: string
): Promise<void> {
  const tempDir = await mkdtemp(join(tmpdir(), 'gestor-backup-'))

  try {
    const tempDbPath = join(tempDir, 'gestor.db')
    const tempZipPath = join(tempDir, 'backup.zip')

    // better-sqlite3 backup() yields between pages and safely captures WAL state.
    await database.backup(tempDbPath)
    await writeZipArchive(tempZipPath, tempDbPath, userDataPath)
    await copyFile(tempZipPath, destinationPath)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
}

async function writeZipArchive(
  archivePath: string,
  tempDbPath: string,
  userDataPath: string
): Promise<void> {
  const existingFolders: { dirPath: string; archiveName: string }[] = []
  for (const folderName of ATTACHMENT_DIRECTORIES) {
    const dirPath = join(userDataPath, folderName)
    if (await directoryExists(dirPath)) {
      existingFolders.push({ dirPath, archiveName: folderName })
    }
  }

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const output = createWriteStream(archivePath)
    const archive = new ZipArchive({ zlib: { level: 6 } })
    let settled = false

    const fail = (error: unknown): void => {
      if (settled) return
      settled = true
      archive.abort()
      output.destroy()
      rejectPromise(error instanceof Error ? error : new Error('Erro ao compactar backup.'))
    }

    output.on('close', () => {
      if (settled) return
      settled = true
      resolvePromise()
    })
    output.on('error', fail)
    archive.on('error', fail)
    archive.on('warning', (warning) => {
      if (warning.code !== 'ENOENT') fail(warning)
    })

    archive.pipe(output)
    archive.file(tempDbPath, { name: 'gestor.db' })
    for (const folder of existingFolders) {
      archive.directory(folder.dirPath, folder.archiveName)
    }

    void archive.finalize().catch(fail)
  })
}

function validateBackupDestination(userDataPath: string, destinationPath: string): void {
  const sourceDbPath = resolve(join(userDataPath, 'gestor.db'))
  const isSameDbPath =
    process.platform === 'win32'
      ? destinationPath.toLowerCase() === sourceDbPath.toLowerCase()
      : destinationPath === sourceDbPath

  if (isSameDbPath) {
    throw new Error('O backup não pode substituir o banco de dados em uso.')
  }

  for (const folderName of ATTACHMENT_DIRECTORIES) {
    const folderPath = resolve(join(userDataPath, folderName))
    if (isPathInside(folderPath, destinationPath)) {
      throw new Error('O backup não pode ser salvo dentro das pastas de anexos.')
    }
  }
}

function isPathInside(parentPath: string, targetPath: string): boolean {
  const normalizedParent = process.platform === 'win32' ? parentPath.toLowerCase() : parentPath
  const normalizedTarget = process.platform === 'win32' ? targetPath.toLowerCase() : targetPath
  const rel = relative(normalizedParent, normalizedTarget)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

async function directoryExists(dirPath: string): Promise<boolean> {
  try {
    const info = await stat(dirPath)
    return info.isDirectory()
  } catch {
    return false
  }
}

function getLocalTimestamp(): string {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}_${hours}-${minutes}`
}
