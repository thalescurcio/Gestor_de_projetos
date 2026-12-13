-- Written/print records of fixes applied to this program itself, organized
-- by date, time and stage. Attachments (screenshots and documents) reuse
-- project_documents through the optional correction_id link, following the
-- same pattern as expense_id (migration 010).

CREATE TABLE correction_records (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  correction_date TEXT NOT NULL,
  correction_time TEXT,
  stage           TEXT NOT NULL DEFAULT 'identificada'
                  CHECK (stage IN ('identificada', 'em_correcao', 'validada', 'concluida')),
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_correction_records_project_date
  ON correction_records (project_id, correction_date DESC, correction_time DESC);

ALTER TABLE project_documents ADD COLUMN correction_id INTEGER REFERENCES correction_records(id) ON DELETE SET NULL;

CREATE INDEX idx_project_documents_correction
  ON project_documents (correction_id);
