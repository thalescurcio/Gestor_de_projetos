-- Normalizar os valores de status para o vocabulário em português
-- ATENÇÃO: o DROP TABLE abaixo só é seguro porque o runner de migrações
-- (migrations-runner.ts) executa com foreign_keys desligado; com FK ligado,
-- o DROP dispararia ON DELETE CASCADE e apagaria todos os registros filhos.
UPDATE projects SET status = 'Ativo'     WHERE status = 'active';
UPDATE projects SET status = 'Pausado'   WHERE status = 'paused';
UPDATE projects SET status = 'Concluído' WHERE status = 'completed';

-- Recriar a tabela com CHECK constraint (SQLite não suporta ADD CONSTRAINT)
CREATE TABLE projects_new (
  id          INTEGER  PRIMARY KEY AUTOINCREMENT,
  name        TEXT     NOT NULL,
  description TEXT     NOT NULL DEFAULT '',
  status      TEXT     NOT NULL DEFAULT 'Ativo'
                CHECK (status IN ('Ativo', 'Pausado', 'Concluído')),
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO projects_new (id, name, description, status, created_at, updated_at)
SELECT id, name, description, status, created_at, updated_at
FROM projects;

DROP TABLE projects;

ALTER TABLE projects_new RENAME TO projects;
