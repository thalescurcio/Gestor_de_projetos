ALTER TABLE project_documents ADD COLUMN expense_id INTEGER REFERENCES project_expenses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_project_documents_expense
  ON project_documents (expense_id);
