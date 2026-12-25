import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Y from "yjs";
import * as syncProtocol from "y-protocols/sync";
import * as awarenessProtocol from "y-protocols/awareness";
import * as encoding from "lib0/encoding";
import * as decoding from "lib0/decoding";
import { IndexeddbPersistence } from "y-indexeddb";
import type {
  BoardRole,
  CanvasObject,
  ConnectionStatus,
  ParticipantPresence,
  Point,
  SaveStatus,
} from "@/types/canvas";
import { cloneObject, cloneObjects } from "@/services/objectOperations";
import { getWsBaseUrl, patchBoardMeta } from "@/services/api";

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_CONTROL = 3;

const LOCAL_ORIGIN = "collabboard-local";
const MIGRATION_ORIGIN = "collabboard-migration";
const REMOTE_ORIGIN = "collabboard-remote";

const LEASE_TTL_MS = 4500;
const LEASE_RENEW_MS = 1500;
const CURSOR_THROTTLE_MS = 40;

const PARTICIPANT_COLORS = [
  "#6259c7",
  "#e05666",
  "#2f9e6f",
  "#d9822b",
  "#2b7cd3",
  "#9b51e0",
  "#0f9d9a",
  "#c24d8b",
];

function pickUserColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return PARTICIPANT_COLORS[Math.abs(hash) % PARTICIPANT_COLORS.length];
}

function readElementsFromDoc(
  yElements: Y.Map<CanvasObject>,
  yOrder: Y.Array<string>
): CanvasObject[] {
  const orderedIds = yOrder.toArray();
  const seen = new Set<string>();
  const result: CanvasObject[] = [];

  for (const id of orderedIds) {
    if (seen.has(id)) continue;
    const item = yElements.get(id);
    if (item) {
      seen.add(id);
      result.push(cloneObject(item));
    }
  }

  yElements.forEach((value, key) => {
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cloneObject(value));
    }
  });

  return result;
}

interface UseCollaborationOptions {
  boardId: string;
  enabled: boolean;
  role: BoardRole;
  displayName: string;
  ownerToken: string | null;
  inviteToken: string | null;
  onRevoked?: (reason: string) => void;
}

export function useCollaboration({
  boardId,
  enabled,
  role,
  displayName,
  ownerToken,
  inviteToken,
  onRevoked,
}: UseCollaborationOptions) {
  const [committedElements, setCommittedElements] = useState<CanvasObject[]>([]);
  const [previewElements, setPreviewElements] = useState<CanvasObject[] | null>(null);
  const [boardTitle, setBoardTitleState] = useState("Nowa tablica");
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [participants, setParticipants] = useState<ParticipantPresence[]>([]);

  const docRef = useRef<Y.Doc | null>(null);
  const awarenessRef = useRef<awarenessProtocol.Awareness | null>(null);
  const undoManagerRef = useRef<Y.UndoManager | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const roleRef = useRef<BoardRole>(role);
  roleRef.current = role;

  const sessionIdRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess-${Math.random().toString(36).slice(2)}`
  );
  const userColorRef = useRef<string>(pickUserColor(sessionIdRef.current));

  const lastCursorSentAtRef = useRef(0);
  const lastCursorPointRef = useRef<Point | null>(null);
  const leaseRenewTimerRef = useRef<number | null>(null);
  const activeLeaseIdsRef = useRef<string[]>([]);
  const saveTimerRef = useRef<number | null>(null);
  const onRevokedRef = useRef(onRevoked);
  onRevokedRef.current = onRevoked;

  const elements = previewElements ?? committedElements;

  // Sync local awareness profile when displayName or role changes
  useEffect(() => {
    const awareness = awarenessRef.current;
    if (!awareness) return;
    const current = awareness.getLocalState() || {};
    awareness.setLocalState({
      ...current,
      sessionId: sessionIdRef.current,
      name: displayName || "Gość",
      color: userColorRef.current,
      role,
      status: connectionStatus === "reconnecting" ? "reconnecting" : "online",
    });
  }, [displayName, role, connectionStatus]);

  // Main Yjs Doc + IndexedDB + WebSocket lifecycle
  useEffect(() => {
    if (!enabled || (!ownerToken && !inviteToken)) return;

    let destroyed = false;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;
    let hasSyncedOnce = false;
    let revoked = false;

    const doc = new Y.Doc();
    const yElements = doc.getMap<CanvasObject>("elements");
    const yOrder = doc.getArray<string>("order");
    const yMeta = doc.getMap<unknown>("meta");
    const awareness = new awarenessProtocol.Awareness(doc);

    const undoManager = new Y.UndoManager([yElements, yOrder], {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: 400,
    });

    docRef.current = doc;
    awarenessRef.current = awareness;
    undoManagerRef.current = undoManager;

    const syncReactState = () => {
      if (destroyed) return;
      const nextEls = readElementsFromDoc(yElements, yOrder);
      setCommittedElements(nextEls);
      const t = yMeta.get("title");
      if (typeof t === "string" && t.length > 0) {
        setBoardTitleState(t);
      }
      setCanUndo(undoManager.undoStack.length > 0);
      setCanRedo(undoManager.redoStack.length > 0);

      // Keep localStorage mirror for MVP 1.0/2.0 backward compatibility
      try {
        localStorage.setItem(
          `collabboard:${boardId}`,
          JSON.stringify({
            title: typeof t === "string" && t ? t : "Nowa tablica",
            elements: nextEls,
          })
        );
      } catch {
        // ignore quota errors
      }
    };

    const syncAwarenessState = () => {
      if (destroyed) return;
      const now = Date.now();
      const list: ParticipantPresence[] = [];
      awareness.getStates().forEach((state, clientId) => {
        if (!state || !state.name) return;
        const leaseValid =
          typeof state.leaseExpiresAt === "number" && state.leaseExpiresAt > now;
        list.push({
          clientId,
          sessionId: String(state.sessionId || clientId),
          name: String(state.name),
          color: String(state.color || "#6259c7"),
          role: (state.role as BoardRole) || "editor",
          cursor: (state.cursor as Point | null) || null,
          editingIds: leaseValid && Array.isArray(state.editingIds) ? state.editingIds : [],
          leaseExpiresAt: leaseValid ? state.leaseExpiresAt : 0,
          status: state.status === "reconnecting" ? "reconnecting" : "online",
          isSelf: clientId === doc.clientID,
        });
      });
      setParticipants(list);
    };

    awareness.setLocalState({
      sessionId: sessionIdRef.current,
      name: displayName || "Właściciel",
      color: userColorRef.current,
      role: roleRef.current,
      cursor: null,
      editingIds: [],
      leaseExpiresAt: 0,
      status: "online",
    });

    yElements.observe(syncReactState);
    yOrder.observe(syncReactState);
    yMeta.observe(syncReactState);
    awareness.on("change", syncAwarenessState);

    // Local IndexedDB persistence for offline resilience
    let idb: IndexeddbPersistence | null = null;
    try {
      idb = new IndexeddbPersistence(`collabboard-ydoc:${boardId}`, doc);
      idb.on("synced", () => {
        syncReactState();
      });
    } catch {
      // IndexedDB may be unavailable in restricted contexts
    }

    const migrateLocalStorageIfNeeded = () => {
      if (roleRef.current === "viewer") return;
      if (yElements.size > 0) return;
      try {
        const stored = localStorage.getItem(`collabboard:${boardId}`);
        if (!stored) return;
        const parsed = JSON.parse(stored);
        const legacyElements = Array.isArray(parsed?.elements) ? parsed.elements : [];
        const legacyTitle = typeof parsed?.title === "string" ? parsed.title : "";
        if (legacyElements.length === 0 && !legacyTitle) return;

        doc.transact(() => {
          for (const el of legacyElements) {
            if (el && el.id) {
              yElements.set(el.id, cloneObject(el));
              yOrder.push([el.id]);
            }
          }
          if (legacyTitle) {
            yMeta.set("title", legacyTitle);
          }
        }, MIGRATION_ORIGIN);
      } catch {
        // ignore malformed legacy data
      }
    };

    const sendUpdateToServer = (update: Uint8Array) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        setSaveStatus(navigator.onLine ? "reconnecting" : "offline");
        return;
      }
      if (roleRef.current === "viewer") return;

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      ws.send(encoding.toUint8Array(encoder));

      setSaveStatus("saving");
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        if (!destroyed) setSaveStatus("saved");
      }, 280);
    };

    const handleDocUpdate = (update: Uint8Array, origin: unknown) => {
      if (
        origin === LOCAL_ORIGIN ||
        origin === MIGRATION_ORIGIN ||
        origin === undoManager
      ) {
        sendUpdateToServer(update);
      }
    };

    const handleLocalAwarenessUpdate = (
      { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown
    ) => {
      if (origin === REMOTE_ORIGIN) return;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      const changed = added.concat(updated, removed);
      if (changed.length === 0) return;

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
      );
      ws.send(encoding.toUint8Array(encoder));
    };

    doc.on("update", handleDocUpdate);
    awareness.on("update", handleLocalAwarenessUpdate);

    const scheduleReconnect = () => {
      if (destroyed || revoked) return;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      const delay = Math.min(15_000, 1000 * Math.pow(2, reconnectAttempt));
      reconnectAttempt += 1;
      setConnectionStatus(navigator.onLine ? "reconnecting" : "offline");
      setSaveStatus(navigator.onLine ? "reconnecting" : "offline");

      reconnectTimer = window.setTimeout(() => {
        if (!destroyed && !revoked) connect();
      }, delay);
    };

    const connect = () => {
      if (destroyed || revoked) return;
      setConnectionStatus(hasSyncedOnce ? "reconnecting" : "connecting");

      const params = new URLSearchParams({ board: boardId });
      if (ownerToken) params.set("ownerToken", ownerToken);
      if (inviteToken) params.set("inviteToken", inviteToken);
      if (hasSyncedOnce) params.set("reconnect", "1");

      const wsUrl = `${getWsBaseUrl()}/ws?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onopen = () => {
        if (destroyed) {
          ws.close();
          return;
        }
        reconnectAttempt = 0;
        setConnectionStatus("connected");
        setSaveStatus("saved");

        // Send Sync Step 1 (request missing updates from server)
        const syncEncoder = encoding.createEncoder();
        encoding.writeVarUint(syncEncoder, MESSAGE_SYNC);
        syncProtocol.writeSyncStep1(syncEncoder, doc);
        ws.send(encoding.toUint8Array(syncEncoder));

        // Broadcast our local awareness immediately
        const awEncoder = encoding.createEncoder();
        encoding.writeVarUint(awEncoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          awEncoder,
          awarenessProtocol.encodeAwarenessUpdate(awareness, [doc.clientID])
        );
        ws.send(encoding.toUint8Array(awEncoder));
      };

      ws.onmessage = (event) => {
        if (destroyed) return;
        const data = new Uint8Array(event.data as ArrayBuffer);
        const decoder = decoding.createDecoder(data);
        const messageType = decoding.readVarUint(decoder);

        if (messageType === MESSAGE_SYNC) {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_SYNC);
          const syncType = syncProtocol.readSyncMessage(
            decoder,
            encoder,
            doc,
            REMOTE_ORIGIN
          );
          // Only send SyncStep2 (our local diff) if we have write permission!
          if (encoding.length(encoder) > 1 && roleRef.current !== "viewer") {
            ws.send(encoding.toUint8Array(encoder));
          }
          if (syncType === syncProtocol.messageYjsSyncStep2 && !hasSyncedOnce) {
            hasSyncedOnce = true;
            migrateLocalStorageIfNeeded();
            syncReactState();
          }
          return;
        }

        if (messageType === MESSAGE_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(
            awareness,
            decoding.readVarUint8Array(decoder),
            REMOTE_ORIGIN
          );
          return;
        }

        if (messageType === MESSAGE_CONTROL) {
          try {
            const payload = JSON.parse(decoding.readVarString(decoder));
            if (payload.type === "invite_revoked") {
              revoked = true;
              setConnectionStatus("revoked");
              setSaveStatus("error");
              onRevokedRef.current?.("Link zaproszenia został unieważniony przez właściciela.");
            } else if (payload.type === "permission_denied") {
              setSaveStatus("error");
            }
          } catch {
            // ignore malformed control message
          }
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (destroyed) return;

        if (event.code === 4403) {
          revoked = true;
          setConnectionStatus("revoked");
          setSaveStatus("error");
          onRevokedRef.current?.(event.reason || "Brak uprawnień do tej tablicy.");
          return;
        }

        if (event.code === 4429) {
          setConnectionStatus("error");
          setSaveStatus("error");
          onRevokedRef.current?.("Osiągnięto limit jednoczesnych uczestników na tej tablicy.");
          return;
        }

        scheduleReconnect();
      };

      ws.onerror = () => {
        if (!destroyed && !revoked) {
          setSaveStatus(navigator.onLine ? "reconnecting" : "offline");
        }
      };
    };

    const onOnline = () => {
      if (!destroyed && !revoked && !wsRef.current) {
        reconnectAttempt = 0;
        connect();
      }
    };
    const onOffline = () => {
      if (!destroyed) {
        setConnectionStatus("offline");
        setSaveStatus("offline");
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    // Periodic lease expiration refresh in UI
    const leaseCleanupInterval = window.setInterval(syncAwarenessState, 1500);

    connect();
    syncReactState();

    return () => {
      destroyed = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(leaseCleanupInterval);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      if (leaseRenewTimerRef.current) window.clearInterval(leaseRenewTimerRef.current);

      awarenessProtocol.removeAwarenessStates(awareness, [doc.clientID], LOCAL_ORIGIN);
      wsRef.current?.close();
      wsRef.current = null;

      doc.off("update", handleDocUpdate);
      awareness.off("update", handleLocalAwarenessUpdate);
      yElements.unobserve(syncReactState);
      yOrder.unobserve(syncReactState);
      yMeta.unobserve(syncReactState);
      undoManager.destroy();
      idb?.destroy();
      doc.destroy();

      docRef.current = null;
      awarenessRef.current = null;
      undoManagerRef.current = null;
    };
  }, [boardId, enabled, ownerToken, inviteToken]);

  const commitChange = useCallback(
    (
      updater: CanvasObject[] | ((current: CanvasObject[]) => CanvasObject[]),
      _explicitPrevious?: CanvasObject[]
    ) => {
      if (roleRef.current === "viewer") return;
      const doc = docRef.current;
      if (!doc) return;

      setPreviewElements(null);
      const yElements = doc.getMap<CanvasObject>("elements");
      const yOrder = doc.getArray<string>("order");
      const current = readElementsFromDoc(yElements, yOrder);
      const next = cloneObjects(
        typeof updater === "function" ? updater(current) : updater
      );

      const nextMap = new Map(next.map((el) => [el.id, el]));

      doc.transact(() => {
        // Delete removed objects
        const existingKeys = Array.from(yElements.keys());
        for (const key of existingKeys) {
          if (!nextMap.has(key)) {
            yElements.delete(key);
          }
        }

        // Upsert changed or new objects
        for (const el of next) {
          const prev = yElements.get(el.id);
          if (!prev || JSON.stringify(prev) !== JSON.stringify(el)) {
            yElements.set(el.id, cloneObject(el));
          }
        }

        // Sync order array only when ID sequence changed
        const currentOrder = yOrder.toArray();
        const nextOrder = next.map((el) => el.id);
        const orderChanged =
          currentOrder.length !== nextOrder.length ||
          currentOrder.some((id, idx) => id !== nextOrder[idx]);
        if (orderChanged) {
          if (yOrder.length > 0) yOrder.delete(0, yOrder.length);
          if (nextOrder.length > 0) yOrder.insert(0, nextOrder);
        }
      }, LOCAL_ORIGIN);

      undoManagerRef.current?.stopCapturing();
    },
    []
  );

  const setBoardTitle = useCallback(
    (title: string) => {
      setBoardTitleState(title);
      if (roleRef.current === "viewer") return;
      const doc = docRef.current;
      if (doc) {
        doc.transact(() => {
          doc.getMap("meta").set("title", title);
        }, LOCAL_ORIGIN);
      }
      patchBoardMeta(boardId, { ownerToken, inviteToken }, { title });
    },
    [boardId, ownerToken, inviteToken]
  );

  const undo = useCallback(() => {
    if (roleRef.current === "viewer") return;
    setPreviewElements(null);
    undoManagerRef.current?.undo();
  }, []);

  const redo = useCallback(() => {
    if (roleRef.current === "viewer") return;
    setPreviewElements(null);
    undoManagerRef.current?.redo();
  }, []);

  const updateCursor = useCallback((point: Point | null) => {
    const awareness = awarenessRef.current;
    if (!awareness) return;

    if (point === null) {
      if (lastCursorPointRef.current === null) return;
      lastCursorPointRef.current = null;
      awareness.setLocalStateField("cursor", null);
      return;
    }

    const now = Date.now();
    const prev = lastCursorPointRef.current;
    if (
      prev &&
      Math.abs(prev.x - point.x) < 0.5 &&
      Math.abs(prev.y - point.y) < 0.5
    ) {
      return;
    }
    if (now - lastCursorSentAtRef.current < CURSOR_THROTTLE_MS) return;

    lastCursorSentAtRef.current = now;
    lastCursorPointRef.current = point;
    awareness.setLocalStateField("cursor", {
      x: Math.round(point.x * 10) / 10,
      y: Math.round(point.y * 10) / 10,
    });
  }, []);

  const activeLeases = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    const now = Date.now();
    for (const p of participants) {
      if (p.isSelf) continue;
      if (p.leaseExpiresAt > now) {
        for (const id of p.editingIds) {
          map.set(id, { name: p.name, color: p.color });
        }
      }
    }
    return map;
  }, [participants]);

  const acquireLease = useCallback(
    (elementIds: string[]): { granted: boolean; holderName?: string } => {
      if (roleRef.current === "viewer") return { granted: false };
      const awareness = awarenessRef.current;
      const doc = docRef.current;
      if (!awareness || !doc) return { granted: true };

      const now = Date.now();
      for (const [clientId, state] of awareness.getStates().entries()) {
        if (clientId === doc.clientID || !state) continue;
        if (
          typeof state.leaseExpiresAt === "number" &&
          state.leaseExpiresAt > now &&
          Array.isArray(state.editingIds)
        ) {
          const conflict = elementIds.some((id) => state.editingIds.includes(id));
          if (conflict) {
            return { granted: false, holderName: String(state.name || "Inny użytkownik") };
          }
        }
      }

      activeLeaseIdsRef.current = elementIds;
      const renew = () => {
        const aw = awarenessRef.current;
        if (!aw || activeLeaseIdsRef.current.length === 0) return;
        aw.setLocalStateField("editingIds", activeLeaseIdsRef.current);
        aw.setLocalStateField("leaseExpiresAt", Date.now() + LEASE_TTL_MS);
      };

      renew();
      if (leaseRenewTimerRef.current) window.clearInterval(leaseRenewTimerRef.current);
      leaseRenewTimerRef.current = window.setInterval(renew, LEASE_RENEW_MS);

      return { granted: true };
    },
    []
  );

  const releaseLease = useCallback(() => {
    activeLeaseIdsRef.current = [];
    if (leaseRenewTimerRef.current) {
      window.clearInterval(leaseRenewTimerRef.current);
      leaseRenewTimerRef.current = null;
    }
    const awareness = awarenessRef.current;
    if (awareness) {
      awareness.setLocalStateField("editingIds", []);
      awareness.setLocalStateField("leaseExpiresAt", 0);
    }
  }, []);

  return {
    elements,
    committedElements,
    boardTitle,
    setBoardTitle,
    connectionStatus,
    saveStatus,
    canUndo,
    canRedo,
    participants,
    activeLeases,
    commitChange,
    setLivePreview: setPreviewElements,
    undo,
    redo,
    updateCursor,
    acquireLease,
    releaseLease,
  };
}
