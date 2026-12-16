import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const holder = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  tempDir: ''
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      holder.handlers.set(channel, handler)
    }
  },
  app: {
    getPath: (): string => holder.tempDir
  }
}))

import { registerReportsHandlers } from './reports'

describe('reports:generate IPC', () => {
  let database: Database.Database
  let tempDir: string

  beforeEach(() => {
    holder.handlers.clear()
    tempDir = mkdtempSync(join(tmpdir(), 'gestor-reports-test-'))
    holder.tempDir = tempDir
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE collaborators (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE project_collaborators (project_id INTEGER NOT NULL, collaborator_id INTEGER NOT NULL);
      CREATE TABLE project_expenses (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, expense_date TEXT NOT NULL,
        expense_type TEXT NOT NULL DEFAULT 'supply', service_name TEXT,
        description TEXT NOT NULL, amount REAL NOT NULL
      );
      CREATE TABLE daily_activities (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, collaborator_id INTEGER,
        activity_date TEXT NOT NULL, start_time TEXT, end_time TEXT,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        hours_worked REAL NOT NULL, total_payment REAL NOT NULL
      );
      CREATE TABLE meeting_reports (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, meeting_date TEXT NOT NULL,
        start_time TEXT, end_time TEXT,
        title TEXT NOT NULL, report TEXT NOT NULL
      );
      CREATE TABLE project_events (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, event_date TEXT NOT NULL,
        event_time TEXT NOT NULL, title TEXT NOT NULL, event_type TEXT NOT NULL
      );
      CREATE TABLE bureaucratic_steps (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, title TEXT NOT NULL,
        status TEXT NOT NULL, due_date TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE quotations (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, product_name TEXT NOT NULL,
        platform TEXT NOT NULL, total_cost REAL NOT NULL, status TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE collaborator_tasks (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, collaborator_id INTEGER NOT NULL,
        title TEXT NOT NULL, due_date TEXT NOT NULL, status TEXT NOT NULL
      );
      CREATE TABLE correction_records (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, correction_date TEXT NOT NULL,
        correction_time TEXT, stage TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL
      );
      CREATE TABLE project_references (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, kind TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'desenvolvimento',
        title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id, name) VALUES (1, 'Projeto Alfa');
      INSERT INTO collaborators (id, name) VALUES (2, 'Ana Souza');
      INSERT INTO project_collaborators (project_id, collaborator_id) VALUES (1, 2);
      INSERT INTO project_expenses (project_id, expense_date, description, amount)
      VALUES (1, '2026-01-10', 'Parafusos', 100);
      INSERT INTO daily_activities
        (project_id, collaborator_id, activity_date, title, description, hours_worked, total_payment)
      VALUES (1, 2, '2026-01-05', 'Montagem inicial', 'Montagem inicial', 2, 100);
      INSERT INTO meeting_reports (project_id, meeting_date, title, report)
      VALUES (1, '2026-01-06', 'Kickoff', 'Ata inicial');
    `)
    registerReportsHandlers(database)
  })

  afterEach(() => {
    database.close()
    rmSync(tempDir, { recursive: true, force: true })
  })

  function generateHandler(): (...args: unknown[]) => Promise<string> {
    const handler = holder.handlers.get('reports:generate')
    if (!handler) throw new Error('O handler de relatório não foi registrado.')
    return handler as (...args: unknown[]) => Promise<string>
  }

  it('generates a PDF file from database rows', async () => {
    const filePath = await generateHandler()({}, { project_id: 1 })

    expect(existsSync(filePath)).toBe(true)
    expect(filePath).toContain(tempDir)
    const content = readFileSync(filePath)
    expect(content.subarray(0, 4).toString('utf8')).toBe('%PDF')
    expect(content.length).toBeGreaterThan(1000)
  })

  it('rejects invalid ids and unknown projects', async () => {
    await expect(generateHandler()({}, { project_id: 'um' })).rejects.toThrow('identificador')
    await expect(generateHandler()({}, { project_id: 999 })).rejects.toThrow('não foi encontrado')
    await expect(generateHandler()({}, null)).rejects.toThrow('identificador')
  })
})
