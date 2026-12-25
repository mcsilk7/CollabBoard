import { useEffect, useRef } from "react";

interface KeyboardShortcutHandlers {
  disabled?: boolean;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onSelectAll: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDelete: () => void;
  onEscape: () => void;
  onSelectTool?: (key: string) => void;
  onSpaceDown?: () => void;
  onSpaceUp?: () => void;
  onShiftChange?: (pressed: boolean) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

export function useKeyboardShortcuts(handlers: KeyboardShortcutHandlers) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const h = handlersRef.current;
      if (h.disabled) return;
      if (isEditableTarget(event.target)) return;

      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (event.code === "Space") {
        event.preventDefault();
        h.onSpaceDown?.();
        return;
      }

      if (event.key === "Shift") {
        h.onShiftChange?.(true);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        h.onEscape();
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        h.onDelete();
        return;
      }

      if (mod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          h.onRedo();
        } else {
          h.onUndo();
        }
        return;
      }

      if (event.ctrlKey && !event.metaKey && key === "y") {
        event.preventDefault();
        h.onRedo();
        return;
      }

      if (mod && key === "c") {
        event.preventDefault();
        h.onCopy();
        return;
      }

      if (mod && key === "v") {
        event.preventDefault();
        h.onPaste();
        return;
      }

      if (mod && key === "d") {
        event.preventDefault();
        h.onDuplicate();
        return;
      }

      if (mod && key === "a") {
        event.preventDefault();
        h.onSelectAll();
        return;
      }

      if (!mod && !event.altKey && !event.shiftKey && key.length === 1) {
        h.onSelectTool?.(key);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const h = handlersRef.current;
      if (event.code === "Space") {
        h.onSpaceUp?.();
      }
      if (event.key === "Shift") {
        h.onShiftChange?.(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);
}
