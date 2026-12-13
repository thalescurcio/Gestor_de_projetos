-- Category for project references (documents/links): bureaucratic
-- paperwork, project development or design. Existing rows default to
-- development and can be reclassified from the documents tab.

ALTER TABLE project_references ADD COLUMN category TEXT NOT NULL DEFAULT 'desenvolvimento'
  CHECK (category IN ('burocratico', 'desenvolvimento', 'design'));
