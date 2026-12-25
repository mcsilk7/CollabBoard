import { useCallback, useMemo, useRef, useState } from "react";
import { Bounds, CanvasObject, Point } from "@/types/canvas";
import {
  boundsIntersect,
  getElementAABB,
  getGroupBounds,
} from "@/services/objectOperations";

export function useSelection(elements: CanvasObject[]) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<Bounds | null>(null);
  const marqueeStartRef = useRef<Point | null>(null);
  const marqueeAdditiveRef = useRef(false);
  const marqueeBaseIdsRef = useRef<string[]>([]);

  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedSet.has(el.id)),
    [elements, selectedSet]
  );

  const selectionBounds = useMemo(
    () => getGroupBounds(selectedElements),
    [selectedElements]
  );

  const selectObject = useCallback((id: string) => {
    selectedIdsRef.current = [id];
    setSelectedIds([id]);
  }, []);

  const addToSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      selectedIdsRef.current = next;
      return next;
    });
  }, []);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = prev.includes(id)
        ? prev.filter((item) => item !== id)
        : [...prev, id];
      selectedIdsRef.current = next;
      return next;
    });
  }, []);

  const selectMultiple = useCallback((ids: string[]) => {
    const unique = Array.from(new Set(ids));
    selectedIdsRef.current = unique;
    setSelectedIds(unique);
  }, []);

  const clearSelection = useCallback(() => {
    selectedIdsRef.current = [];
    setSelectedIds([]);
  }, []);

  const selectAll = useCallback((allElements: CanvasObject[]) => {
    const ids = allElements.map((el) => el.id);
    selectedIdsRef.current = ids;
    setSelectedIds(ids);
  }, []);

  const pruneSelection = useCallback((validIds: Set<string>) => {
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      if (next.length === prev.length) return prev;
      selectedIdsRef.current = next;
      return next;
    });
  }, []);

  const startMarquee = useCallback((point: Point, additive = false) => {
    marqueeStartRef.current = point;
    marqueeAdditiveRef.current = additive;
    marqueeBaseIdsRef.current = additive ? [...selectedIdsRef.current] : [];
    setMarquee({ x: point.x, y: point.y, width: 0, height: 0 });
    if (!additive) {
      selectedIdsRef.current = [];
      setSelectedIds([]);
    }
  }, []);

  const updateMarquee = useCallback((point: Point) => {
    const start = marqueeStartRef.current;
    if (!start) return false;
    setMarquee({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
    return true;
  }, []);

  const finishMarquee = useCallback(
    (point: Point | null, allElements: CanvasObject[]) => {
      const start = marqueeStartRef.current;
      if (!start) return false;

      const end = point ?? start;
      const box: Bounds = {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      };

      const isDrag = box.width > 3 || box.height > 3;
      if (isDrag) {
        const hitIds = allElements
          .filter((el) => boundsIntersect(getElementAABB(el), box))
          .map((el) => el.id);

        const combined = marqueeAdditiveRef.current
          ? Array.from(new Set([...marqueeBaseIdsRef.current, ...hitIds]))
          : hitIds;

        selectedIdsRef.current = combined;
        setSelectedIds(combined);
      }

      marqueeStartRef.current = null;
      marqueeAdditiveRef.current = false;
      marqueeBaseIdsRef.current = [];
      setMarquee(null);
      return true;
    },
    []
  );

  const isMarqueeActive = () => marqueeStartRef.current !== null;

  return {
    selectedIds,
    selectedIdsRef,
    selectedSet,
    selectedElements,
    selectionBounds,
    marquee,
    isSelecting: marquee !== null,
    isMarqueeActive,
    selectObject,
    addToSelection,
    toggleSelection,
    selectMultiple,
    clearSelection,
    selectAll,
    pruneSelection,
    startMarquee,
    updateMarquee,
    finishMarquee,
  };
}
