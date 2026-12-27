import {
  type ExportScale,
  type FrameSettings,
  type Point,
  type Rect,
  type ViewportTransform,
} from './types';

export const MAX_EXPORT_DIMENSION = 16384;
export const MAX_EXPORT_PIXELS = 67_108_864;

export interface FrameDimensions {
  readonly width: number;
  readonly height: number;
  readonly paddingX: number;
  readonly paddingY: number;
  readonly imageOffsetX: number;
  readonly imageOffsetY: number;
  readonly cornerRadius: number;
  readonly exceedsLimit: boolean;
}

export interface CanvasClientOrigin {
  readonly left: number;
  readonly top: number;
}

function toNonNegativeInt(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Computes scaled output frame dimensions, screenshot offsets, clamped corner radius,
 * and whether the resulting canvas exceeds safe export limits.
 */
export function computeFrameDimensions(
  imageW: number,
  imageH: number,
  frame: FrameSettings,
  exportScale: ExportScale = 1,
): FrameDimensions {
  const safeImgW = toNonNegativeInt(imageW);
  const safeImgH = toNonNegativeInt(imageH);
  const scale = exportScale === 2 ? 2 : 1;

  const paddingX = toNonNegativeInt(frame.paddingX) * scale;
  const paddingY = toNonNegativeInt(frame.paddingY) * scale;
  const scaledImgW = safeImgW * scale;
  const scaledImgH = safeImgH * scale;

  const width = scaledImgW + paddingX * 2;
  const height = scaledImgH + paddingY * 2;
  const maxRadius = Math.min(scaledImgW, scaledImgH) / 2;
  const cornerRadius = Math.min(toNonNegativeInt(frame.cornerRadius) * scale, maxRadius);
  const exceedsLimit =
    width > MAX_EXPORT_DIMENSION ||
    height > MAX_EXPORT_DIMENSION ||
    width * height > MAX_EXPORT_PIXELS;

  return {
    width,
    height,
    paddingX,
    paddingY,
    imageOffsetX: paddingX,
    imageOffsetY: paddingY,
    cornerRadius,
    exceedsLimit,
  };
}

/**
 * Computes the CSS-pixel transform mapping logical 1x framed output coordinates onto the stage.
 */
export function computeViewportTransform(
  stageW: number,
  stageH: number,
  imageW: number,
  imageH: number,
  frame: FrameSettings,
  zoom: number | 'fit',
  pan: Point,
  marginCss: number = 28,
): ViewportTransform {
  const dims = computeFrameDimensions(imageW, imageH, frame, 1);
  const safeStageW = Number.isFinite(stageW) ? Math.max(0, stageW) : 0;
  const safeStageH = Number.isFinite(stageH) ? Math.max(0, stageH) : 0;
  const safeMargin = Number.isFinite(marginCss) ? Math.max(0, marginCss) : 0;
  const panX = Number.isFinite(pan.x) ? pan.x : 0;
  const panY = Number.isFinite(pan.y) ? pan.y : 0;

  let scale: number;
  if (dims.width <= 0 || dims.height <= 0) {
    scale = 1;
  } else if (zoom === 'fit') {
    const availW = Math.max(1, safeStageW - safeMargin * 2);
    const availH = Math.max(1, safeStageH - safeMargin * 2);
    scale = Math.max(0.001, Math.min(1, availW / dims.width, availH / dims.height));
  } else {
    scale = Number.isFinite(zoom) && zoom > 0 ? Math.max(0.05, Math.min(16, zoom)) : 1;
  }

  const drawW = dims.width * scale;
  const drawH = dims.height * scale;
  const offsetX = (safeStageW - drawW) / 2 + panX;
  const offsetY = (safeStageH - drawH) / 2 + panY;

  return {
    scale,
    offsetX,
    offsetY,
    outputWidth: dims.width,
    outputHeight: dims.height,
    imageOffsetX: dims.imageOffsetX,
    imageOffsetY: dims.imageOffsetY,
  };
}

/**
 * Converts pointer client coordinates into natural source-image pixel coordinates.
 */
export function clientToImagePoint(
  clientX: number,
  clientY: number,
  canvasRect: CanvasClientOrigin,
  transform: ViewportTransform,
): Point {
  const safeScale = transform.scale > 0 ? transform.scale : 1;
  const canvasX = clientX - canvasRect.left;
  const canvasY = clientY - canvasRect.top;

  return {
    x: (canvasX - transform.offsetX) / safeScale - transform.imageOffsetX,
    y: (canvasY - transform.offsetY) / safeScale - transform.imageOffsetY,
  };
}

/**
 * Converts natural source-image pixel coordinates into stage canvas CSS coordinates.
 */
export function imagePointToCanvasPoint(point: Point, transform: ViewportTransform): Point {
  return {
    x: transform.offsetX + (transform.imageOffsetX + point.x) * transform.scale,
    y: transform.offsetY + (transform.imageOffsetY + point.y) * transform.scale,
  };
}

/**
 * Converts a natural source-image rectangle into stage canvas CSS coordinates.
 */
export function imageRectToCanvasRect(rect: Rect, transform: ViewportTransform): Rect {
  const origin = imagePointToCanvasPoint({ x: rect.x, y: rect.y }, transform);
  return {
    x: origin.x,
    y: origin.y,
    width: rect.width * transform.scale,
    height: rect.height * transform.scale,
  };
}
