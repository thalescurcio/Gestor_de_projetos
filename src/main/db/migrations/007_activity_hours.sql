ALTER TABLE daily_activities
  ADD COLUMN hours_worked REAL NOT NULL DEFAULT 0 CHECK (hours_worked >= 0);

ALTER TABLE daily_activities
  ADD COLUMN hourly_rate_snapshot REAL NOT NULL DEFAULT 0;

ALTER TABLE daily_activities
  ADD COLUMN total_payment REAL NOT NULL DEFAULT 0;
