import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// Read SQL migration files at test time (no Vite ?raw transform in Vitest/Node)
function sql(filename: string): string {
  return readFileSync(join(__dirname, 'migrations', filename), 'utf-8')
}

const MIGRATIONS_UP_TO_010 = [
  '001_init.sql',
  '002_collaborators.sql',
  '003_project_workspace.sql',
  '004_collaborator_tasks.sql',
  '005_quotations.sql',
  '007_activity_hours.sql',
  '008_project_events.sql',
  '009_global_search.sql',
  '010_expense_documents.sql'
]

function buildDatabaseUpTo010(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  for (const name of MIGRATIONS_UP_TO_010) {
    db.exec(sql(name))
  }
  return db
}

// ─── Migration 011: rename gerenciador1 → bureaucratic_steps ────────────────

describe('migration 011 — bureaucratic_steps', () => {
  let db: Database.Database

  beforeEach(() => {
    db = buildDatabaseUpTo010()
  })

  afterEach(() => {
    db.close()
  })

  it('gerenciador1 table exists before migration', () => {
    const row = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='gerenciador1'")
      .get()
    expect(row).not.toBeNull()
  })

  it('migrates data: rows in gerenciador1 appear in bureaucratic_steps', () => {
    // Insert a project and a gerenciador1 row before running the migration
    db.prepare("INSERT INTO projects (name, status) VALUES ('P1', 'Ativo')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )
    db.prepare("INSERT INTO gerenciador1 (project_id, title) VALUES (?, 'Alvará')").run(projectId)

    db.exec(sql('011_rename_bureaucratic.sql'))

    const step = db
      .prepare<[number], { title: string; status: string; description: string }>(
        'SELECT title, status, description FROM bureaucratic_steps WHERE project_id = ?'
      )
      .get(projectId)

    expect(step).not.toBeNull()
    expect(step!.title).toBe('Alvará')
    expect(step!.status).toBe('pending')
    expect(step!.description).toBe('')
  })

  it('gerenciador1 table is dropped after migration', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))

    const row = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='gerenciador1'")
      .get()
    expect(row).toBeUndefined()
  })

  it('bureaucratic_steps table has all required columns', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))

    const cols = db
      .prepare("PRAGMA table_info('bureaucratic_steps')")
      .all() as { name: string }[]
    const names = cols.map((c) => c.name)

    expect(names).toContain('id')
    expect(names).toContain('project_id')
    expect(names).toContain('title')
    expect(names).toContain('description')
    expect(names).toContain('status')
    expect(names).toContain('due_date')
    expect(names).toContain('created_at')
    expect(names).toContain('updated_at')
  })

  it('status CHECK constraint rejects invalid values', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))
    db.prepare("INSERT INTO projects (name, status) VALUES ('P2', 'Ativo')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )

    expect(() =>
      db
        .prepare(
          "INSERT INTO bureaucratic_steps (project_id, title, status) VALUES (?, 'X', 'invalid_status')"
        )
        .run(projectId)
    ).toThrow()
  })

  it('valid status values are accepted', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))
    db.prepare("INSERT INTO projects (name, status) VALUES ('P3', 'Ativo')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )

    for (const status of ['pending', 'in_progress', 'completed']) {
      expect(() =>
        db
          .prepare(
            `INSERT INTO bureaucratic_steps (project_id, title, status) VALUES (?, '${status}', '${status}')`
          )
          .run(projectId)
      ).not.toThrow()
    }
  })

  it('FTS bureaucratic_steps_search_fts is searchable after migration', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))
    db.prepare("INSERT INTO projects (name, status) VALUES ('P4', 'Ativo')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )
    db.prepare(
      "INSERT INTO bureaucratic_steps (project_id, title) VALUES (?, 'Licença Sanitária')"
    ).run(projectId)

    const results = db
      .prepare(
        `SELECT b.title FROM bureaucratic_steps b
         JOIN bureaucratic_steps_search_fts fts ON fts.rowid = b.id
         WHERE bureaucratic_steps_search_fts MATCH 'Licença'`
      )
      .all() as { title: string }[]

    expect(results).toHaveLength(1)
    expect(results[0].title).toBe('Licença Sanitária')
  })

  it('old gerenciador1 FTS table is gone after migration', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))

    const row = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='gerenciador1_search_fts'"
      )
      .get()
    expect(row).toBeUndefined()
  })

  it('CASCADE from projects still works on bureaucratic_steps', () => {
    db.exec(sql('011_rename_bureaucratic.sql'))
    db.prepare("INSERT INTO projects (name, status) VALUES ('P5', 'Ativo')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )
    db.prepare(
      "INSERT INTO bureaucratic_steps (project_id, title) VALUES (?, 'Passo 1')"
    ).run(projectId)

    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId)

    expect(
      db
        .prepare('SELECT COUNT(*) AS n FROM bureaucratic_steps WHERE project_id = ?')
        .get(projectId)
    ).toEqual({ n: 0 })
  })

  it('migration is idempotent when applied to empty gerenciador1', () => {
    // No rows in gerenciador1 — migration should still succeed
    expect(() => db.exec(sql('011_rename_bureaucratic.sql'))).not.toThrow()

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM bureaucratic_steps').get()
    ).toEqual({ n: 0 })
  })
})

// ─── Migration 012: normalize project status ────────────────────────────────

describe('migration 012 — normalize project status', () => {
  let db: Database.Database

  beforeEach(() => {
    db = buildDatabaseUpTo010()
    db.exec(sql('011_rename_bureaucratic.sql'))
  })

  afterEach(() => {
    db.close()
  })

  it('converts legacy English status values to Portuguese', () => {
    // Insert rows with old English status values before the migration
    db.exec(`
      INSERT INTO projects (name, status) VALUES ('A', 'active');
      INSERT INTO projects (name, status) VALUES ('B', 'paused');
      INSERT INTO projects (name, status) VALUES ('C', 'completed');
    `)

    db.exec(sql('012_normalize_project_status.sql'))

    const rows = db
      .prepare<[], { name: string; status: string }>(
        'SELECT name, status FROM projects ORDER BY name'
      )
      .all()

    expect(rows.find((r) => r.name === 'A')?.status).toBe('Ativo')
    expect(rows.find((r) => r.name === 'B')?.status).toBe('Pausado')
    expect(rows.find((r) => r.name === 'C')?.status).toBe('Concluído')
  })

  it('leaves already-Portuguese status values unchanged', () => {
    db.exec(`
      INSERT INTO projects (name, status) VALUES ('X', 'Ativo');
      INSERT INTO projects (name, status) VALUES ('Y', 'Pausado');
      INSERT INTO projects (name, status) VALUES ('Z', 'Concluído');
    `)

    db.exec(sql('012_normalize_project_status.sql'))

    const rows = db
      .prepare<[], { name: string; status: string }>(
        'SELECT name, status FROM projects ORDER BY name'
      )
      .all()

    expect(rows.find((r) => r.name === 'X')?.status).toBe('Ativo')
    expect(rows.find((r) => r.name === 'Y')?.status).toBe('Pausado')
    expect(rows.find((r) => r.name === 'Z')?.status).toBe('Concluído')
  })

  it('CHECK constraint blocks invalid status after migration', () => {
    db.exec(sql('012_normalize_project_status.sql'))

    expect(() =>
      db.prepare("INSERT INTO projects (name, status) VALUES ('Bad', 'active')").run()
    ).toThrow()

    expect(() =>
      db.prepare("INSERT INTO projects (name, status) VALUES ('Bad', 'rascunho')").run()
    ).toThrow()
  })

  it('CHECK constraint accepts valid status values after migration', () => {
    db.exec(sql('012_normalize_project_status.sql'))

    for (const status of ['Ativo', 'Pausado', 'Concluído']) {
      expect(() =>
        db.prepare(`INSERT INTO projects (name, status) VALUES ('${status}', '${status}')`).run()
      ).not.toThrow()
    }
  })

  it('preserves all project rows and their IDs', () => {
    db.exec(`
      INSERT INTO projects (id, name, status) VALUES (10, 'Projeto 10', 'active');
      INSERT INTO projects (id, name, status) VALUES (20, 'Projeto 20', 'paused');
    `)

    db.exec(sql('012_normalize_project_status.sql'))

    expect(
      db.prepare('SELECT id FROM projects WHERE id = 10').get()
    ).not.toBeNull()
    expect(
      db.prepare('SELECT id FROM projects WHERE id = 20').get()
    ).not.toBeNull()
    expect(
      db.prepare('SELECT COUNT(*) AS n FROM projects').get()
    ).toEqual({ n: 2 })
  })
})
