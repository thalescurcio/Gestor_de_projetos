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

import { registerDailyActivityHandlers } from './activities'

describe('daily activities import IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE collaborators (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        default_hourly_rate REAL NOT NULL
      );
      CREATE TABLE project_collaborators (
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER NOT NULL,
        PRIMARY KEY (project_id, collaborator_id)
      );
      CREATE TABLE daily_activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER,
        activity_date TEXT NOT NULL,
        start_time TEXT,
        end_time TEXT,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        hours_worked REAL NOT NULL,
        hourly_rate_snapshot REAL NOT NULL,
        total_payment REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1);
      INSERT INTO collaborators (id, name, default_hourly_rate) VALUES (2, 'Danilo Pires', 40);
      INSERT INTO project_collaborators (project_id, collaborator_id) VALUES (1, 2);
    `)
    registerDailyActivityHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  it('imports records transactionally and skips exact duplicates on later imports', () => {
    const input = {
      project_id: 1,
      collaborator_id: 2,
      activities: [
        {
          activity_date: '2025-10-17',
          title: 'Laudo técnico',
          description: 'Ajustes no laudo',
          hours_worked: 2
        },
        {
          activity_date: '2025-10-18',
          title: 'Integração MQTT',
          description: 'Integração MQTT',
          hours_worked: 3
        }
      ]
    }

    const importHandler = ipcHandlers.get('daily-activities:import')
    if (!importHandler) throw new Error('O handler de importação não foi registrado.')

    const firstImport = importHandler({}, input)
    expect(firstImport).toMatchObject({
      skipped_duplicates: 0,
      created: [{ total_payment: 80 }, { total_payment: 120 }]
    })

    const repeatedImport = importHandler({}, input)
    expect(repeatedImport).toEqual({ created: [], skipped_duplicates: 2 })
    expect(database.prepare('SELECT COUNT(*) AS count FROM daily_activities').get()).toEqual({
      count: 2
    })
  })

  it('lists activities ordered by date descending, newest first', () => {
    const createHandler = ipcHandlers.get('daily-activities:create')
    const listHandler = ipcHandlers.get('daily-activities:list')
    if (!createHandler || !listHandler)
      throw new Error('Os handlers de atividades não foram registrados.')

    const create = (activityDate: string, description: string): unknown =>
      createHandler(
        {},
        {
          project_id: 1,
          collaborator_id: 2,
          activity_date: activityDate,
          start_time: null,
          end_time: null,
          title: description,
          description,
          hours_worked: 1
        }
      )

    create('2026-01-05', 'Primeira semana')
    create('2026-01-10', 'Entrega inicial')
    create('2026-01-10', 'Entrega final')
    create('2025-12-31', 'Encerramento do ano anterior')

    const listed = listHandler({}, 1) as Array<{ activity_date: string; description: string }>
    expect(listed.map((activity) => activity.description)).toEqual([
      'Entrega final',
      'Entrega inicial',
      'Primeira semana',
      'Encerramento do ano anterior'
    ])
    expect(listed.map((activity) => activity.activity_date)).toEqual([
      '2026-01-10',
      '2026-01-10',
      '2026-01-05',
      '2025-12-31'
    ])
  })

  it('rejects invalid rows before creating any records', () => {
    const input = {
      project_id: 1,
      collaborator_id: 2,
      activities: [
        { activity_date: '2025-10-17', title: 'Válida', description: 'Válida', hours_worked: 2 },
        {
          activity_date: '2025-02-30',
          title: 'Data inválida',
          description: 'Data inválida',
          hours_worked: 1
        }
      ]
    }
    const importHandler = ipcHandlers.get('daily-activities:import')
    if (!importHandler) throw new Error('O handler de importação não foi registrado.')

    expect(() => importHandler({}, input)).toThrow('linha 3 são inválidos')
    expect(database.prepare('SELECT COUNT(*) AS count FROM daily_activities').get()).toEqual({
      count: 0
    })
  })

  it('rejects activities without a title', () => {
    const createHandler = ipcHandlers.get('daily-activities:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')

    expect(() =>
      createHandler(
        {},
        {
          project_id: 1,
          collaborator_id: 2,
          activity_date: '2026-01-05',
          start_time: null,
          end_time: null,
          title: '   ',
          description: 'Descrição preenchida',
          hours_worked: 2
        }
      )
    ).toThrow('Informe o título da atividade.')
  })

  it('deletes a daily activity scoped to its project', () => {
    const createHandler = ipcHandlers.get('daily-activities:create')
    const deleteHandler = ipcHandlers.get('daily-activities:delete')
    if (!createHandler || !deleteHandler)
      throw new Error('Os handlers de atividades não foram registrados.')

    const created = createHandler(
      {},
      {
        project_id: 1,
        collaborator_id: 2,
        activity_date: '2026-01-05',
        start_time: '14:00',
        end_time: '19:00',
        title: 'Exclusão',
        description: 'Atividade para excluir',
        hours_worked: 5
      }
    ) as { id: number }

    deleteHandler({}, { id: created.id, project_id: 1 })

    expect(database.prepare('SELECT COUNT(*) AS count FROM daily_activities').get()).toEqual({
      count: 0
    })
  })

  it('rejects deleting an activity from another project and invalid payloads', () => {
    const createHandler = ipcHandlers.get('daily-activities:create')
    const deleteHandler = ipcHandlers.get('daily-activities:delete')
    if (!createHandler || !deleteHandler)
      throw new Error('Os handlers de atividades não foram registrados.')

    const created = createHandler(
      {},
      {
        project_id: 1,
        collaborator_id: 2,
        activity_date: '2026-01-05',
        start_time: null,
        end_time: null,
        title: 'Protegida',
        description: 'Atividade protegida',
        hours_worked: 1
      }
    ) as { id: number }

    expect(() => deleteHandler({}, { id: created.id, project_id: 999 })).toThrow(
      'não foi encontrado neste projeto'
    )
    expect(() => deleteHandler({}, { id: 'x', project_id: 1 })).toThrow('inválido')
    expect(database.prepare('SELECT COUNT(*) AS count FROM daily_activities').get()).toEqual({
      count: 1
    })
  })

  it('rejects activities with an invalid or partial time range', () => {
    const createHandler = ipcHandlers.get('daily-activities:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    const base = {
      project_id: 1,
      collaborator_id: 2,
      activity_date: '2026-01-05',
      title: 'Atividade',
      description: 'Atividade',
      hours_worked: 2
    }
    expect(() => createHandler({}, { ...base, start_time: '14:00', end_time: null })).toThrow(
      'inválidos'
    )
    expect(() => createHandler({}, { ...base, start_time: '19:00', end_time: '14:00' })).toThrow(
      'inválidos'
    )
    expect(database.prepare('SELECT COUNT(*) AS count FROM daily_activities').get()).toEqual({
      count: 0
    })
  })
})
