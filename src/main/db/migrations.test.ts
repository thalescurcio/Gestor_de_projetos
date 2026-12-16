import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyPendingMigrations } from './migrations-runner'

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

const ALL_MIGRATION_NAMES = [
  ...MIGRATIONS_UP_TO_010,
  '011_rename_bureaucratic.sql',
  '012_normalize_project_status.sql',
  '013_project_references.sql',
  '014_restore_projects_search_triggers.sql',
  '015_performance_indexes.sql',
  '016_quotation_status_check.sql',
  '017_global_search_expansion.sql',
  '018_integrity_checks.sql',
  '019_times_description_subscription.sql',
  '020_correction_records.sql',
  '021_reference_category.sql',
  '022_expense_documentation_type.sql',
  '023_daily_activity_title.sql'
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

    const cols = db.prepare("PRAGMA table_info('bureaucratic_steps')").all() as { name: string }[]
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
    db.prepare("INSERT INTO bureaucratic_steps (project_id, title) VALUES (?, 'Passo 1')").run(
      projectId
    )

    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId)

    expect(
      db.prepare('SELECT COUNT(*) AS n FROM bureaucratic_steps WHERE project_id = ?').get(projectId)
    ).toEqual({ n: 0 })
  })

  it('migration is idempotent when applied to empty gerenciador1', () => {
    // No rows in gerenciador1 — migration should still succeed
    expect(() => db.exec(sql('011_rename_bureaucratic.sql'))).not.toThrow()

    expect(db.prepare('SELECT COUNT(*) AS n FROM bureaucratic_steps').get()).toEqual({ n: 0 })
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

    expect(db.prepare('SELECT id FROM projects WHERE id = 10').get()).not.toBeNull()
    expect(db.prepare('SELECT id FROM projects WHERE id = 20').get()).not.toBeNull()
    expect(db.prepare('SELECT COUNT(*) AS n FROM projects').get()).toEqual({ n: 2 })
  })
})

// ─── Migration 019: times, reference description, subscription expenses ─────

describe('migration 019 — times, description and subscription', () => {
  it('adds the new columns and accepts subscription expenses with a service name', () => {
    const db = new Database(':memory:')
    try {
      applyPendingMigrations(
        db,
        ALL_MIGRATION_NAMES.map((name) => ({ name, sql: sql(name) }))
      )

      const meetingColumns = (
        db.prepare("PRAGMA table_info('meeting_reports')").all() as {
          name: string
        }[]
      ).map((column) => column.name)
      expect(meetingColumns).toContain('start_time')
      expect(meetingColumns).toContain('end_time')

      const activityColumns = (
        db.prepare("PRAGMA table_info('daily_activities')").all() as {
          name: string
        }[]
      ).map((column) => column.name)
      expect(activityColumns).toContain('start_time')
      expect(activityColumns).toContain('end_time')

      const referenceColumns = (
        db.prepare("PRAGMA table_info('project_references')").all() as {
          name: string
        }[]
      ).map((column) => column.name)
      expect(referenceColumns).toContain('description')

      const expenseColumns = (
        db.prepare("PRAGMA table_info('project_expenses')").all() as {
          name: string
        }[]
      ).map((column) => column.name)
      expect(expenseColumns).toContain('service_name')

      db.prepare("INSERT INTO projects (name, status) VALUES ('P19', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())

      db.prepare(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount, service_name)
         VALUES (?, '2026-01-10', 'subscription', 'Assinatura mensal', 'Uso contínuo', 49.9, 'Google Workspace')`
      ).run(projectId)
      expect(db.prepare('SELECT COUNT(*) AS n FROM project_expenses').get()).toEqual({ n: 1 })

      expect(() =>
        db
          .prepare(
            `INSERT INTO project_expenses
               (project_id, expense_date, expense_type, description, justification, amount)
             VALUES (?, '2026-01-10', 'subscription', 'Sem serviço', 'Teste', 10)`
          )
          .run(projectId)
      ).toThrow()

      expect(() =>
        db
          .prepare(
            `INSERT INTO project_expenses
               (project_id, expense_date, expense_type, description, justification, amount)
             VALUES (?, '2026-01-10', 'invalid_type', 'Teste', 'Teste', 10)`
          )
          .run(projectId)
      ).toThrow()

      db.prepare(
        `INSERT INTO meeting_reports (project_id, meeting_date, start_time, end_time, title, report)
         VALUES (?, '2026-01-05', '14:00', '19:00', 'Reunião', 'Ata')`
      ).run(projectId)
      const meeting = db
        .prepare<[number], { start_time: string; end_time: string }>(
          'SELECT start_time, end_time FROM meeting_reports WHERE project_id = ?'
        )
        .get(projectId)
      expect(meeting).toEqual({ start_time: '14:00', end_time: '19:00' })

      db.prepare(
        `INSERT INTO project_references (project_id, kind, title, url)
         VALUES (?, 'link', 'Doc', 'https://example.com/doc')`
      ).run(projectId)
      const reference = db
        .prepare<[number], { description: string }>(
          'SELECT description FROM project_references WHERE project_id = ?'
        )
        .get(projectId)
      expect(reference).toEqual({ description: '' })
    } finally {
      db.close()
    }
  })
})

// ─── Migration 020: correction records ──────────────────────────────────────

describe('migration 020 — correction_records', () => {
  it('creates correction records with stage check and document link column', () => {
    const db = new Database(':memory:')
    try {
      applyPendingMigrations(
        db,
        ALL_MIGRATION_NAMES.map((name) => ({ name, sql: sql(name) }))
      )

      db.prepare("INSERT INTO projects (name, status) VALUES ('P20', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())

      const insert = db.prepare(
        `INSERT INTO correction_records
           (project_id, correction_date, correction_time, stage, title, description)
         VALUES (?, '2026-01-12', '15:30', 'em_correcao', 'Botão desalinhado', 'Print anexado')`
      )
      const correctionId = Number(insert.run(projectId).lastInsertRowid)

      const documentColumns = (
        db.prepare("PRAGMA table_info('project_documents')").all() as {
          name: string
        }[]
      ).map((column) => column.name)
      expect(documentColumns).toContain('correction_id')

      db.prepare(
        `INSERT INTO project_documents
           (project_id, correction_id, original_name, storage_path, mime_type, file_size)
         VALUES (?, ?, 'print.png', 'project-documents/print.png', 'image/png', 42)`
      ).run(projectId, correctionId)

      expect(() =>
        db
          .prepare(
            `INSERT INTO correction_records
               (project_id, correction_date, stage, title, description)
             VALUES (?, '2026-01-12', 'etapa_invalida', 'X', 'Y')`
          )
          .run(projectId)
      ).toThrow()

      db.prepare('DELETE FROM correction_records WHERE id = ?').run(correctionId)
      const document = db
        .prepare<[number], { correction_id: number | null }>(
          'SELECT correction_id FROM project_documents WHERE project_id = ?'
        )
        .get(projectId)
      expect(document).toEqual({ correction_id: null })
    } finally {
      db.close()
    }
  })
})

// ─── Migration 021: reference category ──────────────────────────────────────

describe('migration 021 — reference category', () => {
  it('adds the category column with default and CHECK constraint', () => {
    const db = new Database(':memory:')
    try {
      applyPendingMigrations(
        db,
        ALL_MIGRATION_NAMES.map((name) => ({ name, sql: sql(name) }))
      )

      db.prepare("INSERT INTO projects (name, status) VALUES ('P21', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())

      db.prepare(
        `INSERT INTO project_references (project_id, kind, title, url)
         VALUES (?, 'link', 'Link antigo', 'https://example.com/antigo')`
      ).run(projectId)
      db.prepare(
        `INSERT INTO project_references (project_id, kind, category, title, url)
         VALUES (?, 'link', 'burocratico', 'Petição', 'https://example.com/peticao')`
      ).run(projectId)

      const rows = db
        .prepare<[number], { title: string; category: string }>(
          'SELECT title, category FROM project_references WHERE project_id = ? ORDER BY id'
        )
        .all(projectId)
      expect(rows).toEqual([
        { title: 'Link antigo', category: 'desenvolvimento' },
        { title: 'Petição', category: 'burocratico' }
      ])

      expect(() =>
        db
          .prepare(
            `INSERT INTO project_references (project_id, kind, category, title, url)
             VALUES (?, 'link', 'categoria_invalida', 'X', 'https://example.com/x')`
          )
          .run(projectId)
      ).toThrow()
    } finally {
      db.close()
    }
  })
})

describe('migration 021 — populated database', () => {
  it('preserves references registered before the category column existed', () => {
    const db = new Database(':memory:')
    try {
      const upTo020 = ALL_MIGRATION_NAMES.filter((name) => name !== '021_reference_category.sql')
      applyPendingMigrations(
        db,
        upTo020.map((name) => ({ name, sql: sql(name) }))
      )

      db.prepare("INSERT INTO projects (name, status) VALUES ('P21-legado', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())
      db.prepare(
        `INSERT INTO project_references (project_id, kind, title, url)
         VALUES (?, 'link', 'Pasta Drive', 'https://example.com/pasta')`
      ).run(projectId)
      db.prepare(
        `INSERT INTO project_references
           (project_id, kind, title, original_name, storage_path, mime_type, file_size)
         VALUES (?, 'document', 'Peticao INPI', 'peticao.pdf', 'project-references/peticao.pdf',
                 'application/pdf', 123)`
      ).run(projectId)

      applyPendingMigrations(db, [
        { name: '021_reference_category.sql', sql: sql('021_reference_category.sql') }
      ])

      const rows = db
        .prepare<[number], { title: string; category: string }>(
          'SELECT title, category FROM project_references WHERE project_id = ? ORDER BY id'
        )
        .all(projectId)
      expect(rows).toEqual([
        { title: 'Pasta Drive', category: 'desenvolvimento' },
        { title: 'Peticao INPI', category: 'desenvolvimento' }
      ])
    } finally {
      db.close()
    }
  })
})

// ─── Migration 022: documentation expense type ──────────────────────────────

describe('migration 022 — documentation expense type', () => {
  it('preserves existing expenses and accepts the new documentation type', () => {
    const db = new Database(':memory:')
    try {
      const upTo021 = ALL_MIGRATION_NAMES.filter(
        (name) => name !== '022_expense_documentation_type.sql'
      )
      applyPendingMigrations(
        db,
        upTo021.map((name) => ({ name, sql: sql(name) }))
      )

      db.prepare("INSERT INTO projects (name, status) VALUES ('P22', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())
      db.prepare(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount)
         VALUES (?, '2026-01-10', 'supply', 'Parafusos', 'Fixacao', 100)`
      ).run(projectId)
      db.prepare(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount, service_name)
         VALUES (?, '2026-01-10', 'subscription', 'Assinatura Workspace', 'Uso continuo', 49.9, 'Google Workspace')`
      ).run(projectId)

      applyPendingMigrations(db, [
        {
          name: '022_expense_documentation_type.sql',
          sql: sql('022_expense_documentation_type.sql')
        }
      ])

      const preserved = db
        .prepare<[number], { expense_type: string; amount: number }>(
          'SELECT expense_type, amount FROM project_expenses WHERE project_id = ? ORDER BY id'
        )
        .all(projectId)
      expect(preserved).toEqual([
        { expense_type: 'supply', amount: 100 },
        { expense_type: 'subscription', amount: 49.9 }
      ])

      db.prepare(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount)
         VALUES (?, '2026-01-15', 'documentation', 'Taxa de registro', 'Registro do contrato', 250)`
      ).run(projectId)
      expect(db.prepare('SELECT COUNT(*) AS n FROM project_expenses').get()).toEqual({ n: 3 })

      expect(() =>
        db
          .prepare(
            `INSERT INTO project_expenses
               (project_id, expense_date, expense_type, description, justification, amount)
             VALUES (?, '2026-01-15', 'invalid_type', 'X', 'Y', 10)`
          )
          .run(projectId)
      ).toThrow()

      expect(
        db
          .prepare(
            "SELECT rowid FROM project_expenses_search_fts WHERE description MATCH 'Parafusos'"
          )
          .all()
      ).toHaveLength(1)
    } finally {
      db.close()
    }
  })
})

// ─── Migration 023: activity title ─────────────────────────────────────────

describe('migration 023 — activity title', () => {
  it('backfills titles and keeps the dedup and search indexes in sync', () => {
    const db = new Database(':memory:')
    try {
      const upTo022 = ALL_MIGRATION_NAMES.filter((name) => name !== '023_daily_activity_title.sql')
      applyPendingMigrations(
        db,
        upTo022.map((name) => ({ name, sql: sql(name) }))
      )

      db.prepare("INSERT INTO projects (name, status) VALUES ('P23', 'Ativo')").run()
      const projectId = Number(db.prepare('SELECT id FROM projects').pluck().get())
      db.prepare(
        `INSERT INTO daily_activities
           (project_id, activity_date, description, hours_worked, hourly_rate_snapshot, total_payment)
         VALUES (?, '2026-01-10', 'Montagem do painel elétrico', 2, 0, 0)`
      ).run(projectId)

      applyPendingMigrations(db, [
        {
          name: '023_daily_activity_title.sql',
          sql: sql('023_daily_activity_title.sql')
        }
      ])

      expect(db.prepare('SELECT title FROM daily_activities').pluck().get()).toBe(
        'Montagem do painel elétrico'
      )
      expect(
        db.prepare("SELECT rowid FROM daily_activities_search_fts WHERE title MATCH 'painel'").all()
      ).toHaveLength(1)

      db.prepare("UPDATE daily_activities SET title = 'Revisão do painel'").run()
      expect(
        db
          .prepare("SELECT rowid FROM daily_activities_search_fts WHERE title MATCH 'revisao'")
          .all()
      ).toHaveLength(1)
      expect(
        db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_daily_activities_import_dedup'"
          )
          .get()
      ).toBeDefined()
    } finally {
      db.close()
    }
  })
})

// ─── Migration runner: table rebuilds must not cascade-delete children ──────

describe('applyPendingMigrations', () => {
  let db: Database.Database

  beforeEach(() => {
    db = buildDatabaseUpTo010()
  })

  afterEach(() => {
    db.close()
  })

  it('preserves child rows when migration 012 rebuilds the projects table', () => {
    db.prepare("INSERT INTO projects (name, status) VALUES ('Projeto alerta', 'active')").run()
    const projectId = Number(
      db.prepare('SELECT id FROM projects ORDER BY id DESC LIMIT 1').pluck().get()
    )
    db.prepare(
      `INSERT INTO project_expenses
         (project_id, expense_date, expense_type, description, justification, amount)
       VALUES (?, '2026-01-10', 'supply', 'Parafusos', 'Fixacao', 100)`
    ).run(projectId)
    db.prepare("INSERT INTO gerenciador1 (project_id, title) VALUES (?, 'Alvara')").run(projectId)

    applyPendingMigrations(db, [
      { name: '011_rename_bureaucratic.sql', sql: sql('011_rename_bureaucratic.sql') },
      { name: '012_normalize_project_status.sql', sql: sql('012_normalize_project_status.sql') },
      { name: '013_project_references.sql', sql: sql('013_project_references.sql') },
      {
        name: '014_restore_projects_search_triggers.sql',
        sql: sql('014_restore_projects_search_triggers.sql')
      }
    ])

    expect(
      db
        .prepare<[number], { status: string }>('SELECT status FROM projects WHERE id = ?')
        .get(projectId)
    ).toEqual({ status: 'Ativo' })
    expect(db.prepare('SELECT COUNT(*) AS n FROM project_expenses').get()).toEqual({ n: 1 })
    expect(
      db
        .prepare<[number], { title: string }>(
          'SELECT title FROM bureaucratic_steps WHERE project_id = ?'
        )
        .get(projectId)
    ).toEqual({ title: 'Alvara' })
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('applies the full migration chain to a fresh database', () => {
    const fresh = new Database(':memory:')
    try {
      applyPendingMigrations(
        fresh,
        ALL_MIGRATION_NAMES.map((name) => ({ name, sql: sql(name) }))
      )

      expect(fresh.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get()).toEqual({
        n: ALL_MIGRATION_NAMES.length
      })

      fresh.prepare("INSERT INTO projects (name, status) VALUES ('Novo', 'Ativo')").run()
      const projectId = Number(fresh.prepare('SELECT id FROM projects').pluck().get())
      fresh
        .prepare(
          `INSERT INTO project_expenses
             (project_id, expense_date, expense_type, description, justification, amount)
           VALUES (?, '2026-01-10', 'supply', 'Item', 'Teste', 10)`
        )
        .run(projectId)
      expect(fresh.prepare('SELECT COUNT(*) AS n FROM project_expenses').get()).toEqual({ n: 1 })
      expect(
        fresh
          .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name IN (?, ?, ?)")
          .all(
            'idx_project_documents_daily_activity',
            'idx_project_documents_collaborator',
            'idx_daily_activities_import_dedup'
          )
      ).toHaveLength(3)
      expect(fresh.pragma('foreign_keys', { simple: true })).toBe(1)
    } finally {
      fresh.close()
    }
  })

  it('rolls back a migration that would leave dangling foreign key references', () => {
    db.prepare("INSERT INTO projects (name, status) VALUES ('Projeto ok', 'Ativo')").run()

    expect(() =>
      applyPendingMigrations(db, [
        {
          name: '999_bad.sql',
          sql: `
            CREATE TABLE orphan_ref (
              project_id INTEGER NOT NULL REFERENCES projects(id)
            );
            INSERT INTO orphan_ref (project_id) VALUES (9999);
          `
        }
      ])
    ).toThrow('999_bad.sql')

    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='orphan_ref'").get()
    ).toBeUndefined()
    expect(
      db.prepare("SELECT name FROM schema_migrations WHERE name = '999_bad.sql'").get()
    ).toBeUndefined()
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('records checksums and backfills rows applied before checksums existed', () => {
    db.exec(`
      CREATE TABLE schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO schema_migrations (name) VALUES ('001_legado.sql');
    `)

    applyPendingMigrations(db, [
      { name: '001_legado.sql', sql: 'CREATE TABLE legado (id INTEGER);' },
      { name: '002_nova.sql', sql: 'CREATE TABLE nova (id INTEGER);' }
    ])

    const rows = db
      .prepare<[], { name: string; checksum: string | null }>(
        'SELECT name, checksum FROM schema_migrations ORDER BY name'
      )
      .all()
    expect(rows).toHaveLength(2)
    expect(
      rows.every((row) => typeof row.checksum === 'string' && row.checksum.length === 64)
    ).toBe(true)

    // Re-running with the same SQL is a no-op, not a migration (table exists).
    expect(() =>
      applyPendingMigrations(db, [
        { name: '001_legado.sql', sql: 'CREATE TABLE legado (id INTEGER);' }
      ])
    ).not.toThrow()
  })

  it('refuses to run when an applied migration file was edited afterwards', () => {
    applyPendingMigrations(db, [{ name: '001_base.sql', sql: 'CREATE TABLE base (id INTEGER);' }])

    expect(() =>
      applyPendingMigrations(db, [
        { name: '001_base.sql', sql: 'CREATE TABLE base (id INTEGER, extra TEXT);' }
      ])
    ).toThrow('foi alterada depois de aplicada')
  })
})
