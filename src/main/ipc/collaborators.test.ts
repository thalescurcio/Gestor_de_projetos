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

import { registerCollaboratorsHandlers } from './collaborators'

interface CollaboratorResult {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: boolean
}

describe('collaborators IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE collaborators (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        default_hourly_rate REAL NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1
      );
    `)
    registerCollaboratorsHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function handler(channel: string): (...args: unknown[]) => unknown {
    const found = ipcHandlers.get(channel)
    if (!found) throw new Error(`Handler ${channel} não registrado.`)
    return found
  }

  function validInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      role: 'Eletricista',
      default_hourly_rate: 50,
      is_active: true,
      ...overrides
    }
  }

  it('creates and lists collaborators ordered by name', () => {
    handler('collaborators:create')({}, validInput({ name: 'Bruno Lima' }))
    handler('collaborators:create')({}, validInput())

    const listed = handler('collaborators:list')({}) as CollaboratorResult[]
    expect(listed.map((collaborator) => collaborator.name)).toEqual(['Ana Souza', 'Bruno Lima'])
    expect(listed[0]?.is_active).toBe(true)
  })

  it('updates rate and active status', () => {
    const created = handler('collaborators:create')({}, validInput()) as CollaboratorResult

    const updated = handler('collaborators:update')(
      {},
      {
        ...validInput({
          default_hourly_rate: 75,
          is_active: false,
          id: created.id
        })
      }
    ) as CollaboratorResult

    expect(updated.default_hourly_rate).toBe(75)
    expect(updated.is_active).toBe(false)
  })

  it('rejects invalid data and unknown collaborators', () => {
    expect(() => handler('collaborators:create')({}, validInput({ email: 'sem-arroba' }))).toThrow(
      'e-mail válido'
    )
    expect(() => handler('collaborators:create')({}, validInput({ name: '  ' }))).toThrow(
      'nome do colaborador'
    )
    expect(() =>
      handler('collaborators:create')({}, validInput({ name: 'x'.repeat(201) }))
    ).toThrow('excede o limite')
    expect(() => handler('collaborators:update')({}, validInput({ id: 999 }))).toThrow(
      'não foi encontrado'
    )
  })
})
