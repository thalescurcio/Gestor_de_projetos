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

import { registerMeetingReportHandlers } from './meetings'

describe('meeting reports delete IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE meeting_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        meeting_date TEXT NOT NULL,
        start_time TEXT,
        end_time TEXT,
        title TEXT NOT NULL,
        report TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1);
    `)
    registerMeetingReportHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function createReport(): { id: number } {
    const createHandler = ipcHandlers.get('meeting-reports:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    return createHandler(
      {},
      {
        project_id: 1,
        meeting_date: '2026-01-05',
        start_time: '14:00',
        end_time: '19:00',
        title: 'Reunião de alinhamento',
        report: 'Pontos discutidos.'
      }
    ) as { id: number }
  }

  it('deletes a meeting report scoped to its project', () => {
    const deleteHandler = ipcHandlers.get('meeting-reports:delete')
    if (!deleteHandler) throw new Error('O handler de exclusão não foi registrado.')

    const created = createReport()
    deleteHandler({}, { id: created.id, project_id: 1 })

    expect(database.prepare('SELECT COUNT(*) AS count FROM meeting_reports').get()).toEqual({
      count: 0
    })
  })

  it('rejects deleting a report from another project and invalid payloads', () => {
    const deleteHandler = ipcHandlers.get('meeting-reports:delete')
    if (!deleteHandler) throw new Error('O handler de exclusão não foi registrado.')

    const created = createReport()

    expect(() => deleteHandler({}, { id: created.id, project_id: 999 })).toThrow(
      'não foi encontrado neste projeto'
    )
    expect(() => deleteHandler({}, null)).toThrow('inválidos')
    expect(database.prepare('SELECT COUNT(*) AS count FROM meeting_reports').get()).toEqual({
      count: 1
    })
  })

  it('persists start and end times in HH:MM format', () => {
    const created = createReport() as unknown as {
      id: number
      start_time: string | null
      end_time: string | null
    }
    expect(created.start_time).toBe('14:00')
    expect(created.end_time).toBe('19:00')
  })

  it('rejects a time range where only one side is filled or end is not after start', () => {
    const createHandler = ipcHandlers.get('meeting-reports:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    const base = {
      project_id: 1,
      meeting_date: '2026-01-05',
      title: 'Reunião',
      report: 'Pontos.'
    }
    expect(() => createHandler({}, { ...base, start_time: '14:00', end_time: null })).toThrow(
      'inválidos'
    )
    expect(() => createHandler({}, { ...base, start_time: null, end_time: '19:00' })).toThrow(
      'inválidos'
    )
    expect(() => createHandler({}, { ...base, start_time: '19:00', end_time: '14:00' })).toThrow(
      'inválidos'
    )
    expect(() => createHandler({}, { ...base, start_time: '14:00', end_time: '14:00' })).toThrow(
      'inválidos'
    )
    expect(() => createHandler({}, { ...base, start_time: '25:00', end_time: '26:00' })).toThrow(
      'inválidos'
    )
  })
})
