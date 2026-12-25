"use client";

import { useEffect, useRef } from "react";
import { ContextMenuState } from "@/types/canvas";
import {
  CopyIcon,
  DuplicateIcon,
  LockIcon,
  PasteIcon,
  TrashIcon,
  UnlockIcon,
} from "@/components/icons/BoardIcons";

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

  const menuWidth = 224;
  const menuHeight = 236;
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
        <span className="menu-item-label">
          <CopyIcon size={15} />
          <span>Kopiuj</span>
        </span>
        <kbd>Ctrl+C</kbd>
      </button>
      <button
        role="menuitem"
        disabled={!hasClipboard}
        onClick={() => run(onPaste)}
      >
        <span className="menu-item-label">
          <PasteIcon size={15} />
          <span>Wklej</span>
        </span>
        <kbd>Ctrl+V</kbd>
      </button>
      <button
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onDuplicate)}
      >
        <span className="menu-item-label">
          <DuplicateIcon size={15} />
          <span>Duplikuj</span>
        </span>
        <kbd>Ctrl+D</kbd>
      </button>
      <div className="context-menu-divider" />
      <button
        role="menuitem"
        disabled={!hasSelection}
        onClick={() => run(onToggleLock)}
      >
        <span className="menu-item-label">
          {allLocked ? <UnlockIcon size={15} /> : <LockIcon size={15} />}
          <span>{allLocked ? "Odblokuj" : "Zablokuj"}</span>
        </span>
      </button>
      <button
        role="menuitem"
        className="danger"
        disabled={!hasSelection || !anyUnlocked}
        onClick={() => run(onDelete)}
      >
        <span className="menu-item-label">
          <TrashIcon size={15} />
          <span>Usuń</span>
        </span>
        <kbd>Del</kbd>
      </button>
    </div>
  );
}
