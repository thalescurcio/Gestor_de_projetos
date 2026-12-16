import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import globalSearchMigration from '../db/migrations/009_global_search.sql?raw'
import renameBureaucraticMigration from '../db/migrations/011_rename_bureaucratic.sql?raw'
import globalSearchExpansionMigration from '../db/migrations/017_global_search_expansion.sql?raw'
import dailyActivityTitleMigration from '../db/migrations/023_daily_activity_title.sql?raw'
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
        collaborator_id INTEGER,
        original_name TEXT NOT NULL
      );
      CREATE TABLE project_expenses (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        description TEXT NOT NULL
      );
      CREATE TABLE meeting_reports (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        report TEXT NOT NULL
      );
      CREATE TABLE collaborators (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL
      );
      CREATE TABLE project_collaborators (
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER NOT NULL
      );
      CREATE TABLE daily_activities (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER,
        activity_date TEXT NOT NULL,
        description TEXT NOT NULL,
        hours_worked REAL NOT NULL DEFAULT 0
      );
      CREATE TABLE collaborator_tasks (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        collaborator_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        due_date TEXT NOT NULL
      );
      CREATE TABLE project_events (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        event_date TEXT NOT NULL,
        event_time TEXT NOT NULL
      );
      CREATE TABLE quotations (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        platform TEXT NOT NULL
      );
      CREATE TABLE project_references (
        id INTEGER PRIMARY KEY,
        project_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        url TEXT,
        original_name TEXT
      );
    `)
    database.exec(globalSearchMigration)
    database.exec(renameBureaucraticMigration)
    database.exec(globalSearchExpansionMigration)
    database.exec(dailyActivityTitleMigration)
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
          subtitle: null,
          collaboratorId: null,
          eventDate: null,
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ],
      expenses: [
        {
          id: 1,
          title: 'Taxa da patente',
          subtitle: null,
          collaboratorId: null,
          eventDate: null,
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ],
      bureaucraticSteps: [
        {
          id: 1,
          title: 'Enviar pedido de patente',
          subtitle: null,
          collaboratorId: null,
          eventDate: null,
          project: expect.objectContaining({ id: 1, name: 'Patente de produto' })
        }
      ],
      meetings: [],
      activities: [],
      collaborators: [],
      tasks: [],
      events: [],
      quotations: [],
      references: []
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
          subtitle: null,
          collaboratorId: null,
          eventDate: null,
          project: expect.objectContaining({ id: projectId, name: 'Projeto Alvará' })
        }
      ])
    } finally {
      migratedDb.close()
    }
  })

  it('searches meetings, activities, collaborators, tasks, events, quotations and references', () => {
    database.exec(`
      INSERT INTO collaborators (id, name, role) VALUES (7, 'Marina Motor', 'Eletricista');
      INSERT INTO project_collaborators (project_id, collaborator_id) VALUES (1, 7);
      INSERT INTO meeting_reports (id, project_id, title, report)
      VALUES (1, 1, 'Reunião do motor', 'Discutido o motor principal');
      INSERT INTO daily_activities (id, project_id, collaborator_id, activity_date, title, description)
      VALUES (1, 1, 7, '2026-01-05', 'Montagem do motor', 'Detalhes da montagem do motor');
      INSERT INTO collaborator_tasks (id, project_id, collaborator_id, title, description, due_date)
      VALUES (1, 1, 7, 'Testar motor', 'Bancada', '2026-01-20');
      INSERT INTO project_events (id, project_id, title, description, event_date, event_time)
      VALUES (1, 1, 'Entrega do motor', 'Cliente', '2026-02-01', '10:00');
      INSERT INTO quotations (id, project_id, product_name, platform)
      VALUES (1, 1, 'Motor 24V', 'Loja Exemplo');
      INSERT INTO project_references (id, project_id, title, url, original_name)
      VALUES (1, 1, 'Manual do motor', 'https://example.com/manual', NULL);
    `)

    const results = searchGlobalDatabase(database, 'motor')

    expect(results.meetings).toMatchObject([{ id: 1, title: 'Reunião do motor' }])
    expect(results.activities).toMatchObject([
      { id: 1, title: 'Montagem do motor', collaboratorId: 7 }
    ])
    expect(results.collaborators).toMatchObject([
      { id: 7, title: 'Marina Motor', subtitle: 'Eletricista', collaboratorId: 7 }
    ])
    expect(results.tasks).toMatchObject([{ id: 1, title: 'Testar motor', collaboratorId: 7 }])
    expect(results.events).toMatchObject([
      { id: 1, title: 'Entrega do motor', eventDate: '2026-02-01' }
    ])
    expect(results.quotations).toMatchObject([
      { id: 1, title: 'Motor 24V', subtitle: 'Loja Exemplo' }
    ])
    expect(results.references).toMatchObject([{ id: 1, title: 'Manual do motor' }])
  })
})
