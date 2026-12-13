import { ZipArchive } from 'archiver'
import { app, dialog, ipcMain } from 'electron'
import Database from 'better-sqlite3'
import { createWriteStream } from 'node:fs'
import { copyFile, cp, mkdir, mkdtemp, readdir, rename, rm, stat, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import yauzl from 'yauzl'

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

  ipcMain.handle('app:restore-database', async (): Promise<boolean> => {
    const result = await dialog.showOpenDialog({
      title: 'Selecionar backup para restaurar',
      properties: ['openFile'],
      filters: [{ name: 'Backup do Gestor de Projetos', extensions: ['zip'] }]
    })

    if (result.canceled || result.filePaths.length === 0) return false

    const userDataPath = app.getPath('userData')
    const zipPath = result.filePaths[0]
    const safetyDbPath = join(userDataPath, `gestor-before-restore-${getLocalTimestamp()}.db`)

    const confirmation = await dialog.showMessageBox({
      type: 'warning',
      buttons: ['Restaurar', 'Cancelar'],
      defaultId: 1,
      cancelId: 1,
      title: 'Restaurar backup',
      message: `Restaurar o backup "${basename(zipPath)}"?`,
      detail: `Todos os dados atuais serão substituídos e o aplicativo será reiniciado.\n\nUma cópia dos dados atuais será salva antes em:\n${safetyDbPath}`
    })
    if (confirmation.response !== 0) return false

    await restoreBackupArchive(
      database,
      userDataPath,
      zipPath,
      () => {
        app.relaunch()
        app.exit(0)
      },
      { safetyDbPath }
    )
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
  let copyStarted = false

  try {
    const tempDbPath = join(tempDir, 'gestor.db')
    const tempZipPath = join(tempDir, 'backup.zip')

    // better-sqlite3 backup() yields between pages and safely captures WAL state.
    await database.backup(tempDbPath)
    await writeZipArchive(tempZipPath, tempDbPath, userDataPath)
    copyStarted = true
    await copyFile(tempZipPath, destinationPath)
  } catch (error) {
    if (copyStarted) {
      await unlink(destinationPath).catch(() => undefined)
    }
    throw error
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

/**
 * Restores a backup ZIP: validates the embedded database, keeps a timestamped
 * safety copy of the current database, swaps database + attachment folders,
 * and invokes `onRestart` (the app relaunches and reopens the restored data).
 * On failure after the swap starts, the safety copy is put back before restarting.
 */
export interface RestoreBackupOptions {
  safetyDbPath?: string
  maximumEntries?: number
  maximumBytes?: number
}

export async function restoreBackupArchive(
  database: Database.Database,
  userDataPath: string,
  zipPath: string,
  onRestart: () => void,
  options: RestoreBackupOptions = {}
): Promise<void> {
  const extractionDir = await mkdtemp(join(tmpdir(), 'gestor-restore-'))
  const timestamp = getLocalTimestamp()
  const safetyDbPath =
    options.safetyDbPath ?? join(userDataPath, `gestor-before-restore-${timestamp}.db`)
  const trashDir = join(userDataPath, `.restore-trash-${timestamp}`)

  try {
    await extractBackupArchive(zipPath, extractionDir, options)

    const extractedDbPath = join(extractionDir, 'gestor.db')
    if (!(await fileExists(extractedDbPath))) {
      throw new Error('O backup selecionado não contém o arquivo gestor.db.')
    }
    validateRestoredDatabase(extractedDbPath)

    await database.backup(safetyDbPath)
    database.close()

    try {
      await copyFile(extractedDbPath, join(userDataPath, 'gestor.db'))
      await rm(join(userDataPath, 'gestor.db-wal'), { force: true })
      await rm(join(userDataPath, 'gestor.db-shm'), { force: true })

      for (const folderName of ATTACHMENT_DIRECTORIES) {
        const currentPath = join(userDataPath, folderName)
        if (await directoryExists(currentPath)) {
          await mkdir(trashDir, { recursive: true })
          await rename(currentPath, join(trashDir, folderName))
        }
        const extractedPath = join(extractionDir, folderName)
        if (await directoryExists(extractedPath)) {
          await cp(extractedPath, currentPath, { recursive: true })
        }
      }
      await rm(trashDir, { recursive: true, force: true })
    } catch (swapError) {
      await rollbackRestore(userDataPath, safetyDbPath, trashDir)
      onRestart()
      throw swapError
    }

    onRestart()
  } finally {
    await rm(extractionDir, { recursive: true, force: true })
  }
}

async function rollbackRestore(
  userDataPath: string,
  safetyDbPath: string,
  trashDir: string
): Promise<void> {
  try {
    await copyFile(safetyDbPath, join(userDataPath, 'gestor.db'))
  } catch (error) {
    console.error(`Falha ao restaurar a cópia de segurança do banco (${safetyDbPath}):`, error)
  }
  for (const folderName of ATTACHMENT_DIRECTORIES) {
    const currentPath = join(userDataPath, folderName)
    const trashedPath = join(trashDir, folderName)
    try {
      await rm(currentPath, { recursive: true, force: true })
      if (await directoryExists(trashedPath)) {
        await rename(trashedPath, currentPath)
      }
    } catch (error) {
      console.error(`Falha ao restaurar a pasta de anexos ${currentPath}:`, error)
    }
  }
  try {
    await rm(trashDir, { recursive: true, force: true })
  } catch (error) {
    console.error(`Falha ao remover a pasta temporária de restauração ${trashDir}:`, error)
  }
}

export const defaultMaximumRestoreEntries = 10000
export const defaultMaximumRestoreBytes = 1000000000

/** Extracts a backup ZIP, accepting only gestor.db and the attachment folders. */
export async function extractBackupArchive(
  zipPath: string,
  destinationDir: string,
  options: RestoreBackupOptions = {}
): Promise<void> {
  const maximumEntries = options.maximumEntries ?? defaultMaximumRestoreEntries
  const maximumBytes = options.maximumBytes ?? defaultMaximumRestoreBytes
  const zipFile = await new Promise<yauzl.ZipFile>((resolvePromise, rejectPromise) => {
    yauzl.open(zipPath, { lazyEntries: true }, (error, openedZipFile) => {
      if (error) rejectPromise(error)
      else resolvePromise(openedZipFile)
    })
  })

  try {
    await new Promise<void>((resolvePromise, rejectPromise) => {
      let settled = false
      let entryCount = 0
      let totalBytes = 0
      const fail = (error: unknown): void => {
        if (settled) return
        settled = true
        rejectPromise(error instanceof Error ? error : new Error('Erro ao ler o backup.'))
      }

      zipFile.on('error', fail)
      zipFile.on('end', () => {
        if (!settled) {
          settled = true
          resolvePromise()
        }
      })
      zipFile.on('entry', (entry: yauzl.Entry) => {
        void (async (): Promise<void> => {
          try {
            entryCount += 1
            if (entryCount > maximumEntries) {
              throw new Error(`O backup excede o limite de ${maximumEntries} entradas.`)
            }
            totalBytes += entry.uncompressedSize
            if (totalBytes > maximumBytes) {
              throw new Error('O backup excede o limite de tamanho para restauração.')
            }
            const entryPath = validateBackupEntryPath(entry.fileName)
            if (entryPath === null) {
              zipFile.readEntry()
              return
            }
            const destinationPath = join(destinationDir, entryPath)
            await mkdir(dirname(destinationPath), { recursive: true })
            const readStream = await zipFile.openReadStreamPromise(entry)
            await new Promise<void>((entryResolve, entryReject) => {
              const writeStream = createWriteStream(destinationPath)
              readStream.on('error', entryReject)
              writeStream.on('error', entryReject)
              writeStream.on('finish', entryResolve)
              readStream.pipe(writeStream)
            })
            zipFile.readEntry()
          } catch (error) {
            fail(error)
          }
        })()
      })

      zipFile.readEntry()
    })
  } finally {
    zipFile.close()
  }
}

/**
 * Validates a ZIP entry path from a backup archive.
 * Returns the normalized relative path, null for directory entries,
 * and throws for entries outside gestor.db / attachment folders.
 */
export function validateBackupEntryPath(fileName: string): string | null {
  const normalized = fileName.replace(/\\/g, '/')
  if (normalized.endsWith('/')) return null
  if (normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`Entrada inválida no backup: ${fileName}`)
  }

  const segments = normalized.split('/')
  if (segments.some((segment) => segment === '..' || segment === '')) {
    throw new Error(`Entrada inválida no backup: ${fileName}`)
  }
  if (normalized === 'gestor.db') return normalized
  if (segments[0] === 'project-documents' || segments[0] === 'project-references') {
    return normalized
  }
  throw new Error(`Entrada inesperada no backup: ${fileName}`)
}

function validateRestoredDatabase(dbPath: string): void {
  let restoredDatabase: Database.Database | undefined
  try {
    restoredDatabase = new Database(dbPath, { readonly: true })
    const integrity = restoredDatabase
      .prepare<[], { integrity_check: string }>('PRAGMA integrity_check')
      .get()
    if (!integrity || integrity.integrity_check !== 'ok') {
      throw new Error('A integridade do banco de dados do backup falhou.')
    }
    const expectedTables = [
      'projects',
      'collaborators',
      'daily_activities',
      'project_expenses',
      'quotations',
      'bureaucratic_steps',
      'project_references'
    ]
    const placeholders = expectedTables.map(() => '?').join(', ')
    const foundTables = restoredDatabase
      .prepare<string[], { n: number }>(
        `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN (${placeholders})`
      )
      .get(...expectedTables)
    if (!foundTables || foundTables.n !== expectedTables.length) {
      throw new Error('O banco de dados do backup não contém as tabelas esperadas.')
    }
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith('O banco de dados do backup')) {
      throw cause
    }
    if (cause instanceof Error && cause.message.startsWith('A integridade')) {
      throw cause
    }
    throw new Error('O arquivo gestor.db do backup é inválido ou está corrompido.', { cause })
  } finally {
    restoredDatabase?.close()
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    return (await stat(filePath)).isFile()
  } catch {
    return false
  }
}

export const maximumAutomaticBackups = 7
export const maximumRestoreSafetyCopies = 3

const automaticBackupIntervalMs = 24 * 60 * 60 * 1000

interface DatedBackupFile {
  path: string
  mtimeMs: number
}

async function listBackupFiles(
  dirPath: string,
  prefix: string,
  suffix: string
): Promise<DatedBackupFile[]> {
  let names: string[]
  try {
    names = await readdir(dirPath)
  } catch {
    return []
  }

  const files: DatedBackupFile[] = []
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith(suffix)) continue
    const path = join(dirPath, name)
    try {
      const info = await stat(path)
      if (info.isFile()) files.push({ path, mtimeMs: info.mtimeMs })
    } catch (error) {
      console.error(`Não foi possível inspecionar o arquivo de backup ${path}:`, error)
    }
  }

  return files.sort(
    (first, second) => second.mtimeMs - first.mtimeMs || second.path.localeCompare(first.path)
  )
}

async function pruneBackupFiles(files: DatedBackupFile[], maximumKept: number): Promise<void> {
  for (const file of files.slice(maximumKept)) {
    try {
      await rm(file.path, { force: true })
    } catch (error) {
      console.error(`Não foi possível remover o backup antigo ${file.path}:`, error)
    }
  }
}

export async function pruneRestoreSafetyCopies(userDataPath: string): Promise<void> {
  const safetyCopies = await listBackupFiles(userDataPath, 'gestor-before-restore-', '.db')
  await pruneBackupFiles(safetyCopies, maximumRestoreSafetyCopies)
}

/**
 * Creates a daily automatic backup in userData/backups when the newest one
 * is at least a day old (or none exists), rotates old automatic backups,
 * and prunes pre-restore safety copies. Returns true when a backup was made.
 */
export async function runAutomaticBackup(
  database: Database.Database,
  userDataPath: string,
  now: Date = new Date()
): Promise<boolean> {
  const backupsDir = join(userDataPath, 'backups')
  await mkdir(backupsDir, { recursive: true })

  const existingBackups = await listBackupFiles(backupsDir, 'backup-automatico-', '.zip')
  const newestBackup = existingBackups[0]
  const isDue =
    newestBackup === undefined || now.getTime() - newestBackup.mtimeMs >= automaticBackupIntervalMs

  let created = false
  if (isDue) {
    const destinationPath = join(backupsDir, `backup-automatico-${getLocalTimestamp(now)}.zip`)
    await createBackupArchive(database, userDataPath, destinationPath)
    created = true
  }

  const updatedBackups = created
    ? await listBackupFiles(backupsDir, 'backup-automatico-', '.zip')
    : existingBackups
  await pruneBackupFiles(updatedBackups, maximumAutomaticBackups)
  await pruneRestoreSafetyCopies(userDataPath)

  return created
}

function getLocalTimestamp(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day}_${hours}-${minutes}`
}
