CREATE TABLE quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  product_price REAL NOT NULL CHECK (product_price >= 0),
  shipping_cost REAL NOT NULL CHECK (shipping_cost >= 0),
  total_cost REAL NOT NULL CHECK (total_cost >= 0),
  delivery_cep TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'quoted',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_quotations_project_created
  ON quotations (project_id, created_at DESC);
