import pg from "pg";

const { Pool } = pg;

let pool = null;
let postgresReady = false;

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS boards (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  owner_id UUID REFERENCES users(id),
  document JSONB NOT NULL DEFAULT '{}'::jsonb,
  owner_token_hash TEXT,
  max_participants INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE boards
  ADD COLUMN IF NOT EXISTS owner_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS max_participants INTEGER NOT NULL DEFAULT 30;

CREATE TABLE IF NOT EXISTS board_updates (
  id BIGSERIAL PRIMARY KEY,
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  update_data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_board_updates_board_id_id
  ON board_updates (board_id, id);

CREATE TABLE IF NOT EXISTS board_snapshots (
  board_id UUID PRIMARY KEY REFERENCES boards(id) ON DELETE CASCADE,
  state_data BYTEA NOT NULL,
  last_update_id BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS board_invites (
  id UUID PRIMARY KEY,
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
  label TEXT,
  max_uses INTEGER,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_board_invites_board_id
  ON board_invites (board_id);

CREATE TABLE IF NOT EXISTS board_files (
  id UUID PRIMARY KEY,
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  ext TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_board_files_board_id
  ON board_files (board_id);
`;

export async function initDb() {
  const hasPgConfig = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_HOST);
  if (!hasPgConfig) {
    postgresReady = false;
    return false;
  }

  try {
    pool = process.env.DATABASE_URL
      ? new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 })
      : new Pool({
          host: process.env.POSTGRES_HOST,
          port: Number(process.env.POSTGRES_PORT || 5432),
          database: process.env.POSTGRES_DB || "collabboard",
          user: process.env.POSTGRES_USER || "collabboard",
          password: process.env.POSTGRES_PASSWORD || "change-me",
          connectionTimeoutMillis: 3000,
        });

    await pool.query("SELECT 1");
    await pool.query(BOOTSTRAP_SQL);
    postgresReady = true;
    console.log("CollabBoard connected to PostgreSQL and verified schema.");
    return true;
  } catch (err) {
    console.warn("PostgreSQL unavailable, falling back to local file persistence:", err.message);
    if (pool) {
      await pool.end().catch(() => {});
      pool = null;
    }
    postgresReady = false;
    return false;
  }
}

export function getPool() {
  return pool;
}

export function isPostgresReady() {
  return postgresReady;
}

export async function closeDb() {
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
    postgresReady = false;
  }
}
