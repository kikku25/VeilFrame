import { getHandlePoints } from './geometry';
import { applyRegionsToImageData, parseHexColorOpaque } from './redact';
import {
  type ExportScale,
  type FrameSettings,
  type Rect,
  type RedactionRegion,
  type ViewportTransform,
} from './types';
import {
  MAX_EXPORT_DIMENSION,
  MAX_EXPORT_PIXELS,
  computeFrameDimensions,
  imagePointToCanvasPoint,
  imageRectToCanvasRect,
} from './viewport';

export interface OverlayRenderOptions {
  readonly regions: readonly RedactionRegion[];
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
  readonly draftRect: Rect | null;
  readonly showOverlays: boolean;
}

export interface StageRenderOptions extends OverlayRenderOptions {
  readonly transparentBg: boolean;
}

const SELECTION_COLOR = '#2563eb';
const HANDLE_CSS_SIZE = 9;
const CHECKER_CELL_CSS = 8;

function appendRoundedRectSubpath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const r = Math.max(0, Math.min(radius, safeW / 2, safeH / 2));

  if (r === 0) {
    ctx.rect(x, y, safeW, safeH);
    return;
  }

  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, safeW, safeH, r);
    return;
  }

  ctx.moveTo(x + r, y);
  ctx.arcTo(x + safeW, y, x + safeW, y + safeH, r);
  ctx.arcTo(x + safeW, y + safeH, x, y + safeH, r);
  ctx.arcTo(x, y + safeH, x, y, r);
  ctx.arcTo(x, y, x + safeW, y, r);
  ctx.closePath();
}

function isDarkBackground(hex: string): boolean {
  const [r, g, b] = parseHexColorOpaque(hex);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.45;
}

function snapStrokeRect(rect: Rect): { x: number; y: number; w: number; h: number } {
  const x0 = Math.round(rect.x);
  const y0 = Math.round(rect.y);
  const x1 = Math.round(rect.x + rect.width);
  const y1 = Math.round(rect.y + rect.height);
  return {
    x: x0 + 0.5,
    y: y0 + 0.5,
    w: Math.max(0, x1 - x0),
    h: Math.max(0, y1 - y0),
  };
}

function drawCheckerboard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (width <= 0 || height <= 0) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, width, height);

  ctx.fillStyle = '#e4e4e7';
  const rows = Math.ceil(height / CHECKER_CELL_CSS);
  const cols = Math.ceil(width / CHECKER_CELL_CSS);
  for (let row = 0; row < rows; row++) {
    const startCol = row % 2;
    const cellY = y + row * CHECKER_CELL_CSS;
    for (let col = startCol; col < cols; col += 2) {
      ctx.fillRect(x + col * CHECKER_CELL_CSS, cellY, CHECKER_CELL_CSS, CHECKER_CELL_CSS);
    }
  }

  ctx.restore();
}

/**
 * Begins a fresh path describing a rounded rectangle, using native roundRect when available
 * and an arcTo fallback otherwise.
 */
export function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.beginPath();
  appendRoundedRectSubpath(ctx, x, y, w, h, radius);
}

/**
 * Builds a fresh canvas containing sourceCanvas with all redaction regions permanently applied
 * to its pixel data. Never mutates sourceCanvas.
 */
export function buildRedactedCanvas(
  sourceCanvas: HTMLCanvasElement,
  regions: readonly RedactionRegion[],
): HTMLCanvasElement {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;

  const outCtx = outCanvas.getContext('2d');
  if (outCtx === null) {
    throw new Error('Could not acquire 2D canvas context for redaction.');
  }

  if (width === 0 || height === 0) {
    return outCanvas;
  }

  if (regions.length === 0) {
    outCtx.drawImage(sourceCanvas, 0, 0);
    return outCanvas;
  }

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (srcCtx === null) {
    throw new Error('Could not acquire source 2D canvas context for redaction.');
  }

  const sourceImageData = srcCtx.getImageData(0, 0, width, height);
  const redactedImageData = applyRegionsToImageData(sourceImageData, regions);
  outCtx.putImageData(redactedImageData, 0, 0);
  return outCanvas;
}

/**
 * Renders the framed export canvas at 1x or 2x scale without editor overlays.
 * Throws if computed dimensions exceed safe browser canvas ceilings.
 */
export function renderFramedCanvas(
  redactedCanvas: HTMLCanvasElement,
  frame: FrameSettings,
  exportScale: ExportScale,
): HTMLCanvasElement {
  const dims = computeFrameDimensions(
    redactedCanvas.width,
    redactedCanvas.height,
    frame,
    exportScale,
  );

  if (dims.exceedsLimit) {
    throw new Error(
      `Export size ${dims.width}x${dims.height}px exceeds browser safety limits ` +
        `(${MAX_EXPORT_DIMENSION}px max edge, ${MAX_EXPORT_PIXELS.toLocaleString()} max pixels).`,
    );
  }

  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;

  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('Could not acquire 2D canvas context for framing.');
  }

  if (!frame.transparentBg) {
    ctx.fillStyle = frame.background || '#f4f4f5';
    ctx.fillRect(0, 0, dims.width, dims.height);
  }

  const imgX = dims.imageOffsetX;
  const imgY = dims.imageOffsetY;
  const imgW = redactedCanvas.width * exportScale;
  const imgH = redactedCanvas.height * exportScale;

  if (imgW <= 0 || imgH <= 0) {
    return canvas;
  }

  if (frame.shadow) {
    ctx.save();
    // Clip to outer area minus the screenshot rounded rect so shadows never fill behind alpha pixels.
    ctx.beginPath();
    ctx.rect(0, 0, dims.width, dims.height);
    appendRoundedRectSubpath(ctx, imgX, imgY, imgW, imgH, dims.cornerRadius);
    ctx.clip('evenodd');

    ctx.shadowColor = 'rgba(9, 9, 11, 0.14)';
    ctx.shadowBlur = 24 * exportScale;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 10 * exportScale;
    ctx.fillStyle = '#000000';
    drawRoundedRectPath(ctx, imgX, imgY, imgW, imgH, dims.cornerRadius);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  drawRoundedRectPath(ctx, imgX, imgY, imgW, imgH, dims.cornerRadius);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(redactedCanvas, imgX, imgY, imgW, imgH);
  ctx.restore();

  if (frame.border) {
    const strokeWidth = exportScale;
    const inset = strokeWidth / 2;
    const borderW = Math.max(0, imgW - strokeWidth);
    const borderH = Math.max(0, imgH - strokeWidth);
    const borderRadius = Math.max(0, dims.cornerRadius - inset);

    ctx.save();
    drawRoundedRectPath(ctx, imgX + inset, imgY + inset, borderW, borderH, borderRadius);
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle =
      !frame.transparentBg && isDarkBackground(frame.background)
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(9, 9, 11, 0.12)';
    ctx.stroke();
    ctx.restore();
  }

  return canvas;
}

/**
 * Draws editor overlays (hover outline, selection outline, 8 constant-size handles, live draft marquee).
 */
export function renderOverlays(
  ctx: CanvasRenderingContext2D,
  transform: ViewportTransform,
  options: OverlayRenderOptions,
): void {
  if (!options.showOverlays) {
    return;
  }

  if (options.hoveredId !== null && options.hoveredId !== options.selectedId) {
    const hovered = options.regions.find((region) => region.id === options.hoveredId);
    if (hovered !== undefined) {
      const box = snapStrokeRect(imageRectToCanvasRect(hovered, transform));
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(24, 24, 27, 0.65)';
      ctx.strokeRect(box.x, box.y, box.w, box.h);
      ctx.restore();
    }
  }

  if (options.selectedId !== null) {
    const selected = options.regions.find((region) => region.id === options.selectedId);
    if (selected !== undefined) {
      const box = snapStrokeRect(imageRectToCanvasRect(selected, transform));
      ctx.save();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = SELECTION_COLOR;
      ctx.strokeRect(box.x, box.y, box.w, box.h);

      const handles = getHandlePoints(selected);
      const half = HANDLE_CSS_SIZE / 2;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = SELECTION_COLOR;
      ctx.lineWidth = 1.5;

      for (const handle of handles) {
        const pt = imagePointToCanvasPoint({ x: handle.x, y: handle.y }, transform);
        const hx = Math.round(pt.x) - half;
        const hy = Math.round(pt.y) - half;
        ctx.fillRect(hx, hy, HANDLE_CSS_SIZE, HANDLE_CSS_SIZE);
        ctx.strokeRect(hx, hy, HANDLE_CSS_SIZE, HANDLE_CSS_SIZE);
      }

      ctx.restore();
    }
  }

  if (options.draftRect !== null) {
    const box = snapStrokeRect(imageRectToCanvasRect(options.draftRect, transform));
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
    ctx.fillRect(box.x, box.y, box.w, box.h);

    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.strokeRect(box.x, box.y, box.w, box.h);

    ctx.lineWidth = 1.25;
    ctx.strokeStyle = SELECTION_COLOR;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.restore();
  }
}

/**
 * Renders the interactive viewport stage including the optional transparency checkerboard,
 * framed screenshot canvas, subtle outer frame hairline, and editor overlays.
 */
export function renderStage(
  ctx: CanvasRenderingContext2D,
  stageW: number,
  stageH: number,
  displayCanvas: HTMLCanvasElement,
  transform: ViewportTransform,
  options: StageRenderOptions,
): void {
  ctx.clearRect(0, 0, stageW, stageH);

  const drawW = transform.outputWidth * transform.scale;
  const drawH = transform.outputHeight * transform.scale;

  if (drawW > 0 && drawH > 0) {
    if (options.transparentBg) {
      drawCheckerboard(ctx, transform.offsetX, transform.offsetY, drawW, drawH);
    }

    ctx.save();
    ctx.imageSmoothingEnabled = transform.scale <= 2;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(displayCanvas, transform.offsetX, transform.offsetY, drawW, drawH);
    ctx.restore();

    const frameOutline = snapStrokeRect({
      x: transform.offsetX,
      y: transform.offsetY,
      width: drawW,
      height: drawH,
    });
    ctx.save();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(24, 24, 27, 0.10)';
    ctx.strokeRect(frameOutline.x, frameOutline.y, frameOutline.w, frameOutline.h);
    ctx.restore();
  }

  renderOverlays(ctx, transform, options);
}
