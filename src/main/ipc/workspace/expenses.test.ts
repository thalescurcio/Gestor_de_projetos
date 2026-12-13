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

import { deleteProjectExpense, registerProjectExpenseHandlers } from './expenses'

const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );

  CREATE TABLE project_expenses (
    id              INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id      INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    expense_date    TEXT     NOT NULL DEFAULT '2025-01-01',
    expense_type    TEXT     NOT NULL DEFAULT 'supply',
    description     TEXT     NOT NULL DEFAULT '',
    justification   TEXT     NOT NULL DEFAULT '',
    amount          REAL     NOT NULL DEFAULT 0,
    third_party_name TEXT,
    service_name    TEXT,
    created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE project_documents (
    id            INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id    INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    expense_id    INTEGER  REFERENCES project_expenses(id) ON DELETE SET NULL,
    original_name TEXT     NOT NULL,
    storage_path  TEXT     NOT NULL UNIQUE,
    mime_type     TEXT     NOT NULL DEFAULT '',
    file_size     INTEGER  NOT NULL DEFAULT 0
  );
`

function insertProject(db: Database.Database): number {
  return Number(db.prepare("INSERT INTO projects (name) VALUES ('Projeto')").run().lastInsertRowid)
}

function insertExpense(db: Database.Database, projectId: number, amount = 100): number {
  return Number(
    db
      .prepare(
        `INSERT INTO project_expenses (project_id, amount, description, justification)
         VALUES (?, ?, 'Teste', 'Justificativa')`
      )
      .run(projectId, amount).lastInsertRowid
  )
}

function insertDocument(
  db: Database.Database,
  projectId: number,
  expenseId: number | null,
  name: string
): number {
  return Number(
    db
      .prepare(
        `INSERT INTO project_documents (project_id, expense_id, original_name, storage_path)
         VALUES (?, ?, ?, ?)`
      )
      .run(projectId, expenseId, name, `docs/${name}`).lastInsertRowid
  )
}

describe('project-expenses:delete', () => {
  let db: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    db = new Database(':memory:')
    db.exec(SCHEMA)
    registerProjectExpenseHandlers(db)
  })

  afterEach(() => {
    db.close()
  })

  it('deletes the expense', () => {
    const projectId = insertProject(db)
    const expenseId = insertExpense(db, projectId)

    deleteProjectExpense(db, expenseId, projectId)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_expenses WHERE id = ?').get(expenseId)
    ).toEqual({ n: 0 })
  })

  it('throws when expense does not exist', () => {
    const projectId = insertProject(db)
    expect(() => deleteProjectExpense(db, 9999, projectId)).toThrow('não foi encontrada')
  })

  it('throws when expense belongs to another project', () => {
    const projectA = insertProject(db)
    const projectB = insertProject(db)
    const expenseId = insertExpense(db, projectA)

    // Trying to delete expense of project A using project B's id must fail
    expect(() => deleteProjectExpense(db, expenseId, projectB)).toThrow('não foi encontrada')
    // The expense must still exist
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_expenses WHERE id = ?').get(expenseId)
    ).toEqual({ n: 1 })
  })

  it('sets expense_id to NULL on linked documents (ON DELETE SET NULL)', () => {
    const projectId = insertProject(db)
    const expenseId = insertExpense(db, projectId)
    const docId = insertDocument(db, projectId, expenseId, 'nota.pdf')

    deleteProjectExpense(db, expenseId, projectId)

    const doc = db
      .prepare<[number], { expense_id: number | null }>(
        'SELECT expense_id FROM project_documents WHERE id = ?'
      )
      .get(docId)
    expect(doc).not.toBeNull()
    expect(doc!.expense_id).toBeNull()
  })

  it('does not delete documents themselves — only unlinks them', () => {
    const projectId = insertProject(db)
    const expenseId = insertExpense(db, projectId)
    insertDocument(db, projectId, expenseId, 'comprovante.pdf')

    deleteProjectExpense(db, expenseId, projectId)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_documents WHERE project_id = ?').get(projectId)
    ).toEqual({ n: 1 })
  })

  it('does not affect expenses of other projects', () => {
    const projectA = insertProject(db)
    const projectB = insertProject(db)
    const expenseA = insertExpense(db, projectA)
    const expenseB = insertExpense(db, projectB)

    deleteProjectExpense(db, expenseA, projectA)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_expenses WHERE id = ?').get(expenseB)
    ).toEqual({ n: 1 })
  })

  it('ipc handler project-expenses:delete delegates correctly', () => {
    const projectId = insertProject(db)
    const expenseId = insertExpense(db, projectId)
    const handler = ipcHandlers.get('project-expenses:delete')
    if (!handler) throw new Error('Handler project-expenses:delete não registrado.')

    handler({}, { id: expenseId, project_id: projectId })

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM project_expenses WHERE id = ?').get(expenseId)
    ).toEqual({ n: 0 })
  })

  it('ipc handler rejects invalid payload', () => {
    const handler = ipcHandlers.get('project-expenses:delete')
    if (!handler) throw new Error('Handler project-expenses:delete não registrado.')

    expect(() => handler({}, null)).toThrow()
    expect(() => handler({}, { id: 'abc', project_id: 1 })).toThrow()
    expect(() => handler({}, { id: 1, project_id: -5 })).toThrow()
  })
})

describe('project-expenses:create validation', () => {
  let db: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    db = new Database(':memory:')
    db.exec(SCHEMA)
    registerProjectExpenseHandlers(db)
  })

  afterEach(() => {
    db.close()
  })

  function validInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      project_id: insertProject(db),
      expense_date: '2026-01-10',
      expense_type: 'supply',
      description: 'Parafusos',
      justification: 'Fixação',
      amount: 10.125,
      third_party_name: null,
      service_name: null,
      ...overrides
    }
  }

  it('rounds the amount to cents like quotations do', () => {
    const handler = ipcHandlers.get('project-expenses:create')
    if (!handler) throw new Error('Handler project-expenses:create não registrado.')

    const created = handler({}, validInput()) as { amount: number }
    expect(created.amount).toBe(10.13)
  })

  it('rejects amounts and texts above the limits', () => {
    const handler = ipcHandlers.get('project-expenses:create')
    if (!handler) throw new Error('Handler project-expenses:create não registrado.')

    expect(() => handler({}, validInput({ amount: 1000000000 }))).toThrow('excede o limite')
    expect(() => handler({}, validInput({ description: 'x'.repeat(2001) }))).toThrow(
      'excede o limite de 2000 caracteres'
    )
  })

  it('creates a monthly subscription expense with its service name', () => {
    const handler = ipcHandlers.get('project-expenses:create')
    if (!handler) throw new Error('Handler project-expenses:create não registrado.')

    const created = handler(
      {},
      validInput({
        expense_type: 'subscription',
        expense_date: '2026-01-10',
        description: 'Assinatura mensal',
        amount: 49.9,
        service_name: 'Google Workspace'
      })
    ) as { expense_type: string; service_name: string | null; amount: number }

    expect(created.expense_type).toBe('subscription')
    expect(created.service_name).toBe('Google Workspace')
    expect(created.amount).toBe(49.9)
  })

  it('creates a documentation expense without third-party or service names', () => {
    const handler = ipcHandlers.get('project-expenses:create')
    if (!handler) throw new Error('Handler project-expenses:create não registrado.')

    const created = handler(
      {},
      validInput({
        expense_type: 'documentation',
        expense_date: '2026-01-15',
        description: 'Taxa de registro no cartório',
        justification: 'Registro do contrato social',
        amount: 250,
        third_party_name: 'Terceiro qualquer',
        service_name: 'Serviço qualquer'
      })
    ) as {
      expense_type: string
      third_party_name: string | null
      service_name: string | null
      amount: number
    }

    expect(created.expense_type).toBe('documentation')
    expect(created.third_party_name).toBeNull()
    expect(created.service_name).toBeNull()
    expect(created.amount).toBe(250)
  })

  it('rejects a subscription without a service name', () => {
    const handler = ipcHandlers.get('project-expenses:create')
    if (!handler) throw new Error('Handler project-expenses:create não registrado.')

    expect(() =>
      handler(
        {},
        validInput({ expense_type: 'subscription', service_name: '  ', third_party_name: null })
      )
    ).toThrow('serviço da assinatura')
    expect(() =>
      handler({}, validInput({ expense_type: 'subscription', service_name: null }))
    ).toThrow('serviço da assinatura')
  })
})
