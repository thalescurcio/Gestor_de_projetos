import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { searchGlobalDatabase } from '../utils/global-search'

const maxSearchLength = 100

export function registerGlobalSearchHandlers(database: Database.Database): void {
  ipcMain.handle('app:global-search', (_event, value: unknown) => {
    if (typeof value !== 'string' || value.length > maxSearchLength) {
      throw new Error('O termo da busca é inválido.')
    }

    return searchGlobalDatabase(database, value.trim())
  })
}
