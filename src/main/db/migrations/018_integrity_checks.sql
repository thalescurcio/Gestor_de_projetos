-- Add the nonnegative CHECKs missing since 007 (daily_activities amounts)
-- and the kind-consistency CHECK missing since 013 (project_references).
-- Both tables are rebuilt; the FTS5 triggers from 017 for these tables are
-- recreated because dropping a table also drops its triggers. The migration
-- runner executes with foreign keys off, so referencing rows are preserved.

CREATE TABLE daily_activities_new (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id            INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id       INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  activity_date         TEXT NOT NULL,
  description           TEXT NOT NULL,
  hours_worked          REAL NOT NULL DEFAULT 0 CHECK (hours_worked >= 0),
  hourly_rate_snapshot  REAL NOT NULL DEFAULT 0 CHECK (hourly_rate_snapshot >= 0),
  total_payment         REAL NOT NULL DEFAULT 0 CHECK (total_payment >= 0),
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO daily_activities_new
  (id, project_id, collaborator_id, activity_date, description,
   hours_worked, hourly_rate_snapshot, total_payment, created_at, updated_at)
SELECT id, project_id, collaborator_id, activity_date, description,
       hours_worked, hourly_rate_snapshot, total_payment, created_at, updated_at
FROM daily_activities;

DROP TABLE daily_activities;
ALTER TABLE daily_activities_new RENAME TO daily_activities;

CREATE INDEX idx_daily_activities_project_date
  ON daily_activities (project_id, activity_date DESC);
CREATE INDEX idx_daily_activities_collaborator
  ON daily_activities (collaborator_id);
CREATE INDEX idx_daily_activities_import_dedup
  ON daily_activities (project_id, collaborator_id, activity_date, description, hours_worked);

CREATE TRIGGER daily_activities_search_insert
AFTER INSERT ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER daily_activities_search_delete
AFTER DELETE ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
END;

CREATE TRIGGER daily_activities_search_update
AFTER UPDATE OF description ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
  INSERT INTO daily_activities_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

INSERT INTO daily_activities_search_fts (daily_activities_search_fts) VALUES ('rebuild');

CREATE TABLE project_references_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('document', 'link')),
  title         TEXT NOT NULL,
  url           TEXT,
  storage_path  TEXT,
  original_name TEXT,
  mime_type     TEXT,
  file_size     INTEGER CHECK (file_size IS NULL OR file_size >= 0),
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (
    (kind = 'link' AND url IS NOT NULL)
    OR (kind = 'document' AND storage_path IS NOT NULL)
  )
);

INSERT INTO project_references_new
  (id, project_id, kind, title, url, storage_path, original_name, mime_type, file_size, created_at)
SELECT id, project_id, kind, title, url, storage_path, original_name, mime_type, file_size, created_at
FROM project_references;

DROP TABLE project_references;
ALTER TABLE project_references_new RENAME TO project_references;

CREATE INDEX idx_project_references_project
  ON project_references (project_id, created_at DESC);

CREATE TRIGGER project_references_search_insert
AFTER INSERT ON project_references
BEGIN
  INSERT INTO project_references_search_fts (rowid, title, url)
  VALUES (new.id, new.title, new.url);
END;

CREATE TRIGGER project_references_search_delete
AFTER DELETE ON project_references
BEGIN
  INSERT INTO project_references_search_fts (project_references_search_fts, rowid, title, url)
  VALUES ('delete', old.id, old.title, old.url);
END;

CREATE TRIGGER project_references_search_update
AFTER UPDATE OF title, url ON project_references
BEGIN
  INSERT INTO project_references_search_fts (project_references_search_fts, rowid, title, url)
  VALUES ('delete', old.id, old.title, old.url);
  INSERT INTO project_references_search_fts (rowid, title, url)
  VALUES (new.id, new.title, new.url);
END;

INSERT INTO project_references_search_fts (project_references_search_fts) VALUES ('rebuild');
