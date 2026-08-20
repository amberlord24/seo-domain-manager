CREATE TABLE IF NOT EXISTS seo_records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL DEFAULT '',
  keyword TEXT NOT NULL DEFAULT '',
  current_sv TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  index_status TEXT NOT NULL DEFAULT '',
  rank INTEGER,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expired_records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT NOT NULL DEFAULT '',
  date TEXT NOT NULL DEFAULT '',
  keyword TEXT NOT NULL DEFAULT '',
  amp_url TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  index_status TEXT NOT NULL DEFAULT '',
  rank INTEGER,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  date_ranked TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS domain_legs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fresh_id INTEGER NOT NULL,
  expired_id INTEGER NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(fresh_id,expired_id)
);

CREATE INDEX IF NOT EXISTS idx_fresh_kw ON seo_records(keyword);
CREATE INDEX IF NOT EXISTS idx_expired_kw ON expired_records(keyword);
CREATE INDEX IF NOT EXISTS idx_legs_fresh ON domain_legs(fresh_id);
