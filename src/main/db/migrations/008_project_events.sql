CREATE TABLE project_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL CHECK (
    event_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
  ),
  event_time TEXT NOT NULL CHECK (
    event_time GLOB '[0-9][0-9]:[0-9][0-9]'
    AND substr(event_time, 1, 2) BETWEEN '00' AND '23'
    AND substr(event_time, 4, 2) BETWEEN '00' AND '59'
  ),
  event_type TEXT NOT NULL CHECK (event_type IN ('reuniao', 'prazo', 'entrega')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_project_events_project_datetime
  ON project_events (project_id, event_date, event_time);
