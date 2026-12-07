import Database from 'better-sqlite3'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())
const userDataPath = vi.hoisted(() => ({ value: '' }))
const dialogResult = vi.hoisted(() => ({
  value: { canceled: false, filePath: '' } as { canceled: boolean; filePath?: string }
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
    getPath: (): string => userDataPath.value
  },
  dialog: {
    showSaveDialog: async (options: {
      title?: string
      defaultPath?: string
    }): Promise<{ canceled: boolean; filePath?: string }> => {
      lastSaveDialogOptions.value = options
      return dialogResult.value
    }
  }
}))

import { registerBackupHandlers } from './backup'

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

  it('rejects saving inside attachment directories or overwriting gestor.db', async () => {
    const docDir = join(tempDir, 'project-documents')
    mkdirSync(docDir, { recursive: true })

    dialogResult.value = { canceled: false, filePath: join(docDir, 'backup.zip') }
    await expect(getBackupHandler()({})).rejects.toThrow()

    dialogResult.value = { canceled: false, filePath: join(tempDir, 'gestor.db') }
    await expect(getBackupHandler()({})).rejects.toThrow()
  })
})
