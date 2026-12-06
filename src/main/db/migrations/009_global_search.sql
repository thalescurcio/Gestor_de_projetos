CREATE TABLE IF NOT EXISTS gerenciador1 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_gerenciador1_project
  ON gerenciador1 (project_id);

CREATE VIRTUAL TABLE IF NOT EXISTS project_search_fts USING fts5(
  name,
  content = 'projects',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS project_documents_search_fts USING fts5(
  original_name,
  content = 'project_documents',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS project_expenses_search_fts USING fts5(
  description,
  content = 'project_expenses',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS gerenciador1_search_fts USING fts5(
  title,
  content = 'gerenciador1',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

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

CREATE TRIGGER IF NOT EXISTS project_documents_search_insert
AFTER INSERT ON project_documents
BEGIN
  INSERT INTO project_documents_search_fts (rowid, original_name)
  VALUES (new.id, new.original_name);
END;

CREATE TRIGGER IF NOT EXISTS project_documents_search_delete
AFTER DELETE ON project_documents
BEGIN
  INSERT INTO project_documents_search_fts (project_documents_search_fts, rowid, original_name)
  VALUES ('delete', old.id, old.original_name);
END;

CREATE TRIGGER IF NOT EXISTS project_documents_search_update
AFTER UPDATE OF original_name ON project_documents
BEGIN
  INSERT INTO project_documents_search_fts (project_documents_search_fts, rowid, original_name)
  VALUES ('delete', old.id, old.original_name);
  INSERT INTO project_documents_search_fts (rowid, original_name)
  VALUES (new.id, new.original_name);
END;

CREATE TRIGGER IF NOT EXISTS project_expenses_search_insert
AFTER INSERT ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER IF NOT EXISTS project_expenses_search_delete
AFTER DELETE ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (project_expenses_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
END;

CREATE TRIGGER IF NOT EXISTS project_expenses_search_update
AFTER UPDATE OF description ON project_expenses
BEGIN
  INSERT INTO project_expenses_search_fts (project_expenses_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
  INSERT INTO project_expenses_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER IF NOT EXISTS gerenciador1_search_insert
AFTER INSERT ON gerenciador1
BEGIN
  INSERT INTO gerenciador1_search_fts (rowid, title) VALUES (new.id, new.title);
END;

CREATE TRIGGER IF NOT EXISTS gerenciador1_search_delete
AFTER DELETE ON gerenciador1
BEGIN
  INSERT INTO gerenciador1_search_fts (gerenciador1_search_fts, rowid, title)
  VALUES ('delete', old.id, old.title);
END;

CREATE TRIGGER IF NOT EXISTS gerenciador1_search_update
AFTER UPDATE OF title ON gerenciador1
BEGIN
  INSERT INTO gerenciador1_search_fts (gerenciador1_search_fts, rowid, title)
  VALUES ('delete', old.id, old.title);
  INSERT INTO gerenciador1_search_fts (rowid, title) VALUES (new.id, new.title);
END;

INSERT INTO project_search_fts (project_search_fts) VALUES ('rebuild');
INSERT INTO project_documents_search_fts (project_documents_search_fts) VALUES ('rebuild');
INSERT INTO project_expenses_search_fts (project_expenses_search_fts) VALUES ('rebuild');
INSERT INTO gerenciador1_search_fts (gerenciador1_search_fts) VALUES ('rebuild');
