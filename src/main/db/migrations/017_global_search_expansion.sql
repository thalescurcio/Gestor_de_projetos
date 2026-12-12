-- Expand global search FTS coverage to meetings, activities, collaborators,
-- tasks, events, quotations and project references.

CREATE VIRTUAL TABLE IF NOT EXISTS meeting_reports_search_fts USING fts5(
  title, report,
  content = 'meeting_reports',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS daily_activities_search_fts USING fts5(
  description,
  content = 'daily_activities',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS collaborators_search_fts USING fts5(
  name, role,
  content = 'collaborators',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS collaborator_tasks_search_fts USING fts5(
  title, description,
  content = 'collaborator_tasks',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS project_events_search_fts USING fts5(
  title, description,
  content = 'project_events',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS quotations_search_fts USING fts5(
  product_name, platform,
  content = 'quotations',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE VIRTUAL TABLE IF NOT EXISTS project_references_search_fts USING fts5(
  title, url,
  content = 'project_references',
  content_rowid = 'id',
  tokenize = 'unicode61 remove_diacritics 2',
  prefix = '2 3 4'
);

CREATE TRIGGER IF NOT EXISTS meeting_reports_search_insert
AFTER INSERT ON meeting_reports
BEGIN
  INSERT INTO meeting_reports_search_fts (rowid, title, report)
  VALUES (new.id, new.title, new.report);
END;

CREATE TRIGGER IF NOT EXISTS meeting_reports_search_delete
AFTER DELETE ON meeting_reports
BEGIN
  INSERT INTO meeting_reports_search_fts (meeting_reports_search_fts, rowid, title, report)
  VALUES ('delete', old.id, old.title, old.report);
END;

CREATE TRIGGER IF NOT EXISTS meeting_reports_search_update
AFTER UPDATE OF title, report ON meeting_reports
BEGIN
  INSERT INTO meeting_reports_search_fts (meeting_reports_search_fts, rowid, title, report)
  VALUES ('delete', old.id, old.title, old.report);
  INSERT INTO meeting_reports_search_fts (rowid, title, report)
  VALUES (new.id, new.title, new.report);
END;

CREATE TRIGGER IF NOT EXISTS daily_activities_search_insert
AFTER INSERT ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER IF NOT EXISTS daily_activities_search_delete
AFTER DELETE ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
END;

CREATE TRIGGER IF NOT EXISTS daily_activities_search_update
AFTER UPDATE OF description ON daily_activities
BEGIN
  INSERT INTO daily_activities_search_fts (daily_activities_search_fts, rowid, description)
  VALUES ('delete', old.id, old.description);
  INSERT INTO daily_activities_search_fts (rowid, description)
  VALUES (new.id, new.description);
END;

CREATE TRIGGER IF NOT EXISTS collaborators_search_insert
AFTER INSERT ON collaborators
BEGIN
  INSERT INTO collaborators_search_fts (rowid, name, role)
  VALUES (new.id, new.name, new.role);
END;

CREATE TRIGGER IF NOT EXISTS collaborators_search_delete
AFTER DELETE ON collaborators
BEGIN
  INSERT INTO collaborators_search_fts (collaborators_search_fts, rowid, name, role)
  VALUES ('delete', old.id, old.name, old.role);
END;

CREATE TRIGGER IF NOT EXISTS collaborators_search_update
AFTER UPDATE OF name, role ON collaborators
BEGIN
  INSERT INTO collaborators_search_fts (collaborators_search_fts, rowid, name, role)
  VALUES ('delete', old.id, old.name, old.role);
  INSERT INTO collaborators_search_fts (rowid, name, role)
  VALUES (new.id, new.name, new.role);
END;

CREATE TRIGGER IF NOT EXISTS collaborator_tasks_search_insert
AFTER INSERT ON collaborator_tasks
BEGIN
  INSERT INTO collaborator_tasks_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

CREATE TRIGGER IF NOT EXISTS collaborator_tasks_search_delete
AFTER DELETE ON collaborator_tasks
BEGIN
  INSERT INTO collaborator_tasks_search_fts (collaborator_tasks_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
END;

CREATE TRIGGER IF NOT EXISTS collaborator_tasks_search_update
AFTER UPDATE OF title, description ON collaborator_tasks
BEGIN
  INSERT INTO collaborator_tasks_search_fts (collaborator_tasks_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
  INSERT INTO collaborator_tasks_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

CREATE TRIGGER IF NOT EXISTS project_events_search_insert
AFTER INSERT ON project_events
BEGIN
  INSERT INTO project_events_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

CREATE TRIGGER IF NOT EXISTS project_events_search_delete
AFTER DELETE ON project_events
BEGIN
  INSERT INTO project_events_search_fts (project_events_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
END;

CREATE TRIGGER IF NOT EXISTS project_events_search_update
AFTER UPDATE OF title, description ON project_events
BEGIN
  INSERT INTO project_events_search_fts (project_events_search_fts, rowid, title, description)
  VALUES ('delete', old.id, old.title, old.description);
  INSERT INTO project_events_search_fts (rowid, title, description)
  VALUES (new.id, new.title, new.description);
END;

CREATE TRIGGER IF NOT EXISTS quotations_search_insert
AFTER INSERT ON quotations
BEGIN
  INSERT INTO quotations_search_fts (rowid, product_name, platform)
  VALUES (new.id, new.product_name, new.platform);
END;

CREATE TRIGGER IF NOT EXISTS quotations_search_delete
AFTER DELETE ON quotations
BEGIN
  INSERT INTO quotations_search_fts (quotations_search_fts, rowid, product_name, platform)
  VALUES ('delete', old.id, old.product_name, old.platform);
END;

CREATE TRIGGER IF NOT EXISTS quotations_search_update
AFTER UPDATE OF product_name, platform ON quotations
BEGIN
  INSERT INTO quotations_search_fts (quotations_search_fts, rowid, product_name, platform)
  VALUES ('delete', old.id, old.product_name, old.platform);
  INSERT INTO quotations_search_fts (rowid, product_name, platform)
  VALUES (new.id, new.product_name, new.platform);
END;

CREATE TRIGGER IF NOT EXISTS project_references_search_insert
AFTER INSERT ON project_references
BEGIN
  INSERT INTO project_references_search_fts (rowid, title, url)
  VALUES (new.id, new.title, new.url);
END;

CREATE TRIGGER IF NOT EXISTS project_references_search_delete
AFTER DELETE ON project_references
BEGIN
  INSERT INTO project_references_search_fts (project_references_search_fts, rowid, title, url)
  VALUES ('delete', old.id, old.title, old.url);
END;

CREATE TRIGGER IF NOT EXISTS project_references_search_update
AFTER UPDATE OF title, url ON project_references
BEGIN
  INSERT INTO project_references_search_fts (project_references_search_fts, rowid, title, url)
  VALUES ('delete', old.id, old.title, old.url);
  INSERT INTO project_references_search_fts (rowid, title, url)
  VALUES (new.id, new.title, new.url);
END;

INSERT INTO meeting_reports_search_fts (meeting_reports_search_fts) VALUES ('rebuild');
INSERT INTO daily_activities_search_fts (daily_activities_search_fts) VALUES ('rebuild');
INSERT INTO collaborators_search_fts (collaborators_search_fts) VALUES ('rebuild');
INSERT INTO collaborator_tasks_search_fts (collaborator_tasks_search_fts) VALUES ('rebuild');
INSERT INTO project_events_search_fts (project_events_search_fts) VALUES ('rebuild');
INSERT INTO quotations_search_fts (quotations_search_fts) VALUES ('rebuild');
INSERT INTO project_references_search_fts (project_references_search_fts) VALUES ('rebuild');
