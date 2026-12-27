import { type LoadedImageMeta } from '../core/types';

export const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type AcceptedMimeType = (typeof ACCEPTED_MIME_TYPES)[number];

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_IMAGE_PIXELS = 33_554_432;

const MAX_STEM_LENGTH = 48;
const FALLBACK_STEM = 'screenshot';

const PNG_MAGIC: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC: readonly number[] = [0xff, 0xd8, 0xff];
const RIFF_MAGIC: readonly number[] = [0x52, 0x49, 0x46, 0x46];
const WEBP_MAGIC: readonly number[] = [0x57, 0x45, 0x42, 0x50];
const PNG_IHDR_MAGIC: readonly number[] = [0x49, 0x48, 0x44, 0x52];

export type IngestErrorCode =
  | 'unsupported-type'
  | 'invalid-signature'
  | 'file-too-large'
  | 'dimensions-too-large'
  | 'decode-failed';

export class IngestError extends Error {
  readonly code: IngestErrorCode;

  constructor(code: IngestErrorCode, message: string, cause?: unknown) {
    if (cause !== undefined) {
      super(message, { cause });
    } else {
      super(message);
    }
    this.name = 'IngestError';
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

function isAcceptedMimeType(mime: string): mime is AcceptedMimeType {
  return (ACCEPTED_MIME_TYPES as readonly string[]).includes(mime);
}

function matchesBytes(bytes: Uint8Array, expected: readonly number[], offset = 0): boolean {
  if (bytes.byteLength < offset + expected.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[offset + i] !== expected[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Identifies PNG, JPEG, or WebP strictly from magic bytes.
 * Returns null for SVG, HTML, XML, GIF, empty, or spoofed payloads.
 */
export function detectImageMime(bytes: Uint8Array): AcceptedMimeType | null {
  if (matchesBytes(bytes, PNG_MAGIC)) {
    return 'image/png';
  }
  if (matchesBytes(bytes, JPEG_MAGIC)) {
    return 'image/jpeg';
  }
  if (matchesBytes(bytes, RIFF_MAGIC, 0) && matchesBytes(bytes, WEBP_MAGIC, 8)) {
    return 'image/webp';
  }
  return null;
}

/**
 * Enforces finite, positive bounds on image width, height, and total pixel count
 * to defend against decompression bombs and canvas OOM exhaustion.
 */
export function validateImageDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new IngestError(
      'dimensions-too-large',
      'Image dimensions must be finite positive numbers.',
    );
  }
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new IngestError(
      'dimensions-too-large',
      `Image exceeds the maximum side length of ${MAX_IMAGE_DIMENSION}px.`,
    );
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    throw new IngestError(
      'dimensions-too-large',
      `Image exceeds the maximum pixel budget of ${MAX_IMAGE_PIXELS.toLocaleString('en-US')} pixels.`,
    );
  }
}

function precheckPngHeaderDimensions(bytes: Uint8Array): void {
  if (bytes.byteLength < 24 || !matchesBytes(bytes, PNG_IHDR_MAGIC, 12)) {
    return;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ihdrLength = view.getUint32(8, false);
  if (ihdrLength !== 13) {
    return;
  }
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  validateImageDimensions(width, height);
}

async function readAndValidateFile(
  file: Blob & { name?: string },
): Promise<{ blob: Blob; mimeType: AcceptedMimeType; name: string }> {
  if (file.type !== '' && !isAcceptedMimeType(file.type)) {
    throw new IngestError(
      'unsupported-type',
      'Only PNG, JPEG, and WebP images are supported. SVG, HTML, and animated formats are rejected.',
    );
  }
  if (file.size === 0) {
    throw new IngestError('invalid-signature', 'The selected file is empty.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new IngestError(
      'file-too-large',
      `File exceeds the ${Math.floor(MAX_FILE_BYTES / (1024 * 1024))} MiB limit.`,
    );
  }

  const buffer = await file.arrayBuffer();
  if (buffer.byteLength === 0) {
    throw new IngestError('invalid-signature', 'The selected file is empty.');
  }
  if (buffer.byteLength > MAX_FILE_BYTES) {
    throw new IngestError(
      'file-too-large',
      `File exceeds the ${Math.floor(MAX_FILE_BYTES / (1024 * 1024))} MiB limit.`,
    );
  }

  const bytes = new Uint8Array(buffer);
  const mimeType = detectImageMime(bytes);
  if (mimeType === null) {
    throw new IngestError(
      'invalid-signature',
      'File signature does not match a valid PNG, JPEG, or WebP image.',
    );
  }

  if (mimeType === 'image/png') {
    precheckPngHeaderDimensions(bytes);
  }

  const name = typeof file.name === 'string' && file.name.length > 0 ? file.name : FALLBACK_STEM;
  return {
    blob: new Blob([buffer], { type: mimeType }),
    mimeType,
    name,
  };
}

function rasterizeToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number,
): HTMLCanvasElement {
  validateImageDimensions(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new IngestError('decode-failed', 'Unable to initialize a 2D canvas context.');
  }
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

async function decodeWithImageElement(blob: Blob): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(blob);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new IngestError('decode-failed', 'The browser could not decode this image file.'));
      image.src = objectUrl;
    });
    return rasterizeToCanvas(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.onload = null;
    image.onerror = null;
    image.src = '';
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeBlobToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return rasterizeToCanvas(bitmap, bitmap.width, bitmap.height);
    } catch (error) {
      if (error instanceof IngestError) {
        throw error;
      }
      // Fall back to HTMLImageElement for browsers rejecting options or specific variants.
    } finally {
      bitmap?.close();
    }
  }
  return decodeWithImageElement(blob);
}

/**
 * Strictly validates, decodes, and rasterizes an uploaded image into a clean
 * `<canvas>` containing only raw RGBA pixels so source EXIF/XMP/tEXt metadata
 * is discarded immediately after ingestion.
 */
export async function ingestImageFile(
  file: Blob & { name?: string },
): Promise<{ canvas: HTMLCanvasElement; meta: LoadedImageMeta }> {
  const validated = await readAndValidateFile(file);
  const canvas = await decodeBlobToCanvas(validated.blob);

  return {
    canvas,
    meta: {
      name: validated.name,
      width: canvas.width,
      height: canvas.height,
      mimeType: validated.mimeType,
    },
  };
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function sanitizeStem(originalName: string): string {
  const baseName = originalName.split(/[\\/]/).pop() ?? '';
  const lastDot = baseName.lastIndexOf('.');
  const withoutExt = lastDot > 0 ? baseName.slice(0, lastDot) : baseName;
  const sanitized = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, MAX_STEM_LENGTH)
    .replace(/[-_]+$/g, '');

  return sanitized.length > 0 ? sanitized : FALLBACK_STEM;
}

/**
 * Produces a safe, deterministic export filename of the form
 * `redacted-<stem>-<YYYYMMDD-HHmmss>.png`.
 */
export function buildExportFilename(originalName: string, now: Date = new Date()): string {
  const stem = sanitizeStem(originalName);
  const datePart = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
  const timePart = `${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
  return `redacted-${stem}-${datePart}-${timePart}.png`;
}
