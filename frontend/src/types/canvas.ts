export type Tool =
  | "select"
  | "hand"
  | "pen"
  | "eraser"
  | "text"
  | "line"
  | "arrow"
  | "rectangle"
  | "ellipse"
  | "diamond"
  | "triangle"
  | "image"
  | "pdf"
  | "docx";

export type Point = {
  x: number;
  y: number;
};

export type Guide = {
  axis: "x" | "y";
  position: number;
};

export type Bounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export type ViewState = {
  x: number;
  y: number;
  zoom: number;
};

export interface CanvasObjectStyle {
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
}

export interface CanvasObject {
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
  locked?: boolean;
  style?: CanvasObjectStyle;
  data?: Record<string, unknown>;
}

export interface SelectionState {
  selectedIds: string[];
  isSelecting: boolean;
  selectionBounds: Bounds | null;
}

export interface HistoryState {
  past: CanvasObject[][];
  present: CanvasObject[];
  future: CanvasObject[][];
}

export interface ContextMenuState {
  x: number;
  y: number;
  canvasPoint: Point;
  targetId: string | null;
}

export type BoardRole = "owner" | "editor" | "viewer";

export type ConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline"
  | "revoked"
  | "error";

export type SaveStatus =
  | "saved"
  | "saving"
  | "offline"
  | "reconnecting"
  | "error";

export interface ParticipantPresence {
  clientId: number;
  sessionId: string;
  name: string;
  color: string;
  role: BoardRole;
  cursor: Point | null;
  editingIds: string[];
  leaseExpiresAt: number;
  status: "online" | "reconnecting";
  isSelf?: boolean;
}

export interface BoardInvite {
  id: string;
  board_id: string;
  role: "editor" | "viewer";
  label: string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface UploadedBoardFile {
  id: string;
  boardId: string;
  fileName: string;
  mimeType: string;
  kind: "image" | "pdf" | "docx";
  ext: string;
  sizeBytes: number;
  createdAt: string;
}
