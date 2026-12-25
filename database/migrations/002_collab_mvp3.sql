-- CollabBoard MVP 3.0 additive schema migration
-- Preserves existing users and boards tables from 001_initial.sql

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
