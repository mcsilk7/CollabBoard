import { useCallback, useRef, useState } from "react";
import { Bounds, CanvasObject, Guide, Point, ResizeHandle } from "@/types/canvas";
import {
  cloneObjects,
  getElementBounds,
  getElementCenter,
  getGroupBounds,
  normalizeAngle,
  resizeGroupObjects,
  resizeSingleObject,
  rotateGroupObjects,
  snapAngle,
  translateObject,
} from "@/services/objectOperations";

type TransformSession = {
  mode: "move" | "resize" | "rotate";
  startPoint: Point;
  snapshot: CanvasObject[];
  selectedIds: Set<string>;
  originals: CanvasObject[];
  groupBounds: Bounds;
  handle?: ResizeHandle;
  center: Point;
  startPointerAngle: number;
  baseRotation: number;
  hasChanged: boolean;
  latestElements: CanvasObject[] | null;
};

interface UseTransformParams {
  setLivePreview: (next: CanvasObject[] | null) => void;
  commitChange: (
    updater: CanvasObject[] | ((current: CanvasObject[]) => CanvasObject[]),
    explicitPrevious?: CanvasObject[]
  ) => void;
  setGuides: (guides: Guide[]) => void;
}

function snapBoundsToGuides(
  movingBounds: Bounds,
  otherElements: CanvasObject[],
  grid = 24
): { dx: number; dy: number; guides: Guide[] } {
  const threshold = 8;
  const guides: Guide[] = [];

  const candidatesX: number[] = [0, 500, -500];
  const candidatesY: number[] = [0, 500, -500];

  for (const el of otherElements) {
    const b = getElementBounds(el);
    candidatesX.push(b.x, b.x + b.width / 2, b.x + b.width);
    candidatesY.push(b.y, b.y + b.height / 2, b.y + b.height);
  }

  let dx = Math.round(movingBounds.x / grid) * grid - movingBounds.x;
  let dy = Math.round(movingBounds.y / grid) * grid - movingBounds.y;

  const pointsX = [
    movingBounds.x,
    movingBounds.x + movingBounds.width / 2,
    movingBounds.x + movingBounds.width,
  ];
  const pointsY = [
    movingBounds.y,
    movingBounds.y + movingBounds.height / 2,
    movingBounds.y + movingBounds.height,
  ];

  for (const px of pointsX) {
    const match = candidatesX.find((c) => Math.abs(px - c) <= threshold);
    if (match !== undefined) {
      dx = match - px;
      guides.push({ axis: "x", position: match });
      break;
    }
  }

  for (const py of pointsY) {
    const match = candidatesY.find((c) => Math.abs(py - c) <= threshold);
    if (match !== undefined) {
      dy = match - py;
      guides.push({ axis: "y", position: match });
      break;
    }
  }

  return { dx, dy, guides };
}

export function useTransform({
  setLivePreview,
  commitChange,
  setGuides,
}: UseTransformParams) {
  const sessionRef = useRef<TransformSession | null>(null);
  const [activeRotationAngle, setActiveRotationAngle] = useState<number | null>(null);

  const startMove = useCallback(
    (point: Point, selectedIds: string[], allElements: CanvasObject[]) => {
      const idSet = new Set(selectedIds);
      const selected = allElements.filter((el) => idSet.has(el.id));
      const unlocked = selected.filter((el) => !el.locked);
      if (unlocked.length === 0) return false;

      const groupBounds = getGroupBounds(selected);
      if (!groupBounds) return false;

      sessionRef.current = {
        mode: "move",
        startPoint: point,
        snapshot: cloneObjects(allElements),
        selectedIds: idSet,
        originals: cloneObjects(selected),
        groupBounds,
        center: {
          x: groupBounds.x + groupBounds.width / 2,
          y: groupBounds.y + groupBounds.height / 2,
        },
        startPointerAngle: 0,
        baseRotation: 0,
        hasChanged: false,
        latestElements: null,
      };
      return true;
    },
    []
  );

  const startResize = useCallback(
    (
      point: Point,
      handle: ResizeHandle,
      selectedIds: string[],
      allElements: CanvasObject[]
    ) => {
      const idSet = new Set(selectedIds);
      const selected = allElements.filter((el) => idSet.has(el.id));
      const unlocked = selected.filter((el) => !el.locked);
      if (unlocked.length === 0) return false;

      const groupBounds =
        selected.length === 1
          ? getElementBounds(selected[0])
          : getGroupBounds(selected);
      if (!groupBounds) return false;

      sessionRef.current = {
        mode: "resize",
        startPoint: point,
        snapshot: cloneObjects(allElements),
        selectedIds: idSet,
        originals: cloneObjects(selected),
        groupBounds,
        handle,
        center: {
          x: groupBounds.x + groupBounds.width / 2,
          y: groupBounds.y + groupBounds.height / 2,
        },
        startPointerAngle: 0,
        baseRotation: selected.length === 1 ? selected[0].rotation || 0 : 0,
        hasChanged: false,
        latestElements: null,
      };
      return true;
    },
    []
  );

  const startRotate = useCallback(
    (point: Point, selectedIds: string[], allElements: CanvasObject[]) => {
      const idSet = new Set(selectedIds);
      const selected = allElements.filter((el) => idSet.has(el.id));
      const unlocked = selected.filter((el) => !el.locked);
      if (unlocked.length === 0) return false;

      const groupBounds =
        selected.length === 1
          ? getElementBounds(selected[0])
          : getGroupBounds(selected);
      if (!groupBounds) return false;

      const center =
        selected.length === 1
          ? getElementCenter(selected[0])
          : {
              x: groupBounds.x + groupBounds.width / 2,
              y: groupBounds.y + groupBounds.height / 2,
            };

      const startPointerAngle =
        (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI;
      const baseRotation = selected.length === 1 ? selected[0].rotation || 0 : 0;

      sessionRef.current = {
        mode: "rotate",
        startPoint: point,
        snapshot: cloneObjects(allElements),
        selectedIds: idSet,
        originals: cloneObjects(selected),
        groupBounds,
        center,
        startPointerAngle,
        baseRotation,
        hasChanged: false,
        latestElements: null,
      };
      setActiveRotationAngle(normalizeAngle(baseRotation));
      return true;
    },
    []
  );

  const updateTransform = useCallback(
    (point: Point, shiftKey: boolean) => {
      const session = sessionRef.current;
      if (!session) return false;

      const dx = point.x - session.startPoint.x;
      const dy = point.y - session.startPoint.y;

      if (session.mode === "move") {
        if (!session.hasChanged && Math.hypot(dx, dy) < 1) return true;

        let moveDx = dx;
        let moveDy = dy;

        if (shiftKey) {
          const proposedBounds: Bounds = {
            x: session.groupBounds.x + dx,
            y: session.groupBounds.y + dy,
            width: session.groupBounds.width,
            height: session.groupBounds.height,
          };
          const otherElements = session.snapshot.filter(
            (el) => !session.selectedIds.has(el.id)
          );
          const snapped = snapBoundsToGuides(proposedBounds, otherElements);
          moveDx = dx + snapped.dx;
          moveDy = dy + snapped.dy;
          setGuides(snapped.guides);
        } else {
          setGuides([]);
        }

        const originalMap = new Map(session.originals.map((el) => [el.id, el]));
        const nextElements = session.snapshot.map((el) => {
          const orig = originalMap.get(el.id);
          if (!orig || orig.locked) return el;
          return translateObject(orig, moveDx, moveDy);
        });

        session.hasChanged = true;
        session.latestElements = nextElements;
        setLivePreview(nextElements);
        return true;
      }

      if (session.mode === "resize" && session.handle) {
        setGuides([]);
        let updatedMap: Map<string, CanvasObject>;

        if (session.originals.length === 1) {
          const single = session.originals[0];
          const resized = resizeSingleObject(
            single,
            session.handle,
            dx,
            dy,
            shiftKey
          );
          updatedMap = new Map([[single.id, resized]]);
        } else {
          updatedMap = resizeGroupObjects(
            session.originals,
            session.groupBounds,
            session.handle,
            dx,
            dy,
            shiftKey
          );
        }

        const nextElements = session.snapshot.map(
          (el) => updatedMap.get(el.id) ?? el
        );
        session.hasChanged = true;
        session.latestElements = nextElements;
        setLivePreview(nextElements);
        return true;
      }

      if (session.mode === "rotate") {
        setGuides([]);
        const currentPointerAngle =
          (Math.atan2(point.y - session.center.y, point.x - session.center.x) *
            180) /
          Math.PI;
        const rawDelta = currentPointerAngle - session.startPointerAngle;

        let nextElements: CanvasObject[];
        if (session.originals.length === 1) {
          const single = session.originals[0];
          const targetAngle = shiftKey
            ? snapAngle(session.baseRotation + rawDelta, 15)
            : normalizeAngle(session.baseRotation + rawDelta);
          setActiveRotationAngle(targetAngle);
          nextElements = session.snapshot.map((el) =>
            el.id === single.id && !el.locked
              ? { ...single, rotation: targetAngle }
              : el
          );
        } else {
          const delta = shiftKey ? Math.round(rawDelta / 15) * 15 : rawDelta;
          setActiveRotationAngle(normalizeAngle(delta));
          const updatedMap = rotateGroupObjects(
            session.originals,
            session.center,
            delta
          );
          nextElements = session.snapshot.map(
            (el) => updatedMap.get(el.id) ?? el
          );
        }

        session.hasChanged = true;
        session.latestElements = nextElements;
        setLivePreview(nextElements);
        return true;
      }

      return false;
    },
    [setGuides, setLivePreview]
  );

  const finishTransform = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return false;

    sessionRef.current = null;
    setActiveRotationAngle(null);
    setGuides([]);

    if (session.hasChanged && session.latestElements) {
      commitChange(session.latestElements, session.snapshot);
    } else {
      setLivePreview(null);
    }
    return true;
  }, [commitChange, setGuides, setLivePreview]);

  const isTransforming = () => sessionRef.current !== null;

  return {
    activeRotationAngle,
    isTransforming,
    startMove,
    startResize,
    startRotate,
    updateTransform,
    finishTransform,
  };
}
