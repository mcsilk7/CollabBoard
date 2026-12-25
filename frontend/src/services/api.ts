import type { BoardInvite, BoardRole, UploadedBoardFile } from "@/types/canvas";

export function getApiBaseUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    // In local dev without Caddy, frontend runs on :3000 and backend on :4000
    if (window.location.port === "3000") {
      return `${window.location.protocol}//${window.location.hostname}:4000`;
    }
    return window.location.origin;
  }
  return "http://localhost:4000";
}

export function getWsBaseUrl(): string {
  const api = getApiBaseUrl();
  if (api.startsWith("https://")) return `wss://${api.slice("https://".length)}`;
  if (api.startsWith("http://")) return `ws://${api.slice("http://".length)}`;
  return api;
}

export function getStoredOwnerToken(boardId: string): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(`collabboard:owner:${boardId}`);
}

export function saveOwnerToken(boardId: string, token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(`collabboard:owner:${boardId}`, token);
}

export function getStoredDisplayName(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("collabboard:displayName") || "";
}

export function saveDisplayName(name: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem("collabboard:displayName", name);
}

export async function createOrRegisterBoard(params: {
  id?: string;
  title?: string;
}): Promise<{ id: string; title: string; ownerToken: string; maxParticipants: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/boards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json();
}

export async function resolveInviteToken(
  boardId: string,
  inviteToken: string
): Promise<{
  valid: boolean;
  boardId?: string;
  title?: string;
  role?: BoardRole;
  maxParticipants?: number;
  activeParticipants?: number;
  reason?: string;
}> {
  const url = `${getApiBaseUrl()}/api/invites/resolve?board=${encodeURIComponent(
    boardId
  )}&token=${encodeURIComponent(inviteToken)}`;
  const res = await fetch(url);
  return res.json();
}

export async function listBoardInvites(
  boardId: string,
  ownerToken: string
): Promise<BoardInvite[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/boards/${encodeURIComponent(boardId)}/invites`, {
    headers: { "x-owner-token": ownerToken },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.invites) ? data.invites : [];
}

export async function createBoardInvite(
  boardId: string,
  ownerToken: string,
  payload: {
    role: "editor" | "viewer";
    label?: string;
    maxUses?: number | null;
    expiresInHours?: number | null;
  }
): Promise<{ invite: BoardInvite; token: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/boards/${encodeURIComponent(boardId)}/invites`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-owner-token": ownerToken,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function revokeBoardInvite(
  boardId: string,
  ownerToken: string,
  inviteId: string
): Promise<BoardInvite> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/boards/${encodeURIComponent(boardId)}/invites/${encodeURIComponent(
      inviteId
    )}`,
    {
      method: "DELETE",
      headers: { "x-owner-token": ownerToken },
    }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.invite;
}

export async function patchBoardMeta(
  boardId: string,
  credentials: { ownerToken?: string | null; inviteToken?: string | null },
  patch: { title?: string; maxParticipants?: number }
): Promise<void> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (credentials.ownerToken) headers["x-owner-token"] = credentials.ownerToken;
  if (credentials.inviteToken) headers["x-invite-token"] = credentials.inviteToken;

  await fetch(`${getApiBaseUrl()}/api/boards/${encodeURIComponent(boardId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(patch),
  }).catch(() => {});
}

export async function uploadBoardFile(
  boardId: string,
  credentials: { ownerToken?: string | null; inviteToken?: string | null },
  file: File
): Promise<UploadedBoardFile> {
  const headers: Record<string, string> = {};
  if (credentials.ownerToken) headers["x-owner-token"] = credentials.ownerToken;
  if (credentials.inviteToken) headers["x-invite-token"] = credentials.inviteToken;

  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(
    `${getApiBaseUrl()}/api/boards/${encodeURIComponent(boardId)}/files`,
    {
      method: "POST",
      headers,
      body: formData,
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data.file as UploadedBoardFile;
}

export function getBoardFileUrl(
  boardId: string,
  fileId: string,
  credentials: { ownerToken?: string | null; inviteToken?: string | null }
): string {
  const params = new URLSearchParams();
  if (credentials.ownerToken) params.set("ownerToken", credentials.ownerToken);
  if (credentials.inviteToken) params.set("inviteToken", credentials.inviteToken);
  return `${getApiBaseUrl()}/api/boards/${encodeURIComponent(
    boardId
  )}/files/${encodeURIComponent(fileId)}?${params.toString()}`;
}
