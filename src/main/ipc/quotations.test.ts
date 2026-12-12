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

import { registerQuotationsHandlers } from './quotations'

describe('quotations update IPC', () => {
  let database: Database.Database

  beforeEach(() => {
    ipcHandlers.clear()
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (id INTEGER PRIMARY KEY);
      CREATE TABLE quotations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        platform TEXT NOT NULL,
        product_price REAL NOT NULL,
        shipping_cost REAL NOT NULL,
        total_cost REAL NOT NULL,
        delivery_cep TEXT NOT NULL,
        url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'quoted',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO projects (id) VALUES (1);
    `)
    registerQuotationsHandlers(database)
  })

  afterEach(() => {
    database.close()
  })

  function createQuotation(): { id: number } {
    const createHandler = ipcHandlers.get('quotations:create')
    if (!createHandler) throw new Error('O handler de criação não foi registrado.')
    return createHandler(
      {},
      {
        project_id: 1,
        product_name: 'Motor 24V',
        platform: 'Loja Exemplo',
        product_price: 100,
        shipping_cost: 20,
        delivery_cep: '01001000',
        url: 'https://example.com/motor'
      }
    ) as { id: number }
  }

  it('updates prices, status and recomputes the total', () => {
    const updateHandler = ipcHandlers.get('quotations:update')
    if (!updateHandler) throw new Error('O handler de atualização não foi registrado.')

    const created = createQuotation()
    const updated = updateHandler(
      {},
      {
        id: created.id,
        project_id: 1,
        product_name: 'Motor 24V',
        platform: 'Loja Exemplo',
        product_price: 90.5,
        shipping_cost: 15.25,
        delivery_cep: '01001000',
        url: 'https://example.com/motor',
        status: 'ordered'
      }
    ) as { status: string; total_cost: number }

    expect(updated.status).toBe('ordered')
    expect(updated.total_cost).toBe(105.75)
  })

  it('rejects invalid status, wrong project and invalid prices', () => {
    const updateHandler = ipcHandlers.get('quotations:update')
    if (!updateHandler) throw new Error('O handler de atualização não foi registrado.')

    const created = createQuotation()
    const base = {
      id: created.id,
      product_name: 'Motor 24V',
      platform: 'Loja Exemplo',
      product_price: 100,
      shipping_cost: 20,
      delivery_cep: '01001000',
      url: 'https://example.com/motor',
      status: 'quoted'
    }

    expect(() => updateHandler({}, { ...base, project_id: 1, status: 'cancelled' })).toThrow(
      'status da cotação é inválido'
    )
    database.prepare('INSERT INTO projects (id) VALUES (2)').run()
    expect(() => updateHandler({}, { ...base, project_id: 2, status: 'ordered' })).toThrow(
      'não foi encontrada'
    )
    expect(() => updateHandler({}, { ...base, project_id: 1, product_price: -1 })).toThrow(
      'maior que zero'
    )
  })
})
