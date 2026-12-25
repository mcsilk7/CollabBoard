import { Bounds, ResizeHandle } from "@/types/canvas";

interface ResizeHandlesProps {
  bounds: Bounds;
  zoom: number;
  onStartResize: (
    event: React.PointerEvent<SVGElement>,
    handle: ResizeHandle
  ) => void;
}

const HANDLE_CURSORS: Record<ResizeHandle, string> = {
  nw: "nwse-resize",
  n: "ns-resize",
  ne: "nesw-resize",
  e: "ew-resize",
  se: "nwse-resize",
  s: "ns-resize",
  sw: "nesw-resize",
  w: "ew-resize",
};

export default function ResizeHandles({
  bounds,
  zoom,
  onStartResize,
}: ResizeHandlesProps) {
  const { x, y, width, height } = bounds;
  const cx = x + width / 2;
  const cy = y + height / 2;

  const size = 10 / zoom;
  const half = size / 2;
  const rx = 2 / zoom;

  const handles: { handle: ResizeHandle; hx: number; hy: number }[] = [
    { handle: "nw", hx: x, hy: y },
    { handle: "n", hx: cx, hy: y },
    { handle: "ne", hx: x + width, hy: y },
    { handle: "e", hx: x + width, hy: cy },
    { handle: "se", hx: x + width, hy: y + height },
    { handle: "s", hx: cx, hy: y + height },
    { handle: "sw", hx: x, hy: y + height },
    { handle: "w", hx: x, hy: cy },
  ];

  return (
    <g>
      {handles.map(({ handle, hx, hy }) => (
        <rect
          key={handle}
          data-handle={handle}
          x={hx - half}
          y={hy - half}
          width={size}
          height={size}
          rx={rx}
          fill="#ffffff"
          stroke="#6259c7"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
          style={{ cursor: HANDLE_CURSORS[handle] }}
          onPointerDown={(event) => onStartResize(event, handle)}
        />
      ))}
    </g>
  );
}
