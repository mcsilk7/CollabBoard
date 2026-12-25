import type { CanvasObject, ParticipantPresence } from "@/types/canvas";
import { getElementBounds } from "@/services/objectOperations";

interface RemoteCursorsProps {
  participants: ParticipantPresence[];
  elements: CanvasObject[];
  activeLeases: Map<string, { name: string; color: string }>;
  zoom: number;
}

export default function RemoteCursors({
  participants,
  elements,
  activeLeases,
  zoom,
}: RemoteCursorsProps) {
  const invZoom = 1 / Math.max(zoom, 0.25);

  return (
    <g pointerEvents="none" data-overlay="remote-presence">
      {/* Active editing lease highlights */}
      {activeLeases.size > 0 &&
        elements.map((el) => {
          const lease = activeLeases.get(el.id);
          if (!lease) return null;
          const b = getElementBounds(el);
          const cx = b.x + b.width / 2;
          const cy = b.y + b.height / 2;
          const tagH = 18 * invZoom;
          const fontSize = 11 * invZoom;
          const tagW = Math.max(54, lease.name.length * 7 + 16) * invZoom;

          return (
            <g
              key={`lease-${el.id}`}
              transform={el.rotation ? `rotate(${el.rotation} ${cx} ${cy})` : undefined}
            >
              <rect
                x={b.x - 3 * invZoom}
                y={b.y - 3 * invZoom}
                width={b.width + 6 * invZoom}
                height={b.height + 6 * invZoom}
                fill="none"
                stroke={lease.color}
                strokeWidth={2}
                strokeDasharray="4 3"
                vectorEffect="non-scaling-stroke"
              />
              <rect
                x={b.x}
                y={b.y - tagH - 6 * invZoom}
                width={tagW}
                height={tagH}
                rx={5 * invZoom}
                fill={lease.color}
              />
              <text
                x={b.x + 8 * invZoom}
                y={b.y - 6 * invZoom - tagH * 0.28}
                fontSize={fontSize}
                fontWeight={700}
                fill="#ffffff"
              >
                {lease.name}
              </text>
            </g>
          );
        })}

      {/* Remote user cursors */}
      {participants
        .filter((p) => !p.isSelf && p.cursor)
        .map((p) => {
          const cursor = p.cursor!;
          const label = p.name.slice(0, 18);
          const pillW = Math.max(42, label.length * 7.2 + 16);

          return (
            <g
              key={`cursor-${p.clientId}`}
              transform={`translate(${cursor.x}, ${cursor.y}) scale(${invZoom})`}
            >
              <path
                d="M 0 0 L 0 17 L 4.6 13.2 L 8.2 20 L 10.6 18.8 L 7 12 L 13 11.4 Z"
                fill={p.color}
                stroke="#ffffff"
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
              <g transform="translate(12, 16)">
                <rect
                  x={0}
                  y={0}
                  width={pillW}
                  height={20}
                  rx={6}
                  fill={p.color}
                />
                <text
                  x={8}
                  y={13.5}
                  fontSize={11}
                  fontWeight={700}
                  fill="#ffffff"
                >
                  {label}
                </text>
              </g>
            </g>
          );
        })}
    </g>
  );
}
