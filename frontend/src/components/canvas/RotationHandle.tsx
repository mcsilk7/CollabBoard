import { Bounds } from "@/types/canvas";

interface RotationHandleProps {
  bounds: Bounds;
  zoom: number;
  activeAngle: number | null;
  onStartRotate: (event: React.PointerEvent<SVGElement>) => void;
}

export default function RotationHandle({
  bounds,
  zoom,
  activeAngle,
  onStartRotate,
}: RotationHandleProps) {
  const cx = bounds.x + bounds.width / 2;
  const stemLength = 26 / zoom;
  const handleY = bounds.y - stemLength - 6 / zoom;
  const radius = 6.5 / zoom;

  const badgeW = 48 / zoom;
  const badgeH = 22 / zoom;
  const badgeY = handleY - 26 / zoom;
  const fontSize = 11 / zoom;

  return (
    <g>
      <line
        x1={cx}
        y1={bounds.y}
        x2={cx}
        y2={handleY + radius}
        stroke="#6259c7"
        strokeWidth={1.2}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      <circle
        data-handle="rotate"
        cx={cx}
        cy={handleY}
        r={radius}
        fill="#ffffff"
        stroke="#6259c7"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        style={{ cursor: "grab" }}
        onPointerDown={onStartRotate}
      />
      {activeAngle !== null && (
        <g pointerEvents="none">
          <rect
            x={cx - badgeW / 2}
            y={badgeY - badgeH / 2}
            width={badgeW}
            height={badgeH}
            rx={6 / zoom}
            fill="#172033"
          />
          <text
            x={cx}
            y={badgeY + fontSize * 0.36}
            textAnchor="middle"
            fontSize={fontSize}
            fontWeight={700}
            fill="#ffffff"
          >
            {Math.round(activeAngle)}°
          </text>
        </g>
      )}
    </g>
  );
}
