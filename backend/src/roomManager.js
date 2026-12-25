import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { WebSocket } from "ws";
import {
  appendBoardUpdate,
  loadBoardState,
  saveBoardSnapshot,
} from "./persistence.js";

export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;
export const MESSAGE_CONTROL = 3;

const SNAPSHOT_EVERY_N_UPDATES = 50;
const ROOM_IDLE_UNLOAD_MS = 30_000;

export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  getActiveClientCount(boardId) {
    const room = this.rooms.get(boardId);
    return room ? room.clients.size : 0;
  }

  async getOrCreateRoom(boardId) {
    let room = this.rooms.get(boardId);
    if (room) {
      if (room.unloadTimer) {
        clearTimeout(room.unloadTimer);
        room.unloadTimer = null;
      }
      return room;
    }

    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);

    const loaded = await loadBoardState(boardId);
    if (loaded.snapshot && loaded.snapshot.length > 0) {
      Y.applyUpdate(doc, loaded.snapshot, "persistence");
    }
    for (const upd of loaded.updates) {
      if (upd && upd.length > 0) {
        Y.applyUpdate(doc, upd, "persistence");
      }
    }

    room = {
      boardId,
      doc,
      awareness,
      clients: new Map(), // ws -> { role, inviteId, controlledAwarenessIds: Set<number> }
      updatesSinceSnapshot: loaded.updates.length,
      lastUpdateId: loaded.lastUpdateId,
      writeQueue: Promise.resolve(),
      unloadTimer: null,
    };

    doc.on("update", (update, origin) => {
      if (origin === "persistence") return;

      // Broadcast incremental update to all other clients in this room
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);

      for (const [clientWs] of room.clients.entries()) {
        if (clientWs !== origin && clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(message);
        }
      }

      // Persist incremental update + periodic snapshot
      room.writeQueue = room.writeQueue
        .then(async () => {
          const updateId = await appendBoardUpdate(boardId, update);
          room.lastUpdateId = Math.max(room.lastUpdateId, updateId);
          room.updatesSinceSnapshot += 1;
          if (room.updatesSinceSnapshot >= SNAPSHOT_EVERY_N_UPDATES) {
            const fullState = Y.encodeStateAsUpdate(doc);
            await saveBoardSnapshot(boardId, fullState, room.lastUpdateId);
            room.updatesSinceSnapshot = 0;
          }
        })
        .catch((err) => {
          console.error(`Persistence error for board ${boardId}:`, err);
        });
    });

    awareness.on("update", ({ added, updated, removed }, origin) => {
      const changedClients = added.concat(updated, removed);
      if (origin && room.clients.has(origin)) {
        const info = room.clients.get(origin);
        for (const id of added) info.controlledAwarenessIds.add(id);
        for (const id of removed) info.controlledAwarenessIds.delete(id);
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changedClients)
      );
      const message = encoding.toUint8Array(encoder);

      for (const [clientWs] of room.clients.entries()) {
        if (clientWs !== origin && clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(message);
        }
      }
    });

    this.rooms.set(boardId, room);
    return room;
  }

  async attachClient(ws, { boardId, role, inviteId = null, maxParticipants = 30 }) {
    const room = await this.getOrCreateRoom(boardId);

    if (room.clients.size >= maxParticipants) {
      ws.close(4429, "Board participant limit reached");
      return;
    }

    const clientInfo = {
      role,
      inviteId,
      controlledAwarenessIds: new Set(),
    };
    room.clients.set(ws, clientInfo);

    // Send Sync Step 1 (server state vector)
    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, room.doc);
    ws.send(encoding.toUint8Array(syncEncoder));

    // Send current awareness states
    const awarenessStates = room.awareness.getStates();
    if (awarenessStates.size > 0) {
      const awEncoder = encoding.createEncoder();
      encoding.writeVarUint(awEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        awEncoder,
        awarenessProtocol.encodeAwarenessUpdate(
          room.awareness,
          Array.from(awarenessStates.keys())
        )
      );
      ws.send(encoding.toUint8Array(awEncoder));
    }

    ws.on("message", (raw) => {
      try {
        const data =
          raw instanceof Uint8Array
            ? raw
            : Array.isArray(raw)
              ? Buffer.concat(raw)
              : new Uint8Array(raw);

        const decoder = decoding.createDecoder(data);
        const messageType = decoding.readVarUint(decoder);

        if (messageType === MESSAGE_SYNC) {
          // Peek sync subtype to enforce viewer read-only on backend!
          const syncDecoderClone = decoding.createDecoder(data);
          decoding.readVarUint(syncDecoderClone); // MESSAGE_SYNC
          const syncMessageType = decoding.readVarUint(syncDecoderClone);

          const isWriteMessage =
            syncMessageType === syncProtocol.messageYjsSyncStep2 ||
            syncMessageType === syncProtocol.messageYjsUpdate;

          if (isWriteMessage && clientInfo.role === "viewer") {
            const ctrlEncoder = encoding.createEncoder();
            encoding.writeVarUint(ctrlEncoder, MESSAGE_CONTROL);
            encoding.writeVarString(
              ctrlEncoder,
              JSON.stringify({ type: "permission_denied", reason: "read_only" })
            );
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(encoding.toUint8Array(ctrlEncoder));
            }
            return;
          }

          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_SYNC);
          syncProtocol.readSyncMessage(decoder, encoder, room.doc, ws);
          if (encoding.length(encoder) > 1 && ws.readyState === WebSocket.OPEN) {
            ws.send(encoding.toUint8Array(encoder));
          }
          return;
        }

        if (messageType === MESSAGE_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(
            room.awareness,
            decoding.readVarUint8Array(decoder),
            ws
          );
        }
      } catch (err) {
        console.error(`Malformed WS message on board ${boardId}:`, err.message);
      }
    });

    ws.on("close", () => {
      const info = room.clients.get(ws);
      room.clients.delete(ws);

      if (info && info.controlledAwarenessIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(
          room.awareness,
          Array.from(info.controlledAwarenessIds),
          null
        );
      }

      if (room.clients.size === 0) {
        room.unloadTimer = setTimeout(() => {
          this.flushAndUnloadRoom(boardId).catch(() => {});
        }, ROOM_IDLE_UNLOAD_MS);
        room.unloadTimer.unref?.();
      }
    });
  }

  disconnectInviteClients(boardId, inviteId) {
    const room = this.rooms.get(boardId);
    if (!room) return;

    for (const [ws, info] of room.clients.entries()) {
      if (info.inviteId === inviteId && ws.readyState === WebSocket.OPEN) {
        const ctrlEncoder = encoding.createEncoder();
        encoding.writeVarUint(ctrlEncoder, MESSAGE_CONTROL);
        encoding.writeVarString(
          ctrlEncoder,
          JSON.stringify({ type: "invite_revoked" })
        );
        ws.send(encoding.toUint8Array(ctrlEncoder));
        ws.close(4403, "Invite revoked");
      }
    }
  }

  async flushAndUnloadRoom(boardId) {
    const room = this.rooms.get(boardId);
    if (!room || room.clients.size > 0) return;

    await room.writeQueue;
    if (room.updatesSinceSnapshot > 0) {
      const fullState = Y.encodeStateAsUpdate(room.doc);
      await saveBoardSnapshot(boardId, fullState, room.lastUpdateId);
      room.updatesSinceSnapshot = 0;
    }
    room.doc.destroy();
    this.rooms.delete(boardId);
  }

  async flushAll() {
    for (const [boardId, room] of this.rooms.entries()) {
      await room.writeQueue;
      if (room.updatesSinceSnapshot > 0) {
        const fullState = Y.encodeStateAsUpdate(room.doc);
        await saveBoardSnapshot(boardId, fullState, room.lastUpdateId);
        room.updatesSinceSnapshot = 0;
      }
    }
  }
}
