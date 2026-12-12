-- Indexes for document lookups by activity/collaborator and for the
-- daily-activity import deduplication query
-- (project_id, collaborator_id, activity_date, description, hours_worked).
CREATE INDEX IF NOT EXISTS idx_project_documents_daily_activity
  ON project_documents (daily_activity_id);

CREATE INDEX IF NOT EXISTS idx_project_documents_collaborator
  ON project_documents (collaborator_id);

CREATE INDEX IF NOT EXISTS idx_daily_activities_import_dedup
  ON daily_activities (project_id, collaborator_id, activity_date, description, hours_worked);
