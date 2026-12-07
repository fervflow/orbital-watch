CREATE TABLE IF NOT EXISTS watches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  radius_km REAL NOT NULL,
  min_elevation REAL NOT NULL,
  chat_id TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sat_id INTEGER,
  sat_name TEXT,
  watch_id TEXT,
  watch_name TEXT,
  at TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);

-- One row per logical event, regardless of which client scheduled it.
CREATE UNIQUE INDEX IF NOT EXISTS alerts_dedupe
  ON alerts (kind, COALESCE(sat_id, -1), COALESCE(watch_id, '-'), COALESCE(at, '-'));

CREATE INDEX IF NOT EXISTS alerts_due ON alerts (sent_at, at);
CREATE INDEX IF NOT EXISTS alerts_created ON alerts (created_at DESC);
