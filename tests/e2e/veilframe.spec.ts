import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { type Download, type Page, expect, test } from '@playwright/test';
import { DEFAULT_FRAME_SETTINGS } from '../../src/core/presets';
import { type Rect } from '../../src/core/types';
import { computeViewportTransform, imagePointToCanvasPoint } from '../../src/core/viewport';
import { findMetadataChunks, parsePngChunks } from '../../src/security/png';

const ALLOWED_ORIGIN_HOST = '127.0.0.1:4173';
const VISUAL_DIR = 'test-results/visual';
const STAGE_MARGIN_CSS = 12;
const SAMPLE_WIDTH = 1040;
const SAMPLE_HEIGHT = 640;
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

declare global {
  interface Window {
    __vfCspViolations?: string[];
  }
}

interface DecodedImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildPngChunk(type: string, data: Uint8Array = new Uint8Array(0)): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  view.setUint32(8 + data.byteLength, crc32(chunk.subarray(4, 8 + data.byteLength)), false);
  return chunk;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function injectMetadataChunks(
  pngBytes: Uint8Array,
  extraChunks: readonly Uint8Array[],
): Uint8Array {
  const chunks = parsePngChunks(pngBytes);
  const ihdr = chunks[0];
  if (ihdr === undefined || ihdr.type !== 'IHDR') {
    throw new Error('Expected IHDR as the first chunk.');
  }
  const splitOffset = ihdr.offset + ihdr.length + 12;
  return concatBytes([
    pngBytes.subarray(0, splitOffset),
    ...extraChunks,
    pngBytes.subarray(splitOffset),
  ]);
}

function isAllowedRequestUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'blob:' || parsed.protocol === 'data:') {
      return true;
    }
    return parsed.protocol === 'http:' && parsed.host === ALLOWED_ORIGIN_HOST;
  } catch {
    return false;
  }
}

async function readDownloadBytes(download: Download): Promise<Uint8Array> {
  const path = await download.path();
  if (path === null) {
    throw new Error('Download path was null.');
  }
  const buf = await readFile(path);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

async function triggerDownload(page: Page): Promise<Uint8Array> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('download-btn').click(),
  ]);
  return readDownloadBytes(download);
}

async function decodePngInBrowser(page: Page, bytes: Uint8Array): Promise<DecodedImage> {
  const base64 = Buffer.from(bytes).toString('base64');
  const decoded = await page.evaluate(async (encoded) => {
    const binary = atob(encoded);
    const arr = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      arr[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([arr], { type: 'image/png' });
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      bitmap.close();
      throw new Error('Could not acquire 2D canvas context.');
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const raw = imageData.data;
    const chunks: string[] = [];
    const step = 0x8000;
    for (let i = 0; i < raw.length; i += step) {
      chunks.push(String.fromCharCode(...raw.subarray(i, Math.min(i + step, raw.length))));
    }
    return {
      width: canvas.width,
      height: canvas.height,
      base64: btoa(chunks.join('')),
    };
  }, base64);
  const buf = Buffer.from(decoded.base64, 'base64');
  return {
    width: decoded.width,
    height: decoded.height,
    data: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
  };
}

function getPixel(
  img: DecodedImage,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  const off = (y * img.width + x) * 4;
  return [img.data[off]!, img.data[off + 1]!, img.data[off + 2]!, img.data[off + 3]!];
}

async function dragImageRect(page: Page, rect: Rect): Promise<void> {
  const canvas = page.getByTestId('canvas');
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('Canvas bounding box is null.');
  }
  const transform = computeViewportTransform(
    box.width,
    box.height,
    SAMPLE_WIDTH,
    SAMPLE_HEIGHT,
    DEFAULT_FRAME_SETTINGS,
    'fit',
    { x: 0, y: 0 },
    STAGE_MARGIN_CSS,
  );
  const start = imagePointToCanvasPoint({ x: rect.x, y: rect.y }, transform);
  const end = imagePointToCanvasPoint(
    { x: rect.x + rect.width, y: rect.y + rect.height },
    transform,
  );

  await page.mouse.move(box.x + start.x, box.y + start.y);
  await page.mouse.down();
  await page.mouse.move(box.x + end.x, box.y + end.y, { steps: 6 });
  await page.mouse.up();
}

async function dragImagePoints(
  page: Page,
  startImg: { readonly x: number; readonly y: number },
  endImg: { readonly x: number; readonly y: number },
): Promise<void> {
  const canvas = page.getByTestId('canvas');
  const box = await canvas.boundingBox();
  if (box === null) {
    throw new Error('Canvas bounding box is null.');
  }
  const transform = computeViewportTransform(
    box.width,
    box.height,
    SAMPLE_WIDTH,
    SAMPLE_HEIGHT,
    DEFAULT_FRAME_SETTINGS,
    'fit',
    { x: 0, y: 0 },
    STAGE_MARGIN_CSS,
  );
  const start = imagePointToCanvasPoint(startImg, transform);
  const end = imagePointToCanvasPoint(endImg, transform);

  await page.mouse.move(box.x + start.x, box.y + start.y);
  await page.mouse.down();
  await page.mouse.move(box.x + end.x, box.y + end.y, { steps: 6 });
  await page.mouse.up();
}

let disallowedRequests: string[] = [];
let consoleErrors: string[] = [];
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  disallowedRequests = [];
  consoleErrors = [];
  pageErrors = [];

  await page.addInitScript(() => {
    window.__vfCspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__vfCspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });

  page.on('request', (request) => {
    const url = request.url();
    if (!isAllowedRequestUrl(url)) {
      disallowedRequests.push(url);
    }
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      consoleErrors.push(message.text());
    }
  });
  page.on('pageerror', (error) => {
    pageErrors.push(error.message);
  });

  await page.goto('/');

  const cspContent = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(cspContent).not.toBeNull();
  expect(cspContent!).toContain("connect-src 'none'");
});

test.afterEach(async ({ page }) => {
  expect(disallowedRequests, 'Unexpected outbound network requests').toEqual([]);
  expect(consoleErrors, 'Unexpected console errors').toEqual([]);
  expect(pageErrors, 'Unexpected page errors').toEqual([]);

  if (!page.isClosed()) {
    const cspViolations = await page.evaluate(() => window.__vfCspViolations ?? []);
    expect(cspViolations, 'Unexpected CSP violations').toEqual([]);
  }
});

test('renders empty state and toggles privacy popover with Escape', async ({ page, isMobile }) => {
  await expect(page.getByTestId('try-sample')).toBeVisible();
  await expect(page.getByTestId('privacy-popover')).toBeHidden();

  await page.getByTestId('local-pill').click();
  await expect(page.getByTestId('privacy-popover')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('privacy-popover')).toBeHidden();

  if (!isMobile) {
    mkdirSync(VISUAL_DIR, { recursive: true });
    await page.screenshot({ path: `${VISUAL_DIR}/empty-desktop.png` });
  }
});

test('redacts sample screenshot with bar, blur, and pixelate and exports clean PNG', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop pointer-drag redaction and framing verification');

  await page.getByTestId('try-sample').click();
  await expect(page.getByTestId('dims-readout')).toHaveText('1040 × 640 → 1104 × 704');

  // Capture unredacted baseline PNG for exact pixel comparison.
  const baselineBytes = await triggerDownload(page);
  const baseline = await decodePngInBrowser(page, baselineBytes);

  // Target the synthetic email, phone, and API key fields on the 1040x640 sample screenshot.
  const barRect: Rect = { x: 250, y: 318, width: 320, height: 32 };
  const blurRect: Rect = { x: 250, y: 372, width: 320, height: 34 };
  const pixelRect: Rect = { x: 644, y: 318, width: 322, height: 32 };

  await page.getByTestId('tool-bar').click();
  await dragImageRect(page, barRect);

  await page.getByTestId('tool-blur').click();
  await dragImageRect(page, blurRect);

  await page.getByTestId('tool-pixelate').click();
  await dragImageRect(page, pixelRect);

  await expect(page.locator('[data-testid="region-list"] [role="option"]')).toHaveCount(3);

  const redactedBytes = await triggerDownload(page);
  expect(parsePngChunks(redactedBytes).length).toBeGreaterThanOrEqual(3);
  expect(findMetadataChunks(redactedBytes)).toEqual([]);

  const redacted = await decodePngInBrowser(page, redactedBytes);
  expect(redacted.width).toBe(1104);
  expect(redacted.height).toBe(704);

  // Flat default frame corner (#f4f4f5).
  expect(getPixel(redacted, 0, 0)).toEqual([244, 244, 245, 255]);

  // Offset by default 32px frame padding on both axes.
  const padX = DEFAULT_FRAME_SETTINGS.paddingX;
  const padY = DEFAULT_FRAME_SETTINGS.paddingY;

  // Solid Bar center pixel must be strictly opaque black.
  const barCenter = getPixel(
    redacted,
    padX + barRect.x + Math.floor(barRect.width / 2),
    padY + barRect.y + Math.floor(barRect.height / 2),
  );
  expect(barCenter).toEqual([0, 0, 0, 255]);

  // Blur region must differ from baseline and reduce horizontal edge energy.
  let blurDiff = 0;
  let baselineEdge = 0;
  let blurEdge = 0;
  for (let y = padY + blurRect.y + 4; y < padY + blurRect.y + blurRect.height - 4; y += 1) {
    for (let x = padX + blurRect.x + 4; x < padX + blurRect.x + blurRect.width - 5; x += 1) {
      const b0 = getPixel(baseline, x, y);
      const b1 = getPixel(baseline, x + 1, y);
      const r0 = getPixel(redacted, x, y);
      const r1 = getPixel(redacted, x + 1, y);
      blurDiff += Math.abs(r0[0] - b0[0]) + Math.abs(r0[1] - b0[1]) + Math.abs(r0[2] - b0[2]);
      baselineEdge += Math.abs(b1[0] - b0[0]);
      blurEdge += Math.abs(r1[0] - r0[0]);
    }
  }
  expect(blurDiff).toBeGreaterThan(0);
  expect(blurEdge).toBeLessThan(baselineEdge * 0.6);

  // Pixelate region must differ from baseline and contain uniform block runs on redacted text.
  let pixelDiff = 0;
  let longestModifiedRun = 0;
  for (let y = padY + pixelRect.y + 6; y < padY + pixelRect.y + pixelRect.height - 6; y += 1) {
    let currentRun = 0;
    let prevKey = '';
    for (let x = padX + pixelRect.x + 6; x < padX + pixelRect.x + pixelRect.width - 6; x += 1) {
      const basePx = getPixel(baseline, x, y);
      const redPx = getPixel(redacted, x, y);
      const changed = basePx[0] !== redPx[0] || basePx[1] !== redPx[1] || basePx[2] !== redPx[2];
      if (changed) {
        pixelDiff += 1;
      }
      const key = `${redPx[0]},${redPx[1]},${redPx[2]},${redPx[3]}`;
      // Count uniform runs on non-background colors blended by pixelation tiles.
      const isHighlightBg = redPx[0] === 254 && redPx[1] === 243 && redPx[2] === 199;
      if (key === prevKey && !isHighlightBg) {
        currentRun += 1;
      } else {
        prevKey = key;
        currentRun = isHighlightBg ? 0 : 1;
      }
      if (currentRun > longestModifiedRun) {
        longestModifiedRun = currentRun;
      }
    }
  }
  expect(pixelDiff).toBeGreaterThan(0);
  expect(longestModifiedRun).toBeGreaterThanOrEqual(10);

  mkdirSync(VISUAL_DIR, { recursive: true });
  await page.screenshot({ path: `${VISUAL_DIR}/framed-desktop.png` });

  // Transparent background + rounded corners must yield alpha === 0 at (0, 0).
  await page.getByTestId('transparent-toggle').click();
  await page.getByTestId('radius-slider').fill('32');
  const transparentBytes = await triggerDownload(page);
  expect(findMetadataChunks(transparentBytes)).toEqual([]);
  const transparent = await decodePngInBrowser(page, transparentBytes);
  expect(getPixel(transparent, 0, 0)[3]).toBe(0);
});

test('strips injected tEXt and eXIf metadata chunks on upload and export', async ({ page }) => {
  await page.getByTestId('try-sample').click();
  await expect(page.getByTestId('dims-readout')).toHaveText('1040 × 640 → 1104 × 704');
  const cleanBytes = await triggerDownload(page);

  const encoder = new TextEncoder();
  const dirtyPng = injectMetadataChunks(cleanBytes, [
    buildPngChunk('tEXt', encoder.encode('Secret\0leaked-metadata')),
    buildPngChunk('eXIf', new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00])),
  ]);
  expect(dirtyPng.subarray(0, 8)).toEqual(PNG_SIGNATURE);
  expect(findMetadataChunks(dirtyPng).map((c) => c.type)).toEqual(['tEXt', 'eXIf']);

  await page.getByTestId('file-input').setInputFiles({
    name: 'dirty-upload.png',
    mimeType: 'image/png',
    buffer: Buffer.from(dirtyPng),
  });

  await expect(page.getByTestId('dims-readout')).toHaveText('1104 × 704 → 1168 × 768');

  const exportedBytes = await triggerDownload(page);
  expect(findMetadataChunks(exportedBytes)).toEqual([]);
  const exportedLatin1 = Buffer.from(exportedBytes).toString('latin1');
  expect(exportedLatin1).not.toContain('leaked-metadata');
});

test('supports region edit lifecycle, keyboard shortcuts, and 2x export scale', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Desktop keyboard shortcuts and handle resizing');

  await page.getByTestId('try-sample').click();
  const regionItems = page.locator('[data-testid="region-list"] [role="option"]');
  const undoBtn = page.getByTestId('undo-btn');
  const redoBtn = page.getByTestId('redo-btn');

  await expect(undoBtn).toBeDisabled();
  await expect(redoBtn).toBeDisabled();

  // Keyboard tool switching updates aria-pressed.
  await page.keyboard.press('2');
  await expect(page.getByTestId('tool-blur')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('3');
  await expect(page.getByTestId('tool-pixelate')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(page.getByTestId('tool-bar')).toHaveAttribute('aria-pressed', 'true');

  // Draw one region.
  const drawn: Rect = { x: 260, y: 318, width: 120, height: 32 };
  await dragImageRect(page, drawn);
  await expect(regionItems).toHaveCount(1);
  await expect(undoBtn).toBeEnabled();
  await expect(redoBtn).toBeDisabled();

  const initialDimsText = await regionItems.first().locator('.vf-region-dims').textContent();

  // Switch to select via 'v', nudge with ArrowRight, and resize SE handle.
  await page.keyboard.press('v');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await dragImagePoints(
    page,
    { x: drawn.x + 1 + drawn.width, y: drawn.y + drawn.height },
    { x: drawn.x + 1 + drawn.width + 24, y: drawn.y + drawn.height + 12 },
  );

  const resizedDimsText = await regionItems.first().locator('.vf-region-dims').textContent();
  expect(resizedDimsText).not.toBe(initialDimsText);

  // Undo reverts resize, redo restores resize.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(regionItems).toHaveCount(1);
  await expect(regionItems.first().locator('.vf-region-dims')).toHaveText(initialDimsText ?? '');
  await expect(undoBtn).toBeEnabled();
  await expect(redoBtn).toBeEnabled();

  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(regionItems.first().locator('.vf-region-dims')).toHaveText(resizedDimsText ?? '');
  await expect(redoBtn).toBeDisabled();

  // Delete removes the selected region.
  await page.keyboard.press('Delete');
  await expect(regionItems).toHaveCount(0);
  await expect(undoBtn).toBeEnabled();

  // 2x export doubles output dimensions.
  await page.getByTestId('scale-2').click();
  await expect(page.getByTestId('dims-readout')).toHaveText('1040 × 640 → 2208 × 1408');
});

test('loads cleanly on mobile viewport without horizontal overflow', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Mobile viewport layout check');

  const initialOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(initialOverflow).toBeLessThanOrEqual(1);

  await page.getByTestId('try-sample').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.getByTestId('dims-readout')).toHaveText('1040 × 640 → 1104 × 704');

  const loadedOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(loadedOverflow).toBeLessThanOrEqual(1);

  mkdirSync(VISUAL_DIR, { recursive: true });
  await page.screenshot({ path: `${VISUAL_DIR}/mobile-loaded.png` });
});
