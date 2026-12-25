import type { Bounds, CanvasObject, Point, ResizeHandle } from "@/types/canvas";

export const MIN_OBJECT_SIZE = 16;

export function cloneObject(obj: CanvasObject): CanvasObject {
  return {
    ...obj,
    points: obj.points ? obj.points.map((p) => ({ x: p.x, y: p.y })) : undefined,
    style: obj.style ? { ...obj.style } : undefined,
    data: obj.data ? { ...obj.data } : undefined,
  };
}

export function cloneObjects(objects: CanvasObject[]): CanvasObject[] {
  return objects.map(cloneObject);
}

/**
 * Unrotated local bounding box of an element in canvas coordinates.
 */
export function getElementBounds(element: CanvasObject): Bounds {
  if (element.type === "pen" && element.points && element.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of element.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(maxX - minX, 4),
      height: Math.max(maxY - minY, 4),
    };
  }

  if (element.type === "text") {
    const estimatedWidth = Math.max(
      Math.abs(element.width) || 0,
      Math.max(120, (element.text?.length || 1) * 14)
    );
    const estimatedHeight = Math.max(Math.abs(element.height) || 0, 40);
    return {
      x: element.x,
      y: element.y,
      width: estimatedWidth,
      height: estimatedHeight,
    };
  }

  const x = element.width < 0 ? element.x + element.width : element.x;
  const y = element.height < 0 ? element.y + element.height : element.y;
  const width = Math.abs(element.width);
  const height = Math.abs(element.height);

  return { x, y, width, height };
}

export function getElementCenter(element: CanvasObject): Point {
  const b = getElementBounds(element);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

export function rotatePoint(point: Point, center: Point, angleDeg: number): Point {
  if (!angleDeg) return point;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

/**
 * Axis-aligned bounding box in canvas space, accounting for rotation.
 */
export function getElementAABB(element: CanvasObject): Bounds {
  const b = getElementBounds(element);
  const rotation = element.rotation || 0;
  if (!rotation) return b;

  const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  const corners: Point[] = [
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
    { x: b.x, y: b.y + b.height },
  ].map((c) => rotatePoint(c, center, rotation));

  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) - minX,
    height: Math.max(...ys) - minY,
  };
}

/**
 * Combined AABB of multiple elements.
 */
export function getGroupBounds(elements: CanvasObject[]): Bounds | null {
  if (elements.length === 0) return null;
  if (elements.length === 1) return getElementBounds(elements[0]);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of elements) {
    const aabb = getElementAABB(el);
    if (aabb.x < minX) minX = aabb.x;
    if (aabb.y < minY) minY = aabb.y;
    if (aabb.x + aabb.width > maxX) maxX = aabb.x + aabb.width;
    if (aabb.y + aabb.height > maxY) maxY = aabb.y + aabb.height;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(maxX - minX, 4),
    height: Math.max(maxY - minY, 4),
  };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function normalizeAngle(deg: number): number {
  let normalized = deg % 360;
  if (normalized < 0) normalized += 360;
  return Math.round(normalized * 10) / 10;
}

export function snapAngle(deg: number, step = 15): number {
  return normalizeAngle(Math.round(deg / step) * step);
}

export function translateObject(element: CanvasObject, dx: number, dy: number): CanvasObject {
  if (element.locked) return element;
  return {
    ...element,
    x: element.x + dx,
    y: element.y + dy,
    points: element.points
      ? element.points.map((p) => ({ x: p.x + dx, y: p.y + dy }))
      : undefined,
  };
}

/**
 * Resize a single object given pointer delta in canvas coordinates,
 * properly respecting its rotation and type (pen, line/arrow, shapes, text).
 */
export function resizeSingleObject(
  original: CanvasObject,
  handle: ResizeHandle,
  dxCanvas: number,
  dyCanvas: number,
  preserveAspect: boolean
): CanvasObject {
  if (original.locked) return original;

  const origBounds = getElementBounds(original);
  const rotation = original.rotation || 0;
  const rad = (-rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  // Convert canvas delta into element's local unrotated space
  const localDx = dxCanvas * cos - dyCanvas * sin;
  const localDy = dxCanvas * sin + dyCanvas * cos;

  let newLocalX = origBounds.x;
  let newLocalY = origBounds.y;
  let newWidth = origBounds.width;
  let newHeight = origBounds.height;

  const hasW = handle.includes("w");
  const hasE = handle.includes("e");
  const hasN = handle.includes("n");
  const hasS = handle.includes("s");

  if (hasE) {
    newWidth = Math.max(MIN_OBJECT_SIZE, origBounds.width + localDx);
  }
  if (hasW) {
    newWidth = Math.max(MIN_OBJECT_SIZE, origBounds.width - localDx);
    newLocalX = origBounds.x + (origBounds.width - newWidth);
  }
  if (hasS) {
    newHeight = Math.max(MIN_OBJECT_SIZE, origBounds.height + localDy);
  }
  if (hasN) {
    newHeight = Math.max(MIN_OBJECT_SIZE, origBounds.height - localDy);
    newLocalY = origBounds.y + (origBounds.height - newHeight);
  }

  if (preserveAspect && origBounds.width > 0 && origBounds.height > 0) {
    const aspect = origBounds.width / origBounds.height;
    const isCorner = (hasW || hasE) && (hasN || hasS);
    if (isCorner) {
      const scaleW = newWidth / origBounds.width;
      const scaleH = newHeight / origBounds.height;
      if (Math.abs(scaleW - 1) >= Math.abs(scaleH - 1)) {
        newHeight = Math.max(MIN_OBJECT_SIZE, newWidth / aspect);
        if (hasN) newLocalY = origBounds.y + (origBounds.height - newHeight);
      } else {
        newWidth = Math.max(MIN_OBJECT_SIZE, newHeight * aspect);
        if (hasW) newLocalX = origBounds.x + (origBounds.width - newWidth);
      }
    } else if (hasW || hasE) {
      const centerY = origBounds.y + origBounds.height / 2;
      newHeight = Math.max(MIN_OBJECT_SIZE, newWidth / aspect);
      newLocalY = centerY - newHeight / 2;
    } else if (hasN || hasS) {
      const centerX = origBounds.x + origBounds.width / 2;
      newWidth = Math.max(MIN_OBJECT_SIZE, newHeight * aspect);
      newLocalX = centerX - newWidth / 2;
    }
  }

  // Compensate center shift when rotated so the opposite edge/corner stays anchored in world space
  let finalX = newLocalX;
  let finalY = newLocalY;
  if (rotation) {
    const oldCenter = {
      x: origBounds.x + origBounds.width / 2,
      y: origBounds.y + origBounds.height / 2,
    };
    const newCenterLocal = {
      x: newLocalX + newWidth / 2,
      y: newLocalY + newHeight / 2,
    };
    const deltaCenterLocal = {
      x: newCenterLocal.x - oldCenter.x,
      y: newCenterLocal.y - oldCenter.y,
    };
    const fwdRad = (rotation * Math.PI) / 180;
    const worldCenterX =
      oldCenter.x +
      deltaCenterLocal.x * Math.cos(fwdRad) -
      deltaCenterLocal.y * Math.sin(fwdRad);
    const worldCenterY =
      oldCenter.y +
      deltaCenterLocal.x * Math.sin(fwdRad) +
      deltaCenterLocal.y * Math.cos(fwdRad);
    finalX = worldCenterX - newWidth / 2;
    finalY = worldCenterY - newHeight / 2;
  }

  return applyBoundsToObject(original, origBounds, {
    x: finalX,
    y: finalY,
    width: newWidth,
    height: newHeight,
  });
}

/**
 * Map an object from oldBounds to newBounds (handles pen points, signed line/arrow, shapes, text).
 */
export function applyBoundsToObject(
  original: CanvasObject,
  oldBounds: Bounds,
  newBounds: Bounds
): CanvasObject {
  const scaleX = oldBounds.width > 0 ? newBounds.width / oldBounds.width : 1;
  const scaleY = oldBounds.height > 0 ? newBounds.height / oldBounds.height : 1;

  if (original.type === "pen" && original.points) {
    const scaledPoints = original.points.map((p) => ({
      x: newBounds.x + (p.x - oldBounds.x) * scaleX,
      y: newBounds.y + (p.y - oldBounds.y) * scaleY,
    }));
    return {
      ...original,
      x: newBounds.x,
      y: newBounds.y,
      width: newBounds.width,
      height: newBounds.height,
      points: scaledPoints,
    };
  }

  if (original.type === "line" || original.type === "arrow") {
    const xSign = original.width < 0 ? -1 : 1;
    const ySign = original.height < 0 ? -1 : 1;
    return {
      ...original,
      x: xSign < 0 ? newBounds.x + newBounds.width : newBounds.x,
      y: ySign < 0 ? newBounds.y + newBounds.height : newBounds.y,
      width: newBounds.width * xSign,
      height: newBounds.height * ySign,
    };
  }

  return {
    ...original,
    x: newBounds.x,
    y: newBounds.y,
    width: newBounds.width,
    height: newBounds.height,
  };
}

/**
 * Resize multiple objects proportionally within a shared group bounding box.
 */
export function resizeGroupObjects(
  originals: CanvasObject[],
  groupBounds: Bounds,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  preserveAspect: boolean
): Map<string, CanvasObject> {
  const hasW = handle.includes("w");
  const hasE = handle.includes("e");
  const hasN = handle.includes("n");
  const hasS = handle.includes("s");

  let newX = groupBounds.x;
  let newY = groupBounds.y;
  let newW = groupBounds.width;
  let newH = groupBounds.height;

  if (hasE) newW = Math.max(MIN_OBJECT_SIZE, groupBounds.width + dx);
  if (hasW) {
    newW = Math.max(MIN_OBJECT_SIZE, groupBounds.width - dx);
    newX = groupBounds.x + (groupBounds.width - newW);
  }
  if (hasS) newH = Math.max(MIN_OBJECT_SIZE, groupBounds.height + dy);
  if (hasN) {
    newH = Math.max(MIN_OBJECT_SIZE, groupBounds.height - dy);
    newY = groupBounds.y + (groupBounds.height - newH);
  }

  if (preserveAspect && groupBounds.width > 0 && groupBounds.height > 0) {
    const aspect = groupBounds.width / groupBounds.height;
    const isCorner = (hasW || hasE) && (hasN || hasS);
    if (isCorner) {
      if (Math.abs(newW / groupBounds.width - 1) >= Math.abs(newH / groupBounds.height - 1)) {
        newH = Math.max(MIN_OBJECT_SIZE, newW / aspect);
        if (hasN) newY = groupBounds.y + (groupBounds.height - newH);
      } else {
        newW = Math.max(MIN_OBJECT_SIZE, newH * aspect);
        if (hasW) newX = groupBounds.x + (groupBounds.width - newW);
      }
    } else if (hasW || hasE) {
      const cy = groupBounds.y + groupBounds.height / 2;
      newH = Math.max(MIN_OBJECT_SIZE, newW / aspect);
      newY = cy - newH / 2;
    } else if (hasN || hasS) {
      const cx = groupBounds.x + groupBounds.width / 2;
      newW = Math.max(MIN_OBJECT_SIZE, newH * aspect);
      newX = cx - newW / 2;
    }
  }

  const scaleX = groupBounds.width > 0 ? newW / groupBounds.width : 1;
  const scaleY = groupBounds.height > 0 ? newH / groupBounds.height : 1;

  const updated = new Map<string, CanvasObject>();
  for (const orig of originals) {
    if (orig.locked) {
      updated.set(orig.id, orig);
      continue;
    }
    const b = getElementBounds(orig);
    const nextBounds: Bounds = {
      x: newX + (b.x - groupBounds.x) * scaleX,
      y: newY + (b.y - groupBounds.y) * scaleY,
      width: Math.max(4, b.width * scaleX),
      height: Math.max(4, b.height * scaleY),
    };
    updated.set(orig.id, applyBoundsToObject(orig, b, nextBounds));
  }
  return updated;
}

/**
 * Rotate multiple objects around a shared center point by deltaAngleDeg.
 */
export function rotateGroupObjects(
  originals: CanvasObject[],
  groupCenter: Point,
  deltaAngleDeg: number
): Map<string, CanvasObject> {
  const updated = new Map<string, CanvasObject>();
  for (const orig of originals) {
    if (orig.locked) {
      updated.set(orig.id, orig);
      continue;
    }
    const origCenter = getElementCenter(orig);
    const rotatedCenter = rotatePoint(origCenter, groupCenter, deltaAngleDeg);
    const dx = rotatedCenter.x - origCenter.x;
    const dy = rotatedCenter.y - origCenter.y;
    const moved = translateObject(orig, dx, dy);
    updated.set(orig.id, {
      ...moved,
      rotation: normalizeAngle((orig.rotation || 0) + deltaAngleDeg),
    });
  }
  return updated;
}

/**
 * Clone objects with fresh IDs and a canvas offset (used for paste and duplicate).
 */
export function cloneWithNewIds(
  source: CanvasObject[],
  offsetX = 24,
  offsetY = 24
): CanvasObject[] {
  return source.map((item) => {
    const copy = cloneObject(item);
    return {
      ...copy,
      id: crypto.randomUUID(),
      locked: false,
      x: copy.x + offsetX,
      y: copy.y + offsetY,
      points: copy.points
        ? copy.points.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY }))
        : undefined,
    };
  });
}
