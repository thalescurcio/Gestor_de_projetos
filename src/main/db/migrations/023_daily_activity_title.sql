-- Add a title to daily activities, keeping the description as the detailed text.
ALTER TABLE daily_activities ADD COLUMN title TEXT NOT NULL DEFAULT '';

-- Preserve existing records by deriving a title from the old description.
UPDATE daily_activities
SET title = substr(trim(description), 1, 120)
WHERE trim(title) = '';

DROP INDEX IF EXISTS idx_daily_activities_import_dedup;
CREATE INDEX idx_daily_activities_import_dedup
  ON daily_activities (project_id, collaborator_id, activity_date, title, description, hours_worked);

-- FTS5 columns cannot be altered in place; recreate the index with title + description.
DROP TRIGGER IF EXISTS daily_activities_search_insert;
DROP TRIGGER IF EXISTS daily_activities_search_delete;
DROP TRIGGER IF EXISTS daily_activities_search_update;
DROP TABLE IF EXISTS daily_activities_search_fts;

CREATE VIRTUAL TABLE daily_activities_search_fts USING fts5(
  title, description,
  content = 'daily_activities',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE TRIGGER daily_activities_search_insert
AFTER INSERT ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

CREATE TRIGGER daily_activities_search_delete
AFTER DELETE ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
END;

CREATE TRIGGER daily_activities_search_update
AFTER UPDATE OF title, description ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
  INSERT INTO daily_activities_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

INSERT INTO daily_activities_search_fts (daily_activities_search_fts) VALUES ('rebuild');
