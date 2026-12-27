import { type Rect, type RedactionRegion } from './types';

export interface PixelBuffer {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

const STRICT_HEX_REGEX = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/;
const BLUR_PASSES = 3;

function clampByte(value: number): number {
  if (value <= 0) {
    return 0;
  }
  if (value >= 255) {
    return 255;
  }
  return Math.round(value);
}

function hasValidBuffer(data: Uint8ClampedArray, imgW: number, imgH: number): boolean {
  return (
    Number.isInteger(imgW) &&
    Number.isInteger(imgH) &&
    imgW > 0 &&
    imgH > 0 &&
    data.length >= imgW * imgH * 4
  );
}

/**
 * Clamps a rectangle to integer coordinates strictly inside [0, width] x [0, height].
 */
export function clampRect(rect: Rect, width: number, height: number): Rect {
  const safeW = Number.isFinite(width) ? Math.max(0, Math.floor(width)) : 0;
  const safeH = Number.isFinite(height) ? Math.max(0, Math.floor(height)) : 0;

  if (
    safeW === 0 ||
    safeH === 0 ||
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const x0 = Math.max(0, Math.min(safeW, Math.floor(rect.x)));
  const y0 = Math.max(0, Math.min(safeH, Math.floor(rect.y)));
  const x1 = Math.max(x0, Math.min(safeW, Math.ceil(rect.x + rect.width)));
  const y1 = Math.max(y0, Math.min(safeH, Math.ceil(rect.y + rect.height)));

  if (x1 <= x0 || y1 <= y0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Strictly validates an opaque #RRGGBB hex color, falling back to [0, 0, 0].
 */
export function parseHexColorOpaque(hex: string): readonly [number, number, number] {
  const match = STRICT_HEX_REGEX.exec(hex);
  if (
    match === null ||
    match[1] === undefined ||
    match[2] === undefined ||
    match[3] === undefined
  ) {
    return [0, 0, 0];
  }

  return [
    Number.parseInt(match[1], 16),
    Number.parseInt(match[2], 16),
    Number.parseInt(match[3], 16),
  ];
}

/**
 * Overwrites pixels strictly inside rect with an opaque solid RGBA color (alpha = 255).
 */
export function applySolidBar(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rect: Rect,
  hexColor: string,
): void {
  if (!hasValidBuffer(data, imgW, imgH)) {
    return;
  }

  const bounds = clampRect(rect, imgW, imgH);
  if (bounds.width === 0 || bounds.height === 0) {
    return;
  }

  const [red, green, blue] = parseHexColorOpaque(hexColor);
  const endX = bounds.x + bounds.width;
  const endY = bounds.y + bounds.height;

  for (let y = bounds.y; y < endY; y++) {
    let idx = (y * imgW + bounds.x) * 4;
    for (let x = bounds.x; x < endX; x++) {
      data[idx] = red;
      data[idx + 1] = green;
      data[idx + 2] = blue;
      data[idx + 3] = 255;
      idx += 4;
    }
  }
}

/**
 * Partitions rect anchored at (rect.x, rect.y) into blockSize x blockSize tiles and
 * fills each tile with the exact alpha-weighted mean computed strictly inside rect.
 */
export function applyPixelate(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rect: Rect,
  blockSize: number,
): void {
  if (!hasValidBuffer(data, imgW, imgH)) {
    return;
  }

  const bounds = clampRect(rect, imgW, imgH);
  if (bounds.width === 0 || bounds.height === 0) {
    return;
  }

  const step = Math.max(1, Number.isFinite(blockSize) ? Math.round(blockSize) : 1);
  const endX = bounds.x + bounds.width;
  const endY = bounds.y + bounds.height;

  for (let ty = bounds.y; ty < endY; ty += step) {
    const tileEndY = Math.min(ty + step, endY);
    for (let tx = bounds.x; tx < endX; tx += step) {
      const tileEndX = Math.min(tx + step, endX);
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumA = 0;
      let count = 0;

      for (let y = ty; y < tileEndY; y++) {
        let idx = (y * imgW + tx) * 4;
        for (let x = tx; x < tileEndX; x++) {
          const a = data[idx + 3] ?? 0;
          sumR += (data[idx] ?? 0) * a;
          sumG += (data[idx + 1] ?? 0) * a;
          sumB += (data[idx + 2] ?? 0) * a;
          sumA += a;
          count++;
          idx += 4;
        }
      }

      const avgA = count > 0 ? clampByte(sumA / count) : 0;
      const avgR = sumA > 0 ? clampByte(sumR / sumA) : 0;
      const avgG = sumA > 0 ? clampByte(sumG / sumA) : 0;
      const avgB = sumA > 0 ? clampByte(sumB / sumA) : 0;

      for (let y = ty; y < tileEndY; y++) {
        let idx = (y * imgW + tx) * 4;
        for (let x = tx; x < tileEndX; x++) {
          data[idx] = avgR;
          data[idx + 1] = avgG;
          data[idx + 2] = avgB;
          data[idx + 3] = avgA;
          idx += 4;
        }
      }
    }
  }
}

function boxBlurLine(
  src: Float32Array,
  dst: Float32Array,
  base: number,
  stride: number,
  len: number,
  radius: number,
): void {
  const invWindow = 1 / (radius * 2 + 1);
  const lastIndex = len - 1;
  const firstWeight = radius + 1;

  let sumR = (src[base] ?? 0) * firstWeight;
  let sumG = (src[base + 1] ?? 0) * firstWeight;
  let sumB = (src[base + 2] ?? 0) * firstWeight;
  let sumA = (src[base + 3] ?? 0) * firstWeight;

  const directEnd = Math.min(radius, lastIndex);
  for (let k = 1; k <= directEnd; k++) {
    const off = base + k * stride;
    sumR += src[off] ?? 0;
    sumG += src[off + 1] ?? 0;
    sumB += src[off + 2] ?? 0;
    sumA += src[off + 3] ?? 0;
  }

  if (radius > lastIndex) {
    const extraLast = radius - lastIndex;
    const lastOff = base + lastIndex * stride;
    sumR += (src[lastOff] ?? 0) * extraLast;
    sumG += (src[lastOff + 1] ?? 0) * extraLast;
    sumB += (src[lastOff + 2] ?? 0) * extraLast;
    sumA += (src[lastOff + 3] ?? 0) * extraLast;
  }

  for (let i = 0; i < len; i++) {
    const outOff = base + i * stride;
    dst[outOff] = sumR * invWindow;
    dst[outOff + 1] = sumG * invWindow;
    dst[outOff + 2] = sumB * invWindow;
    dst[outOff + 3] = sumA * invWindow;

    if (i < lastIndex) {
      const removeIdx = Math.max(0, Math.min(lastIndex, i - radius));
      const addIdx = Math.max(0, Math.min(lastIndex, i + radius + 1));
      const remOff = base + removeIdx * stride;
      const addOff = base + addIdx * stride;

      sumR += (src[addOff] ?? 0) - (src[remOff] ?? 0);
      sumG += (src[addOff + 1] ?? 0) - (src[remOff + 1] ?? 0);
      sumB += (src[addOff + 2] ?? 0) - (src[remOff + 2] ?? 0);
      sumA += (src[addOff + 3] ?? 0) - (src[remOff + 3] ?? 0);
    }
  }
}

/**
 * Runs a 3-pass separable sliding-window box blur in premultiplied alpha space on an
 * isolated sub-buffer of rect so outside pixels never bleed into the redacted region.
 */
export function applyBlur(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  rect: Rect,
  radius: number,
): void {
  if (!hasValidBuffer(data, imgW, imgH)) {
    return;
  }

  const bounds = clampRect(rect, imgW, imgH);
  const rw = bounds.width;
  const rh = bounds.height;
  if (rw === 0 || rh === 0) {
    return;
  }

  const rad = Number.isFinite(radius) ? Math.max(0, Math.round(radius)) : 0;
  if (rad === 0) {
    return;
  }

  const elementCount = rw * rh * 4;
  const bufA = new Float32Array(elementCount);
  const bufB = new Float32Array(elementCount);

  for (let y = 0; y < rh; y++) {
    let srcIdx = ((bounds.y + y) * imgW + bounds.x) * 4;
    let dstIdx = y * rw * 4;
    for (let x = 0; x < rw; x++) {
      const a = data[srcIdx + 3] ?? 0;
      const alphaScale = a / 255;
      bufA[dstIdx] = (data[srcIdx] ?? 0) * alphaScale;
      bufA[dstIdx + 1] = (data[srcIdx + 1] ?? 0) * alphaScale;
      bufA[dstIdx + 2] = (data[srcIdx + 2] ?? 0) * alphaScale;
      bufA[dstIdx + 3] = a;
      srcIdx += 4;
      dstIdx += 4;
    }
  }

  const rowStride = rw * 4;
  for (let pass = 0; pass < BLUR_PASSES; pass++) {
    for (let y = 0; y < rh; y++) {
      boxBlurLine(bufA, bufB, y * rowStride, 4, rw, rad);
    }
    for (let x = 0; x < rw; x++) {
      boxBlurLine(bufB, bufA, x * 4, rowStride, rh, rad);
    }
  }

  for (let y = 0; y < rh; y++) {
    let srcIdx = y * rowStride;
    let dstIdx = ((bounds.y + y) * imgW + bounds.x) * 4;
    for (let x = 0; x < rw; x++) {
      const pa = bufA[srcIdx + 3] ?? 0;
      if (pa <= 0.001) {
        data[dstIdx] = 0;
        data[dstIdx + 1] = 0;
        data[dstIdx + 2] = 0;
        data[dstIdx + 3] = 0;
      } else {
        const unpremul = 255 / pa;
        data[dstIdx] = clampByte((bufA[srcIdx] ?? 0) * unpremul);
        data[dstIdx + 1] = clampByte((bufA[srcIdx + 1] ?? 0) * unpremul);
        data[dstIdx + 2] = clampByte((bufA[srcIdx + 2] ?? 0) * unpremul);
        data[dstIdx + 3] = clampByte(pa);
      }
      srcIdx += 4;
      dstIdx += 4;
    }
  }
}

function applyRegionsIntoFreshArray(
  source: PixelBuffer,
  regions: readonly RedactionRegion[],
): Uint8ClampedArray {
  const copy = new Uint8ClampedArray(source.data.length);
  copy.set(source.data);

  for (const region of regions) {
    switch (region.kind) {
      case 'bar':
        applySolidBar(copy, source.width, source.height, region, region.color);
        break;
      case 'pixelate':
        applyPixelate(copy, source.width, source.height, region, region.pixelSize);
        break;
      case 'blur':
        applyBlur(copy, source.width, source.height, region, region.blurRadius);
        break;
    }
  }

  return copy;
}

/**
 * Applies redaction regions sequentially onto a fresh copy of source without mutating it.
 */
export function applyRegionsToBuffer(
  source: PixelBuffer,
  regions: readonly RedactionRegion[],
): PixelBuffer {
  const data = applyRegionsIntoFreshArray(source, regions);
  return { data, width: source.width, height: source.height };
}

/**
 * Applies redaction regions sequentially onto a fresh ImageData copy without mutating source.
 * Falls back to a structurally compatible PixelBuffer when global ImageData is unavailable.
 */
export function applyRegionsToImageData(
  source: ImageData,
  regions: readonly RedactionRegion[],
): ImageData {
  const result = applyRegionsToBuffer(source, regions);
  if (typeof ImageData !== 'undefined') {
    const owned = new Uint8ClampedArray(result.data.buffer as ArrayBuffer, 0, result.data.length);
    return new ImageData(owned, result.width, result.height);
  }
  return result as ImageData;
}
