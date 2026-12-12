-- Restrict quotation status to the workflow values used by the app.
-- Safe because the migration runner executes with foreign keys off
-- (see migrations-runner.ts); no other table references quotations.
CREATE TABLE quotations_new (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  product_name  TEXT NOT NULL,
  platform      TEXT NOT NULL,
  product_price REAL NOT NULL CHECK (product_price >= 0),
  shipping_cost REAL NOT NULL CHECK (shipping_cost >= 0),
  total_cost    REAL NOT NULL CHECK (total_cost >= 0),
  delivery_cep  TEXT NOT NULL,
  url           TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'quoted'
                  CHECK (status IN ('quoted', 'ordered', 'received')),
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO quotations_new
  (id, project_id, product_name, platform, product_price, shipping_cost,
   total_cost, delivery_cep, url, status, created_at)
SELECT id, project_id, product_name, platform, product_price, shipping_cost,
       total_cost, delivery_cep, url, status, created_at
FROM quotations;

DROP TABLE quotations;
ALTER TABLE quotations_new RENAME TO quotations;

CREATE INDEX idx_quotations_project_created
  ON quotations (project_id, created_at DESC);
