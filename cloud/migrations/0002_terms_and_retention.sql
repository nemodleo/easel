-- AI-generated with Claude Code, 2026-12-08, reviewed by Hyun Park
-- Terms acceptance on the account, and retention limits the privacy policy (/privacy) states.

-- Which terms version the account accepted, and when (ms). Set at a sign-in that showed the consent line; NULL for accounts made before
-- this migration until their next such sign-in.
ALTER TABLE accounts ADD COLUMN terms_version TEXT;
ALTER TABLE accounts ADD COLUMN terms_at INTEGER;

-- Rate-limit counters end with their window. 0001 cleared rows by comparing `win` with a day number, but `win` counts windows of the
-- counter's own length (a minute, ten minutes, an hour), so short-window rows were never cleared. `until` is when the window ends (ms);
-- the hourly job deletes rows past it. Old rows (until = 0) go at the next run.
ALTER TABLE rate ADD COLUMN until INTEGER NOT NULL DEFAULT 0;
CREATE INDEX rate_until ON rate(until);

-- The audit log stays append-only, but no longer forever: rows older than one year (by the database's clock) may be deleted, and the
-- hourly job does so. Rows younger than a year still cannot be deleted; no row can be changed.
DROP TRIGGER audit_no_delete;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit
  WHEN OLD.at >= (CAST(strftime('%s', 'now') AS INTEGER) - 365 * 86400) * 1000
  BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE INDEX audit_at ON audit(at);

-- Reports are deleted one year after they were filed (hourly job).
CREATE INDEX reports_created ON reports(created_at);

-- audit.actor may now also be "guest" (an anonymous report). No schema change: the column is free text.
