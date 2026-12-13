import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      ipcHandlers.set(channel, handler)
    }
  }
}))

import { registerCorrectionRecordHandlers } from './corrections'

describe('correction records IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE correction_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        correction_date TEXT NOT NULL,
        correction_time TEXT,
        stage TEXT NOT NULL DEFAULT 'identificada',
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1), (2);
    `)
    registerCorrectionRecordHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function createHandler(): (...args: unknown[]) => unknown {
    const handler = ipcHandlers.get('correction-records:create')
    if (!handler) throw new Error('O handler de criação não foi registrado.')
    return handler
  }

  function validInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      project_id: 1,
      correction_date: '2026-01-12',
      correction_time: '15:30',
      stage: 'em_correcao',
      title: 'Botões desalinhados',
      description: 'Botões Editar/Excluir quebraram de linha na tabela.',
      ...overrides
    }
  }

  it('creates and lists a correction with date, time and stage', () => {
    const created = createHandler()({}, validInput()) as {
      correction_date: string
      correction_time: string | null
      stage: string
    }
    expect(created.correction_date).toBe('2026-01-12')
    expect(created.correction_time).toBe('15:30')
    expect(created.stage).toBe('em_correcao')

    const listHandler = ipcHandlers.get('correction-records:list')
    if (!listHandler) throw new Error('O handler de listagem não foi registrado.')
    const listed = listHandler({}, 1) as unknown[]
    expect(listed).toHaveLength(1)
  })

  it('accepts a correction without a time', () => {
    const created = createHandler()({}, validInput({ correction_time: null })) as {
      correction_time: string | null
    }
    expect(created.correction_time).toBeNull()
  })

  it('rejects invalid stage, time, date and empty texts', () => {
    const handler = createHandler()
    expect(() => handler({}, validInput({ stage: 'desconhecida' }))).toThrow('inválidos')
    expect(() => handler({}, validInput({ correction_time: '25:00' }))).toThrow('inválidos')
    expect(() => handler({}, validInput({ correction_date: '2026-02-30' }))).toThrow('inválidos')
    expect(() => handler({}, validInput({ title: '  ' }))).toThrow('título')
    expect(() => handler({}, validInput({ description: '' }))).toThrow('correção realizada')
    expect(database.prepare('SELECT COUNT(*) AS n FROM correction_records').get()).toEqual({
      n: 0
    })
  })

  it('updates a correction and rejects deleting from another project', () => {
    const created = createHandler()({}, validInput()) as { id: number }
    const updateHandler = ipcHandlers.get('correction-records:update')
    const deleteHandler = ipcHandlers.get('correction-records:delete')
    if (!updateHandler || !deleteHandler)
      throw new Error('Os handlers de atualização/exclusão não foram registrados.')

    const updated = updateHandler({}, validInput({ id: created.id, stage: 'concluida' })) as {
      stage: string
    }
    expect(updated.stage).toBe('concluida')

    expect(() => deleteHandler({}, { id: created.id, project_id: 2 })).toThrow(
      'não foi encontrado neste projeto'
    )
    deleteHandler({}, { id: created.id, project_id: 1 })
    expect(database.prepare('SELECT COUNT(*) AS n FROM correction_records').get()).toEqual({
      n: 0
    })
  })
})
