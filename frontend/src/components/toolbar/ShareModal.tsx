"use client";

import { useCallback, useEffect, useState } from "react";
import type { BoardInvite, BoardRole } from "@/types/canvas";
import {
  createBoardInvite,
  listBoardInvites,
  revokeBoardInvite,
} from "@/services/api";
import { CopyIcon, TrashIcon } from "@/components/icons/BoardIcons";

interface ShareModalProps {
  open: boolean;
  boardId: string;
  role: BoardRole;
  ownerToken: string | null;
  onClose: () => void;
}

export default function ShareModal({
  open,
  boardId,
  role,
  ownerToken,
  onClose,
}: ShareModalProps) {
  const [invites, setInvites] = useState<BoardInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<"editor" | "viewer">("editor");
  const [label, setLabel] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expiresHours, setExpiresHours] = useState("");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadInvites = useCallback(async () => {
    if (!ownerToken) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listBoardInvites(boardId, ownerToken);
      setInvites(list);
    } catch {
      setError("Nie udało się pobrać listy zaproszeń.");
    } finally {
      setLoading(false);
    }
  }, [boardId, ownerToken]);

  useEffect(() => {
    if (open && role === "owner" && ownerToken) {
      loadInvites();
    }
  }, [open, role, ownerToken, loadInvites]);

  if (!open) return null;

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!ownerToken) return;
    setError(null);
    setCopied(false);

    try {
      const parsedMaxUses = maxUses.trim() ? Number(maxUses) : null;
      const parsedHours = expiresHours.trim() ? Number(expiresHours) : null;

      const { invite, token } = await createBoardInvite(boardId, ownerToken, {
        role: newRole,
        label: label.trim() || undefined,
        maxUses:
          parsedMaxUses && !Number.isNaN(parsedMaxUses) && parsedMaxUses > 0
            ? parsedMaxUses
            : null,
        expiresInHours:
          parsedHours && !Number.isNaN(parsedHours) && parsedHours > 0
            ? parsedHours
            : null,
      });

      const link = `${window.location.origin}/board/${boardId}?invite=${encodeURIComponent(
        token
      )}`;
      setGeneratedLink(link);
      setInvites((prev) => [invite, ...prev]);
      setLabel("");
      setMaxUses("");
      setExpiresHours("");
    } catch {
      setError("Nie udało się wygenerować linku zaproszenia.");
    }
  }

  async function handleCopyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Skopiuj link ręcznie z pola powyżej.");
    }
  }

  async function handleRevoke(inviteId: string) {
    if (!ownerToken) return;
    try {
      const revoked = await revokeBoardInvite(boardId, ownerToken, inviteId);
      setInvites((prev) =>
        prev.map((inv) => (inv.id === inviteId ? revoked : inv))
      );
    } catch {
      setError("Nie udało się unieważnić zaproszenia.");
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Udostępnianie tablicy"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card share-modal">
        <div className="modal-header">
          <div>
            <h2>Udostępnij tablicę</h2>
            <p className="modal-subtitle">
              Zaproś gości przez link — bez zakładania konta.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Zamknij"
          >
            ✕
          </button>
        </div>

        {role !== "owner" || !ownerToken ? (
          <div className="modal-notice">
            Tylko właściciel tablicy może tworzyć i unieważniać linki
            zaproszeń. Twoja obecna rola:{" "}
            <strong>{role === "editor" ? "Edytor" : "Tylko podgląd"}</strong>.
          </div>
        ) : (
          <>
            <form className="share-form" onSubmit={handleCreate}>
              <div className="share-role-toggle">
                <button
                  type="button"
                  className={newRole === "editor" ? "active" : ""}
                  onClick={() => setNewRole("editor")}
                >
                  Link edycji
                </button>
                <button
                  type="button"
                  className={newRole === "viewer" ? "active" : ""}
                  onClick={() => setNewRole("viewer")}
                >
                  Link podglądu
                </button>
              </div>

              <div className="share-fields">
                <input
                  type="text"
                  placeholder="Etykieta (opcjonalnie, np. Zespół A)"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  maxLength={80}
                />
                <div className="share-fields-row">
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    placeholder="Limit użyć (opcjonalnie)"
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                  />
                  <input
                    type="number"
                    min={1}
                    max={8760}
                    placeholder="Ważność w godz. (opcj.)"
                    value={expiresHours}
                    onChange={(e) => setExpiresHours(e.target.value)}
                  />
                </div>
              </div>

              <button type="submit" className="primary-button full-width">
                Wygeneruj {newRole === "editor" ? "link edycji" : "link podglądu"}
              </button>
            </form>

            {generatedLink && (
              <div className="generated-link-box">
                <span className="generated-link-hint">
                  Skopiuj link teraz (ze względów bezpieczeństwa token nie jest
                  przechowywany w postaci jawnej):
                </span>
                <div className="generated-link-row">
                  <input type="text" readOnly value={generatedLink} />
                  <button
                    type="button"
                    className="copy-link-btn"
                    onClick={() => handleCopyLink(generatedLink)}
                  >
                    <CopyIcon size={15} />
                    <span>{copied ? "Skopiowano!" : "Kopiuj"}</span>
                  </button>
                </div>
              </div>
            )}

            {error && <p className="modal-error">{error}</p>}

            <div className="invites-section">
              <h3>Zaproszenia ({invites.length})</h3>
              {loading ? (
                <p className="modal-muted">Ładowanie…</p>
              ) : invites.length === 0 ? (
                <p className="modal-muted">
                  Brak utworzonych linków zaproszeń.
                </p>
              ) : (
                <ul className="invites-list">
                  {invites.map((inv) => {
                    const isRevoked = Boolean(inv.revoked_at);
                    const isExpired =
                      Boolean(inv.expires_at) &&
                      new Date(inv.expires_at!).getTime() <= Date.now();
                    const inactive = isRevoked || isExpired;
                    return (
                      <li key={inv.id} className={inactive ? "inactive" : ""}>
                        <div className="invite-info">
                          <div className="invite-top">
                            <span className={`role-tag ${inv.role}`}>
                              {inv.role === "editor" ? "Edycja" : "Podgląd"}
                            </span>
                            <strong>{inv.label || "Link zaproszenia"}</strong>
                          </div>
                          <small>
                            Użycia: {inv.uses_count}
                            {inv.max_uses ? ` / ${inv.max_uses}` : ""}
                            {inv.expires_at
                              ? ` · Wygasa: ${new Date(
                                  inv.expires_at
                                ).toLocaleString("pl-PL")}`
                              : ""}
                            {isRevoked ? " · Unieważniony" : ""}
                            {isExpired && !isRevoked ? " · Wygasł" : ""}
                          </small>
                        </div>
                        {!isRevoked && (
                          <button
                            type="button"
                            className="revoke-btn"
                            onClick={() => handleRevoke(inv.id)}
                            title="Unieważnij link"
                          >
                            <TrashIcon size={14} />
                            <span>Unieważnij</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
