-- Optional start/end times (HH:MM) for meetings and daily activities,
-- a free-text description for project references (documents/links), and a
-- monthly subscription expense type with its service name.
-- project_expenses is rebuilt to extend its expense_type CHECK; dropping
-- the table also drops its FTS triggers, so they are recreated below.
-- The migration runner executes with foreign keys off, so referencing
-- rows (project_documents.expense_id) are preserved.

ALTER TABLE meeting_reports ADD COLUMN start_time TEXT;
ALTER TABLE meeting_reports ADD COLUMN end_time TEXT;

ALTER TABLE daily_activities ADD COLUMN start_time TEXT;
ALTER TABLE daily_activities ADD COLUMN end_time TEXT;

ALTER TABLE project_references ADD COLUMN description TEXT NOT NULL DEFAULT '';

CREATE TABLE project_expenses_new (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id       INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  expense_date     TEXT NOT NULL,
  expense_type     TEXT NOT NULL CHECK (expense_type IN ('supply', 'third_party', 'subscription')),
  description      TEXT NOT NULL,
  justification    TEXT NOT NULL,
  amount           REAL NOT NULL CHECK (amount >= 0),
  third_party_name TEXT,
  service_name     TEXT,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    expense_type <> 'subscription'
    OR (service_name IS NOT NULL AND trim(service_name) <> '')
  )
);

INSERT INTO project_expenses_new
  (id, project_id, expense_date, expense_type, description, justification,
   amount, third_party_name, service_name, created_at, updated_at)
SELECT id, project_id, expense_date, expense_type, description, justification,
       amount, third_party_name, NULL, created_at, updated_at
FROM project_expenses;

DROP TABLE project_expenses;
ALTER TABLE project_expenses_new RENAME TO project_expenses;

CREATE INDEX idx_project_expenses_project_date
  ON project_expenses (project_id, expense_date DESC);

CREATE TRIGGER project_expenses_search_insert
AFTER INSERT ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER project_expenses_search_delete
AFTER DELETE ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (project_expenses_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
END;

CREATE TRIGGER project_expenses_search_update
AFTER UPDATE OF description ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (project_expenses_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
  INSERT INTO project_expenses_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

INSERT INTO project_expenses_search_fts (project_expenses_search_fts) VALUES ('rebuild');
