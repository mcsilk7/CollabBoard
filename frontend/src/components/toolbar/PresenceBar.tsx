"use client";

import { useEffect, useRef, useState } from "react";
import type { ConnectionStatus, ParticipantPresence } from "@/types/canvas";

interface PresenceBarProps {
  participants: ParticipantPresence[];
  connectionStatus: ConnectionStatus;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Właściciel",
  editor: "Edytor",
  viewer: "Podgląd",
};

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  connected: "Online",
  connecting: "Łączenie…",
  reconnecting: "Ponowne łączenie…",
  offline: "Offline",
  revoked: "Brak dostępu",
  error: "Błąd połączenia",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export default function PresenceBar({
  participants,
  connectionStatus,
}: PresenceBarProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const visible = participants.slice(0, 4);
  const overflow = Math.max(0, participants.length - visible.length);

  return (
    <div className="presence-wrapper" ref={containerRef}>
      <button
        type="button"
        className="presence-trigger"
        onClick={() => setOpen((v) => !v)}
        title={`Uczestnicy online (${participants.length}) — ${CONNECTION_LABELS[connectionStatus]}`}
        aria-label={`Uczestnicy online: ${participants.length}`}
      >
        <span className={`conn-dot ${connectionStatus}`} />
        <div className="presence">
          {visible.map((p) => (
            <span
              key={p.clientId}
              style={{ background: p.color, color: "#fff" }}
              title={`${p.name}${p.isSelf ? " (Ty)" : ""}`}
            >
              {getInitials(p.name)}
            </span>
          ))}
          {overflow > 0 && <b>+{overflow}</b>}
        </div>
      </button>

      {open && (
        <div className="presence-popover" role="dialog" aria-label="Obecni uczestnicy">
          <div className="presence-popover-header">
            <strong>Uczestnicy ({participants.length})</strong>
            <span className={`conn-badge ${connectionStatus}`}>
              {CONNECTION_LABELS[connectionStatus]}
            </span>
          </div>
          <ul className="presence-list">
            {participants.map((p) => (
              <li key={p.clientId}>
                <span
                  className="presence-avatar"
                  style={{ background: p.color }}
                >
                  {getInitials(p.name)}
                </span>
                <div className="presence-meta">
                  <span className="presence-name">
                    {p.name}
                    {p.isSelf ? " (Ty)" : ""}
                  </span>
                  <small>{ROLE_LABELS[p.role] || p.role}</small>
                </div>
                <span className={`presence-state-dot ${p.status}`} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
