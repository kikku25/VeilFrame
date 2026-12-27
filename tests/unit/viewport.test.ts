import { describe, expect, it } from 'vitest';
import { DEFAULT_FRAME_SETTINGS, FRAME_PRESETS } from '../../src/core/presets';
import { type FrameSettings, type Point, type Rect } from '../../src/core/types';
import {
  MAX_EXPORT_DIMENSION,
  MAX_EXPORT_PIXELS,
  clientToImagePoint,
  computeFrameDimensions,
  computeViewportTransform,
  imagePointToCanvasPoint,
  imageRectToCanvasRect,
} from '../../src/core/viewport';

function makeFrame(overrides: Partial<FrameSettings> = {}): FrameSettings {
  return {
    ...DEFAULT_FRAME_SETTINGS,
    ...overrides,
  };
}

describe('computeFrameDimensions', () => {
  it('computes 1x and 2x scaled dimensions and image offsets accurately', () => {
    const frame = makeFrame({ paddingX: 32, paddingY: 20, cornerRadius: 14 });

    const dims1x = computeFrameDimensions(400, 200, frame, 1);
    expect(dims1x).toEqual({
      width: 464,
      height: 240,
      paddingX: 32,
      paddingY: 20,
      imageOffsetX: 32,
      imageOffsetY: 20,
      cornerRadius: 14,
      exceedsLimit: false,
    });

    const dims2x = computeFrameDimensions(400, 200, frame, 2);
    expect(dims2x).toEqual({
      width: 928,
      height: 480,
      paddingX: 64,
      paddingY: 40,
      imageOffsetX: 64,
      imageOffsetY: 40,
      cornerRadius: 28,
      exceedsLimit: false,
    });
  });

  it('clamps cornerRadius to half the smaller scaled image dimension', () => {
    const frame = makeFrame({ paddingX: 16, paddingY: 16, cornerRadius: 64 });
    const dims1x = computeFrameDimensions(120, 60, frame, 1);
    expect(dims1x.cornerRadius).toBe(30);

    const dims2x = computeFrameDimensions(120, 60, frame, 2);
    expect(dims2x.cornerRadius).toBe(60);

    // Odd minimum dimension yields half-pixel cap in current implementation.
    const dimsOdd = computeFrameDimensions(101, 51, frame, 1);
    expect(dimsOdd.cornerRadius).toBe(25.5);
  });

  it('flags exceedsLimit when width, height, or total pixels exceed safe export bounds', () => {
    const raw = makeFrame({ paddingX: 0, paddingY: 0, cornerRadius: 0 });

    expect(computeFrameDimensions(MAX_EXPORT_DIMENSION, 100, raw, 1).exceedsLimit).toBe(false);
    expect(computeFrameDimensions(MAX_EXPORT_DIMENSION + 1, 100, raw, 1).exceedsLimit).toBe(true);
    expect(computeFrameDimensions(100, MAX_EXPORT_DIMENSION + 1, raw, 1).exceedsLimit).toBe(true);

    // 8192 * 8192 === 67,108,864 (exactly at limit).
    expect(8192 * 8192).toBe(MAX_EXPORT_PIXELS);
    expect(computeFrameDimensions(8192, 8192, raw, 1).exceedsLimit).toBe(false);
    expect(computeFrameDimensions(8193, 8192, raw, 1).exceedsLimit).toBe(true);

    // 2x export can trip the limit even when 1x stays under it.
    expect(computeFrameDimensions(5000, 5000, raw, 1).exceedsLimit).toBe(false);
    expect(computeFrameDimensions(5000, 5000, raw, 2).exceedsLimit).toBe(true);
  });

  it('works cleanly with all built-in frame presets', () => {
    for (const preset of FRAME_PRESETS) {
      const dims = computeFrameDimensions(640, 480, makeFrame(preset.settings), 1);
      expect(dims.width).toBeGreaterThanOrEqual(640);
      expect(dims.height).toBeGreaterThanOrEqual(480);
      expect(dims.exceedsLimit).toBe(false);
    }
  });
});

describe('computeViewportTransform', () => {
  const frame = makeFrame({ paddingX: 32, paddingY: 32, cornerRadius: 12 });

  it('caps fit zoom at 1x for screenshots smaller than the stage', () => {
    const t = computeViewportTransform(1000, 800, 400, 300, frame, 'fit', { x: 0, y: 0 }, 28);
    expect(t.scale).toBe(1);
    expect(t.outputWidth).toBe(464);
    expect(t.outputHeight).toBe(364);
    expect(t.offsetX).toBe((1000 - 464) / 2);
    expect(t.offsetY).toBe((800 - 364) / 2);
  });

  it('downscales large screenshots proportionally to fit within margins', () => {
    const t = computeViewportTransform(1056, 656, 2000, 1000, frame, 'fit', { x: 0, y: 0 }, 28);
    // Available: 1000 x 600, Output: 2064 x 1064.
    const expectedScale = Math.min(1000 / 2064, 600 / 1064);
    expect(t.scale).toBeCloseTo(expectedScale, 10);
    expect(t.outputWidth * t.scale).toBeLessThanOrEqual(1000 + 1e-9);
    expect(t.outputHeight * t.scale).toBeLessThanOrEqual(600 + 1e-9);
  });

  it('honors manual zoom (clamped) and pan offsets', () => {
    const t = computeViewportTransform(800, 600, 400, 300, frame, 2.5, { x: 40, y: -25 });
    expect(t.scale).toBe(2.5);
    expect(t.offsetX).toBe((800 - t.outputWidth * 2.5) / 2 + 40);
    expect(t.offsetY).toBe((600 - t.outputHeight * 2.5) / 2 - 25);

    expect(computeViewportTransform(800, 600, 400, 300, frame, 0.001, { x: 0, y: 0 }).scale).toBe(
      0.05,
    );
    expect(computeViewportTransform(800, 600, 400, 300, frame, 99, { x: 0, y: 0 }).scale).toBe(16);
  });
});

describe('coordinate round-trip and rect projection', () => {
  it('round-trips clientToImagePoint(imagePointToCanvasPoint(p)) within 1e-6 across transforms', () => {
    const cases: Array<{
      paddingX: number;
      paddingY: number;
      zoom: number | 'fit';
      pan: Point;
      origin: { left: number; top: number };
      point: Point;
    }> = [
      {
        paddingX: 0,
        paddingY: 0,
        zoom: 1,
        pan: { x: 0, y: 0 },
        origin: { left: 0, top: 0 },
        point: { x: 123.5, y: 456.25 },
      },
      {
        paddingX: 32,
        paddingY: 48,
        zoom: 0.37,
        pan: { x: -120, y: 84 },
        origin: { left: 210.5, top: 72.25 },
        point: { x: 17.75, y: 319.125 },
      },
      {
        paddingX: 64,
        paddingY: 24,
        zoom: 3.5,
        pan: { x: 55.5, y: -33.25 },
        origin: { left: 16, top: 96 },
        point: { x: 980, y: 540 },
      },
      {
        paddingX: 20,
        paddingY: 20,
        zoom: 'fit',
        pan: { x: 12, y: -8 },
        origin: { left: 300, top: 44 },
        point: { x: 500, y: 250 },
      },
    ];

    for (const c of cases) {
      const frame = makeFrame({ paddingX: c.paddingX, paddingY: c.paddingY });
      const transform = computeViewportTransform(900, 600, 1280, 720, frame, c.zoom, c.pan);
      const canvasPt = imagePointToCanvasPoint(c.point, transform);
      const recovered = clientToImagePoint(
        canvasPt.x + c.origin.left,
        canvasPt.y + c.origin.top,
        c.origin,
        transform,
      );

      expect(Math.abs(recovered.x - c.point.x)).toBeLessThan(1e-6);
      expect(Math.abs(recovered.y - c.point.y)).toBeLessThan(1e-6);
    }
  });

  it('projects imageRectToCanvasRect matching its transformed endpoints', () => {
    const frame = makeFrame({ paddingX: 24, paddingY: 36 });
    const transform = computeViewportTransform(1000, 700, 800, 600, frame, 0.75, { x: 18, y: -12 });
    const rect: Rect = { x: 50, y: 80, width: 200, height: 120 };

    const projected = imageRectToCanvasRect(rect, transform);
    const topLeft = imagePointToCanvasPoint({ x: rect.x, y: rect.y }, transform);
    const bottomRight = imagePointToCanvasPoint(
      { x: rect.x + rect.width, y: rect.y + rect.height },
      transform,
    );

    expect(projected.x).toBeCloseTo(topLeft.x, 10);
    expect(projected.y).toBeCloseTo(topLeft.y, 10);
    expect(projected.x + projected.width).toBeCloseTo(bottomRight.x, 10);
    expect(projected.y + projected.height).toBeCloseTo(bottomRight.y, 10);
  });
});
