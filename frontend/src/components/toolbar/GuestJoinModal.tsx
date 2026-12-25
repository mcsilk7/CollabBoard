"use client";

import { useState } from "react";
import type { BoardRole } from "@/types/canvas";

interface GuestJoinModalProps {
  boardTitle: string;
  role: BoardRole;
  initialName: string;
  error: string | null;
  onJoin: (displayName: string) => void;
  onGoHome: () => void;
}

export default function GuestJoinModal({
  boardTitle,
  role,
  initialName,
  error,
  onJoin,
  onGoHome,
}: GuestJoinModalProps) {
  const [name, setName] = useState(initialName);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) return;
    onJoin(cleaned.slice(0, 32));
  }

  return (
    <div className="modal-backdrop solid" role="dialog" aria-modal="true">
      <div className="modal-card guest-modal">
        <div className="brand" style={{ marginBottom: 12 }}>
          <span className="brand-mark">CB</span>
          <span>CollabBoard</span>
        </div>

        {error ? (
          <>
            <h2>Brak dostępu do tablicy</h2>
            <p className="modal-error" style={{ margin: "10px 0 18px" }}>
              {error}
            </p>
            <button
              type="button"
              className="primary-button full-width"
              onClick={onGoHome}
            >
              Wróć do ekranu głównego
            </button>
          </>
        ) : (
          <form onSubmit={handleSubmit}>
            <h2>Dołącz do tablicy</h2>
            <p className="modal-subtitle" style={{ marginBottom: 14 }}>
              <strong>{boardTitle}</strong> ·{" "}
              <span className={`role-tag ${role}`}>
                {role === "viewer" ? "Tylko podgląd" : "Edycja"}
              </span>
            </p>
            <label className="guest-label">
              Twoja nazwa wyświetlana
              <input
                type="text"
                autoFocus
                required
                maxLength={32}
                placeholder="np. Anna"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className="primary-button full-width"
              disabled={!name.trim()}
            >
              Dołącz jako gość
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
