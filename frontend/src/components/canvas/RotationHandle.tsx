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
  const radius = 8.5 / zoom;
  const handleY = bounds.y - stemLength - radius;

  const badgeW = 48 / zoom;
  const badgeH = 22 / zoom;
  const badgeY = handleY - 26 / zoom;
  const fontSize = 11 / zoom;
  const iconScale = 10 / 24 / zoom;

  return (
    <g>
      <line
        x1={cx}
        y1={bounds.y}
        x2={cx}
        y2={handleY + radius}
        stroke="#6259c7"
        strokeWidth={1.25}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
      <g
        data-handle="rotate"
        className="rotate-handle"
        style={{ cursor: "grab" }}
        onPointerDown={onStartRotate}
      >
        <circle
          cx={cx}
          cy={handleY}
          r={radius}
          fill="#ffffff"
          stroke="#6259c7"
          strokeWidth={1.8}
          vectorEffect="non-scaling-stroke"
        />
        <g
          transform={`translate(${cx - 12 * iconScale}, ${handleY - 12 * iconScale}) scale(${iconScale})`}
          fill="none"
          stroke="#6259c7"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          pointerEvents="none"
        >
          <path d="M20 12a8 8 0 1 1-2.3-5.6" />
          <polyline points="20 3 20 8 15 8" />
        </g>
      </g>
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
