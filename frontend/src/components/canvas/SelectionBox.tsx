import { Bounds } from "@/types/canvas";

interface SelectionBoxProps {
  bounds: Bounds;
  zoom: number;
  locked?: boolean;
  isGroup?: boolean;
}

export default function SelectionBox({
  bounds,
  zoom,
  locked = false,
  isGroup = false,
}: SelectionBoxProps) {
  const stroke = locked ? "#c96a4b" : "#6259c7";
  const badgeSize = 22 / zoom;
  const iconScale = 12 / 24 / zoom;

  return (
    <g pointerEvents="none">
      <rect
        x={bounds.x}
        y={bounds.y}
        width={bounds.width}
        height={bounds.height}
        fill={isGroup ? "rgba(98, 89, 199, 0.04)" : "none"}
        stroke={stroke}
        strokeWidth={1.5}
        strokeDasharray={locked ? "4 3" : "6 4"}
        vectorEffect="non-scaling-stroke"
      />
      {locked && (
        <g
          transform={`translate(${bounds.x + bounds.width - badgeSize * 0.35}, ${
            bounds.y - badgeSize * 0.65
          })`}
        >
          <rect
            x={-badgeSize / 2}
            y={-badgeSize / 2}
            width={badgeSize}
            height={badgeSize}
            rx={6 / zoom}
            fill="#fff5f2"
            stroke="#c96a4b"
            strokeWidth={1.3}
            vectorEffect="non-scaling-stroke"
          />
          <g
            transform={`translate(${-12 * iconScale}, ${-12 * iconScale}) scale(${iconScale})`}
            fill="none"
            stroke="#c96a4b"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="5" y="11" width="14" height="10" rx="2.5" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </g>
        </g>
      )}
    </g>
  );
}
