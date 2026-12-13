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

import { registerProjectTeamHandlers } from './team'

interface TeamMemberResult {
  id: number
  name: string
  is_active: boolean
}

describe('project team IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE collaborators (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        default_hourly_rate REAL NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE project_collaborators (
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER NOT NULL,
        assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (project_id, collaborator_id)
      );
      INSERT INTO projects (id) VALUES (1);
    `)
    registerProjectTeamHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function handler(channel: string): (...args: unknown[]) => unknown {
    const found = ipcHandlers.get(channel)
    if (!found) throw new Error(`Handler ${channel} não registrado.`)
    return found
  }

  function insertCollaborator(name: string): number {
    return Number(
      database
        .prepare(
          `INSERT INTO collaborators (name, email, role, default_hourly_rate, is_active)
           VALUES (?, ?, 'Técnica', 50, 1)`
        )
        .run(name, `${name.toLowerCase()}@exemplo.com`).lastInsertRowid
    )
  }

  it('assigns an existing collaborator once, ordered by name', () => {
    const brunoId = insertCollaborator('Bruno')
    const anaId = insertCollaborator('Ana')

    handler('project-collaborators:assign')({}, { project_id: 1, collaborator_id: brunoId })
    const listed = handler('project-collaborators:assign')(
      {},
      { project_id: 1, collaborator_id: anaId }
    ) as TeamMemberResult[]
    handler('project-collaborators:assign')({}, { project_id: 1, collaborator_id: anaId })

    expect(listed.map((member) => member.name)).toEqual(['Ana', 'Bruno'])
    const afterDuplicate = handler('project-collaborators:list')({}, 1) as TeamMemberResult[]
    expect(afterDuplicate).toHaveLength(2)
    expect(afterDuplicate[0]?.is_active).toBe(true)
  })

  it('rejects assigning a missing collaborator or project', () => {
    expect(() =>
      handler('project-collaborators:assign')({}, { project_id: 1, collaborator_id: 999 })
    ).toThrow('não foi encontrado')
    expect(() => handler('project-collaborators:list')({}, 999)).toThrow('não foi encontrado')
  })

  it('creates and assigns a new collaborator transactionally', () => {
    const listed = handler('project-collaborators:create')(
      {},
      {
        project_id: 1,
        name: 'Carla Reis',
        email: 'carla@exemplo.com',
        role: 'Mecânica',
        default_hourly_rate: 60,
        is_active: true
      }
    ) as TeamMemberResult[]

    expect(listed.map((member) => member.name)).toEqual(['Carla Reis'])

    expect(() =>
      handler('project-collaborators:create')(
        {},
        {
          project_id: 1,
          name: 'Invalido',
          email: 'invalido',
          role: 'X',
          default_hourly_rate: 10,
          is_active: true
        }
      )
    ).toThrow()
    expect(database.prepare('SELECT COUNT(*) AS n FROM collaborators').get()).toEqual({ n: 1 })
  })

  it('removes a team member and rejects removing again', () => {
    const memberId = insertCollaborator('Duda')
    handler('project-collaborators:assign')({}, { project_id: 1, collaborator_id: memberId })

    handler('project-collaborators:remove')({}, { project_id: 1, collaborator_id: memberId })
    expect(handler('project-collaborators:list')({}, 1)).toEqual([])
    expect(() =>
      handler('project-collaborators:remove')({}, { project_id: 1, collaborator_id: memberId })
    ).toThrow('não está associado')
  })
})
