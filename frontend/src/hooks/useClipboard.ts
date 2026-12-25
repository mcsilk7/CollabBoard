import { useCallback, useRef, useState } from "react";
import { CanvasObject, Point } from "@/types/canvas";
import {
  cloneObjects,
  cloneWithNewIds,
  getGroupBounds,
} from "@/services/objectOperations";

export function useClipboard() {
  const clipboardRef = useRef<CanvasObject[]>([]);
  const pasteCountRef = useRef(0);
  const [hasClipboard, setHasClipboard] = useState(false);

  const copy = useCallback((selectedElements: CanvasObject[]) => {
    if (selectedElements.length === 0) return;
    clipboardRef.current = cloneObjects(selectedElements);
    pasteCountRef.current = 0;
    setHasClipboard(true);
  }, []);

  const paste = useCallback(
    (
      commitChange: (updater: (current: CanvasObject[]) => CanvasObject[]) => void,
      selectMultiple: (ids: string[]) => void,
      targetCanvasPoint?: Point
    ) => {
      const source = clipboardRef.current;
      if (source.length === 0) return;

      let offsetX: number;
      let offsetY: number;

      if (targetCanvasPoint) {
        const bounds = getGroupBounds(source);
        if (bounds) {
          const centerX = bounds.x + bounds.width / 2;
          const centerY = bounds.y + bounds.height / 2;
          offsetX = targetCanvasPoint.x - centerX;
          offsetY = targetCanvasPoint.y - centerY;
        } else {
          offsetX = 24;
          offsetY = 24;
        }
      } else {
        pasteCountRef.current += 1;
        offsetX = 24 * pasteCountRef.current;
        offsetY = 24 * pasteCountRef.current;
      }

      const clones = cloneWithNewIds(source, offsetX, offsetY);
      commitChange((current) => [...current, ...clones]);
      selectMultiple(clones.map((item) => item.id));
    },
    []
  );

  const duplicate = useCallback(
    (
      selectedElements: CanvasObject[],
      commitChange: (updater: (current: CanvasObject[]) => CanvasObject[]) => void,
      selectMultiple: (ids: string[]) => void
    ) => {
      if (selectedElements.length === 0) return;
      const clones = cloneWithNewIds(selectedElements, 24, 24);
      commitChange((current) => [...current, ...clones]);
      selectMultiple(clones.map((item) => item.id));
    },
    []
  );

  return {
    hasClipboard,
    copy,
    paste,
    duplicate,
  };
}
