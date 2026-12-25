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
  const badgeSize = 20 / zoom;
  const fontSize = 11 / zoom;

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
          transform={`translate(${bounds.x + bounds.width - badgeSize * 0.4}, ${
            bounds.y - badgeSize * 0.6
          })`}
        >
          <rect
            x={-badgeSize / 2}
            y={-badgeSize / 2}
            width={badgeSize}
            height={badgeSize}
            rx={5 / zoom}
            fill="#fff5f2"
            stroke="#c96a4b"
            strokeWidth={1.2}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={0}
            y={fontSize * 0.36}
            textAnchor="middle"
            fontSize={fontSize}
            fill="#c96a4b"
          >
            🔒
          </text>
        </g>
      )}
    </g>
  );
}
