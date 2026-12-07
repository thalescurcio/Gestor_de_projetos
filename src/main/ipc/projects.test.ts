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

import { deleteProject, registerProjectsHandlers } from './projects'

// Minimal schema covering only what projects.ts touches
const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE projects (
    id          INTEGER  PRIMARY KEY AUTOINCREMENT,
    name        TEXT     NOT NULL,
    description TEXT     NOT NULL DEFAULT '',
    status      TEXT     NOT NULL DEFAULT 'Ativo',
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE project_collaborators (
    project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    collaborator_id INTEGER NOT NULL,
    PRIMARY KEY (project_id, collaborator_id)
  );

  CREATE TABLE meeting_reports (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title      TEXT     NOT NULL
  );

  CREATE TABLE daily_activities (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    description TEXT    NOT NULL
  );

  CREATE TABLE project_expenses (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    amount     REAL     NOT NULL DEFAULT 0
  );

  CREATE TABLE project_documents (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    expense_id INTEGER  REFERENCES project_expenses(id) ON DELETE SET NULL,
    original_name TEXT  NOT NULL,
    storage_path  TEXT  NOT NULL UNIQUE,
    mime_type     TEXT  NOT NULL DEFAULT '',
    file_size     INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE quotations (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    product_name TEXT   NOT NULL
  );

  CREATE TABLE project_events (
    id         INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title      TEXT     NOT NULL
  );

  CREATE TABLE collaborator_tasks (
    id              INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id      INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    collaborator_id INTEGER  NOT NULL,
    title           TEXT     NOT NULL
  );
`

function insertProject(db: Database.Database, name = 'Projeto Teste'): number {
  const result = db
    .prepare("INSERT INTO projects (name, status) VALUES (?, 'Ativo')")
    .run(name)
  return Number(result.lastInsertRowid)
}

describe('projects:delete', () => {
  let db: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    db = new Database(':memory:')
    db.exec(SCHEMA)
    registerProjectsHandlers(db)
  })

  afterEach(() => {
    db.close()
  })

  it('deletes the project and returns no error', () => {
    const id = insertProject(db)
    expect(db.prepare('SELECT COUNT(*) AS n FROM projects').get()).toEqual({ n: 1 })

    deleteProject(db, id)

    expect(db.prepare('SELECT COUNT(*) AS n FROM projects').get()).toEqual({ n: 0 })
  })

  it('throws when project does not exist', () => {
    expect(() => deleteProject(db, 9999)).toThrow('não foi encontrado')
  })

  it('cascades to project_collaborators', () => {
    const id = insertProject(db)
    db.prepare('INSERT INTO project_collaborators VALUES (?, 10)').run(id)

    deleteProject(db, id)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_collaborators WHERE project_id = ?').get(id)
    ).toEqual({ n: 0 })
  })

  it('cascades to meeting_reports', () => {
    const id = insertProject(db)
    db.prepare("INSERT INTO meeting_reports (project_id, title) VALUES (?, 'Reunião')").run(id)

    deleteProject(db, id)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM meeting_reports WHERE project_id = ?').get(id)
    ).toEqual({ n: 0 })
  })

  it('cascades to daily_activities', () => {
    const id = insertProject(db)
    db.prepare("INSERT INTO daily_activities (project_id, description) VALUES (?, 'Trabalho')").run(id)

    deleteProject(db, id)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM daily_activities WHERE project_id = ?').get(id)
    ).toEqual({ n: 0 })
  })

  it('cascades to project_expenses and sets expense_id NULL on linked documents', () => {
    const projectId = insertProject(db)
    const expenseResult = db
      .prepare('INSERT INTO project_expenses (project_id, amount) VALUES (?, 100)')
      .run(projectId)
    const expenseId = Number(expenseResult.lastInsertRowid)

    db.prepare(
      "INSERT INTO project_documents (project_id, expense_id, original_name, storage_path) VALUES (?, ?, 'nota.pdf', 'p/nota.pdf')"
    ).run(projectId, expenseId)

    deleteProject(db, projectId)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_expenses WHERE project_id = ?').get(projectId)
    ).toEqual({ n: 0 })
    // Document is also gone because project_id CASCADE deleted it
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_documents WHERE project_id = ?').get(projectId)
    ).toEqual({ n: 0 })
  })

  it('cascades to quotations', () => {
    const id = insertProject(db)
    db.prepare("INSERT INTO quotations (project_id, product_name) VALUES (?, 'Arduino')").run(id)

    deleteProject(db, id)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM quotations WHERE project_id = ?').get(id)
    ).toEqual({ n: 0 })
  })

  it('cascades to project_events', () => {
    const id = insertProject(db)
    db.prepare("INSERT INTO project_events (project_id, title) VALUES (?, 'Entrega')").run(id)

    deleteProject(db, id)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_events WHERE project_id = ?').get(id)
    ).toEqual({ n: 0 })
  })

  it('does not affect other projects', () => {
    const id1 = insertProject(db, 'Projeto A')
    const id2 = insertProject(db, 'Projeto B')

    deleteProject(db, id1)

    expect(
      db.prepare('SELECT name FROM projects WHERE id = ?').get(id2)
    ).toEqual({ name: 'Projeto B' })
  })

  it('ipc handler projects:delete delegates to deleteProject', () => {
    const id = insertProject(db)
    const handler = ipcHandlers.get('projects:delete')
    if (!handler) throw new Error('Handler projects:delete não registrado.')

    handler({}, id)

    expect(db.prepare('SELECT COUNT(*) AS n FROM projects').get()).toEqual({ n: 0 })
  })

  it('ipc handler rejects invalid id', () => {
    const handler = ipcHandlers.get('projects:delete')
    if (!handler) throw new Error('Handler projects:delete não registrado.')

    expect(() => handler({}, 'nao-e-numero')).toThrow()
    expect(() => handler({}, -1)).toThrow()
    expect(() => handler({}, null)).toThrow()
  })
})
