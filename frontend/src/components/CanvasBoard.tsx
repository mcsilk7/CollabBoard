"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BoardRole,
  CanvasObject,
  ContextMenuState,
  Guide,
  Point,
  ResizeHandle,
  SaveStatus,
  Tool,
  ViewState,
} from "@/types/canvas";
import {
  cloneObjects,
  getElementBounds,
  normalizeAngle,
} from "@/services/objectOperations";
import {
  createOrRegisterBoard,
  getBoardFileUrl,
  getStoredDisplayName,
  getStoredOwnerToken,
  resolveInviteToken,
  saveDisplayName,
  saveOwnerToken,
  uploadBoardFile,
} from "@/services/api";
import { inspectPdfFile } from "@/services/pdfRenderer";
import { inspectDocxFile } from "@/services/docxRenderer";
import { useCollaboration } from "@/hooks/useCollaboration";
import { useSelection } from "@/hooks/useSelection";
import { useTransform } from "@/hooks/useTransform";
import { useClipboard } from "@/hooks/useClipboard";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import TransformOverlay from "@/components/canvas/TransformOverlay";
import RemoteCursors from "@/components/canvas/RemoteCursors";
import PdfPageObject from "@/components/canvas/PdfPageObject";
import DocxPageObject from "@/components/canvas/DocxPageObject";
import ContextMenu from "@/components/toolbar/ContextMenu";
import ObjectProperties from "@/components/properties/ObjectProperties";
import PresenceBar from "@/components/toolbar/PresenceBar";
import ShareModal from "@/components/toolbar/ShareModal";
import GuestJoinModal from "@/components/toolbar/GuestJoinModal";
import PdfPreviewModal from "@/components/toolbar/PdfPreviewModal";
import DocxPreviewModal from "@/components/toolbar/DocxPreviewModal";
import {
  BackIcon,
  ImageUploadIcon,
  RedoIcon,
  SnapIcon,
  ToolIcon,
  TrashIcon,
  UndoIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@/components/icons/BoardIcons";

const tools: { id: Tool; label: string; shortcut?: string }[] = [
  { id: "select", label: "Zaznaczanie", shortcut: "V" },
  { id: "hand", label: "Przesuwanie", shortcut: "H" },
  { id: "pen", label: "Ołówek", shortcut: "P" },
  { id: "eraser", label: "Gumka", shortcut: "E" },
  { id: "text", label: "Tekst", shortcut: "T" },
  { id: "line", label: "Linia", shortcut: "L" },
  { id: "arrow", label: "Strzałka", shortcut: "A" },
  { id: "rectangle", label: "Prostokąt", shortcut: "R" },
  { id: "ellipse", label: "Koło", shortcut: "O" },
  { id: "diamond", label: "Romb", shortcut: "D" },
  { id: "triangle", label: "Trójkąt" },
];

const shortcutToTool: Record<string, Tool> = {
  v: "select",
  h: "hand",
  p: "pen",
  e: "eraser",
  t: "text",
  l: "line",
  a: "arrow",
  r: "rectangle",
  o: "ellipse",
  d: "diamond",
};

const toolbarGroups: Tool[][] = [
  ["select", "hand"],
  ["pen", "eraser", "text"],
  ["line", "arrow"],
  ["rectangle", "ellipse", "diamond", "triangle"],
];

const penColors = ["#172033", "#6259c7", "#e05666", "#e09a38", "#44a36f", "#3d83c5"];

const SAVE_STATUS_LABELS: Record<SaveStatus, string> = {
  saved: "Zapisano",
  saving: "Zapisywanie…",
  offline: "Brak połączenia",
  reconnecting: "Ponowne łączenie…",
  error: "Błąd zapisu",
};

export default function CanvasBoard({ boardId }: { boardId: string }) {
  const [tool, setTool] = useState<Tool>("select");
  const [view, setView] = useState<ViewState>({ x: 0, y: 0, zoom: 1 });
  const [draft, setDraft] = useState<CanvasObject | null>(null);
  const [mobileReadOnly, setMobileReadOnly] = useState(false);
  const [smartSnap, setSmartSnap] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [penColor, setPenColor] = useState("#172033");
  const [erasingIds, setErasingIds] = useState<Set<string>>(new Set());
  const [eraserTrail, setEraserTrail] = useState<Point[]>([]);
  const [textEditor, setTextEditor] = useState<{ x: number; y: number; value: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{ url: string; fileName: string } | null>(null);
  const [docxPreview, setDocxPreview] = useState<{ url: string; fileName: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auth & Guest join state
  const [authReady, setAuthReady] = useState(false);
  const [needsGuestJoin, setNeedsGuestJoin] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [role, setRole] = useState<BoardRole>("owner");
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteTitle, setInviteTitle] = useState("Nowa tablica");
  const [displayName, setDisplayName] = useState("Właściciel");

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
  const noticeTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3200);
  }, []);

  // Resolve board access (owner token vs guest invite link)
  useEffect(() => {
    let cancelled = false;
    setMobileReadOnly(window.matchMedia("(max-width: 760px)").matches);

    async function initAccess() {
      const params = new URLSearchParams(window.location.search);
      const urlInvite = params.get("invite");
      const savedName = getStoredDisplayName();

      if (urlInvite) {
        try {
          const resolved = await resolveInviteToken(boardId, urlInvite);
          if (cancelled) return;
          if (!resolved.valid || !resolved.role) {
            setAccessError(
              resolved.reason === "Invite revoked"
                ? "Ten link zaproszenia został unieważniony."
                : resolved.reason === "Invite expired"
                  ? "Ten link zaproszenia wygasł."
                  : resolved.reason === "Invite usage limit reached"
                    ? "Osiągnięto limit użyć tego zaproszenia."
                    : "Nieprawidłowy link zaproszenia do tej tablicy."
            );
            setNeedsGuestJoin(true);
            return;
          }
          setInviteToken(urlInvite);
          setRole(resolved.role);
          setInviteTitle(resolved.title || "Tablica");
          setDisplayName(savedName);
          if (resolved.role === "viewer") setTool("hand");
          setNeedsGuestJoin(true);
        } catch {
          if (!cancelled) {
            setAccessError("Nie udało się połączyć z serwerem, aby zweryfikować zaproszenie.");
            setNeedsGuestJoin(true);
          }
        }
        return;
      }

      // Owner flow
      setDisplayName(savedName || "Właściciel");
      const existingOwner = getStoredOwnerToken(boardId);
      if (existingOwner) {
        if (!cancelled) {
          setOwnerToken(existingOwner);
          setRole("owner");
          setAuthReady(true);
        }
        return;
      }

      // Register legacy/new board on server to obtain ownerToken
      let legacyTitle = "Nowa tablica";
      try {
        const stored = localStorage.getItem(`collabboard:${boardId}`);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (typeof parsed?.title === "string" && parsed.title.trim()) {
            legacyTitle = parsed.title.trim();
          }
        }
      } catch {
        // ignore
      }

      try {
        const created = await createOrRegisterBoard({ id: boardId, title: legacyTitle });
        if (cancelled) return;
        saveOwnerToken(boardId, created.ownerToken);
        setOwnerToken(created.ownerToken);
        setRole("owner");
        setAuthReady(true);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "";
        if (msg.includes("409")) {
          setAccessError("Ta tablica jest chroniona — wymagany jest link zaproszenia od właściciela.");
          setNeedsGuestJoin(true);
        } else {
          // Backend temporarily unreachable: allow local viewing/retry with a fallback token
          setRole("owner");
          setAuthReady(true);
        }
      }
    }

    initAccess();
    return () => {
      cancelled = true;
    };
  }, [boardId]);

  const isReadOnly = mobileReadOnly || role === "viewer";

  const {
    elements,
    boardTitle,
    setBoardTitle,
    connectionStatus,
    saveStatus,
    canUndo,
    canRedo,
    participants,
    activeLeases,
    commitChange,
    setLivePreview,
    undo,
    redo,
    updateCursor,
    acquireLease,
    releaseLease,
  } = useCollaboration({
    boardId,
    enabled: authReady && !needsGuestJoin && !accessError,
    role,
    displayName,
    ownerToken,
    inviteToken,
    onRevoked: (reason) => {
      setAccessError(reason);
      setNeedsGuestJoin(true);
    },
  });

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
    if (isReadOnly) return;
    const ids = new Set(selectedIdsRef.current);
    if (ids.size === 0) return;

    const removable = elements.filter(
      (el) => ids.has(el.id) && !el.locked && !activeLeases.has(el.id)
    );
    if (removable.length === 0) return;

    const removableIds = new Set(removable.map((el) => el.id));
    commitChange((current) => current.filter((item) => !removableIds.has(item.id)));
    const remainingSelected = selectedIdsRef.current.filter((id) => !removableIds.has(id));
    selectMultiple(remainingSelected);
  }, [activeLeases, commitChange, elements, isReadOnly, selectMultiple, selectedIdsRef]);

  const toggleLockSelected = useCallback(() => {
    if (isReadOnly) return;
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
  }, [commitChange, elements, isReadOnly, selectedIdsRef]);

  const handleChangeColor = useCallback(
    (color: string) => {
      if (isReadOnly) return;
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
    [commitChange, elements, isReadOnly, selectedIdsRef]
  );

  const handleChangeRotation = useCallback(
    (rotation: number) => {
      if (isReadOnly) return;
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
    [commitChange, elements, isReadOnly, selectedIdsRef]
  );

  const handleCopy = useCallback(() => {
    if (isReadOnly) return;
    copy(selectedElements);
  }, [copy, isReadOnly, selectedElements]);

  const handlePaste = useCallback(
    (atPoint?: Point) => {
      if (isReadOnly) return;
      paste(commitChange, selectMultiple, atPoint);
    },
    [commitChange, isReadOnly, paste, selectMultiple]
  );

  const handleDuplicate = useCallback(() => {
    if (isReadOnly) return;
    duplicate(selectedElements, commitChange, selectMultiple);
  }, [commitChange, duplicate, isReadOnly, selectMultiple, selectedElements]);

  const measureImageFile = useCallback(async (file: File): Promise<{ width: number; height: number }> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const maxDim = 420;
        const nw = img.naturalWidth || 320;
        const nh = img.naturalHeight || 240;
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        URL.revokeObjectURL(url);
        resolve({
          width: Math.max(80, Math.round(nw * scale)),
          height: Math.max(80, Math.round(nh * scale)),
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 320, height: 240 });
      };
      img.src = url;
    });
  }, []);

  const handleFilesUpload = useCallback(
    async (fileList: FileList | File[], dropCanvasPoint?: Point) => {
      if (isReadOnly) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      const stageRect = document.getElementById("canvas-stage")?.getBoundingClientRect();
      const basePoint = dropCanvasPoint || {
        x: ((stageRect?.width || 1000) / 2 - view.x) / view.zoom,
        y: ((stageRect?.height || 700) / 2 - view.y) / view.zoom,
      };

      setUploadingFiles(true);
      const createdObjects: CanvasObject[] = [];

      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.size > 10 * 1024 * 1024) {
            showNotice(`Plik „${file.name}” przekracza limit 10 MB.`);
            continue;
          }

          const uploaded = await uploadBoardFile(
            boardId,
            { ownerToken, inviteToken },
            file
          );

          const offset = i * 28;
          if (uploaded.kind === "image") {
            const dims = await measureImageFile(file);
            createdObjects.push({
              id: crypto.randomUUID(),
              type: "image",
              x: basePoint.x - dims.width / 2 + offset,
              y: basePoint.y - dims.height / 2 + offset,
              width: dims.width,
              height: dims.height,
              color: "#172033",
              rotation: 0,
              locked: false,
              data: {
                fileId: uploaded.id,
                fileName: uploaded.fileName,
                mimeType: uploaded.mimeType,
                sizeBytes: uploaded.sizeBytes,
              },
            });
          } else if (uploaded.kind === "docx") {
            const dims = await inspectDocxFile(file);
            createdObjects.push({
              id: crypto.randomUUID(),
              type: "docx",
              x: basePoint.x - dims.width / 2 + offset,
              y: basePoint.y - dims.height / 2 + offset,
              width: dims.width,
              height: dims.height,
              color: "#2b7cd3",
              rotation: 0,
              locked: false,
              data: {
                fileId: uploaded.id,
                fileName: uploaded.fileName,
                mimeType: uploaded.mimeType,
                sizeBytes: uploaded.sizeBytes,
              },
            });
          } else {
            let pagesSpec = [{ pageNumber: 1, width: 520, height: 735 }];
            let totalPages = 1;
            try {
              const inspected = await inspectPdfFile(file);
              if (inspected.pages.length > 0) {
                pagesSpec = inspected.pages;
                totalPages = inspected.totalPages;
              }
            } catch {
              // fallback to single A4-ratio page if client inspection fails
            }

            const pageGap = 24;
            let currentY = basePoint.y - pagesSpec[0].height / 2 + offset;
            const startX = basePoint.x - pagesSpec[0].width / 2 + offset;

            for (const page of pagesSpec) {
              createdObjects.push({
                id: crypto.randomUUID(),
                type: "pdf",
                x: startX,
                y: currentY,
                width: page.width,
                height: page.height,
                color: "#e05666",
                rotation: 0,
                locked: false,
                data: {
                  fileId: uploaded.id,
                  fileName: uploaded.fileName,
                  mimeType: uploaded.mimeType,
                  sizeBytes: uploaded.sizeBytes,
                  pageNumber: page.pageNumber,
                  totalPages,
                },
              });
              currentY += page.height + pageGap;
            }
          }
        }

        if (createdObjects.length > 0) {
          commitChange((old) => [...old, ...createdObjects]);
          setTool("select");
          selectMultiple(createdObjects.map((o) => o.id));
          showNotice(
            createdObjects.length === 1
              ? `Dodano plik: ${String(createdObjects[0].data?.fileName || "")}`
              : `Dodano pliki (${createdObjects.length})`
          );
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Nie udało się wgrać pliku.";
        showNotice(message);
      } finally {
        setUploadingFiles(false);
      }
    },
    [
      boardId,
      commitChange,
      inviteToken,
      isReadOnly,
      measureImageFile,
      ownerToken,
      selectMultiple,
      showNotice,
      view.x,
      view.y,
      view.zoom,
    ]
  );

  const openPdfElement = useCallback(
    (element: CanvasObject) => {
      const fileId = typeof element.data?.fileId === "string" ? element.data.fileId : "";
      if (!fileId) return;
      const fileName =
        typeof element.data?.fileName === "string"
          ? element.data.fileName
          : "Dokument.pdf";
      const url = getBoardFileUrl(boardId, fileId, { ownerToken, inviteToken });
      setPdfPreview({ url, fileName });
    },
    [boardId, inviteToken, ownerToken]
  );

  const openDocxElement = useCallback(
    (element: CanvasObject) => {
      const fileId = typeof element.data?.fileId === "string" ? element.data.fileId : "";
      if (!fileId) return;
      const fileName =
        typeof element.data?.fileName === "string"
          ? element.data.fileName
          : "Dokument.docx";
      const url = getBoardFileUrl(boardId, fileId, { ownerToken, inviteToken });
      setDocxPreview({ url, fileName });
    },
    [boardId, inviteToken, ownerToken]
  );

  // Support pasting images (e.g. screenshots) directly from system clipboard
  useEffect(() => {
    if (isReadOnly || needsGuestJoin || shareOpen) return;
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const items = event.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === "file" && (item.type.startsWith("image/") || item.type === "application/pdf")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        event.preventDefault();
        handleFilesUpload(imageFiles);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFilesUpload, isReadOnly, needsGuestJoin, shareOpen]);

  useKeyboardShortcuts({
    disabled: isReadOnly || needsGuestJoin || shareOpen,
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
    onSelectTool: (key) => {
      const nextTool = shortcutToTool[key];
      if (nextTool) setTool(nextTool);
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

    if (spacePressed.current || tool === "hand" || isReadOnly) {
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
    const canvasPt = screenToCanvas(event.clientX, event.clientY);
    updateCursor(canvasPt);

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
      updateMarquee(canvasPt);
      return;
    }

    if (erasingRef.current) {
      const previous = eraserPointRef.current || canvasPt;
      const distance = Math.hypot(canvasPt.x - previous.x, canvasPt.y - previous.y);
      const steps = Math.max(1, Math.ceil(distance / 6));
      const sourceElements = erasingSnapshotRef.current || elements;

      for (let step = 0; step <= steps; step++) {
        const sample = {
          x: previous.x + (canvasPt.x - previous.x) * (step / steps),
          y: previous.y + (canvasPt.y - previous.y) * (step / steps),
        };
        for (const element of sourceElements) {
          if (element.locked || activeLeases.has(element.id)) continue;
          if (eraserHitsElement(element, sample, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      eraserPointRef.current = canvasPt;
      eraserTrailRef.current = [...eraserTrailRef.current.slice(-18), canvasPt];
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
      updateTransform(canvasPt, event.shiftKey || shiftPressedRef.current);
      return;
    }

    if (!draft) return;
    const isShift = event.shiftKey || shiftPressedRef.current;
    let point = canvasPt;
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
      if (!rc.moved && !isReadOnly && event) {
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
          if (element.locked || activeLeases.has(element.id)) continue;
          if (eraserHitsElement(element, releasePoint, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      for (const sample of eraserTrailRef.current) {
        for (const element of sourceElements) {
          if (element.locked || activeLeases.has(element.id)) continue;
          if (eraserHitsElement(element, sample, 12)) {
            erasingIdsRef.current.add(element.id);
          }
        }
      }

      const removedIds = new Set(erasingIdsRef.current);
      if (removedIds.size > 0) {
        commitChange((current) =>
          current.filter((element) => !removedIds.has(element.id))
        );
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
      releaseLease();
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
    if (isReadOnly) return;
    event.stopPropagation();
    const activeIds = selectedIdsRef.current;
    const lease = acquireLease(activeIds);
    if (!lease.granted) {
      showNotice(`Obiekt jest obecnie edytowany przez: ${lease.holderName}`);
      return;
    }
    const point = screenToCanvas(event.clientX, event.clientY);
    if (startResize(point, handle, activeIds, elements)) {
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    } else {
      releaseLease();
    }
  }

  function handleStartRotate(event: React.PointerEvent<SVGElement>) {
    if (isReadOnly) return;
    event.stopPropagation();
    const activeIds = selectedIdsRef.current;
    const lease = acquireLease(activeIds);
    if (!lease.granted) {
      showNotice(`Obiekt jest obecnie edytowany przez: ${lease.holderName}`);
      return;
    }
    const point = screenToCanvas(event.clientX, event.clientY);
    if (startRotate(point, activeIds, elements)) {
      document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
    } else {
      releaseLease();
    }
  }

  function renderElement(element: CanvasObject, isDraft = false) {
    const bounds = getElementBounds(element);
    const { x, y, width, height } = bounds;
    const cx = x + width / 2;
    const cy = y + height / 2;

    const common = {
      onPointerDown: (event: React.PointerEvent<SVGElement>) => {
        if (isDraft || isReadOnly) return;
        if (event.button === 2) return;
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

        const lease = acquireLease(activeIds);
        if (!lease.granted) {
          showNotice(`Obiekt jest obecnie edytowany przez: ${lease.holderName}`);
          return;
        }

        const point = screenToCanvas(event.clientX, event.clientY);
        if (startMove(point, activeIds, elements)) {
          document.getElementById("canvas-stage")?.setPointerCapture(event.pointerId);
        } else {
          releaseLease();
        }
      },
      style: {
        cursor:
          !isReadOnly && tool === "select"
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

    if (element.type === "image") {
      const fileId = typeof element.data?.fileId === "string" ? element.data.fileId : "";
      const href = fileId
        ? getBoardFileUrl(boardId, fileId, { ownerToken, inviteToken })
        : "";
      return (
        <g key={element.id} {...common}>
          <rect
            x={x}
            y={y}
            width={width}
            height={height}
            rx={6}
            fill="#f4f5fa"
            stroke="#dfe3ec"
            strokeWidth={1}
          />
          {href && (
            <image
              href={href}
              x={x}
              y={y}
              width={width}
              height={height}
              preserveAspectRatio="none"
            />
          )}
        </g>
      );
    }
    if (element.type === "docx") {
      const fileId = typeof element.data?.fileId === "string" ? element.data.fileId : "";
      const docxUrl = fileId
        ? getBoardFileUrl(boardId, fileId, { ownerToken, inviteToken })
        : "";
      const fileName =
        typeof element.data?.fileName === "string"
          ? element.data.fileName
          : "Dokument.docx";

      return (
        <g
          key={element.id}
          {...common}
          onDoubleClick={(e) => {
            e.stopPropagation();
            openDocxElement(element);
          }}
        >
          <DocxPageObject
            x={x}
            y={y}
            width={width}
            height={height}
            docxUrl={docxUrl}
            fileName={fileName}
            borderColor={element.color}
          />
        </g>
      );
    }
    if (element.type === "pdf") {
      const fileId = typeof element.data?.fileId === "string" ? element.data.fileId : "";
      const pdfUrl = fileId
        ? getBoardFileUrl(boardId, fileId, { ownerToken, inviteToken })
        : "";
      const fileName =
        typeof element.data?.fileName === "string"
          ? element.data.fileName
          : "Dokument.pdf";
      const pageNumber =
        typeof element.data?.pageNumber === "number" ? element.data.pageNumber : 1;
      const totalPages =
        typeof element.data?.totalPages === "number" ? element.data.totalPages : 1;

      return (
        <g
          key={element.id}
          {...common}
          onDoubleClick={(e) => {
            e.stopPropagation();
            openPdfElement(element);
          }}
        >
          <PdfPageObject
            x={x}
            y={y}
            width={width}
            height={height}
            pdfUrl={pdfUrl}
            fileName={fileName}
            pageNumber={pageNumber}
            totalPages={totalPages}
            borderColor={element.color}
          />
        </g>
      );
    }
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
    if (text && !isReadOnly) {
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
    <main
      className="board-shell"
      onDragOver={(event) => {
        if (isReadOnly) return;
        if (Array.from(event.dataTransfer.types).includes("Files")) {
          event.preventDefault();
          setIsDraggingFiles(true);
        }
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) {
          setIsDraggingFiles(false);
        }
      }}
      onDrop={(event) => {
        if (isReadOnly) return;
        event.preventDefault();
        setIsDraggingFiles(false);
        if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
          const dropPt = screenToCanvas(event.clientX, event.clientY);
          handleFilesUpload(event.dataTransfer.files, dropPt);
        }
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        multiple
        hidden
        onChange={(event) => {
          if (event.target.files && event.target.files.length > 0) {
            handleFilesUpload(event.target.files);
            event.target.value = "";
          }
        }}
      />
      <header className="board-header">
        <button
          className="icon-button"
          onClick={() => (window.location.href = "/")}
          title="Wróć do listy tablic"
          aria-label="Wróć"
        >
          <BackIcon size={18} />
        </button>
        <input
          value={boardTitle}
          disabled={isReadOnly}
          onChange={(event) => setBoardTitle(event.target.value)}
          aria-label="Nazwa tablicy"
        />
        <span className={`save-state ${saveStatus}`}>
          {SAVE_STATUS_LABELS[saveStatus]}
        </span>

        {!isReadOnly && (
          <div className="history-controls" aria-label="Historia zmian">
            <button
              className="icon-button"
              onClick={undo}
              disabled={!canUndo}
              title="Cofnij (Ctrl+Z)"
              aria-label="Cofnij"
            >
              <UndoIcon size={17} />
            </button>
            <button
              className="icon-button"
              onClick={redo}
              disabled={!canRedo}
              title="Ponów (Ctrl+Shift+Z)"
              aria-label="Ponów"
            >
              <RedoIcon size={17} />
            </button>
          </div>
        )}

        <div className="header-actions">
          {smartSnap && !isReadOnly && (
            <span className="mode-chip smart-snap-active">
              <SnapIcon size={14} />
              <span>Dopasowanie</span>
            </span>
          )}
          {isReadOnly && (
            <span className="mode-chip readonly-chip">Tylko podgląd</span>
          )}
          <PresenceBar
            participants={participants}
            connectionStatus={connectionStatus}
          />
          <button
            className="share-button"
            onClick={() => setShareOpen(true)}
          >
            Udostępnij
          </button>
        </div>
      </header>

      {notice && (
        <div className="board-toast" role="status">
          {notice}
        </div>
      )}

      {!isReadOnly && (
        <aside className="toolbar" aria-label="Narzędzia">
          {toolbarGroups.map((group, groupIndex) => (
            <div className="toolbar-group" key={groupIndex}>
              {group.map((toolId) => {
                const item = tools.find((toolItem) => toolItem.id === toolId)!;
                const tooltip = item.shortcut
                  ? `${item.label} (${item.shortcut})`
                  : item.label;
                return (
                  <button
                    key={item.id}
                    className={tool === item.id ? "active" : ""}
                    onClick={() => setTool(item.id)}
                    title={tooltip}
                    data-tooltip={tooltip}
                    aria-label={item.label}
                  >
                    <ToolIcon tool={item.id} size={18} />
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

          <div className="toolbar-group">
            <button
              type="button"
              disabled={uploadingFiles}
              onClick={() => fileInputRef.current?.click()}
              title="Wgraj zdjęcie, PDF lub DOCX (lub przeciągnij na tablicę)"
              data-tooltip={uploadingFiles ? "Wgrywanie…" : "Wgraj obraz / PDF / DOCX"}
              aria-label="Wgraj zdjęcie, PDF lub DOCX"
            >
              <ImageUploadIcon size={18} />
            </button>
          </div>

          {selectedIds.length > 0 && anySelectedUnlocked && (
            <button
              className="delete-tool"
              onClick={deleteSelected}
              title="Usuń zaznaczenie (Delete)"
              data-tooltip="Usuń zaznaczenie (Del)"
              aria-label="Usuń zaznaczenie"
            >
              <TrashIcon size={17} />
            </button>
          )}
        </aside>
      )}

      {!isReadOnly && tool === "select" && selectedElements.length > 0 && (
        <ObjectProperties
          selectedElements={selectedElements}
          colors={penColors}
          onChangeColor={handleChangeColor}
          onChangeRotation={handleChangeRotation}
          onToggleLock={toggleLockSelected}
          onDuplicate={handleDuplicate}
          onDelete={deleteSelected}
          onOpenPdf={openPdfElement}
          onOpenDocx={openDocxElement}
        />
      )}

      {isDraggingFiles && !isReadOnly && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-overlay-card">
            <ImageUploadIcon size={32} />
            <strong>Upuść obraz, PDF lub dokument DOCX</strong>
            <small>PNG, JPG, WebP, GIF, PDF, DOCX (maks. 10 MB)</small>
          </div>
        </div>
      )}

      <svg
        id="canvas-stage"
        className="canvas-stage"
        style={{
          cursor: isReadOnly
            ? "grab"
            : tool === "eraser"
              ? "crosshair"
              : tool === "text"
                ? "text"
                : tool === "hand"
                  ? "grab"
                  : tool !== "select"
                    ? "crosshair"
                    : undefined,
        }}
        onWheel={handleWheel}
        onContextMenu={(event) => event.preventDefault()}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerLeave={() => updateCursor(null)}
      >
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#dfe3ec" />
          </pattern>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
          <rect x="-5000" y="-5000" width="10000" height="10000" fill="url(#grid)" />

          {elements.map((element) => renderElement(element))}

          {!isReadOnly && tool === "select" && (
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

          <RemoteCursors
            participants={participants}
            elements={elements}
            activeLeases={activeLeases}
            zoom={view.zoom}
          />
        </g>
      </svg>

      <div className="zoom-controls">
        <button onClick={() => zoom(-0.1)} title="Pomniejsz" aria-label="Pomniejsz">
          <ZoomOutIcon size={16} />
        </button>
        <button
          className="zoom-reset"
          onClick={() => setView((old) => ({ ...old, zoom: 1 }))}
          title="Przywróć 100%"
          aria-label="Przywróć powiększenie 100%"
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <button onClick={() => zoom(0.1)} title="Powiększ" aria-label="Powiększ">
          <ZoomInIcon size={16} />
        </button>
      </div>

      <ContextMenu
        menu={isReadOnly ? null : contextMenu}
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

      <ShareModal
        open={shareOpen}
        boardId={boardId}
        role={role}
        ownerToken={ownerToken}
        onClose={() => setShareOpen(false)}
      />

      <PdfPreviewModal
        file={pdfPreview}
        onClose={() => setPdfPreview(null)}
      />

      <DocxPreviewModal
        file={docxPreview}
        onClose={() => setDocxPreview(null)}
      />

      {needsGuestJoin && (
        <GuestJoinModal
          boardTitle={inviteTitle}
          role={role}
          initialName={displayName}
          error={accessError}
          onJoin={(chosenName) => {
            saveDisplayName(chosenName);
            setDisplayName(chosenName);
            setNeedsGuestJoin(false);
            setAuthReady(true);
          }}
          onGoHome={() => {
            window.location.href = "/";
          }}
        />
      )}

      {textEditor && !isReadOnly && (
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
