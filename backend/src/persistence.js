import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool, isPostgresReady } from "./db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, "../../storage/data");

function getDataDir() {
  const dir = process.env.COLLABBOARD_DATA_DIR || DEFAULT_DATA_DIR;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getMetaFilePath() {
  return path.join(getDataDir(), "meta.json");
}

function readFileMeta() {
  const p = getMetaFilePath();
  if (!fs.existsSync(p)) {
    return { boards: {}, invites: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return { boards: {}, invites: {} };
  }
}

function writeFileMeta(data) {
  const p = getMetaFilePath();
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, p);
}

function getBoardDir(boardId) {
  const dir = path.join(getDataDir(), "boards", boardId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function getBoardMeta(boardId) {
  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `SELECT id, title, owner_token_hash, max_participants, created_at, updated_at
       FROM boards WHERE id = $1`,
      [boardId]
    );
    return rows[0] || null;
  }

  const meta = readFileMeta();
  return meta.boards[boardId] || null;
}

export async function ensureBoard(boardId, { title = "Nowa tablica", ownerTokenHash = null, maxParticipants = 30 } = {}) {
  const existing = await getBoardMeta(boardId);
  if (existing) {
    if (!existing.owner_token_hash && ownerTokenHash) {
      return updateBoardMeta(boardId, { ownerTokenHash });
    }
    return existing;
  }

  const now = new Date().toISOString();
  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `INSERT INTO boards (id, title, owner_token_hash, max_participants)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET updated_at = NOW()
       RETURNING id, title, owner_token_hash, max_participants, created_at, updated_at`,
      [boardId, title, ownerTokenHash, maxParticipants]
    );
    return rows[0];
  }

  const meta = readFileMeta();
  const record = {
    id: boardId,
    title,
    owner_token_hash: ownerTokenHash,
    max_participants: maxParticipants,
    created_at: now,
    updated_at: now,
  };
  meta.boards[boardId] = record;
  writeFileMeta(meta);
  return record;
}

export async function updateBoardMeta(boardId, patch) {
  if (isPostgresReady()) {
    const fields = [];
    const values = [boardId];
    let idx = 2;
    if (typeof patch.title === "string") {
      fields.push(`title = $${idx++}`);
      values.push(patch.title);
    }
    if (typeof patch.ownerTokenHash === "string") {
      fields.push(`owner_token_hash = $${idx++}`);
      values.push(patch.ownerTokenHash);
    }
    if (typeof patch.maxParticipants === "number") {
      fields.push(`max_participants = $${idx++}`);
      values.push(Math.max(2, Math.min(100, Math.round(patch.maxParticipants))));
    }
    if (fields.length === 0) return getBoardMeta(boardId);
    fields.push("updated_at = NOW()");
    const { rows } = await getPool().query(
      `UPDATE boards SET ${fields.join(", ")} WHERE id = $1
       RETURNING id, title, owner_token_hash, max_participants, created_at, updated_at`,
      values
    );
    return rows[0] || null;
  }

  const meta = readFileMeta();
  const current = meta.boards[boardId];
  if (!current) return null;
  if (typeof patch.title === "string") current.title = patch.title;
  if (typeof patch.ownerTokenHash === "string") current.owner_token_hash = patch.ownerTokenHash;
  if (typeof patch.maxParticipants === "number") {
    current.max_participants = Math.max(2, Math.min(100, Math.round(patch.maxParticipants)));
  }
  current.updated_at = new Date().toISOString();
  writeFileMeta(meta);
  return current;
}

export async function loadBoardState(boardId) {
  if (isPostgresReady()) {
    const snapRes = await getPool().query(
      `SELECT state_data, last_update_id FROM board_snapshots WHERE board_id = $1`,
      [boardId]
    );
    const snapshot = snapRes.rows[0]?.state_data
      ? new Uint8Array(snapRes.rows[0].state_data)
      : null;
    const lastUpdateId = Number(snapRes.rows[0]?.last_update_id || 0);

    const updRes = await getPool().query(
      `SELECT id, update_data FROM board_updates
       WHERE board_id = $1 AND id > $2
       ORDER BY id ASC`,
      [boardId, lastUpdateId]
    );
    const updates = updRes.rows.map((r) => new Uint8Array(r.update_data));
    const maxId =
      updRes.rows.length > 0
        ? Number(updRes.rows[updRes.rows.length - 1].id)
        : lastUpdateId;

    return { snapshot, updates, lastUpdateId: maxId };
  }

  const dir = getBoardDir(boardId);
  const snapPath = path.join(dir, "snapshot.bin");
  const updatesPath = path.join(dir, "updates.log");

  const snapshot = fs.existsSync(snapPath)
    ? new Uint8Array(fs.readFileSync(snapPath))
    : null;
  const updates = [];
  if (fs.existsSync(updatesPath)) {
    const lines = fs.readFileSync(updatesPath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      try {
        updates.push(new Uint8Array(Buffer.from(line, "base64")));
      } catch {
        // ignore corrupted trailing line
      }
    }
  }
  return { snapshot, updates, lastUpdateId: updates.length };
}

export async function appendBoardUpdate(boardId, updateBytes) {
  const buf = Buffer.from(updateBytes);

  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `INSERT INTO board_updates (board_id, update_data) VALUES ($1, $2) RETURNING id`,
      [boardId, buf]
    );
    return Number(rows[0].id);
  }

  const dir = getBoardDir(boardId);
  const updatesPath = path.join(dir, "updates.log");
  fs.appendFileSync(updatesPath, `${buf.toString("base64")}\n`, "utf8");
  return Date.now();
}

export async function saveBoardSnapshot(boardId, stateBytes, lastUpdateId) {
  const buf = Buffer.from(stateBytes);

  if (isPostgresReady()) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO board_snapshots (board_id, state_data, last_update_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (board_id)
         DO UPDATE SET state_data = EXCLUDED.state_data,
                       last_update_id = EXCLUDED.last_update_id,
                       updated_at = NOW()`,
        [boardId, buf, lastUpdateId]
      );
      await client.query(
        `DELETE FROM board_updates WHERE board_id = $1 AND id <= $2`,
        [boardId, lastUpdateId]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return;
  }

  const dir = getBoardDir(boardId);
  const snapPath = path.join(dir, "snapshot.bin");
  const tmpPath = `${snapPath}.tmp`;
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, snapPath);
  const updatesPath = path.join(dir, "updates.log");
  if (fs.existsSync(updatesPath)) {
    fs.writeFileSync(updatesPath, "", "utf8");
  }
}

export async function createInvite({
  id,
  boardId,
  tokenHash,
  role,
  label = null,
  maxUses = null,
  expiresAt = null,
}) {
  const now = new Date().toISOString();

  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `INSERT INTO board_invites (id, board_id, token_hash, role, label, max_uses, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, board_id, role, label, max_uses, uses_count, expires_at, revoked_at, created_at`,
      [id, boardId, tokenHash, role, label, maxUses, expiresAt]
    );
    return rows[0];
  }

  const meta = readFileMeta();
  const record = {
    id,
    board_id: boardId,
    token_hash: tokenHash,
    role,
    label,
    max_uses: maxUses,
    uses_count: 0,
    expires_at: expiresAt,
    revoked_at: null,
    created_at: now,
  };
  meta.invites[id] = record;
  writeFileMeta(meta);
  const { token_hash: _hidden, ...safe } = record;
  return safe;
}

export async function listInvites(boardId) {
  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `SELECT id, board_id, role, label, max_uses, uses_count, expires_at, revoked_at, created_at
       FROM board_invites
       WHERE board_id = $1
       ORDER BY created_at DESC`,
      [boardId]
    );
    return rows;
  }

  const meta = readFileMeta();
  return Object.values(meta.invites)
    .filter((inv) => inv.board_id === boardId)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .map(({ token_hash: _hidden, ...safe }) => safe);
}

export async function findInviteByTokenHash(tokenHash) {
  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `SELECT id, board_id, token_hash, role, label, max_uses, uses_count, expires_at, revoked_at, created_at
       FROM board_invites
       WHERE token_hash = $1`,
      [tokenHash]
    );
    return rows[0] || null;
  }

  const meta = readFileMeta();
  return (
    Object.values(meta.invites).find((inv) => inv.token_hash === tokenHash) ||
    null
  );
}

export async function incrementInviteUses(inviteId) {
  if (isPostgresReady()) {
    await getPool().query(
      `UPDATE board_invites SET uses_count = uses_count + 1 WHERE id = $1`,
      [inviteId]
    );
    return;
  }

  const meta = readFileMeta();
  if (meta.invites[inviteId]) {
    meta.invites[inviteId].uses_count += 1;
    writeFileMeta(meta);
  }
}

export async function revokeInvite(boardId, inviteId) {
  const now = new Date().toISOString();

  if (isPostgresReady()) {
    const { rows } = await getPool().query(
      `UPDATE board_invites
       SET revoked_at = NOW()
       WHERE id = $1 AND board_id = $2
       RETURNING id, board_id, role, label, max_uses, uses_count, expires_at, revoked_at, created_at`,
      [inviteId, boardId]
    );
    return rows[0] || null;
  }

  const meta = readFileMeta();
  const inv = meta.invites[inviteId];
  if (!inv || inv.board_id !== boardId) return null;
  inv.revoked_at = now;
  writeFileMeta(meta);
  const { token_hash: _hidden, ...safe } = inv;
  return safe;
}
