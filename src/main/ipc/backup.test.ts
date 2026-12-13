import Database from 'better-sqlite3'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const userDataPath = vi.hoisted(() => ({ value: '' }))
const dialogResult = vi.hoisted(() => ({
  value: { canceled: false, filePath: '' } as { canceled: boolean; filePath?: string }
}))
const openDialogResult = vi.hoisted(() => ({
  value: { canceled: true, filePaths: [] as string[] }
}))
const messageBoxResult = vi.hoisted(() => ({ value: { response: 1 } }))
const lastMessageBoxOptions = vi.hoisted(() => ({
  value: null as { message?: string; detail?: string } | null
}))
const lastSaveDialogOptions = vi.hoisted(() => ({
  value: null as { title?: string; defaultPath?: string } | null
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      ipcHandlers.set(channel, handler)
    }
  },
  app: {
    getPath: (): string => userDataPath.value,
    getAppPath: (): string => userDataPath.value,
    isPackaged: false,
    relaunch: (): void => undefined,
    exit: (): void => undefined
  },
  dialog: {
    showSaveDialog: async (options: {
      title?: string
      defaultPath?: string
    }): Promise<{ canceled: boolean; filePath?: string }> => {
      lastSaveDialogOptions.value = options
      return dialogResult.value
    },
    showOpenDialog: async (): Promise<{ canceled: boolean; filePaths: string[] }> =>
      openDialogResult.value,
    showMessageBox: async (options: {
      message?: string
      detail?: string
    }): Promise<{ response: number }> => {
      lastMessageBoxOptions.value = options
      return messageBoxResult.value
    }
  }
}))

import {
  createBackupArchive,
  extractBackupArchive,
  registerBackupHandlers,
  restoreBackupArchive,
  runAutomaticBackup,
  validateBackupEntryPath
} from './backup'

function readZipEntryNames(zipBuffer: Buffer): string[] {
  const names: string[] = []
  let offset = 0
  while (offset + 46 <= zipBuffer.length) {
    const index = zipBuffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), offset)
    if (index === -1 || index + 46 > zipBuffer.length) break
    const fileNameLength = zipBuffer.readUInt16LE(index + 28)
    const extraLength = zipBuffer.readUInt16LE(index + 30)
    const commentLength = zipBuffer.readUInt16LE(index + 32)
    const nameStart = index + 46
    const nameEnd = nameStart + fileNameLength
    if (nameEnd > zipBuffer.length) break
    names.push(zipBuffer.subarray(nameStart, nameEnd).toString('utf8'))
    offset = nameEnd + extraLength + commentLength
  }
  return names
}

function getBackupHandler(): (...args: unknown[]) => Promise<boolean> {
  const handler = ipcHandlers.get('app:backup-database')
  if (!handler) throw new Error('Handler app:backup-database não registrado.')
  return handler as (...args: unknown[]) => Promise<boolean>
}

describe('app:backup-database ZIP handler', () => {
  let tempDir: string
  let db: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    tempDir = mkdtempSync(join(tmpdir(), 'gestor-backup-test-'))
    userDataPath.value = tempDir
    lastSaveDialogOptions.value = null
    db = new Database(join(tempDir, 'gestor.db'))
    db.pragma('journal_mode = WAL')
    db.exec('CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL);')
    db.prepare("INSERT INTO projects (name) VALUES ('Projeto Backup')").run()
    registerBackupHandlers(db)
  })

  afterEach(() => {
    db.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('creates a ZIP archive containing gestor.db and both attachment directories', async () => {
    const docDir = join(tempDir, 'project-documents', '1')
    const refDir = join(tempDir, 'project-references', '1')
    mkdirSync(docDir, { recursive: true })
    mkdirSync(refDir, { recursive: true })
    writeFileSync(join(docDir, 'nota.pdf'), '%PDF-nota')
    writeFileSync(join(refDir, 'manual.txt'), 'manual tecnico')

    const backupZipPath = join(tempDir, 'meu-backup.zip')
    dialogResult.value = { canceled: false, filePath: backupZipPath }

    const saved = await getBackupHandler()({})
    expect(saved).toBe(true)
    expect(lastSaveDialogOptions.value?.defaultPath).toMatch(
      /^backup_gestor_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.zip$/
    )

    const zipBuffer = readFileSync(backupZipPath)
    expect(zipBuffer.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]))
    const entries = readZipEntryNames(zipBuffer)
    expect(entries).toContain('gestor.db')
    expect(entries).toContain('project-documents/1/nota.pdf')
    expect(entries).toContain('project-references/1/manual.txt')
  })

  it('succeeds even when attachment directories do not exist yet', async () => {
    const backupZipPath = join(tempDir, 'somente-banco.zip')
    dialogResult.value = { canceled: false, filePath: backupZipPath }

    const saved = await getBackupHandler()({})
    expect(saved).toBe(true)

    const entries = readZipEntryNames(readFileSync(backupZipPath))
    expect(entries).toContain('gestor.db')
  })

  it('returns false when the user cancels the save dialog', async () => {
    dialogResult.value = { canceled: true }
    const saved = await getBackupHandler()({})
    expect(saved).toBe(false)
  })

  it('creates a daily automatic backup once and rotates old ones', async () => {
    const backupsDir = join(tempDir, 'backups')
    mkdirSync(backupsDir, { recursive: true })
    const oldNames: string[] = []
    for (let index = 1; index <= 8; index += 1) {
      const name = `backup-automatico-2020-01-0${index}_0000.zip`
      writeFileSync(join(backupsDir, name), 'antigo')
      const oldDate = new Date(2020, 0, index)
      utimesSync(join(backupsDir, name), oldDate, oldDate)
      oldNames.push(name)
    }

    await expect(runAutomaticBackup(db, tempDir)).resolves.toBe(true)

    const remaining = readdirSync(backupsDir)
      .filter((name) => name.startsWith('backup-automatico-'))
      .sort()
    expect(remaining).toHaveLength(7)
    expect(remaining).not.toContain(oldNames[0])
    expect(remaining).not.toContain(oldNames[1])

    await expect(runAutomaticBackup(db, tempDir)).resolves.toBe(false)
    expect(
      readdirSync(backupsDir).filter((name) => name.startsWith('backup-automatico-'))
    ).toHaveLength(7)
  })

  it('prunes pre-restore safety copies keeping the newest three', async () => {
    const safetyNames: string[] = []
    for (let index = 1; index <= 5; index += 1) {
      const name = `gestor-before-restore-2020-01-0${index}_0000.db`
      writeFileSync(join(tempDir, name), 'copia')
      const date = new Date(2020, 0, index)
      utimesSync(join(tempDir, name), date, date)
      safetyNames.push(name)
    }

    await runAutomaticBackup(db, tempDir)

    const remaining = readdirSync(tempDir)
      .filter((name) => name.startsWith('gestor-before-restore-'))
      .sort()
    expect(remaining).toEqual(safetyNames.slice(2))
  })

  it('rejects saving inside attachment directories or overwriting gestor.db', async () => {
    const docDir = join(tempDir, 'project-documents')
    mkdirSync(docDir, { recursive: true })

    dialogResult.value = { canceled: false, filePath: join(docDir, 'backup.zip') }
    await expect(getBackupHandler()({})).rejects.toThrow()

    dialogResult.value = { canceled: false, filePath: join(tempDir, 'gestor.db') }
    await expect(getBackupHandler()({})).rejects.toThrow()
  })
})

describe('restoreBackupArchive', () => {
  function createDatabaseAt(filePath: string, projectName: string): Database.Database {
    const database = new Database(filePath)
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE collaborators (id INTEGER PRIMARY KEY);
      CREATE TABLE daily_activities (id INTEGER PRIMARY KEY);
      CREATE TABLE project_expenses (id INTEGER PRIMARY KEY);
      CREATE TABLE quotations (id INTEGER PRIMARY KEY);
      CREATE TABLE bureaucratic_steps (id INTEGER PRIMARY KEY);
      CREATE TABLE project_references (id INTEGER PRIMARY KEY);
    `)
    database.prepare('INSERT INTO projects (name) VALUES (?)').run(projectName)
    return database
  }

  it('restores the database and attachment folders from a backup ZIP', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'gestor-restore-test-'))
    try {
      const sourceDir = join(rootDir, 'source')
      mkdirSync(join(sourceDir, 'project-documents', '1'), { recursive: true })
      writeFileSync(join(sourceDir, 'project-documents', '1', 'nota.pdf'), '%PDF-nova')
      const sourceDatabase = createDatabaseAt(join(sourceDir, 'gestor.db'), 'Projeto do Backup')
      const zipPath = join(rootDir, 'backup.zip')
      await createBackupArchive(sourceDatabase, sourceDir, zipPath)
      sourceDatabase.close()

      const targetDir = join(rootDir, 'target')
      mkdirSync(join(targetDir, 'project-documents', '1'), { recursive: true })
      writeFileSync(join(targetDir, 'project-documents', '1', 'velho.pdf'), '%PDF-velha')
      const targetDatabase = createDatabaseAt(join(targetDir, 'gestor.db'), 'Projeto Atual')

      let restarted = false
      await restoreBackupArchive(targetDatabase, targetDir, zipPath, () => {
        restarted = true
      })

      expect(restarted).toBe(true)
      expect(() => targetDatabase.prepare('SELECT 1')).toThrow()

      const restoredDatabase = new Database(join(targetDir, 'gestor.db'), { readonly: true })
      const names = restoredDatabase
        .prepare<[], { name: string }>('SELECT name FROM projects')
        .all()
        .map((row) => row.name)
      restoredDatabase.close()
      expect(names).toEqual(['Projeto do Backup'])

      expect(existsSync(join(targetDir, 'project-documents', '1', 'nota.pdf'))).toBe(true)
      expect(existsSync(join(targetDir, 'project-documents', '1', 'velho.pdf'))).toBe(false)
      expect(readdirSync(targetDir).some((name) => name.startsWith('gestor-before-restore-'))).toBe(
        true
      )
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects an invalid archive without closing the current database', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'gestor-restore-invalid-'))
    const targetDatabase = createDatabaseAt(join(rootDir, 'gestor.db'), 'Projeto Atual')
    try {
      const invalidZipPath = join(rootDir, 'nao-e-zip.zip')
      writeFileSync(invalidZipPath, 'isto nao eh um zip')

      await expect(
        restoreBackupArchive(targetDatabase, rootDir, invalidZipPath, () => undefined)
      ).rejects.toThrow()

      const count = targetDatabase
        .prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM projects')
        .get()
      expect(count?.n).toBe(1)
    } finally {
      try {
        targetDatabase.close()
      } catch {
        // Already closed by a successful restore swap.
      }
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('validates backup entry paths', () => {
    expect(validateBackupEntryPath('gestor.db')).toBe('gestor.db')
    expect(validateBackupEntryPath('project-documents/1/nota.pdf')).toBe(
      'project-documents/1/nota.pdf'
    )
    expect(validateBackupEntryPath('project-references/')).toBeNull()
    expect(() => validateBackupEntryPath('../evil.txt')).toThrow()
    expect(() => validateBackupEntryPath('project-documents/../../evil.txt')).toThrow()
    expect(() => validateBackupEntryPath('outra-pasta/arquivo.txt')).toThrow()
    expect(() => validateBackupEntryPath('/absoluto.txt')).toThrow()
  })

  it('rejects extraction above the configured size limit without touching the current database', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'gestor-restore-limit-'))
    const targetDatabase = createDatabaseAt(join(rootDir, 'gestor.db'), 'Projeto Atual')
    try {
      const sourceDir = join(rootDir, 'source')
      mkdirSync(sourceDir, { recursive: true })
      const sourceDatabase = createDatabaseAt(join(sourceDir, 'gestor.db'), 'Projeto do Backup')
      const zipPath = join(rootDir, 'backup.zip')
      await createBackupArchive(sourceDatabase, sourceDir, zipPath)
      sourceDatabase.close()

      await expect(
        restoreBackupArchive(targetDatabase, rootDir, zipPath, () => undefined, {
          maximumBytes: 10
        })
      ).rejects.toThrow('excede o limite de tamanho')

      const count = targetDatabase
        .prepare<[], { n: number }>('SELECT COUNT(*) AS n FROM projects')
        .get()
      expect(count?.n).toBe(1)
    } finally {
      try {
        targetDatabase.close()
      } catch {
        // Already closed by a successful restore swap.
      }
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('rejects extraction above the configured entry limit', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'gestor-restore-entries-'))
    try {
      const sourceDir = join(rootDir, 'source')
      mkdirSync(join(sourceDir, 'project-documents', '1'), { recursive: true })
      writeFileSync(join(sourceDir, 'project-documents', '1', 'nota.pdf'), '%PDF-nota')
      const sourceDatabase = createDatabaseAt(join(sourceDir, 'gestor.db'), 'Projeto do Backup')
      const zipPath = join(rootDir, 'backup.zip')
      await createBackupArchive(sourceDatabase, sourceDir, zipPath)
      sourceDatabase.close()

      const extractionDir = join(rootDir, 'extracted')
      mkdirSync(extractionDir, { recursive: true })
      await expect(
        extractBackupArchive(zipPath, extractionDir, { maximumEntries: 1 })
      ).rejects.toThrow('excede o limite de 1 entradas')
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('handler asks for confirmation naming the file and safety copy, and honors cancel', async () => {
    const rootDir = mkdtempSync(join(tmpdir(), 'gestor-restore-handler-'))
    try {
      const sourceDir = join(rootDir, 'source')
      mkdirSync(sourceDir, { recursive: true })
      const sourceDatabase = createDatabaseAt(join(sourceDir, 'gestor.db'), 'Projeto do Backup')
      const zipPath = join(rootDir, 'backup-escolhido.zip')
      await createBackupArchive(sourceDatabase, sourceDir, zipPath)
      sourceDatabase.close()

      const targetDir = join(rootDir, 'target')
      mkdirSync(targetDir, { recursive: true })
      const targetDatabase = createDatabaseAt(join(targetDir, 'gestor.db'), 'Projeto Atual')
      userDataPath.value = targetDir
      ipcHandlers.clear()
      registerBackupHandlers(targetDatabase)

      openDialogResult.value = { canceled: false, filePaths: [zipPath] }
      messageBoxResult.value = { response: 1 }
      lastMessageBoxOptions.value = null

      const handler = ipcHandlers.get('app:restore-database')
      if (!handler) throw new Error('Handler app:restore-database não registrado.')
      const result = await handler({})

      expect(result).toBe(false)
      const messageBoxOptions = lastMessageBoxOptions.value as {
        message?: string
        detail?: string
      } | null
      expect(messageBoxOptions?.message).toContain('backup-escolhido.zip')
      expect(messageBoxOptions?.detail).toContain('gestor-before-restore-')
      expect(
        targetDatabase.prepare<[], { name: string }>('SELECT name FROM projects').get()?.name
      ).toBe('Projeto Atual')
      targetDatabase.close()
    } finally {
      rmSync(rootDir, { recursive: true, force: true })
    }
  })
})
