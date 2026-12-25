import crypto from "node:crypto";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import multer from "multer";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { closeDb, getPool, initDb, isPostgresReady } from "./db.js";
import {
  MAX_UPLOAD_BYTES,
  readBoardFile,
  saveBoardFile,
} from "./files.js";
import {
  createRateLimiter,
  extractClientIp,
  generateToken,
  hashToken,
  isValidBoardId,
  safeEqualHex,
} from "./auth.js";
import {
  createInvite,
  ensureBoard,
  findInviteByTokenHash,
  getBoardMeta,
  incrementInviteUses,
  listInvites,
  revokeInvite,
  updateBoardMeta,
} from "./persistence.js";
import { RoomManager } from "./roomManager.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const roomManager = new RoomManager();
const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 60 });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
});

async function authorizeAccess({ boardId, ownerToken, inviteToken, countUse = false }) {
  if (!isValidBoardId(boardId)) {
    return { allowed: false, status: 400, reason: "Invalid board ID" };
  }

  const board = await getBoardMeta(boardId);

  if (ownerToken) {
    const ownerHash = hashToken(ownerToken);
    if (!board) {
      const created = await ensureBoard(boardId, { ownerTokenHash: ownerHash });
      return { allowed: true, role: "owner", board: created, inviteId: null };
    }
    if (!board.owner_token_hash) {
      const claimed = await updateBoardMeta(boardId, { ownerTokenHash: ownerHash });
      return { allowed: true, role: "owner", board: claimed, inviteId: null };
    }
    if (safeEqualHex(board.owner_token_hash, ownerHash)) {
      return { allowed: true, role: "owner", board, inviteId: null };
    }
  }

  if (inviteToken) {
    const invHash = hashToken(inviteToken);
    const invite = await findInviteByTokenHash(invHash);
    if (!invite) {
      return { allowed: false, status: 403, reason: "Invalid invite token" };
    }
    if (invite.board_id !== boardId) {
      return { allowed: false, status: 403, reason: "Invite does not match board" };
    }
    if (invite.revoked_at) {
      return { allowed: false, status: 403, reason: "Invite revoked" };
    }
    if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
      return { allowed: false, status: 403, reason: "Invite expired" };
    }
    if (invite.max_uses !== null && invite.max_uses !== undefined && invite.uses_count >= invite.max_uses) {
      return { allowed: false, status: 403, reason: "Invite usage limit reached" };
    }
    if (countUse) {
      await incrementInviteUses(invite.id);
    }
    const resolvedBoard = board || (await ensureBoard(boardId));
    return {
      allowed: true,
      role: invite.role,
      board: resolvedBoard,
      inviteId: invite.id,
    };
  }

  return { allowed: false, status: 401, reason: "Missing or invalid credentials" };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "collabboard-api",
    storage: isPostgresReady() ? "postgres" : "file",
  });
});

// Create or register a board and issue an owner token
app.post("/api/boards", async (req, res) => {
  try {
    const requestedId = req.body?.id;
    const boardId = isValidBoardId(requestedId) ? requestedId : crypto.randomUUID();
    const title =
      typeof req.body?.title === "string" && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : "Nowa tablica";

    const existing = await getBoardMeta(boardId);
    if (existing && existing.owner_token_hash) {
      return res.status(409).json({ error: "Board already exists" });
    }

    const ownerToken = generateToken(24);
    const ownerTokenHash = hashToken(ownerToken);
    const board = await ensureBoard(boardId, { title, ownerTokenHash });

    res.status(201).json({
      id: board.id,
      title: board.title,
      maxParticipants: board.max_participants,
      ownerToken,
    });
  } catch (err) {
    console.error("POST /api/boards error:", err);
    res.status(500).json({ error: "Failed to create board" });
  }
});

// Get board metadata (authorized)
app.get("/api/boards/:id", async (req, res) => {
  const ip = extractClientIp(req);
  if (!authRateLimiter(ip)) {
    return res.status(429).json({ error: "Too many requests" });
  }

  try {
    const ownerToken = req.header("x-owner-token") || req.query.ownerToken;
    const inviteToken = req.header("x-invite-token") || req.query.inviteToken;
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken,
      inviteToken,
    });

    if (!auth.allowed) {
      return res.status(auth.status).json({ error: auth.reason });
    }

    res.json({
      id: auth.board.id,
      title: auth.board.title,
      role: auth.role,
      maxParticipants: auth.board.max_participants,
      activeParticipants: roomManager.getActiveClientCount(auth.board.id),
    });
  } catch (err) {
    console.error("GET /api/boards/:id error:", err);
    res.status(500).json({ error: "Failed to load board metadata" });
  }
});

// Update board metadata (title for owner/editor, maxParticipants for owner)
app.patch("/api/boards/:id", async (req, res) => {
  try {
    const ownerToken = req.header("x-owner-token");
    const inviteToken = req.header("x-invite-token");
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken,
      inviteToken,
    });
    if (!auth.allowed || auth.role === "viewer") {
      return res.status(403).json({ error: "Forbidden" });
    }

    const patch = {};
    if (typeof req.body?.title === "string" && req.body.title.trim()) {
      patch.title = req.body.title.trim().slice(0, 120);
    }
    if (auth.role === "owner" && typeof req.body?.maxParticipants === "number") {
      patch.maxParticipants = req.body.maxParticipants;
    }

    const updated = await updateBoardMeta(req.params.id, patch);
    res.json({
      id: updated.id,
      title: updated.title,
      maxParticipants: updated.max_participants,
    });
  } catch (err) {
    console.error("PATCH /api/boards/:id error:", err);
    res.status(500).json({ error: "Failed to update board" });
  }
});

// Resolve an invite token before guest joins (rate-limited)
app.get("/api/invites/resolve", async (req, res) => {
  const ip = extractClientIp(req);
  if (!authRateLimiter(ip)) {
    return res.status(429).json({ error: "Too many requests" });
  }

  try {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    const boardId = typeof req.query.board === "string" ? req.query.board : "";
    if (!token || !isValidBoardId(boardId)) {
      return res.status(400).json({ valid: false, reason: "Invalid parameters" });
    }

    const auth = await authorizeAccess({
      boardId,
      inviteToken: token,
      countUse: false,
    });

    if (!auth.allowed) {
      return res.status(auth.status).json({ valid: false, reason: auth.reason });
    }

    res.json({
      valid: true,
      boardId: auth.board.id,
      title: auth.board.title,
      role: auth.role,
      maxParticipants: auth.board.max_participants,
      activeParticipants: roomManager.getActiveClientCount(auth.board.id),
    });
  } catch (err) {
    console.error("GET /api/invites/resolve error:", err);
    res.status(500).json({ valid: false, reason: "Server error" });
  }
});

// List invites (owner only)
app.get("/api/boards/:id/invites", async (req, res) => {
  try {
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken: req.header("x-owner-token"),
    });
    if (!auth.allowed || auth.role !== "owner") {
      return res.status(403).json({ error: "Owner access required" });
    }

    const invites = await listInvites(req.params.id);
    res.json({ invites });
  } catch (err) {
    console.error("GET /api/boards/:id/invites error:", err);
    res.status(500).json({ error: "Failed to list invites" });
  }
});

// Create invite link (owner only)
app.post("/api/boards/:id/invites", async (req, res) => {
  try {
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken: req.header("x-owner-token"),
    });
    if (!auth.allowed || auth.role !== "owner") {
      return res.status(403).json({ error: "Owner access required" });
    }

    const role = req.body?.role === "viewer" ? "viewer" : "editor";
    const label =
      typeof req.body?.label === "string" && req.body.label.trim()
        ? req.body.label.trim().slice(0, 80)
        : null;
    const maxUses =
      typeof req.body?.maxUses === "number" && req.body.maxUses > 0
        ? Math.min(1000, Math.round(req.body.maxUses))
        : null;
    const expiresInHours =
      typeof req.body?.expiresInHours === "number" && req.body.expiresInHours > 0
        ? Math.min(24 * 365, req.body.expiresInHours)
        : null;
    const expiresAt = expiresInHours
      ? new Date(Date.now() + expiresInHours * 3600 * 1000).toISOString()
      : null;

    const rawToken = generateToken(24);
    const tokenHash = hashToken(rawToken);
    const invite = await createInvite({
      id: crypto.randomUUID(),
      boardId: req.params.id,
      tokenHash,
      role,
      label,
      maxUses,
      expiresAt,
    });

    res.status(201).json({
      invite,
      token: rawToken,
    });
  } catch (err) {
    console.error("POST /api/boards/:id/invites error:", err);
    res.status(500).json({ error: "Failed to create invite" });
  }
});

// Revoke invite link (owner only)
app.delete("/api/boards/:id/invites/:inviteId", async (req, res) => {
  try {
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken: req.header("x-owner-token"),
    });
    if (!auth.allowed || auth.role !== "owner") {
      return res.status(403).json({ error: "Owner access required" });
    }

    const revoked = await revokeInvite(req.params.id, req.params.inviteId);
    if (!revoked) {
      return res.status(404).json({ error: "Invite not found" });
    }

    roomManager.disconnectInviteClients(req.params.id, req.params.inviteId);
    res.json({ invite: revoked });
  } catch (err) {
    console.error("DELETE /api/boards/:id/invites/:inviteId error:", err);
    res.status(500).json({ error: "Failed to revoke invite" });
  }
});

// Upload image or PDF attachment (owner or editor only; validated by magic bytes)
app.post("/api/boards/:id/files", async (req, res) => {
  const ip = extractClientIp(req);
  if (!authRateLimiter(ip)) {
    return res.status(429).json({ error: "Too many requests" });
  }

  try {
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken: req.header("x-owner-token"),
      inviteToken: req.header("x-invite-token"),
    });
    if (!auth.allowed) {
      return res.status(auth.status).json({ error: auth.reason });
    }
    if (auth.role === "viewer") {
      return res.status(403).json({ error: "Viewer cannot upload files" });
    }

    upload.single("file")(req, res, async (multerErr) => {
      if (multerErr) {
        const status = multerErr.code === "LIMIT_FILE_SIZE" ? 413 : 400;
        return res.status(status).json({
          error:
            multerErr.code === "LIMIT_FILE_SIZE"
              ? "Plik przekracza maksymalny rozmiar 10 MB."
              : multerErr.message,
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "Brak pliku w żądaniu." });
      }

      try {
        const meta = saveBoardFile({
          boardId: auth.board.id,
          buffer: req.file.buffer,
          originalName: req.file.originalname,
        });

        if (isPostgresReady()) {
          await getPool().query(
            `INSERT INTO board_files (id, board_id, file_name, mime_type, ext, size_bytes)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [meta.id, meta.boardId, meta.fileName, meta.mimeType, meta.ext, meta.sizeBytes]
          );
        }

        res.status(201).json({ file: meta });
      } catch (validationErr) {
        res.status(400).json({ error: validationErr.message });
      }
    });
  } catch (err) {
    console.error("POST /api/boards/:id/files error:", err);
    res.status(500).json({ error: "Failed to upload file" });
  }
});

// Download / view board file attachment (owner, editor, or viewer of THIS board)
app.get("/api/boards/:id/files/:fileId", async (req, res) => {
  try {
    const ownerToken = req.header("x-owner-token") || req.query.ownerToken;
    const inviteToken = req.header("x-invite-token") || req.query.inviteToken;
    const auth = await authorizeAccess({
      boardId: req.params.id,
      ownerToken,
      inviteToken,
    });
    if (!auth.allowed) {
      return res.status(auth.status).json({ error: auth.reason });
    }

    const record = readBoardFile(auth.board.id, req.params.fileId);
    if (!record) {
      return res.status(404).json({ error: "File not found" });
    }

    res.setHeader("Content-Type", record.meta.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=86400");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${encodeURIComponent(record.meta.fileName)}"`
    );
    fs.createReadStream(record.filePath).pipe(res);
  } catch (err) {
    console.error("GET /api/boards/:id/files/:fileId error:", err);
    res.status(500).json({ error: "Failed to read file" });
  }
});

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4 * 1024 * 1024 });

wss.on("connection", async (socket, request) => {
  const ip = extractClientIp(request);
  if (!authRateLimiter(ip)) {
    socket.close(4429, "Rate limit exceeded");
    return;
  }

  try {
    const url = new URL(request.url || "/", "http://localhost");
    const boardId = url.searchParams.get("board") || "";
    const ownerToken = url.searchParams.get("ownerToken") || "";
    const inviteToken = url.searchParams.get("inviteToken") || "";
    const isReconnect = url.searchParams.get("reconnect") === "1";

    const auth = await authorizeAccess({
      boardId,
      ownerToken,
      inviteToken,
      countUse: Boolean(inviteToken) && !isReconnect,
    });

    if (!auth.allowed) {
      socket.close(4403, auth.reason || "Unauthorized");
      return;
    }

    await roomManager.attachClient(socket, {
      boardId: auth.board.id,
      role: auth.role,
      inviteId: auth.inviteId,
      maxParticipants: auth.board.max_participants || 30,
    });
  } catch (err) {
    console.error("WS connection error:", err);
    socket.close(1011, "Internal error");
  }
});

async function start() {
  await initDb();
  const port = Number(process.env.PORT || 4000);
  server.listen(port, "0.0.0.0", () => {
    console.log(`CollabBoard API listening on ${port} (storage: ${isPostgresReady() ? "postgres" : "file"})`);
  });
}

async function shutdown() {
  console.log("Shutting down CollabBoard API, flushing snapshots...");
  await roomManager.flushAll().catch(() => {});
  await closeDb();
  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

start();
