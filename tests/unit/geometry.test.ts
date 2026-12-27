import { describe, expect, it } from 'vitest';
import {
  MIN_REGION_SIZE,
  cursorForHandle,
  getHandlePoints,
  hitTestHandle,
  hitTestRegion,
  moveRect,
  normalizeRect,
  nudgeRect,
  resizeRect,
} from '../../src/core/geometry';
import { type HandleId, type Rect, type RedactionRegion, type Size } from '../../src/core/types';

function makeRegion(id: string, rect: Rect): RedactionRegion {
  return {
    id,
    kind: 'bar',
    blurRadius: 18,
    pixelSize: 14,
    color: '#000000',
    ...rect,
  };
}

describe('normalizeRect', () => {
  const bounds: Size = { width: 100, height: 80 };

  it('produces the same integer rect across all 4 drag quadrants', () => {
    const expected: Rect = { x: 10, y: 20, width: 30, height: 25 };

    expect(normalizeRect({ x: 10, y: 20 }, { x: 40, y: 45 }, bounds)).toEqual(expected); // TL -> BR
    expect(normalizeRect({ x: 40, y: 45 }, { x: 10, y: 20 }, bounds)).toEqual(expected); // BR -> TL
    expect(normalizeRect({ x: 40, y: 20 }, { x: 10, y: 45 }, bounds)).toEqual(expected); // TR -> BL
    expect(normalizeRect({ x: 10, y: 45 }, { x: 40, y: 20 }, bounds)).toEqual(expected); // BL -> TR
  });

  it('clamps to image bounds and outputs integer coordinates for fractional drags', () => {
    expect(normalizeRect({ x: -12.3, y: 5.7 }, { x: 150.9, y: 95.2 }, bounds)).toEqual({
      x: 0,
      y: 5,
      width: 100,
      height: 75,
    });
    expect(normalizeRect({ x: 2.2, y: 3.9 }, { x: 10.1, y: 12.6 }, bounds)).toEqual({
      x: 2,
      y: 3,
      width: 9,
      height: 10,
    });
  });

  it('returns an empty rect for zero bounds or non-finite points', () => {
    const zero: Rect = { x: 0, y: 0, width: 0, height: 0 };
    expect(normalizeRect({ x: 0, y: 0 }, { x: 10, y: 10 }, { width: 0, height: 50 })).toEqual(zero);
    expect(normalizeRect({ x: Number.NaN, y: 0 }, { x: 10, y: 10 }, bounds)).toEqual(zero);
    expect(normalizeRect({ x: 0, y: 0 }, { x: Number.POSITIVE_INFINITY, y: 10 }, bounds)).toEqual(
      zero,
    );
  });
});

describe('moveRect and nudgeRect', () => {
  const bounds: Size = { width: 100, height: 80 };
  const base: Rect = { x: 20, y: 15, width: 30, height: 25 };

  it('preserves dimensions and clamps against all 4 edges without shrinking', () => {
    expect(moveRect(base, -50, 0, bounds)).toEqual({ x: 0, y: 15, width: 30, height: 25 });
    expect(moveRect(base, 200, 0, bounds)).toEqual({ x: 70, y: 15, width: 30, height: 25 });
    expect(moveRect(base, 0, -50, bounds)).toEqual({ x: 20, y: 0, width: 30, height: 25 });
    expect(moveRect(base, 0, 200, bounds)).toEqual({ x: 20, y: 55, width: 30, height: 25 });
  });

  it('nudges identically to moveRect and clamps oversized rects to bounds', () => {
    expect(nudgeRect(base, 5, -3, bounds)).toEqual({ x: 25, y: 12, width: 30, height: 25 });
    expect(nudgeRect(base, -999, 999, bounds)).toEqual({ x: 0, y: 55, width: 30, height: 25 });
    expect(moveRect({ x: 10, y: 10, width: 150, height: 120 }, 5, 5, bounds)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
    expect(moveRect(base, 5, 5, { width: 0, height: 80 })).toEqual({
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    });
  });
});

describe('resizeRect', () => {
  const bounds: Size = { width: 100, height: 100 };
  const base: Rect = { x: 20, y: 20, width: 40, height: 30 };

  it('resizes accurately via all 8 handles', () => {
    expect(resizeRect(base, 'nw', -5, -10, bounds)).toEqual({
      x: 15,
      y: 10,
      width: 45,
      height: 40,
    });
    expect(resizeRect(base, 'n', 99, -10, bounds)).toEqual({ x: 20, y: 10, width: 40, height: 40 });
    expect(resizeRect(base, 'ne', 10, -5, bounds)).toEqual({ x: 20, y: 15, width: 50, height: 35 });
    expect(resizeRect(base, 'e', 15, 99, bounds)).toEqual({ x: 20, y: 20, width: 55, height: 30 });
    expect(resizeRect(base, 'se', 10, 20, bounds)).toEqual({ x: 20, y: 20, width: 50, height: 50 });
    expect(resizeRect(base, 's', 99, 12, bounds)).toEqual({ x: 20, y: 20, width: 40, height: 42 });
    expect(resizeRect(base, 'sw', -10, 15, bounds)).toEqual({
      x: 10,
      y: 20,
      width: 50,
      height: 45,
    });
    expect(resizeRect(base, 'w', -10, 99, bounds)).toEqual({ x: 10, y: 20, width: 50, height: 30 });
  });

  it('enforces minSize without inverting when pulled across the opposite edge', () => {
    const min = MIN_REGION_SIZE;
    // Left edge pulled past right edge (x+w = 60).
    expect(resizeRect(base, 'w', 100, 0, bounds, min)).toEqual({
      x: 60 - min,
      y: 20,
      width: min,
      height: 30,
    });
    // Right edge pulled past left edge (x = 20).
    expect(resizeRect(base, 'e', -100, 0, bounds, min)).toEqual({
      x: 20,
      y: 20,
      width: min,
      height: 30,
    });
    // Top-left corner pulled past bottom-right corner with custom minSize.
    expect(resizeRect(base, 'nw', 200, 200, bounds, 12)).toEqual({
      x: 48,
      y: 38,
      width: 12,
      height: 12,
    });
    // Bottom-right corner pulled past top-left corner with custom minSize.
    expect(resizeRect(base, 'se', -200, -200, bounds, 12)).toEqual({
      x: 20,
      y: 20,
      width: 12,
      height: 12,
    });
  });

  it('clamps strictly to bounds and handles bounds smaller than minSize', () => {
    expect(resizeRect(base, 'nw', -100, -100, bounds)).toEqual({
      x: 0,
      y: 0,
      width: 60,
      height: 50,
    });
    expect(resizeRect(base, 'se', 100, 100, bounds)).toEqual({
      x: 20,
      y: 20,
      width: 80,
      height: 80,
    });
    expect(
      resizeRect({ x: 0, y: 0, width: 2, height: 2 }, 'se', -10, -10, { width: 3, height: 3 }, 10),
    ).toEqual({ x: 0, y: 0, width: 3, height: 3 });
  });
});

describe('hitTestRegion', () => {
  const bottom = makeRegion('bottom', { x: 10, y: 10, width: 40, height: 40 });
  const top = makeRegion('top', { x: 30, y: 20, width: 40, height: 40 });
  const regions = [bottom, top];

  it('returns the topmost (last) region on overlap and null outside', () => {
    expect(hitTestRegion({ x: 35, y: 25 }, regions)?.id).toBe('top');
    expect(hitTestRegion({ x: 15, y: 15 }, regions)?.id).toBe('bottom');
    expect(hitTestRegion({ x: 65, y: 55 }, regions)?.id).toBe('top');
    expect(hitTestRegion({ x: 10, y: 10 }, regions)?.id).toBe('bottom');
    expect(hitTestRegion({ x: 5, y: 5 }, regions)).toBeNull();
    expect(hitTestRegion({ x: Number.NaN, y: 20 }, regions)).toBeNull();
  });
});

describe('getHandlePoints, hitTestHandle, and cursorForHandle', () => {
  it('returns all 8 handles with corners ordered before midpoints', () => {
    const handles = getHandlePoints({ x: 10, y: 20, width: 40, height: 20 });
    expect(handles.map((h) => h.id)).toEqual(['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w']);
    expect(handles).toEqual([
      { id: 'nw', x: 10, y: 20 },
      { id: 'ne', x: 50, y: 20 },
      { id: 'se', x: 50, y: 40 },
      { id: 'sw', x: 10, y: 40 },
      { id: 'n', x: 30, y: 20 },
      { id: 'e', x: 50, y: 30 },
      { id: 's', x: 30, y: 40 },
      { id: 'w', x: 10, y: 30 },
    ]);
  });

  it('maintains constant screen-space hit tolerance across 0.25x, 1x, and 4x zoom', () => {
    const rect: Rect = { x: 100, y: 100, width: 80, height: 60 };
    const hitRadiusCss = 10;

    for (const zoom of [0.25, 1, 4]) {
      const insideOffset = (hitRadiusCss - 0.5) / zoom;
      const outsideOffset = (hitRadiusCss + 0.5) / zoom;

      expect(hitTestHandle({ x: 100 - insideOffset, y: 100 }, rect, zoom, hitRadiusCss)).toBe('nw');
      expect(
        hitTestHandle({ x: 100 - outsideOffset, y: 100 }, rect, zoom, hitRadiusCss),
      ).toBeNull();
    }
  });

  it('prefers corners over midpoints on tiny boxes when equidistant', () => {
    const tiny: Rect = { x: 10, y: 10, width: 0, height: 0 };
    expect(hitTestHandle({ x: 10, y: 10 }, tiny, 1, 10)).toBe('nw');
    expect(hitTestHandle({ x: 10, y: 10 }, tiny, 0, 10)).toBeNull();
    expect(hitTestHandle({ x: 10, y: 10 }, tiny, 1, 0)).toBeNull();
    expect(hitTestHandle({ x: Number.NaN, y: 10 }, tiny, 1, 10)).toBeNull();
  });

  it('maps every handle to its expected CSS resize cursor', () => {
    const expected: Record<HandleId, string> = {
      nw: 'nwse-resize',
      se: 'nwse-resize',
      ne: 'nesw-resize',
      sw: 'nesw-resize',
      n: 'ns-resize',
      s: 'ns-resize',
      e: 'ew-resize',
      w: 'ew-resize',
    };
    for (const [id, cursor] of Object.entries(expected) as Array<[HandleId, string]>) {
      expect(cursorForHandle(id)).toBe(cursor);
    }
  });
});
