import { useCallback, useRef, useState } from "react";
import { CanvasObject, HistoryState } from "@/types/canvas";
import { cloneObjects } from "@/services/objectOperations";

const MAX_HISTORY_SIZE = 100;

export function useHistory(initialElements: CanvasObject[] = []) {
  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: cloneObjects(initialElements),
    future: [],
  }));

  // Live preview state during drag/resize/rotate so we don't push history or save on every pointermove
  const [preview, setPreview] = useState<CanvasObject[] | null>(null);
  const [commitVersion, setCommitVersion] = useState(0);

  const presentRef = useRef<CanvasObject[]>(history.present);
  presentRef.current = history.present;

  const elements = preview ?? history.present;

  const hydrate = useCallback((loaded: CanvasObject[]) => {
    const cloned = cloneObjects(loaded);
    presentRef.current = cloned;
    setPreview(null);
    setHistory({
      past: [],
      present: cloned,
      future: [],
    });
  }, []);

  const commitChange = useCallback(
    (
      updater: CanvasObject[] | ((current: CanvasObject[]) => CanvasObject[]),
      explicitPrevious?: CanvasObject[]
    ) => {
      setPreview(null);
      setHistory((prev) => {
        const base = explicitPrevious ? cloneObjects(explicitPrevious) : prev.present;
        const nextRaw =
          typeof updater === "function" ? updater(prev.present) : updater;
        const next = cloneObjects(nextRaw);

        const nextPast =
          prev.past.length >= MAX_HISTORY_SIZE
            ? [...prev.past.slice(prev.past.length - MAX_HISTORY_SIZE + 1), base]
            : [...prev.past, base];

        presentRef.current = next;
        return {
          past: nextPast,
          present: next,
          future: [],
        };
      });
      setCommitVersion((v) => v + 1);
    },
    []
  );

  const setLivePreview = useCallback((next: CanvasObject[] | null) => {
    setPreview(next);
  }, []);

  const undo = useCallback(() => {
    setPreview(null);
    let didUndo = false;
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      didUndo = true;
      const previous = prev.past[prev.past.length - 1];
      const nextPast = prev.past.slice(0, -1);
      const nextPresent = cloneObjects(previous);
      presentRef.current = nextPresent;
      return {
        past: nextPast,
        present: nextPresent,
        future: [prev.present, ...prev.future].slice(0, MAX_HISTORY_SIZE),
      };
    });
    if (didUndo) setCommitVersion((v) => v + 1);
  }, []);

  const redo = useCallback(() => {
    setPreview(null);
    let didRedo = false;
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      didRedo = true;
      const next = prev.future[0];
      const nextFuture = prev.future.slice(1);
      const nextPresent = cloneObjects(next);
      presentRef.current = nextPresent;
      return {
        past: [...prev.past, prev.present].slice(-MAX_HISTORY_SIZE),
        present: nextPresent,
        future: nextFuture,
      };
    });
    if (didRedo) setCommitVersion((v) => v + 1);
  }, []);

  return {
    elements,
    committedElements: history.present,
    presentRef,
    commitVersion,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    hydrate,
    commitChange,
    setLivePreview,
    undo,
    redo,
  };
}
