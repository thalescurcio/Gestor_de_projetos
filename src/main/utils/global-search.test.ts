import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import globalSearchMigration from '../db/migrations/009_global_search.sql?raw'
import renameBureaucraticMigration from '../db/migrations/011_rename_bureaucratic.sql?raw'
import { searchGlobalDatabase } from './global-search'

describe('searchGlobalDatabase', () => {
  let database: Database.Database

  beforeEach(() => {
    database = new Database(':memory:')
    database.exec(`
      CREATE TABLE projects (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Ativo',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE project_documents (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        original_name TEXT NOT NULL
      );
      CREATE TABLE project_expenses (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        description TEXT NOT NULL
      );
    `)
    database.exec(globalSearchMigration)
    database.exec(renameBureaucraticMigration)
    database.exec(`
      INSERT INTO projects (id, name, description, status, created_at, updated_at)
      VALUES (1, 'Patente de produto', 'Projeto de teste', 'Ativo', '2026-01-01', '2026-01-01');
      INSERT INTO project_documents (id, project_id, original_name)
      VALUES (1, 1, 'Patente-final.pdf');
      INSERT INTO project_expenses (id, project_id, description)
      VALUES (1, 1, 'Taxa da patente');
      INSERT INTO bureaucratic_steps (id, project_id, title)
      VALUES (1, 1, 'Enviar pedido de patente');
    `)
  })

  afterEach(() => {
    database.close()
  })

  it('searches and groups projects, documents, expenses, and checklist steps', () => {
    expect(searchGlobalDatabase(database, 'PATÊN')).toEqual({
      projects: [
        {
          id: 1,
          name: 'Patente de produto',
          description: 'Projeto de teste',
          status: 'Ativo',
          created_at: '2026-01-01',
          updated_at: '2026-01-01'
        }
      ],
      documents: [
        {
          id: 1,
          title: 'Patente-final.pdf',
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ],
      expenses: [
        {
          id: 1,
          title: 'Taxa da patente',
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ],
      bureaucraticSteps: [
        {
          id: 1,
          title: 'Enviar pedido de patente',
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ]
    })
  })

  it('returns at most five project matches and skips too-short terms', () => {
    const insertProject = database.prepare(
      `INSERT INTO projects (name, description, status, created_at, updated_at)
       VALUES (?, '', 'active', '2026-01-01', '2026-01-01')`
    )
    for (let index = 0; index < 8; index += 1) {
      insertProject.run(`Patente ${index}`)
    }

    expect(searchGlobalDatabase(database, 'p').projects).toHaveLength(0)
    expect(searchGlobalDatabase(database, 'patente').projects).toHaveLength(5)
  })

  it('keeps the index synchronized when a searchable project name changes', () => {
    database.prepare('UPDATE projects SET name = ? WHERE id = 1').run('Novo projeto')

    expect(searchGlobalDatabase(database, 'patente').projects).toHaveLength(0)
    expect(searchGlobalDatabase(database, 'novo').projects).toHaveLength(1)
  })

  it('works against the full migrated database schema', () => {
    const migratedDb = new Database(':memory:')
    migratedDb.pragma('foreign_keys = ON')
    try {
      const migrationsDir = join(__dirname, '..', 'db', 'migrations')
      const migrationFiles = readdirSync(migrationsDir)
        .filter((file) => file.endsWith('.sql'))
        .sort()

      for (const file of migrationFiles) {
        migratedDb.exec(readFileSync(join(migrationsDir, file), 'utf-8'))
      }

      const projectResult = migratedDb
        .prepare(
          "INSERT INTO projects (name, description, status) VALUES ('Projeto Alvará', '', 'Ativo')"
        )
        .run()
      const projectId = Number(projectResult.lastInsertRowid)

      migratedDb
        .prepare(
          "INSERT INTO bureaucratic_steps (project_id, title) VALUES (?, 'Protocolar alvará')"
        )
        .run(projectId)

      const searchResult = searchGlobalDatabase(migratedDb, 'alvara')
      expect(searchResult.projects).toHaveLength(1)
      expect(searchResult.bureaucraticSteps).toEqual([
        {
          id: 1,
          title: 'Protocolar alvará',
          project: expect.objectContaining({ id: projectId, name: 'Projeto Alvará' })
        }
      ])
    } finally {
      migratedDb.close()
    }
  })
})
