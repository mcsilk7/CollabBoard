"use client";

import { CanvasObject } from "@/types/canvas";

interface ObjectPropertiesProps {
  selectedElements: CanvasObject[];
  colors: string[];
  onChangeColor: (color: string) => void;
  onChangeRotation: (rotation: number) => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export default function ObjectProperties({
  selectedElements,
  colors,
  onChangeColor,
  onChangeRotation,
  onToggleLock,
  onDuplicate,
  onDelete,
}: ObjectPropertiesProps) {
  if (selectedElements.length === 0) return null;

  const isSingle = selectedElements.length === 1;
  const single = isSingle ? selectedElements[0] : null;
  const allLocked = selectedElements.every((el) => Boolean(el.locked));
  const anyLocked = selectedElements.some((el) => Boolean(el.locked));
  const anyUnlocked = selectedElements.some((el) => !el.locked);
  const currentRotation = single ? Math.round(single.rotation || 0) : null;

  return (
    <aside className="properties-panel" aria-label="Właściwości obiektu">
      <div className="properties-header">
        <strong>
          {isSingle
            ? "Zaznaczony obiekt"
            : `Zaznaczono: ${selectedElements.length}`}
        </strong>
        {anyLocked && (
          <span className="lock-pill">
            {allLocked ? "Zablokowane" : "Częściowo zabl."}
          </span>
        )}
      </div>

      <div className="properties-row">
        <span className="properties-label">Kolor</span>
        <div className="properties-colors">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              disabled={!anyUnlocked}
              className={single?.color === color ? "active" : ""}
              style={{ background: color }}
              onClick={() => onChangeColor(color)}
              title={`Ustaw kolor ${color}`}
              aria-label={`Ustaw kolor ${color}`}
            />
          ))}
        </div>
      </div>

      {isSingle && currentRotation !== null && (
        <div className="properties-row">
          <span className="properties-label">Obrót</span>
          <div className="properties-rotation">
            <input
              type="number"
              aria-label="Kąt obrotu w stopniach"
              disabled={allLocked}
              value={currentRotation}
              onChange={(event) => {
                const parsed = Number(event.target.value);
                if (!Number.isNaN(parsed)) {
                  onChangeRotation(parsed);
                }
              }}
            />
            <span>°</span>
            {currentRotation !== 0 && !allLocked && (
              <button
                type="button"
                className="properties-mini-btn"
                onClick={() => onChangeRotation(0)}
                title="Wyzeruj obrót"
              >
                0°
              </button>
            )}
          </div>
        </div>
      )}

      <div className="properties-actions">
        <button
          type="button"
          className={allLocked ? "active" : ""}
          onClick={onToggleLock}
          title={allLocked ? "Odblokuj zaznaczenie" : "Zablokuj zaznaczenie"}
        >
          {allLocked ? "🔓 Odblokuj" : "🔒 Zablokuj"}
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          title="Duplikuj (Ctrl+D)"
        >
          ⧉ Duplikuj
        </button>
        <button
          type="button"
          className="danger"
          disabled={!anyUnlocked}
          onClick={onDelete}
          title="Usuń (Delete)"
        >
          ✕ Usuń
        </button>
      </div>
    </aside>
  );
}
