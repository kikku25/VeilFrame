import { type HandleId, type Point, type Rect, type RedactionRegion, type Size } from './types';

export const MIN_REGION_SIZE = 4;

export interface HandlePoint {
  readonly id: HandleId;
  readonly x: number;
  readonly y: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value <= min) {
    return min;
  }
  if (value >= max) {
    return max;
  }
  return value;
}

function safeBounds(bounds: Size): Size {
  const width = Number.isFinite(bounds.width) ? Math.max(0, Math.floor(bounds.width)) : 0;
  const height = Number.isFinite(bounds.height) ? Math.max(0, Math.floor(bounds.height)) : 0;
  return { width, height };
}

/**
 * Converts arbitrary drag start/end points into an integer rectangle strictly inside bounds.
 */
export function normalizeRect(start: Point, end: Point, bounds: Size): Rect {
  const { width: bw, height: bh } = safeBounds(bounds);
  if (
    bw === 0 ||
    bh === 0 ||
    !Number.isFinite(start.x) ||
    !Number.isFinite(start.y) ||
    !Number.isFinite(end.x) ||
    !Number.isFinite(end.y)
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const x0 = clamp(Math.floor(Math.min(start.x, end.x)), 0, bw);
  const y0 = clamp(Math.floor(Math.min(start.y, end.y)), 0, bh);
  const x1 = clamp(Math.ceil(Math.max(start.x, end.x)), x0, bw);
  const y1 = clamp(Math.ceil(Math.max(start.y, end.y)), y0, bh);

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Translates a rectangle by (dx, dy) while preserving its size and clamping strictly inside bounds.
 */
export function moveRect(rect: Rect, dx: number, dy: number, bounds: Size): Rect {
  const { width: bw, height: bh } = safeBounds(bounds);
  if (bw === 0 || bh === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const rawW = Number.isFinite(rect.width) ? Math.max(0, Math.round(rect.width)) : 0;
  const rawH = Number.isFinite(rect.height) ? Math.max(0, Math.round(rect.height)) : 0;
  const width = Math.min(rawW, bw);
  const height = Math.min(rawH, bh);

  const safeX = Number.isFinite(rect.x) ? rect.x : 0;
  const safeY = Number.isFinite(rect.y) ? rect.y : 0;
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;

  const x = clamp(Math.round(safeX + safeDx), 0, bw - width);
  const y = clamp(Math.round(safeY + safeDy), 0, bh - height);

  return { x, y, width, height };
}

/**
 * Nudges a rectangle by (dx, dy) pixels, clamping strictly inside bounds.
 */
export function nudgeRect(rect: Rect, dx: number, dy: number, bounds: Size): Rect {
  return moveRect(rect, dx, dy, bounds);
}

/**
 * Resizes a rectangle via one of its 8 handles without flipping/inverting and while
 * enforcing minSize and strict bounds containment.
 */
export function resizeRect(
  rect: Rect,
  handle: HandleId,
  dx: number,
  dy: number,
  bounds: Size,
  minSize: number = MIN_REGION_SIZE,
): Rect {
  const { width: bw, height: bh } = safeBounds(bounds);
  if (bw === 0 || bh === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const safeMin = Number.isFinite(minSize) ? Math.max(1, Math.round(minSize)) : MIN_REGION_SIZE;
  const minW = Math.min(bw, safeMin);
  const minH = Math.min(bh, safeMin);

  const safeX = Number.isFinite(rect.x) ? rect.x : 0;
  const safeY = Number.isFinite(rect.y) ? rect.y : 0;
  const safeW = Number.isFinite(rect.width) ? Math.max(0, rect.width) : 0;
  const safeH = Number.isFinite(rect.height) ? Math.max(0, rect.height) : 0;
  const safeDx = Number.isFinite(dx) ? dx : 0;
  const safeDy = Number.isFinite(dy) ? dy : 0;

  let left = clamp(Math.round(safeX), 0, bw);
  let top = clamp(Math.round(safeY), 0, bh);
  let right = clamp(Math.round(safeX + safeW), left, bw);
  let bottom = clamp(Math.round(safeY + safeH), top, bh);

  if (handle === 'nw' || handle === 'w' || handle === 'sw') {
    left = clamp(Math.round(safeX + safeDx), 0, Math.max(0, right - minW));
  }
  if (handle === 'ne' || handle === 'e' || handle === 'se') {
    right = clamp(Math.round(safeX + safeW + safeDx), Math.min(bw, left + minW), bw);
  }
  if (handle === 'nw' || handle === 'n' || handle === 'ne') {
    top = clamp(Math.round(safeY + safeDy), 0, Math.max(0, bottom - minH));
  }
  if (handle === 'sw' || handle === 's' || handle === 'se') {
    bottom = clamp(Math.round(safeY + safeH + safeDy), Math.min(bh, top + minH), bh);
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Returns the topmost (last-drawn) region containing point, or null if none matches.
 */
export function hitTestRegion(
  point: Point,
  regions: readonly RedactionRegion[],
): RedactionRegion | null {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return null;
  }

  for (let i = regions.length - 1; i >= 0; i--) {
    const region = regions[i];
    if (region === undefined) {
      continue;
    }
    if (
      point.x >= region.x &&
      point.x <= region.x + region.width &&
      point.y >= region.y &&
      point.y <= region.y + region.height
    ) {
      return region;
    }
  }

  return null;
}

/**
 * Returns all 8 resize handle positions in image-space coordinates.
 * Corner handles appear first so distance ties favor corners over edge midpoints.
 */
export function getHandlePoints(rect: Rect): ReadonlyArray<HandlePoint> {
  const x0 = rect.x;
  const y0 = rect.y;
  const xMid = rect.x + rect.width / 2;
  const yMid = rect.y + rect.height / 2;
  const x1 = rect.x + rect.width;
  const y1 = rect.y + rect.height;

  return [
    { id: 'nw', x: x0, y: y0 },
    { id: 'ne', x: x1, y: y0 },
    { id: 'se', x: x1, y: y1 },
    { id: 'sw', x: x0, y: y1 },
    { id: 'n', x: xMid, y: y0 },
    { id: 'e', x: x1, y: yMid },
    { id: 's', x: xMid, y: y1 },
    { id: 'w', x: x0, y: yMid },
  ];
}

/**
 * Hit-tests the 8 resize handles around rect using a constant CSS-pixel hit radius.
 */
export function hitTestHandle(
  point: Point,
  rect: Rect,
  imageScale: number,
  hitRadiusCss: number = 10,
): HandleId | null {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    !Number.isFinite(imageScale) ||
    imageScale <= 0 ||
    !Number.isFinite(hitRadiusCss) ||
    hitRadiusCss <= 0
  ) {
    return null;
  }

  const hitRadiusImg = hitRadiusCss / imageScale;
  const maxDistSq = hitRadiusImg * hitRadiusImg;
  const handles = getHandlePoints(rect);

  let bestId: HandleId | null = null;
  let bestDistSq = maxDistSq;

  for (const handle of handles) {
    const dx = point.x - handle.x;
    const dy = point.y - handle.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= maxDistSq && (bestId === null || distSq < bestDistSq)) {
      bestId = handle.id;
      bestDistSq = distSq;
    }
  }

  return bestId;
}

/**
 * Maps a resize handle identifier to its CSS cursor value.
 */
export function cursorForHandle(handle: HandleId): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
  }
}
