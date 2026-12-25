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
  | "triangle";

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
