"use client";

import { useEffect, useRef } from "react";
import { ContextMenuState } from "@/types/canvas";

interface ContextMenuProps {
  menu: ContextMenuState | null;
  hasSelection: boolean;
  hasClipboard: boolean;
  allLocked: boolean;
  anyUnlocked: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleLock: () => void;
  onClose: () => void;
}

export default function ContextMenu({
  menu,
  hasSelection,
  hasClipboard,
  allLocked,
  anyUnlocked,
  onCopy,
  onPaste,
  onDuplicate,
  onDelete,
  onToggleLock,
  onClose,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [menu, onClose]);

  if (!menu) return null;

  const menuWidth = 210;
  const menuHeight = 230;
  const left =
    typeof window !== "undefined"
      ? Math.min(menu.x, Math.max(8, window.innerWidth - menuWidth - 8))
      : menu.x;
  const top =
    typeof window !== "undefined"
      ? Math.min(menu.y, Math.max(8, window.innerHeight - menuHeight - 8))
      : menu.y;

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={{ left, top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <button
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onCopy)}
      >
        <span>Kopiuj</span>
        <kbd>Ctrl+C</kbd>
      </button>
      <button
        role="menuitem"
        disabled={!hasClipboard}
        onClick={() => run(onPaste)}
      >
        <span>Wklej</span>
        <kbd>Ctrl+V</kbd>
      </button>
      <button
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onDuplicate)}
      >
        <span>Duplikuj</span>
        <kbd>Ctrl+D</kbd>
      </button>
      <div className="context-menu-divider" />
      <button
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onToggleLock)}
      >
        <span>{allLocked ? "Odblokuj" : "Zablokuj"}</span>
        <kbd>{allLocked ? "🔓" : "🔒"}</kbd>
      </button>
      <button
        role="menuitem"
        className="danger"
        disabled={!hasSelection || !anyUnlocked}
        onClick={() => run(onDelete)}
      >
        <span>Usuń</span>
        <kbd>Del</kbd>
      </button>
    </div>
  );
}
