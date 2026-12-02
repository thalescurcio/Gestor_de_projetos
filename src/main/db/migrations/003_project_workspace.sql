CREATE TABLE project_collaborators (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER NOT NULL REFERENCES collaborators(id) ON DELETE CASCADE,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, collaborator_id)
);

CREATE TABLE meeting_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  meeting_date TEXT NOT NULL,
  title TEXT NOT NULL,
  report TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE daily_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  activity_date TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE project_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  daily_activity_id INTEGER REFERENCES daily_activities(id) ON DELETE SET NULL,
  original_name TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE project_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  expense_date TEXT NOT NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('supply', 'third_party')),
  description TEXT NOT NULL,
  justification TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  third_party_name TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_project_collaborators_collaborator
  ON project_collaborators (collaborator_id);
CREATE INDEX idx_meeting_reports_project_date
  ON meeting_reports (project_id, meeting_date DESC);
CREATE INDEX idx_daily_activities_project_date
  ON daily_activities (project_id, activity_date DESC);
CREATE INDEX idx_daily_activities_collaborator
  ON daily_activities (collaborator_id);
CREATE INDEX idx_project_documents_project
  ON project_documents (project_id, uploaded_at DESC);
CREATE INDEX idx_project_expenses_project_date
  ON project_expenses (project_id, expense_date DESC);
