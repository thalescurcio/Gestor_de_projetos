CREATE TABLE project_references (
  id          INTEGER  PRIMARY KEY AUTOINCREMENT,
  project_id  INTEGER  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind        TEXT     NOT NULL CHECK (kind IN ('document', 'link')),
  title       TEXT     NOT NULL,
  url         TEXT,            -- para kind = 'link'
  storage_path TEXT,           -- para kind = 'document' (relativo a userData)
  original_name TEXT,          -- nome original do arquivo enviado
  mime_type   TEXT,
  file_size   INTEGER  CHECK (file_size IS NULL OR file_size >= 0),
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_project_references_project
  ON project_references (project_id, created_at DESC);
