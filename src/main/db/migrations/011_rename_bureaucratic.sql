-- Criar tabela com nome correto e campos completos
CREATE TABLE bureaucratic_steps (
  id          INTEGER  PRIMARY KEY AUTOINCREMENT,
  project_id  INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title       TEXT     NOT NULL,
  description TEXT     NOT NULL DEFAULT '',
  status      TEXT     NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'in_progress', 'completed')),
  due_date    TEXT,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Migrar dados existentes
INSERT INTO bureaucratic_steps (id, project_id, title)
SELECT id, project_id, title FROM gerenciador1;

-- Índice
CREATE INDEX idx_bureaucratic_steps_project
  ON bureaucratic_steps (project_id, created_at DESC);

-- Remover FTS5 antiga e triggers antigos
DROP TABLE IF EXISTS gerenciador1_search_fts;
DROP TRIGGER IF EXISTS gerenciador1_search_insert;
DROP TRIGGER IF EXISTS gerenciador1_search_delete;
DROP TRIGGER IF EXISTS gerenciador1_search_update;

-- Nova FTS5
CREATE VIRTUAL TABLE bureaucratic_steps_search_fts USING fts5(
  title,
  content = 'bureaucratic_steps',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

-- Novos triggers
CREATE TRIGGER bureaucratic_steps_search_insert
AFTER INSERT ON bureaucratic_steps
BEGIN
  INSERT INTO bureaucratic_steps_search_fts (rowid, title) VALUES (new.id, new.title);
END;

CREATE TRIGGER bureaucratic_steps_search_delete
AFTER DELETE ON bureaucratic_steps
BEGIN
  INSERT INTO bureaucratic_steps_search_fts (bureaucratic_steps_search_fts, rowid, title)
  VALUES ('delete', old.id, old.title);
END;

CREATE TRIGGER bureaucratic_steps_search_update
AFTER UPDATE OF title ON bureaucratic_steps
BEGIN
  INSERT INTO bureaucratic_steps_search_fts (bureaucratic_steps_search_fts, rowid, title)
  VALUES ('delete', old.id, old.title);
  INSERT INTO bureaucratic_steps_search_fts (rowid, title) VALUES (new.id, new.title);
END;

-- Popular FTS com dados migrados
INSERT INTO bureaucratic_steps_search_fts (bureaucratic_steps_search_fts) VALUES ('rebuild');

-- Remover tabela antiga
DROP TABLE gerenciador1;
