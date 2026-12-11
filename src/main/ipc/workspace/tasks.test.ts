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

import { registerCollaboratorTaskHandlers } from './tasks'

describe('collaborator tasks delete IPC', () => {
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
      CREATE TABLE collaborator_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        due_date TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1);
      INSERT INTO collaborators (id, name, default_hourly_rate) VALUES (2, 'Ana Souza', 50);
      INSERT INTO project_collaborators (project_id, collaborator_id) VALUES (1, 2);
    `)
    registerCollaboratorTaskHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function createTask(): { id: number } {
    const createHandler = ipcHandlers.get('collaborator-tasks:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    return createHandler(
      {},
      {
        project_id: 1,
        collaborator_id: 2,
        title: 'Revisar desenho',
        description: 'Detalhes da revisão',
        due_date: '2026-01-20',
        status: 'pending'
      }
    ) as { id: number }
  }

  it('deletes a task scoped to its project', () => {
    const deleteHandler = ipcHandlers.get('collaborator-tasks:delete')
    if (!deleteHandler) throw new Error('O handler de exclusão não foi registrado.')

    const created = createTask()
    deleteHandler({}, { id: created.id, project_id: 1 })

    expect(database.prepare('SELECT COUNT(*) AS count FROM collaborator_tasks').get()).toEqual({
      count: 0
    })
  })

  it('rejects deleting a task from another project and invalid payloads', () => {
    const deleteHandler = ipcHandlers.get('collaborator-tasks:delete')
    if (!deleteHandler) throw new Error('O handler de exclusão não foi registrado.')

    const created = createTask()

    expect(() => deleteHandler({}, { id: created.id, project_id: 999 })).toThrow(
      'não foi encontrada neste projeto'
    )
    expect(() => deleteHandler({}, { id: 0, project_id: 1 })).toThrow('inválido')
    expect(database.prepare('SELECT COUNT(*) AS count FROM collaborator_tasks').get()).toEqual({
      count: 1
    })
  })
})
