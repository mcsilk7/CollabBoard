"use client";

import { useEffect, useRef, useState } from "react";

type Tool = "select" | "hand" | "pen" | "eraser" | "text" | "line" | "arrow" | "rectangle" | "ellipse" | "diamond" | "triangle";
type Point = { x: number; y: number };
type Guide = { axis: "x" | "y"; position: number }
type DragGesture = {
  elementId: string;
  startX: number;
  startY: number;
  originalX: number;
  originalY: number;
  originalWidth: number;
  originalHeight: number;
  originalRotation: number;
  mode: "move" | "resize" | "rotate";
  handle?: "nw" | "ne" | "sw" | "se";
  originalPositions?: Record<string, { x: number; y: number }>;
  originalPoints?: Record<string, Point[]>;
};
type Element = {
  id: string;
  type: Tool;
  x: number;
  y: number;
  width: number;
  height: number;
  points?: Point[];
  text?: string;
  color: string;
  rotation?: number;
};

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
  const [elements, setElements] = useState<Element[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [draft, setDraft] = useState<Element | null>(null);
  const [boardTitle, setBoardTitle] = useState("Nowa tablica");
  const [saved, setSaved] = useState(true);
  const [mobileReadOnly, setMobileReadOnly] = useState(false);
  const [smartSnap, setSmartSnap] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [penColor, setPenColor] = useState("#172033");
  const [erasingIds, setErasingIds] = useState<Set<string>>(new Set());
  const [eraserTrail, setEraserTrail] = useState<Point[]>([]);
  const [textEditor, setTextEditor] = useState<{ x: number; y: number; value: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [marquee, setMarquee] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const gesture = useRef<{ startX: number; startY: number; viewX: number; viewY: number } | null>(null);
  const pan = useRef<Point | null>(null);
  const spacePressed = useRef(false);
  const dragGesture = useRef<DragGesture | null>(null);
  const leftShiftPressed = useRef(false);
  const erasingRef = useRef(false);
  const erasingIdsRef = useRef<Set<string>>(new Set());
  const undoStack = useRef<Element[][]>([]);
  const erasingSnapshotRef = useRef<Element[] | null>(null);
  const eraserPointRef = useRef<Point | null>(null);
  const eraserTrailRef = useRef<Point[]>([]);
  const textEditorCancelledRef = useRef(false);
  const marqueeRef = useRef<{ startX: number; startY: number } | null>(null);
  const selectedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const stored = localStorage.getItem(`collabboard:${boardId}`);
    if (stored) {
      try {
        const data = JSON.parse(stored);
        setElements(Array.isArray(data?.elements) ? data.elements : []);
        setBoardTitle(typeof data?.title === "string" ? data.title : "Nowa tablica");
      } catch {
        localStorage.removeItem(`collabboard:${boardId}`);
        setElements([]);
        setBoardTitle("Nowa tablica");
      }
    }
    setMobileReadOnly(window.matchMedia("(max-width: 760px)").matches);
  }, [boardId]);

  useEffect(() => {
    setSaved(false);
    const timer = window.setTimeout(() => {
      localStorage.setItem(`collabboard:${boardId}`, JSON.stringify({ title: boardTitle, elements }));
      setSaved(true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [elements, boardTitle, boardId]);

  const screenToCanvas = (clientX: number, clientY: number) => {
    const rect = document.getElementById("canvas-stage")?.getBoundingClientRect();
    return {
      x: (clientX - (rect?.left || 0) - view.x) / view.zoom,
      y: (clientY - (rect?.top || 0) - view.y) / view.zoom,
    };
  };

  function pointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button === 2 || spacePressed.current) {
      event.preventDefault();
      gesture.current = { startX: event.clientX, startY: event.clientY, viewX: view.x, viewY: view.y };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (mobileReadOnly && tool !== "hand") return;
    const point = screenToCanvas(event.clientX, event.clientY);
    if (tool === "eraser") {
      erasingRef.current = true;
      erasingSnapshotRef.current = elements.map((element) => ({ ...element, points: element.points?.map((point) => ({ ...point })) }));
      erasingIdsRef.current = new Set();
      eraserPointRef.current = point;
      eraserTrailRef.current = [point];
      setErasingIds(new Set());
      setEraserTrail([point]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "hand") {
      gesture.current = { startX: event.clientX, startY: event.clientY, viewX: view.x, viewY: view.y };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "select") {
      const target = event.target as unknown as globalThis.Element;
      const hit = target.closest?.("[data-element-id]");
      if (!hit) {
        marqueeRef.current = { startX: point.x, startY: point.y };
        setMarquee({ x: point.x, y: point.y, width: 0, height: 0 });
        setSelected(null);
        selectedIdsRef.current = new Set();
        setSelectedIds(new Set());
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
    const next: Element = {
      id,
      type: tool,
      x: point.x,
      y: point.y,
      width: 0,
      height: 0,
      points: tool === "pen" ? [point] : undefined,
      color: tool === "pen" ? penColor : "#172033",
    };
    pan.current = point;
    setDraft(next);
  }

  function pointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (marqueeRef.current) {
      const point = screenToCanvas(event.clientX, event.clientY);
      const start = marqueeRef.current;
      setMarquee({
        x: Math.min(start.startX, point.x),
        y: Math.min(start.startY, point.y),
        width: Math.abs(point.x - start.startX),
        height: Math.abs(point.y - start.startY),
      });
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
          if (eraserHitsElement(element, sample, 12)) erasingIdsRef.current.add(element.id);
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

    const drag = dragGesture.current;
    if (drag) {
      const point = screenToCanvas(event.clientX, event.clientY);
      const dx = point.x - drag.startX;
      const dy = point.y - drag.startY;
      const element = elements.find((item) => item.id === drag.elementId);
      if (!element) return;

      if (drag.mode === "rotate") {
        const centerX = drag.originalX + drag.originalWidth / 2;
        const centerY = drag.originalY + drag.originalHeight / 2;
        let rotation = Math.atan2(point.y - centerY, point.x - centerX) * 180 / Math.PI + 90;
        if (leftShiftPressed.current) rotation = Math.round(rotation / 15) * 15;
        setElements((old) => old.map((item) => item.id === drag.elementId ? { ...item, rotation } : item));
        return;
      }

      if (drag.mode === "resize") {
        let x = drag.originalX;
        let y = drag.originalY;
        let width = drag.originalWidth;
        let height = drag.originalHeight;

        if (drag.handle?.includes("e")) width = Math.max(20, drag.originalWidth + dx);
        if (drag.handle?.includes("w")) {
          width = Math.max(20, drag.originalWidth - dx);
          x = drag.originalX + drag.originalWidth - width;
        }
        if (drag.handle?.includes("s")) height = Math.max(20, drag.originalHeight + dy);
        if (drag.handle?.includes("n")) {
          height = Math.max(20, drag.originalHeight - dy);
          y = drag.originalY + drag.originalHeight - height;
        }

        if (leftShiftPressed.current) {
          const ratio = drag.originalWidth / Math.max(drag.originalHeight, 1);
          if (Math.abs(dx) >= Math.abs(dy)) height = width / ratio;
          else width = height * ratio;
        }

        setElements((old) => old.map((item) => item.id === drag.elementId ? { ...item, x, y, width, height } : item));
        setGuides([]);
        return;
      }

      let nextX = drag.originalX + dx;
      let nextY = drag.originalY + dy;
      const snapped = snapElementPosition(element, nextX, nextY);
      nextX = snapped.x;
      nextY = snapped.y;
      setGuides(snapped.guides);
      setElements((old) => old.map((item) => {
        const original = drag.originalPositions?.[item.id];
        const originalPoints = drag.originalPoints?.[item.id];
        if (original && selectedIdsRef.current.has(item.id)) {
          const movedX = nextX - drag.originalX;
          const movedY = nextY - drag.originalY;
          return {
            ...item,
            x: original.x + movedX,
            y: original.y + movedY,
            points: originalPoints
              ? originalPoints.map((point) => ({ x: point.x + movedX, y: point.y + movedY }))
              : item.points,
          };
        }
        return item;
      }));
      return;
    }

    if (!draft) return;
    let point = screenToCanvas(event.clientX, event.clientY);
    if (leftShiftPressed.current) {
      point = { x: snapPosition(point.x), y: snapPosition(point.y) };
    }
    if (draft.type === "pen") {
      setDraft({ ...draft, points: [...(draft.points || []), point] });
    } else if (draft.type === "line" || draft.type === "arrow") {
      point = snapLinePoint({ x: draft.x, y: draft.y }, point);
      setGuides(leftShiftPressed.current ? [{ axis: "x", position: draft.x }, { axis: "y", position: draft.y }] : []);
      setDraft({ ...draft, width: point.x - draft.x, height: point.y - draft.y });
    } else {
      let width = point.x - draft.x;
      let height = point.y - draft.y;
      if (leftShiftPressed.current) {
        const size = Math.sign(width) * Math.max(Math.abs(width), Math.abs(height));
        height = Math.sign(height) * Math.abs(size);
        width = size;
      }
      setDraft({ ...draft, width, height });
    }
  }

  function pointerUp(event?: React.PointerEvent<SVGSVGElement>) {
    if (marqueeRef.current) {
      const start = marqueeRef.current;
      const end = event
        ? screenToCanvas(event.clientX, event.clientY)
        : marquee
          ? { x: marquee.x + marquee.width, y: marquee.y + marquee.height }
          : { x: start.startX, y: start.startY };

      const box = {
        x: Math.min(start.startX, end.x),
        y: Math.min(start.startY, end.y),
        width: Math.abs(end.x - start.startX),
        height: Math.abs(end.y - start.startY),
      };

      const hits = elements.filter((element) => {
        let centerX = element.x;
        let centerY = element.y;

        if (element.type === "pen" && element.points?.length) {
          const xs = element.points.map((point) => point.x);
          const ys = element.points.map((point) => point.y);
          centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
          centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
        } else {
          const x = element.width < 0 ? element.x + element.width : element.x;
          const y = element.height < 0 ? element.y + element.height : element.y;
          const width = Math.abs(element.width);
          const height = element.type === "text" ? 40 : Math.abs(element.height);
          centerX = x + width / 2;
          centerY = y + height / 2;
        }

        return centerX >= box.x && centerX <= box.x + box.width &&
          centerY >= box.y && centerY <= box.y + box.height;
      }).map((element) => element.id);

      const ids = new Set(hits);
      selectedIdsRef.current = ids;
      setSelectedIds(ids);
      setSelected(hits.length === 1 ? hits[0] : hits[0] || null);
      marqueeRef.current = null;
      setMarquee(null);
      return;
    }

    if (erasingRef.current) {
      const sourceElements = erasingSnapshotRef.current || elements;

      if (event) {
        const releasePoint = screenToCanvas(event.clientX, event.clientY);
        eraserTrailRef.current = [...eraserTrailRef.current, releasePoint];
        for (const element of sourceElements) {
          if (eraserHitsElement(element, releasePoint, 12)) erasingIdsRef.current.add(element.id);
        }
      }

      for (const sample of eraserTrailRef.current) {
        for (const element of sourceElements) {
          if (eraserHitsElement(element, sample, 12)) erasingIdsRef.current.add(element.id);
        }
      }

      const removedIds = new Set(erasingIdsRef.current);
      if (removedIds.size > 0) {
        undoStack.current.push(sourceElements.map((element) => ({ ...element, points: element.points?.map((point) => ({ ...point })) })));
        setElements((current) => current.filter((element) => !removedIds.has(element.id)));
      }

      erasingRef.current = false;
      erasingIdsRef.current = new Set();
      erasingSnapshotRef.current = null;
      eraserPointRef.current = null;
      eraserTrailRef.current = [];
      setErasingIds(new Set());
      setEraserTrail([]);
      setSelected(null);
      return;
    }
    gesture.current = null;
    dragGesture.current = null;
    setGuides([]);
    if (!draft) return;

    let finalDraft = draft;
    if (leftShiftPressed.current && draft.type === "pen" && (draft.points?.length || 0) >= 12) {
      const points = draft.points || [];
      const first = points[0];
      const last = points[points.length - 1];
      const closed = Math.hypot(last.x - first.x, last.y - first.y) < 60;
      if (closed) {
        const xs = points.map((point) => point.x);
        const ys = points.map((point) => point.y);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        const width = Math.max(...xs) - x;
        const height = Math.max(...ys) - y;
        const ratio = Math.abs(width - height) / Math.max(width, height);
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

    if (finalDraft.type === "pen" && (finalDraft.points?.length || 0) > 1) setElements((old) => [...old, finalDraft]);
    if (finalDraft.type !== "pen" && finalDraft.type !== "text") {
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
    if (finalDraft.type !== "pen" && (Math.abs(finalDraft.width) > 4 || Math.abs(finalDraft.height) > 4)) setElements((old) => [...old, finalDraft]);
    setDraft(null);
  }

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

  function deleteSelected() {
    const ids = selectedIdsRef.current.size > 0
      ? selectedIdsRef.current
      : new Set(selected ? [selected] : []);
    if (ids.size === 0) return;
    setElements((old) => old.filter((item) => !ids.has(item.id)));
    selectedIdsRef.current = new Set();
    setSelectedIds(new Set());
    setSelected(null);
  }

  function renderElement(element: Element, isDraft = false) {
    const x = element.width < 0 ? element.x + element.width : element.x;
    const y = element.height < 0 ? element.y + element.height : element.y;
    const width = Math.abs(element.width);
    const height = Math.abs(element.height);
    const cx = x + width / 2;
    const cy = y + height / 2;
    const common = {
      onPointerDown: (event: React.PointerEvent<SVGElement>) => {
        if (isDraft || mobileReadOnly) return;
        if (tool === "select") {
          const point = screenToCanvas(event.clientX, event.clientY);
          setSelected(element.id);
          if (!selectedIdsRef.current.has(element.id)) {
            selectedIdsRef.current = new Set([element.id]);
            setSelectedIds(new Set([element.id]));
          }
          dragGesture.current = {
            elementId: element.id,
            startX: point.x,
            startY: point.y,
            originalX: element.x,
            originalY: element.y,
            originalWidth: Math.abs(element.width),
            originalHeight: Math.abs(element.height),
            originalRotation: element.rotation || 0,
            mode: "move",
            originalPositions: Object.fromEntries(
              elements
                .filter((item) => selectedIdsRef.current.has(item.id))
                .map((item) => [item.id, { x: item.x, y: item.y }])
            ),
            originalPoints: Object.fromEntries(
              elements
                .filter((item) => selectedIdsRef.current.has(item.id) && item.points)
                .map((item) => [item.id, item.points!.map((point) => ({ ...point }))])
            ),
          };
          document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
        }
      },
      style: {
        cursor: tool === "select" ? "move" : "default",
        opacity: erasingIds.has(element.id) ? 0.28 : 1,
        transition: "opacity 80ms ease",
      },
      transform: element.rotation ? `rotate(${element.rotation} ${cx} ${cy})` : undefined,
      "data-element-id": element.id,
    };

    if (element.type === "text") return <text key={element.id} {...common} x={element.x} y={element.y + 28} fill={element.color} fontSize={24} fontWeight={650}>{element.text}</text>;
    if (element.type === "pen") return <polyline key={element.id} {...common} points={(element.points || []).map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={element.color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />;
    if (element.type === "line") return <line key={element.id} {...common} x1={element.x} y1={element.y} x2={element.x + element.width} y2={element.y + element.height} stroke={element.color} strokeWidth={3} />;
    if (element.type === "arrow") {
      const ex = element.x + element.width; const ey = element.y + element.height;
      const angle = Math.atan2(ey - element.y, ex - element.x);
      const size = 14;
      return <g key={element.id} {...common}><line x1={element.x} y1={element.y} x2={ex} y2={ey} stroke={element.color} strokeWidth={3} /><polyline points={`${ex},${ey} ${ex - size * Math.cos(angle - 0.55)},${ey - size * Math.sin(angle - 0.55)} ${ex - size * Math.cos(angle + 0.55)},${ey - size * Math.sin(angle + 0.55)} ${ex},${ey}`} fill="none" stroke={element.color} strokeWidth={3} /></g>;
    }
    if (element.type === "ellipse") {
      return <ellipse key={element.id} {...common} cx={cx} cy={cy} rx={width / 2} ry={height / 2} fill="#fff" fillOpacity={0.8} stroke={element.color} strokeWidth={2.5} />;
    }
    if (element.type === "diamond") {
      return <polygon key={element.id} {...common} points={`${cx},${y} ${x + width},${cy} ${cx},${y + height} ${x},${cy}`} fill="#fff" fillOpacity={0.8} stroke={element.color} strokeWidth={2.5} strokeLinejoin="miter" />;
    }
    if (element.type === "triangle") {
      const pathData = `M ${cx} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`;
      return <path key={element.id} {...common} d={pathData} fill="#fff" fillOpacity={0.8} stroke={element.color} strokeWidth={2.5} />;
    }
    return <rect key={element.id} {...common} x={x} y={y} width={width} height={height} fill="#fff" fillOpacity={0.8} stroke={element.color} strokeWidth={2.5} strokeLinejoin="miter" />;
  }

  function renderSelection(element: Element) {
    if (mobileReadOnly || tool !== "select") return null;

    let x = element.width < 0 ? element.x + element.width : element.x;
    let y = element.height < 0 ? element.y + element.height : element.y;
    let width = Math.abs(element.width);
    let height = Math.abs(element.height);

    if (element.type === "pen" && element.points?.length) {
      const xs = element.points.map((point) => point.x);
      const ys = element.points.map((point) => point.y);
      x = Math.min(...xs); y = Math.min(...ys);
      width = Math.max(...xs) - x; height = Math.max(...ys) - y;
    }
    if (element.type === "text") width = Math.max(width, 220);

    const cx = x + width / 2;
    const cy = y + height / 2;
    const rotation = element.rotation || 0;
    const transform = `rotate(${rotation} ${cx} ${cy})`;

    const startResize = (event: React.PointerEvent<SVGElement>, handle: "nw" | "ne" | "sw" | "se") => {
      event.stopPropagation();
      const point = screenToCanvas(event.clientX, event.clientY);
      dragGesture.current = {
        elementId: element.id,
        startX: point.x,
        startY: point.y,
        originalX: x,
        originalY: y,
        originalWidth: width,
        originalHeight: height,
        originalRotation: rotation,
        mode: "resize",
        handle,
      };
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    };

    const startRotate = (event: React.PointerEvent<SVGElement>) => {
      event.stopPropagation();
      const point = screenToCanvas(event.clientX, event.clientY);
      dragGesture.current = {
        elementId: element.id,
        startX: point.x,
        startY: point.y,
        originalX: x,
        originalY: y,
        originalWidth: width,
        originalHeight: height,
        originalRotation: rotation,
        mode: "rotate",
      };
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    };

    const corners: { handle: "nw" | "ne" | "sw" | "se"; cx: number; cy: number }[] = [
      { handle: "nw", cx: x, cy: y },
      { handle: "ne", cx: x + width, cy: y },
      { handle: "sw", cx: x, cy: y + height },
      { handle: "se", cx: x + width, cy: y + height },
    ];

    return (
      <g transform={transform}>
        <rect x={x} y={y} width={width} height={height} fill="none" stroke="#6259c7" strokeWidth={1} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
        <line x1={cx} y1={y} x2={cx} y2={y - 28} stroke="#6259c7" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <circle cx={cx} cy={y - 34} r={7} fill="#fff" stroke="#6259c7" strokeWidth={2} style={{ cursor: "grab" }} onPointerDown={startRotate} />
        {corners.map((corner) => (
          <rect
            key={corner.handle}
            x={corner.cx - 5}
            y={corner.cy - 5}
            width={10}
            height={10}
            rx={2}
            fill="#fff"
            stroke="#6259c7"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
            style={{ cursor: corner.handle === "nw" || corner.handle === "se" ? "nwse-resize" : "nesw-resize" }}
            onPointerDown={(event) => startResize(event, corner.handle)}
          />
        ))}
      </g>
    );
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === "Space" && !["INPUT", "TEXTAREA"].includes((event.target as HTMLElement)?.tagName)) {
        event.preventDefault();
        spacePressed.current = true;
      }
      if (event.code === "ShiftLeft") {
        leftShiftPressed.current = true;
        setSmartSnap(true);
      }
      if (event.key === "Escape") {
        setSelected(null);
        selectedIdsRef.current = new Set();
        setSelectedIds(new Set());
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        const previous = undoStack.current.pop();
        if (previous) setElements(previous);
      }
    };
    const onWindowPointerUp = () => {
      if (erasingRef.current) pointerUp();
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spacePressed.current = false;
      if (event.code === "ShiftLeft") {
        leftShiftPressed.current = false;
        setSmartSnap(false);
        setGuides([]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointerup", onWindowPointerUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointerup", onWindowPointerUp);
    };
  }, []);

  function normalizeWidth(width: number) {
    return width < 0 ? 0 : width;
  }

  function snapPosition(value: number, grid = 24) {
    return leftShiftPressed.current ? Math.round(value / grid) * grid : value;
  }

  function snapElementPosition(element: Element, nextX: number, nextY: number) {
    if (!leftShiftPressed.current) return { x: nextX, y: nextY, guides: [] as Guide[] };

    const width = Math.abs(element.width) || 40;
    const height = Math.abs(element.height) || 40;
    const threshold = 8;
    const nextGuides: Guide[] = [];
    let x = snapPosition(nextX);
    let y = snapPosition(nextY);

    const candidatesX = [0, 500, -500, ...elements.filter((item) => item.id !== element.id).flatMap((item) => [item.x, item.x + Math.abs(item.width) / 2, item.x + Math.abs(item.width)])];
    const candidatesY = [0, 500, -500, ...elements.filter((item) => item.id !== element.id).flatMap((item) => [item.y, item.y + Math.abs(item.height) / 2, item.y + Math.abs(item.height)])];

    const pointsX = [nextX, nextX + width / 2, nextX + width];
    const pointsY = [nextY, nextY + height / 2, nextY + height];

    for (const point of pointsX) {
      const match = candidatesX.find((candidate) => Math.abs(point - candidate) <= threshold);
      if (match !== undefined) {
        const offset = match - point;
        x = nextX + offset;
        nextGuides.push({ axis: "x", position: match });
        break;
      }
    }

    for (const point of pointsY) {
      const match = candidatesY.find((candidate) => Math.abs(point - candidate) <= threshold);
      if (match !== undefined) {
        const offset = match - point;
        y = nextY + offset;
        nextGuides.push({ axis: "y", position: match });
        break;
      }
    }

    return { x, y, guides: nextGuides };
  }

  function snapLinePoint(start: Point, point: Point) {
    if (!leftShiftPressed.current) return point;
    const dx = point.x - start.x;
    const dy = point.y - start.y;
    if (Math.hypot(dx, dy) < 4) return point;

    const angle = Math.atan2(dy, dx);
    const degrees = angle * 180 / Math.PI;
    const snappedDegrees = [0, 45, 90, 135, 180, -45, -90, -135, -180].reduce((best, candidate) =>
      Math.abs(candidate - degrees) < Math.abs(best - degrees) ? candidate : best
    );
    const length = Math.hypot(dx, dy);
    const snappedAngle = snappedDegrees * Math.PI / 180;
    return { x: start.x + Math.cos(snappedAngle) * length, y: start.y + Math.sin(snappedAngle) * length };
  }

  function distanceToSegment(point: Point, start: Point, end: Point) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
  }

  function eraserHitsElement(element: Element, point: Point, radius = 16) {
    if (element.type === "pen" && element.points?.length) {
      for (let index = 1; index < element.points.length; index++) {
        if (distanceToSegment(point, element.points[index - 1], element.points[index]) <= radius) return true;
      }
      return element.points.some((part) => Math.hypot(part.x - point.x, part.y - point.y) <= radius);
    }

    if (element.type === "line" || element.type === "arrow") {
      return distanceToSegment(point, { x: element.x, y: element.y }, { x: element.x + element.width, y: element.y + element.height }) <= radius;
    }

    const x = element.width < 0 ? element.x + element.width : element.x;
    const y = element.height < 0 ? element.y + element.height : element.y;
    const width = Math.abs(element.width);
    const height = element.type === "text" ? 40 : Math.abs(element.height);

    if (element.type === "text") {
      return point.x >= x - radius && point.x <= x + 220 + radius && point.y >= y && point.y <= y + 40 + radius;
    }

    const cx = x + width / 2;
    const cy = y + height / 2;
    if (element.type === "ellipse") {
      const rx = Math.max(width / 2, 1);
      const ry = Math.max(height / 2, 1);
      const dx = (point.x - cx) / rx;
      const dy = (point.y - cy) / ry;
      return Math.sqrt(dx * dx + dy * dy) <= 1 + radius / Math.min(rx, ry);
    }

    if (element.type === "triangle") {
      const pathData = `M ${cx} ${y} L ${x + width} ${y + height} L ${x} ${y + height} Z`;
      const trianglePoints = [
        { x: cx, y: y },
        { x: x + width, y: y + height },
        { x: x, y: y + height },
      ];
      return trianglePoints.some((p) => Math.hypot(p.x - point.x, p.y - point.y) <= radius);
    }

    return point.x >= x - radius && point.x <= x + width + radius && point.y >= y - radius && point.y <= y + height + radius;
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
      setElements((old) => [...old, {
        id: crypto.randomUUID(),
        type: "text",
        x: textEditor.x,
        y: textEditor.y,
        width: Math.max(220, text.length * 14),
        height: 40,
        text,
        color: penColor,
      }]);
    }
    setTextEditor(null);
  }

  function handleCanvasClick(event: React.MouseEvent<SVGSVGElement>) {
    if (tool !== "text" || mobileReadOnly) return;
    const point = screenToCanvas(event.clientX, event.clientY);
    textEditorCancelledRef.current = false;
    setTextEditor({ x: point.x, y: point.y, value: "" });
  }

  return (
    <main className="board-shell">
      <header className="board-header">
        <button className="icon-button" onClick={() => history.back()} aria-label="Wróć">←</button>
        <input value={boardTitle} onChange={(event) => setBoardTitle(event.target.value)} aria-label="Nazwa tablicy" />
        <span className={`save-state ${saved ? "saved" : ""}`}>{saved ? "Zapisano" : "Zapisywanie…"}</span>
        <div className="header-actions">
          {smartSnap && <span className="mode-chip smart-snap-active">⌁ Dopasowanie</span>}
          {mobileReadOnly && <button className="mode-chip">Tryb podglądu</button>}
          <div className="presence"><span>M</span><span>A</span><b>+3</b></div>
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

        {selected && <button className="delete-tool" onClick={deleteSelected} title="Usuń zaznaczenie" aria-label="Usuń zaznaczenie">×</button>}
      </aside>

      <svg id="canvas-stage" className="canvas-stage" style={{ cursor: tool === "eraser" ? "crosshair" : tool === "text" ? "text" : undefined }} onWheel={handleWheel} onContextMenu={(event) => event.preventDefault()} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onClick={handleCanvasClick}>
        <defs><pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#dfe3ec" /></pattern></defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect x="-5000" y="-5000" width="10000" height="10000" fill="url(#grid)" />
          {elements.map((element) => (
            <g key={element.id}>
              {renderElement(element)}
              {(selected === element.id || selectedIds.has(element.id)) && renderSelection(element)}
            </g>
          ))}
          {draft && renderElement(draft, true)}
          {guides.map((guide, index) => guide.axis === "x"
            ? <line key={`guide-x-${index}`} x1={guide.position} y1={-5000} x2={guide.position} y2={5000} stroke="#9b8afb" strokeWidth={1} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
            : <line key={`guide-y-${index}`} x1={-5000} y1={guide.position} x2={5000} y2={guide.position} stroke="#9b8afb" strokeWidth={1} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />)}
          {eraserTrail.length > 1 && (
            <polyline
              points={eraserTrail.map((point) => `${point.x},${point.y}`).join(" ")}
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
            <rect x={marquee.x} y={marquee.y} width={marquee.width} height={marquee.height} fill="#6259c7" fillOpacity={0.08} stroke="#6259c7" strokeWidth={1} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          )}
        </g>
      </svg>

      <div className="zoom-controls"><button onClick={() => zoom(-0.1)} aria-label="Pomniejsz">−</button><span>{Math.round(view.zoom * 100)}%</span><button onClick={() => zoom(0.1)} aria-label="Powiększ">＋</button></div>

      {textEditor && (
        <textarea
          className="canvas-text-editor"
          aria-label="Tekst na tablicy"
          autoFocus
          value={textEditor.value}
          onChange={(event) => setTextEditor({ ...textEditor, value: event.target.value })}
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
            transform: `translate(${view.x + textEditor.x * view.zoom}px, ${view.y + textEditor.y * view.zoom}px) scale(${view.zoom})`,
            color: penColor,
            transformOrigin: "top left",
          }}
        />
      )}
    </main>
  );
}
