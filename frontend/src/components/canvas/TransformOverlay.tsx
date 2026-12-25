import { Bounds, CanvasObject, ResizeHandle } from "@/types/canvas";
import { getElementBounds } from "@/services/objectOperations";
import SelectionBox from "./SelectionBox";
import ResizeHandles from "./ResizeHandles";
import RotationHandle from "./RotationHandle";

interface TransformOverlayProps {
  selectedElements: CanvasObject[];
  selectionBounds: Bounds | null;
  zoom: number;
  activeRotationAngle: number | null;
  onStartResize: (
    event: React.PointerEvent<SVGElement>,
    handle: ResizeHandle
  ) => void;
  onStartRotate: (event: React.PointerEvent<SVGElement>) => void;
}

export default function TransformOverlay({
  selectedElements,
  selectionBounds,
  zoom,
  activeRotationAngle,
  onStartResize,
  onStartRotate,
}: TransformOverlayProps) {
  if (selectedElements.length === 0 || !selectionBounds) return null;

  const isGroup = selectedElements.length > 1;
  const allLocked = selectedElements.every((el) => Boolean(el.locked));

  if (!isGroup) {
    const single = selectedElements[0];
    const bounds = getElementBounds(single);
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    const rotation = single.rotation || 0;

    return (
      <g
        data-overlay="transform"
        transform={rotation ? `rotate(${rotation} ${cx} ${cy})` : undefined}
      >
        <SelectionBox bounds={bounds} zoom={zoom} locked={Boolean(single.locked)} />
        {!single.locked && (
          <>
            <RotationHandle
              bounds={bounds}
              zoom={zoom}
              activeAngle={activeRotationAngle}
              onStartRotate={onStartRotate}
            />
            <ResizeHandles
              bounds={bounds}
              zoom={zoom}
              onStartResize={onStartResize}
            />
          </>
        )}
      </g>
    );
  }

  return (
    <g data-overlay="transform-group">
      {selectedElements.map((el) => {
        const b = getElementBounds(el);
        const cx = b.x + b.width / 2;
        const cy = b.y + b.height / 2;
        const rot = el.rotation || 0;
        return (
          <g
            key={el.id}
            transform={rot ? `rotate(${rot} ${cx} ${cy})` : undefined}
            pointerEvents="none"
          >
            <rect
              x={b.x}
              y={b.y}
              width={b.width}
              height={b.height}
              fill="none"
              stroke={el.locked ? "#c96a4b" : "rgba(98, 89, 199, 0.45)"}
              strokeWidth={1}
              strokeDasharray={el.locked ? "3 3" : undefined}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        );
      })}

      <SelectionBox
        bounds={selectionBounds}
        zoom={zoom}
        locked={allLocked}
        isGroup
      />

      {!allLocked && (
        <>
          <RotationHandle
            bounds={selectionBounds}
            zoom={zoom}
            activeAngle={activeRotationAngle}
            onStartRotate={onStartRotate}
          />
          <ResizeHandles
            bounds={selectionBounds}
            zoom={zoom}
            onStartResize={onStartResize}
          />
        </>
      )}
    </g>
  );
}
