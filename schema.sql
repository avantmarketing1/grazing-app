-- Shared unified Field to Forest Landowner tables (identical to Canopy & Rainforest Regen)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- Grazing & LPA Compliance farms (one or more PIC properties per landowner account)
CREATE TABLE IF NOT EXISTS grazing_farms (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  pic TEXT NOT NULL DEFAULT '',
  lpa_number TEXT NOT NULL DEFAULT '',
  lot_dp TEXT NOT NULL DEFAULT '',
  lga TEXT NOT NULL DEFAULT 'Lismore City',
  address TEXT NOT NULL DEFAULT '',
  center_lat REAL NOT NULL DEFAULT -28.765,
  center_lng REAL NOT NULL DEFAULT 153.285,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_grazing_farms_user ON grazing_farms(user_id, updated_at DESC);
