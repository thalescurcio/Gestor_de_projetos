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

import { registerProjectEventHandlers } from './events'

describe('project events update IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE project_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        event_date TEXT NOT NULL,
        event_time TEXT NOT NULL,
        event_type TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1);
    `)
    registerProjectEventHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function createEvent(): { id: number } {
    const createHandler = ipcHandlers.get('events:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    return createHandler(
      {},
      {
        project_id: 1,
        title: 'Reunião com cliente',
        description: 'Alinhamento inicial',
        event_date: '2026-01-10',
        event_time: '09:00',
        event_type: 'reuniao'
      }
    ) as { id: number }
  }

  it('updates an event title, date and time', () => {
    const updateHandler = ipcHandlers.get('events:update')
    if (!updateHandler) throw new Error('O handler de atualização não foi registrado.')

    const created = createEvent()
    const updated = updateHandler(
      {},
      {
        id: created.id,
        project_id: 1,
        title: 'Reunião remarcada',
        description: 'Novo horário',
        event_date: '2026-01-12',
        event_time: '14:30',
        event_type: 'prazo'
      }
    ) as { title: string; event_date: string; event_time: string; event_type: string }

    expect(updated).toMatchObject({
      title: 'Reunião remarcada',
      event_date: '2026-01-12',
      event_time: '14:30',
      event_type: 'prazo'
    })
  })

  it('rejects updates in another project and invalid payloads', () => {
    const updateHandler = ipcHandlers.get('events:update')
    if (!updateHandler) throw new Error('O handler de atualização não foi registrado.')

    const created = createEvent()
    const base = {
      id: created.id,
      title: 'Título',
      description: '',
      event_date: '2026-01-12',
      event_time: '10:00',
      event_type: 'reuniao'
    }

    expect(() => updateHandler({}, { ...base, project_id: 999 })).toThrow('não foi encontrado')
    expect(() => updateHandler({}, { ...base, project_id: 1, event_time: '25:00' })).toThrow(
      'inválidos'
    )
    expect(() => updateHandler({}, { ...base, project_id: 1, title: '  ' })).toThrow(
      'título do evento'
    )
  })
})
