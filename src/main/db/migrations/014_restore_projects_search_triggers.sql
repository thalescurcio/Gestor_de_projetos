CREATE TRIGGER IF NOT EXISTS projects_search_insert
AFTER INSERT ON projects
BEGIN
  INSERT INTO project_search_fts (rowid, name) VALUES (new.id, new.name);
END;

CREATE TRIGGER IF NOT EXISTS projects_search_delete
AFTER DELETE ON projects
BEGIN
  INSERT INTO project_search_fts (project_search_fts, rowid, name)
  VALUES ('delete', old.id, old.name);
END;

CREATE TRIGGER IF NOT EXISTS projects_search_update
AFTER UPDATE OF name ON projects
BEGIN
  INSERT INTO project_search_fts (project_search_fts, rowid, name)
  VALUES ('delete', old.id, old.name);
  INSERT INTO project_search_fts (rowid, name) VALUES (new.id, new.name);
END;

INSERT INTO project_search_fts (project_search_fts) VALUES ('rebuild');
