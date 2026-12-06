import { app, dialog, ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { join, resolve } from 'node:path'

export function registerBackupHandlers(database: Database.Database): void {
  ipcMain.handle('app:backup-database', async (): Promise<boolean> => {
    const result = await dialog.showSaveDialog({
      title: 'Salvar backup do banco de dados',
      defaultPath: `backup_gestor_${getLocalDate()}.db`,
      filters: [{ name: 'Banco de dados SQLite', extensions: ['db'] }]
    })

    if (result.canceled || !result.filePath) return false

    const sourcePath = resolve(join(app.getPath('userData'), 'gestor.db'))
    const destinationPath = resolve(result.filePath)
    const isSamePath =
      process.platform === 'win32'
        ? destinationPath.toLowerCase() === sourcePath.toLowerCase()
        : destinationPath === sourcePath

    if (isSamePath) {
      throw new Error('O backup não pode substituir o banco de dados em uso.')
    }

    await database.backup(destinationPath)
    return true
  })
}

function getLocalDate(): string {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
