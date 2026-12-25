"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CanvasObject,
  ContextMenuState,
  Guide,
  Point,
  ResizeHandle,
  Tool,
  ViewState,
} from "@/types/canvas";
import {
  cloneObjects,
  getElementBounds,
  normalizeAngle,
} from "@/services/objectOperations";
import { useHistory } from "@/hooks/useHistory";
import { useSelection } from "@/hooks/useSelection";
import { useTransform } from "@/hooks/useTransform";
import { useClipboard } from "@/hooks/useClipboard";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import TransformOverlay from "@/components/canvas/TransformOverlay";
import ContextMenu from "@/components/toolbar/ContextMenu";
import ObjectProperties from "@/components/properties/ObjectProperties";

const tools: { id: Tool; label: string; icon: string }[] = [
  { id: "select", label: "Zaznaczanie", icon: "↖" },
  { id: "hand", label: "Przesuwanie", icon: "✋" },
  { id: "pen", label: "Ołówek", icon: "✎" },
  { id: "eraser", label: "Gumka", icon: "◇" },
  { id: "text", label: "Tekst", icon: "T" },
  { id: "line", label: "Linia", icon: "╱" },
  { id: "arrow", label: "Strzałka", icon: "➜" },
  { id: "rectangle", label: "Prostokąt", icon: "□" },
  { id: "ellipse", label: "Koło", icon: "○" },
  { id: "diamond", label: "Romb", icon: "◇" },
  { id: "triangle", label: "Trójkąt", icon: "△" },
];

const toolbarGroups: Tool[][] = [
  ["select", "hand"],
  ["pen", "eraser", "text"],
  ["line", "arrow"],
  ["rectangle", "ellipse", "diamond", "triangle"],
];

const penColors = ["#172033", "#6259c7", "#e05666", "#e09a38", "#44a36f", "#3d83c5"];

export default function CanvasBoard({ boardId }: { boardId: string }) {
  const [tool, setTool] = useState<Tool>("select");
  const [view, setView] = useState<ViewState>({ x: 0, y: 0, zoom: 1 });
  const [draft, setDraft] = useState<CanvasObject | null>(null);
  const [boardTitle, setBoardTitle] = useState("Nowa tablica");
  const [saved, setSaved] = useState(true);
  const [mobileReadOnly, setMobileReadOnly] = useState(false);
  const [smartSnap, setSmartSnap] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [penColor, setPenColor] = useState("#172033");
  const [erasingIds, setErasingIds] = useState<Set<string>>(new Set());
  const [eraserTrail, setEraserTrail] = useState<Point[]>([]);
  const [textEditor, setTextEditor] = useState<{ x: number; y: number; value: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const hydratedRef = useRef(false);
  const gesture = useRef<{ startX: number; startY: number; viewX: number; viewY: number } | null>(null);
  const rightClickRef = useRef<{
    startX: number;
    startY: number;
    viewX: number;
    viewY: number;
    moved: boolean;
    targetId: string | null;
  } | null>(null);
  const spacePressed = useRef(false);
  const shiftPressedRef = useRef(false);
  const erasingRef = useRef(false);
  const erasingIdsRef = useRef<Set<string>>(new Set());
  const erasingSnapshotRef = useRef<CanvasObject[] | null>(null);
  const eraserPointRef = useRef<Point | null>(null);
  const eraserTrailRef = useRef<Point[]>([]);
  const textEditorCancelledRef = useRef(false);

  const {
    elements,
    committedElements,
    commitVersion,
    canUndo,
    canRedo,
    hydrate,
    commitChange,
    setLivePreview,
    undo,
    redo,
  } = useHistory([]);

  const {
    selectedIds,
    selectedIdsRef,
    selectedSet,
    selectedElements,
    selectionBounds,
    marquee,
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
  } = useSelection(elements);

  const {
    activeRotationAngle,
    isTransforming,
    startMove,
    startResize,
    startRotate,
    updateTransform,
    finishTransform,
  } = useTransform({
    setLivePreview,
    commitChange,
    setGuides,
  });

  const { hasClipboard, copy, paste, duplicate } = useClipboard();

  // Hydrate board from localStorage
  useEffect(() => {
    hydratedRef.current = false;
    const stored = localStorage.getItem(`collabboard:${boardId}`);
    if (stored) {
      try {
        const data = JSON.parse(stored);
        hydrate(Array.isArray(data?.elements) ? data.elements : []);
        setBoardTitle(typeof data?.title === "string" ? data.title : "Nowa tablica");
      } catch {
        localStorage.removeItem(`collabboard:${boardId}`);
        hydrate([]);
        setBoardTitle("Nowa tablica");
      }
    } else {
      hydrate([]);
      setBoardTitle("Nowa tablica");
    }
    setSaved(true);
    hydratedRef.current = true;
    setMobileReadOnly(window.matchMedia("(max-width: 760px)").matches);
  }, [boardId, hydrate]);

  // Auto-save ONLY after committed changes or title edits (never on live drag frames)
  useEffect(() => {
    if (!hydratedRef.current) return;
    setSaved(false);
    const timer = window.setTimeout(() => {
      localStorage.setItem(
        `collabboard:${boardId}`,
        JSON.stringify({ title: boardTitle, elements: committedElements })
      );
      try {
        const rawList = localStorage.getItem("collabboard_boards");
        if (rawList) {
          const list = JSON.parse(rawList);
          if (Array.isArray(list)) {
            const updatedList = list.map((b: { id: string; title: string; updatedAt: string }) =>
              b.id === boardId
                ? { ...b, title: boardTitle, updatedAt: new Date().toISOString() }
                : b
            );
            localStorage.setItem("collabboard_boards", JSON.stringify(updatedList));
          }
        }
      } catch {
        // ignore board list sync error
      }
      setSaved(true);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [commitVersion, boardTitle, boardId, committedElements]);

  // Prune stale selected IDs after undo/redo or delete
  useEffect(() => {
    const valid = new Set(elements.map((el) => el.id));
    pruneSelection(valid);
  }, [elements, pruneSelection]);

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = document.getElementById("canvas-stage")?.getBoundingClientRect();
      return {
        x: (clientX - (rect?.left || 0) - view.x) / view.zoom,
        y: (clientY - (rect?.top || 0) - view.y) / view.zoom,
      };
    },
    [view.x, view.y, view.zoom]
  );

  const deleteSelected = useCallback(() => {
    if (mobileReadOnly) return;
    const ids = new Set(selectedIdsRef.current);
    if (ids.size === 0) return;

    const removable = elements.filter((el) => ids.has(el.id) && !el.locked);
    if (removable.length === 0) return;

    const removableIds = new Set(removable.map((el) => el.id));
    commitChange((current) => current.filter((item) => !removableIds.has(item.id)));
    const remainingSelected = selectedIdsRef.current.filter((id) => !removableIds.has(id));
    selectMultiple(remainingSelected);
  }, [commitChange, elements, mobileReadOnly, selectMultiple, selectedIdsRef]);

  const toggleLockSelected = useCallback(() => {
    if (mobileReadOnly) return;
    const ids = new Set(selectedIdsRef.current);
    if (ids.size === 0) return;

    const targets = elements.filter((el) => ids.has(el.id));
    if (targets.length === 0) return;

    const allLocked = targets.every((el) => Boolean(el.locked));
    const nextLocked = !allLocked;

    commitChange((current) =>
      current.map((item) =>
        ids.has(item.id) ? { ...item, locked: nextLocked } : item
      )
    );
  }, [commitChange, elements, mobileReadOnly, selectedIdsRef]);

  const handleChangeColor = useCallback(
    (color: string) => {
      if (mobileReadOnly) return;
      const ids = new Set(selectedIdsRef.current);
      if (ids.size === 0) return;
      const hasUnlocked = elements.some((el) => ids.has(el.id) && !el.locked);
      if (!hasUnlocked) return;

      commitChange((current) =>
        current.map((item) =>
          ids.has(item.id) && !item.locked ? { ...item, color } : item
        )
      );
    },
    [commitChange, elements, mobileReadOnly, selectedIdsRef]
  );

  const handleChangeRotation = useCallback(
    (rotation: number) => {
      if (mobileReadOnly) return;
      const ids = new Set(selectedIdsRef.current);
      if (ids.size === 0) return;
      const normalized = normalizeAngle(rotation);
      const hasUnlocked = elements.some((el) => ids.has(el.id) && !el.locked);
      if (!hasUnlocked) return;

      commitChange((current) =>
        current.map((item) =>
          ids.has(item.id) && !item.locked
            ? { ...item, rotation: normalized }
            : item
        )
      );
    },
    [commitChange, elements, mobileReadOnly, selectedIdsRef]
  );

  const handleCopy = useCallback(() => {
    if (mobileReadOnly) return;
    copy(selectedElements);
  }, [copy, mobileReadOnly, selectedElements]);

  const handlePaste = useCallback(
    (atPoint?: Point) => {
      if (mobileReadOnly) return;
      paste(commitChange, selectMultiple, atPoint);
    },
    [commitChange, mobileReadOnly, paste, selectMultiple]
  );

  const handleDuplicate = useCallback(() => {
    if (mobileReadOnly) return;
    duplicate(selectedElements, commitChange, selectMultiple);
  }, [commitChange, duplicate, mobileReadOnly, selectMultiple, selectedElements]);

  useKeyboardShortcuts({
    disabled: mobileReadOnly,
    onCopy: handleCopy,
    onPaste: () => handlePaste(),
    onDuplicate: handleDuplicate,
    onSelectAll: () => {
      setTool("select");
      selectAll(elements);
    },
    onUndo: undo,
    onRedo: redo,
    onDelete: deleteSelected,
    onEscape: () => {
      setContextMenu(null);
      clearSelection();
    },
    onSpaceDown: () => {
      spacePressed.current = true;
    },
    onSpaceUp: () => {
      spacePressed.current = false;
    },
    onShiftChange: (pressed) => {
      shiftPressedRef.current = pressed;
      setSmartSnap(pressed);
      if (!pressed) setGuides([]);
    },
  });

  function pointerDown(event: React.PointerEvent<SVGSVGElement>) {
    setContextMenu(null);

    // Right mouse button: drag -> pan, short click -> context menu
    if (event.button === 2) {
      event.preventDefault();
      const targetEl = (event.target as unknown as globalThis.Element)?.closest?.("[data-element-id]");
      const targetId = targetEl?.getAttribute("data-element-id") || null;
      rightClickRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        viewX: view.x,
        viewY: view.y,
        moved: false,
        targetId,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (spacePressed.current) {
      event.preventDefault();
      gesture.current = {
        startX: event.clientX,
        startY: event.clientY,
        viewX: view.x,
        viewY: view.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (mobileReadOnly && tool !== "hand") return;
    const point = screenToCanvas(event.clientX, event.clientY);

    if (tool === "eraser") {
      erasingRef.current = true;
      erasingSnapshotRef.current = cloneObjects(elements);
      erasingIdsRef.current = new Set();
      eraserPointRef.current = point;
      eraserTrailRef.current = [point];
      setErasingIds(new Set());
      setEraserTrail([point]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === "hand") {
      gesture.current = {
        startX: event.clientX,
        startY: event.clientY,
        viewX: view.x,
        viewY: view.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }

    if (tool === "select") {
      const target = event.target as unknown as globalThis.Element;
      const hit = target.closest?.("[data-element-id], [data-handle]");
      if (!hit) {
        startMarquee(point, event.shiftKey);
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      return;
    }

    if (tool === "text") {
      textEditorCancelledRef.current = false;
      setTextEditor({ x: point.x, y: point.y, value: "" });
      return;
    }

    const id = crypto.randomUUID();
    const next: CanvasObject = {
      id,
      type: tool,
      x: point.x,
      y: point.y,
      width: 0,
      height: 0,
      points: tool === "pen" ? [point] : undefined,
      color: tool === "pen" ? penColor : "#172033",
      rotation: 0,
      locked: false,
    };
    setDraft(next);
  }

  function pointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (rightClickRef.current) {
      const rc = rightClickRef.current;
      const dx = event.clientX - rc.startX;
      const dy = event.clientY - rc.startY;
      if (!rc.moved && Math.hypot(dx, dy) >= 5) {
        rc.moved = true;
      }
      if (rc.moved) {
        setView((old) => ({
          ...old,
          x: rc.viewX + dx,
          y: rc.viewY + dy,
        }));
      }
      return;
    }

    if (isMarqueeActive()) {
      const point = screenToCanvas(event.clientX, event.clientY);
      updateMarquee(point);
      return;
    }

    if (erasingRef.current) {
      const point = screenToCanvas(event.clientX, event.clientY);
      const previous = eraserPointRef.current || point;
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const steps = Math.max(1, Math.ceil(distance / 6));
      const sourceElements = erasingSnapshotRef.current || elements;

      for (let step = 0; step <= steps; step++) {
        const sample = {
          x: previous.x + (point.x - previous.x) * (step / steps),
          y: previous.y + (point.y - previous.y) * (step / steps),
        };
        for (const element of sourceElements) {
          if (element.locked) continue;
          if (eraserHitsElement(element, sample, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      eraserPointRef.current = point;
      eraserTrailRef.current = [...eraserTrailRef.current.slice(-18), point];
      setEraserTrail(eraserTrailRef.current);
      setErasingIds(new Set(erasingIdsRef.current));
      return;
    }

    const activeGesture = gesture.current;
    if (activeGesture) {
      setView((old) => ({
        ...old,
        x: activeGesture.viewX + event.clientX - activeGesture.startX,
        y: activeGesture.viewY + event.clientY - activeGesture.startY,
      }));
      return;
    }

    if (isTransforming()) {
      const point = screenToCanvas(event.clientX, event.clientY);
      updateTransform(point, event.shiftKey || shiftPressedRef.current);
      return;
    }

    if (!draft) return;
    const isShift = event.shiftKey || shiftPressedRef.current;
    let point = screenToCanvas(event.clientX, event.clientY);
    if (isShift) {
      point = { x: snapPosition(point.x, isShift), y: snapPosition(point.y, isShift) };
    }
    if (draft.type === "pen") {
      setDraft({ ...draft, points: [...(draft.points || []), point] });
    } else if (draft.type === "line" || draft.type === "arrow") {
      point = snapLinePoint({ x: draft.x, y: draft.y }, point, isShift);
      setGuides(
        isShift
          ? [
              { axis: "x", position: draft.x },
              { axis: "y", position: draft.y },
            ]
          : []
      );
      setDraft({ ...draft, width: point.x - draft.x, height: point.y - draft.y });
    } else {
      let width = point.x - draft.x;
      let height = point.y - draft.y;
      if (isShift) {
        const size = Math.sign(width || 1) * Math.max(Math.abs(width), Math.abs(height));
        height = Math.sign(height || 1) * Math.abs(size);
        width = size;
      }
      setDraft({ ...draft, width, height });
    }
  }

  function pointerUp(event?: React.PointerEvent<SVGSVGElement>) {
    if (rightClickRef.current) {
      const rc = rightClickRef.current;
      rightClickRef.current = null;
      if (!rc.moved && !mobileReadOnly && event) {
        if (rc.targetId && !selectedSet.has(rc.targetId)) {
          selectObject(rc.targetId);
        }
        setContextMenu({
          x: event.clientX,
          y: event.clientY,
          canvasPoint: screenToCanvas(event.clientX, event.clientY),
          targetId: rc.targetId,
        });
      }
      return;
    }

    if (isMarqueeActive()) {
      const endPoint = event ? screenToCanvas(event.clientX, event.clientY) : null;
      finishMarquee(endPoint, elements);
      return;
    }

    if (erasingRef.current) {
      const sourceElements = erasingSnapshotRef.current || elements;

      if (event) {
        const releasePoint = screenToCanvas(event.clientX, event.clientY);
        eraserTrailRef.current = [...eraserTrailRef.current, releasePoint];
        for (const element of sourceElements) {
          if (element.locked) continue;
          if (eraserHitsElement(element, releasePoint, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      for (const sample of eraserTrailRef.current) {
        for (const element of sourceElements) {
          if (element.locked) continue;
          if (eraserHitsElement(element, sample, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      const removedIds = new Set(erasingIdsRef.current);
      if (removedIds.size > 0) {
        const remaining = sourceElements.filter((element) => !removedIds.has(element.id));
        commitChange(remaining, sourceElements);
      }

      erasingRef.current = false;
      erasingIdsRef.current = new Set();
      erasingSnapshotRef.current = null;
      eraserPointRef.current = null;
      eraserTrailRef.current = [];
      setErasingIds(new Set());
      setEraserTrail([]);
      return;
    }

    if (isTransforming()) {
      finishTransform();
      return;
    }

    gesture.current = null;
    setGuides([]);
    if (!draft) return;

    let finalDraft = draft;
    const isShift = Boolean(event?.shiftKey) || shiftPressedRef.current;
    if (isShift && draft.type === "pen" && (draft.points?.length || 0) >= 12) {
      const points = draft.points || [];
      const first = points[0];
      const last = points[points.length - 1];
      const closed = Math.hypot(last.x - first.x, last.y - first.y) < 60;
      if (closed) {
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        const width = Math.max(...xs) - x;
        const height = Math.max(...ys) - y;
        const ratio = Math.abs(width - height) / Math.max(width, height, 1);
        finalDraft = {
          ...draft,
          type: ratio < 0.18 ? "ellipse" : "rectangle",
          x,
          y,
          width,
          height,
          points: undefined,
        };
      }
    }

    if (finalDraft.type === "pen" && (finalDraft.points?.length || 0) > 1) {
      const bounds = getElementBounds(finalDraft);
      const normalizedPen: CanvasObject = {
        ...finalDraft,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
      };
      commitChange((old) => [...old, normalizedPen]);
    } else if (finalDraft.type !== "pen" && finalDraft.type !== "text") {
      if (finalDraft.type !== "line" && finalDraft.type !== "arrow") {
        const normalizedX = finalDraft.width < 0 ? finalDraft.x + finalDraft.width : finalDraft.x;
        const normalizedY = finalDraft.height < 0 ? finalDraft.y + finalDraft.height : finalDraft.y;
        finalDraft = {
          ...finalDraft,
          x: normalizedX,
          y: normalizedY,
          width: Math.abs(finalDraft.width),
          height: Math.abs(finalDraft.height),
        };
      }
      if (Math.abs(finalDraft.width) > 4 || Math.abs(finalDraft.height) > 4) {
        commitChange((old) => [...old, finalDraft]);
      }
    }
    setDraft(null);
  }

  useEffect(() => {
    const onWindowPointerUp = () => {
      if (erasingRef.current || isTransforming() || isMarqueeActive()) {
        pointerUp();
      }
    };
    window.addEventListener("pointerup", onWindowPointerUp);
    return () => window.removeEventListener("pointerup", onWindowPointerUp);
  });

  function zoom(delta: number) {
    setView((old) => ({ ...old, zoom: Math.min(4, Math.max(0.25, old.zoom + delta)) }));
  }

  function zoomAt(delta: number, clientX: number, clientY: number) {
    const rect = document.getElementById("canvas-stage")?.getBoundingClientRect();
    if (!rect) return;
    setView((old) => {
      const nextZoom = Math.min(4, Math.max(0.25, old.zoom * delta));
      const scale = nextZoom / old.zoom;
      const mouseX = clientX - rect.left;
      const mouseY = clientY - rect.top;
      return {
        x: mouseX - (mouseX - old.x) * scale,
        y: mouseY - (mouseY - old.y) * scale,
        zoom: nextZoom,
      };
    });
  }

  function handleWheel(event: React.WheelEvent<SVGSVGElement>) {
    event.preventDefault();

    if (event.shiftKey) {
      setView((old) => ({ ...old, x: old.x - event.deltaY }));
      return;
    }

    if (event.altKey) {
      setView((old) => ({
        ...old,
        x: old.x - event.deltaX,
        y: old.y - event.deltaY,
      }));
      return;
    }

    const factor = Math.exp(-event.deltaY * 0.002);
    zoomAt(factor, event.clientX, event.clientY);
  }

  function handleStartResize(
    event: React.PointerEvent<SVGElement>,
    handle: ResizeHandle
  ) {
    if (mobileReadOnly) return;
    event.stopPropagation();
    const point = screenToCanvas(event.clientX, event.clientY);
    if (startResize(point, handle, selectedIdsRef.current, elements)) {
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    }
  }

  function handleStartRotate(event: React.PointerEvent<SVGElement>) {
    if (mobileReadOnly) return;
    event.stopPropagation();
    const point = screenToCanvas(event.clientX, event.clientY);
    if (startRotate(point, selectedIdsRef.current, elements)) {
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    }
  }

  function renderElement(element: CanvasObject, isDraft = false) {
    const bounds = getElementBounds(element);
    const { x, y, width, height } = bounds;
    const cx = x + width / 2;
    const cy = y + height / 2;

    const common = {
      onPointerDown: (event: React.PointerEvent<SVGElement>) => {
        if (isDraft || mobileReadOnly) return;
        if (event.button === 2) return; // handled by SVG pointerDown for context menu / pan
        if (tool !== "select") return;

        event.stopPropagation();
        setContextMenu(null);

        if (event.ctrlKey || event.metaKey) {
          toggleSelection(element.id);
          return;
        }

        if (event.shiftKey) {
          addToSelection(element.id);
          return;
        }

        let activeIds = selectedIdsRef.current;
        if (!selectedSet.has(element.id)) {
          selectObject(element.id);
          activeIds = [element.id];
        }

        const point = screenToCanvas(event.clientX, event.clientY);
        if (startMove(point, activeIds, elements)) {
          document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
        }
      },
      style: {
        cursor:
          tool === "select"
            ? element.locked
              ? "pointer"
              : "move"
            : "default",
        opacity: erasingIds.has(element.id) ? 0.28 : 1,
        transition: "opacity 80ms ease",
      },
      transform: element.rotation
        ? `rotate(${element.rotation} ${cx} ${cy})`
        : undefined,
      "data-element-id": element.id,
    };

    if (element.type === "text") {
      return (
        <text
          key={element.id}
          {...common}
          x={element.x}
          y={element.y + 28}
          fill={element.color}
          fontSize={24}
          fontWeight={650}
        >
          {element.text}
        </text>
      );
    }
    if (element.type === "pen") {
      return (
        <polyline
          key={element.id}
          {...common}
          points={(element.points || []).map((p) => `${p.x},${p.y}`).join(" ")}
          fill="none"
          stroke={element.color}
          strokeWidth={element.style?.strokeWidth ?? 3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }
    if (element.type === "line") {
      return (
        <line
          key={element.id}
          {...common}
          x1={element.x}
          y1={element.y}
          x2={element.x + element.width}
          y2={element.y + element.height}
          stroke={element.color}
          strokeWidth={element.style?.strokeWidth ?? 3}
        />
      );
    }
    if (element.type === "arrow") {
      const ex = element.x + element.width;
      const ey = element.y + element.height;
      const angle = Math.atan2(ey - element.y, ex - element.x);
      const size = 14;
      return (
        <g key={element.id} {...common}>
          <line
            x1={element.x}
            y1={element.y}
            x2={ex}
            y2={ey}
            stroke={element.color}
            strokeWidth={element.style?.strokeWidth ?? 3}
          />
          <polyline
            points={`${ex},${ey} ${ex - size * Math.cos(angle - 0.55)},${
              ey - size * Math.sin(angle - 0.55)
            } ${ex - size * Math.cos(angle + 0.55)},${
              ey - size * Math.sin(angle + 0.55)
            } ${ex},${ey}`}
            fill="none"
            stroke={element.color}
            strokeWidth={element.style?.strokeWidth ?? 3}
          />
        </g>
      );
    }
    if (element.type === "ellipse") {
      return (
        <ellipse
          key={element.id}
          {...common}
          cx={cx}
          cy={cy}
          rx={width / 2}
          ry={height / 2}
          fill={element.style?.fill ?? "#fff"}
          fillOpacity={0.8}
          stroke={element.color}
          strokeWidth={element.style?.strokeWidth ?? 2.5}
        />
      );
    }
    if (element.type === "diamond") {
      return (
        <polygon
          key={element.id}
          {...common}
          points={`${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}`}
          fill={element.style?.fill ?? "#fff"}
          fillOpacity={0.8}
          stroke={element.color}
          strokeWidth={element.style?.strokeWidth ?? 2.5}
          strokeLinejoin="miter"
        />
      );
    }
    if (element.type === "triangle") {
      const pathData = `M ${cx} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`;
      return (
        <path
          key={element.id}
          {...common}
          d={pathData}
          fill={element.style?.fill ?? "#fff"}
          fillOpacity={0.8}
          stroke={element.color}
          strokeWidth={element.style?.strokeWidth ?? 2.5}
        />
      );
    }
    return (
      <rect
        key={element.id}
        {...common}
        x={x}
        y={y}
        width={width}
        height={height}
        fill={element.style?.fill ?? "#fff"}
        fillOpacity={0.8}
        stroke={element.color}
        strokeWidth={element.style?.strokeWidth ?? 2.5}
        strokeLinejoin="miter"
      />
    );
  }

  function snapPosition(value: number, enabled: boolean, grid = 24) {
    return enabled ? Math.round(value / grid) * grid : value;
  }

  function snapLinePoint(start: Point, point: Point, enabled: boolean) {
    if (!enabled) return point;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (Math.hypot(dx, dy) < 4) return point;

    const angle = Math.atan2(dy, dx);
    const degrees = (angle * 180) / Math.PI;
    const snappedDegrees = [0, 45, 90, 135, 180, -45, -90, -135, -180].reduce(
      (best, candidate) =>
        Math.abs(candidate - degrees) < Math.abs(best - degrees) ? candidate : best
    );
    const length = Math.hypot(dx, dy);
    const snappedAngle = (snappedDegrees * Math.PI) / 180;
    return {
      x: start.x + Math.cos(snappedAngle) * length,
      y: start.y + Math.sin(snappedAngle) * length,
    };
  }

  function distanceToSegment(point: Point, start: Point, end: Point) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
    const t = Math.max(
      0,
      Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy))
    );
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
  }

  function eraserHitsElement(element: CanvasObject, point: Point, radius = 16) {
    if (element.type === "pen" && element.points?.length) {
      for (let index = 1; index < element.points.length; index++) {
        if (
          distanceToSegment(point, element.points[index - 1], element.points[index]) <=
          radius
        ) {
          return true;
        }
      }
      return element.points.some((part) => Math.hypot(part.x - point.x, part.y - point.y) <= radius);
    }

    if (element.type === "line" || element.type === "arrow") {
      return (
        distanceToSegment(
          point,
          { x: element.x, y: element.y },
          { x: element.x + element.width, y: element.y + element.height }
        ) <= radius
      );
    }

    const bounds = getElementBounds(element);
    const { x, y, width, height } = bounds;
    const cx = x + width / 2;
    const cy = y + height / 2;

    if (element.type === "ellipse") {
      const rx = Math.max(width / 2, 1);
      const ry = Math.max(height / 2, 1);
      const dx = (point.x - cx) / rx;
      const dy = (point.y - cy) / ry;
      return Math.sqrt(dx * dx + dy * dy) <= 1 + radius / Math.min(rx, ry);
    }

    return (
      point.x >= x - radius &&
      point.x <= x + width + radius &&
      point.y >= y - radius &&
      point.y <= y + height + radius
    );
  }

  function commitTextEditor() {
    if (!textEditor) return;
    if (textEditorCancelledRef.current) {
      textEditorCancelledRef.current = false;
      setTextEditor(null);
      return;
    }
    const text = textEditor.value.trim();
    if (text) {
      const newText: CanvasObject = {
        id: crypto.randomUUID(),
        type: "text",
        x: textEditor.x,
        y: textEditor.y,
        width: Math.max(180, text.length * 14),
        height: 40,
        text,
        color: penColor,
        rotation: 0,
        locked: false,
      };
      commitChange((old) => [...old, newText]);
    }
    setTextEditor(null);
  }

  const allSelectedLocked =
    selectedElements.length > 0 && selectedElements.every((el) => Boolean(el.locked));
  const anySelectedUnlocked = selectedElements.some((el) => !el.locked);

  return (
    <main className="board-shell">
      <header className="board-header">
        <button className="icon-button" onClick={() => history.back()} aria-label="Wróć">
          ←
        </button>
        <input
          value={boardTitle}
          onChange={(event) => setBoardTitle(event.target.value)}
          aria-label="Nazwa tablicy"
        />
        <span className={`save-state ${saved ? "saved" : ""}`}>
          {saved ? "Zapisano" : "Zapisywanie…"}
        </span>

        {!mobileReadOnly && (
          <div className="history-controls" aria-label="Historia zmian">
            <button
              className="icon-button"
              onClick={undo}
              disabled={!canUndo}
              title="Cofnij (Ctrl+Z)"
              aria-label="Cofnij"
            >
              ↶
            </button>
            <button
              className="icon-button"
              onClick={redo}
              disabled={!canRedo}
              title="Ponów (Ctrl+Shift+Z)"
              aria-label="Ponów"
            >
              ↷
            </button>
          </div>
        )}

        <div className="header-actions">
          {smartSnap && <span className="mode-chip smart-snap-active">⌁ Dopasowanie</span>}
          {mobileReadOnly && <button className="mode-chip">Tryb podglądu</button>}
          <div className="presence">
            <span>M</span>
            <span>A</span>
            <b>+3</b>
          </div>
          <button className="share-button">Udostępnij</button>
        </div>
      </header>

      <aside className="toolbar" aria-label="Narzędzia">
        {toolbarGroups.map((group, groupIndex) => (
          <div className="toolbar-group" key={groupIndex}>
            {group.map((toolId) => {
              const item = tools.find((toolItem) => toolItem.id === toolId)!;
              return (
                <button
                  key={item.id}
                  className={tool === item.id ? "active" : ""}
                  onClick={() => setTool(item.id)}
                  title={item.label}
                  aria-label={item.label}
                >
                  <span>{item.icon}</span>
                </button>
              );
            })}
          </div>
        ))}

        {tool === "pen" && (
          <div className="pen-palette" aria-label="Kolor ołówka">
            {penColors.map((color) => (
              <button
                key={color}
                className={penColor === color ? "active" : ""}
                style={{ background: color }}
                onClick={() => setPenColor(color)}
                title={`Kolor ${color}`}
                aria-label={`Kolor ołówka ${color}`}
              />
            ))}
          </div>
        )}

        {selectedIds.length > 0 && anySelectedUnlocked && (
          <button
            className="delete-tool"
            onClick={deleteSelected}
            title="Usuń zaznaczenie (Delete)"
            aria-label="Usuń zaznaczenie"
          >
            ×
          </button>
        )}
      </aside>

      {!mobileReadOnly && tool === "select" && selectedElements.length > 0 && (
        <ObjectProperties
          selectedElements={selectedElements}
          colors={penColors}
          onChangeColor={handleChangeColor}
          onChangeRotation={handleChangeRotation}
          onToggleLock={toggleLockSelected}
          onDuplicate={handleDuplicate}
          onDelete={deleteSelected}
        />
      )}

      <svg
        id="canvas-stage"
        className="canvas-stage"
        style={{
          cursor:
            tool === "eraser"
              ? "crosshair"
              : tool === "text"
                ? "text"
                : tool === "hand"
                  ? "grab"
                  : undefined,
        }}
        onWheel={handleWheel}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
      >
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#dfe3ec" />
          </pattern>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect x="-5000" y="-5000" width="10000" height="10000" fill="url(#grid)" />

          {elements.map((element) => renderElement(element))}

          {!mobileReadOnly && tool === "select" && (
            <TransformOverlay
              selectedElements={selectedElements}
              selectionBounds={selectionBounds}
              zoom={view.zoom}
              activeRotationAngle={activeRotationAngle}
              onStartResize={handleStartResize}
              onStartRotate={handleStartRotate}
            />
          )}

          {draft && renderElement(draft, true)}

          {guides.map((guide, index) =>
            guide.axis === "x" ? (
              <line
                key={`guide-x-${index}`}
                x1={guide.position}
                y1={-5000}
                x2={guide.position}
                y2={5000}
                stroke="#9b8afb"
                strokeWidth={1}
                strokeDasharray="6 5"
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <line
                key={`guide-y-${index}`}
                x1={-5000}
                y1={guide.position}
                x2={5000}
                y2={guide.position}
                stroke="#9b8afb"
                strokeWidth={1}
                strokeDasharray="6 5"
                vectorEffect="non-scaling-stroke"
              />
            )
          )}

          {eraserTrail.length > 1 && (
            <polyline
              points={eraserTrail.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke="#6259c7"
              strokeOpacity={0.28}
              strokeWidth={14}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}

          {marquee && marquee.width > 1 && marquee.height > 1 && (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              fill="#6259c7"
              fillOpacity={0.08}
              stroke="#6259c7"
              strokeWidth={1}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
      </svg>

      <div className="zoom-controls">
        <button onClick={() => zoom(-0.1)} aria-label="Pomniejsz">
          −
        </button>
        <span>{Math.round(view.zoom * 100)}%</span>
        <button onClick={() => zoom(0.1)} aria-label="Powiększ">
          ＋
        </button>
      </div>

      <ContextMenu
        menu={contextMenu}
        hasSelection={selectedElements.length > 0}
        hasClipboard={hasClipboard}
        allLocked={allSelectedLocked}
        anyUnlocked={anySelectedUnlocked}
        onCopy={handleCopy}
        onPaste={() => handlePaste(contextMenu?.canvasPoint)}
        onDuplicate={handleDuplicate}
        onDelete={deleteSelected}
        onToggleLock={toggleLockSelected}
        onClose={() => setContextMenu(null)}
      />

      {textEditor && (
        <textarea
          className="canvas-text-editor"
          aria-label="Tekst na tablicy"
          autoFocus
          value={textEditor.value}
          onChange={(event) =>
            setTextEditor({ ...textEditor, value: event.target.value })
          }
          onBlur={commitTextEditor}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              textEditorCancelledRef.current = true;
              setTextEditor(null);
              event.preventDefault();
            }
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              commitTextEditor();
            }
          }}
          style={{
            left: 0,
            top: 0,
            transform: `translate(${view.x + textEditor.x * view.zoom}px, ${
              view.y + textEditor.y * view.zoom
            }px) scale(${view.zoom})`,
            color: penColor,
            transformOrigin: "top left",
          }}
        />
      )}
    </main>
  );
}
