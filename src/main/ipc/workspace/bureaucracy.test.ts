import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BureaucraticStep } from '../../../shared/project-workspace'

const ipcHandlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>())

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, handler: (...args: unknown[]) => unknown): void => {
      ipcHandlers.set(channel, handler)
    }
  }
}))

import { registerBureaucraticStepHandlers } from './bureaucracy'

const SCHEMA = `
  PRAGMA foreign_keys = ON;

  CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL
  );

  CREATE TABLE bureaucratic_steps (
    id          INTEGER  PRIMARY KEY AUTOINCREMENT,
    project_id  INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    title       TEXT     NOT NULL,
    description TEXT     NOT NULL DEFAULT '',
    status      TEXT     NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'in_progress', 'completed')),
    due_date    TEXT,
    created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`

function insertProject(db: Database.Database, name = 'Projeto'): number {
  return Number(db.prepare('INSERT INTO projects (name) VALUES (?)').run(name).lastInsertRowid)
}

function getHandler(channel: string): (...args: unknown[]) => unknown {
  const handler = ipcHandlers.get(channel)
  if (!handler) throw new Error(`Handler ${channel} não registrado.`)
  return handler
}

describe('bureaucratic steps IPC handlers', () => {
  let db: Database.Database
  let projectId: number

  beforeEach(() => {
    ipcHandlers.clear()
    db = new Database(':memory:')
    db.exec(SCHEMA)
    registerBureaucraticStepHandlers(db)
    projectId = insertProject(db)
  })

  afterEach(() => {
    db.close()
  })

  it('creates, lists, updates, and deletes bureaucratic steps', () => {
    const created = getHandler('bureaucracy:create')(
      {},
      {
        project_id: projectId,
        title: '  Alvará de funcionamento  ',
        description: '  Protocolar na prefeitura  ',
        status: 'pending',
        due_date: '2026-12-20'
      }
    ) as BureaucraticStep

    expect(created.project_id).toBe(projectId)
    expect(created.title).toBe('Alvará de funcionamento')
    expect(created.description).toBe('Protocolar na prefeitura')
    expect(created.status).toBe('pending')
    expect(created.due_date).toBe('2026-12-20')

    const listed = getHandler('bureaucracy:list')({}, projectId) as BureaucraticStep[]
    expect(listed).toHaveLength(1)
    expect(listed[0]?.id).toBe(created.id)

    const updated = getHandler('bureaucracy:update')(
      {},
      {
        id: created.id,
        project_id: projectId,
        title: 'Alvará aprovado',
        description: '',
        status: 'completed',
        due_date: null
      }
    ) as BureaucraticStep

    expect(updated.title).toBe('Alvará aprovado')
    expect(updated.status).toBe('completed')
    expect(updated.due_date).toBeNull()

    getHandler('bureaucracy:delete')({}, { id: created.id, project_id: projectId })

    const afterDelete = getHandler('bureaucracy:list')({}, projectId) as BureaucraticStep[]
    expect(afterDelete).toHaveLength(0)
  })

  it('rejects empty title, invalid status, and invalid due_date', () => {
    expect(() =>
      getHandler('bureaucracy:create')(
        {},
        {
          project_id: projectId,
          title: '   ',
          description: '',
          status: 'pending',
          due_date: null
        }
      )
    ).toThrow()

    expect(() =>
      getHandler('bureaucracy:create')(
        {},
        {
          project_id: projectId,
          title: 'Registro INPI',
          description: '',
          status: 'invalid',
          due_date: null
        }
      )
    ).toThrow()

    expect(() =>
      getHandler('bureaucracy:create')(
        {},
        {
          project_id: projectId,
          title: 'Registro INPI',
          description: '',
          status: 'pending',
          due_date: '2026-02-31'
        }
      )
    ).toThrow()
  })

  it('enforces project scoping on update and delete', () => {
    const otherProjectId = insertProject(db, 'Outro Projeto')
    const created = getHandler('bureaucracy:create')(
      {},
      {
        project_id: projectId,
        title: 'Certificação ANATEL',
        description: '',
        status: 'in_progress',
        due_date: null
      }
    ) as BureaucraticStep

    expect(() =>
      getHandler('bureaucracy:update')(
        {},
        {
          id: created.id,
          project_id: otherProjectId,
          title: 'Alterado',
          description: '',
          status: 'completed',
          due_date: null
        }
      )
    ).toThrow()

    expect(() =>
      getHandler('bureaucracy:delete')({}, { id: created.id, project_id: otherProjectId })
    ).toThrow()
  })
})
