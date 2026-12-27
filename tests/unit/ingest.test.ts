import { describe, expect, it } from 'vitest';
import {
  IngestError,
  MAX_FILE_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
  buildExportFilename,
  detectImageMime,
  ingestImageFile,
  validateImageDimensions,
} from '../../src/security/ingest';

const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makePngWithIhdr(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(8 + 25);
  bytes.set(PNG_MAGIC, 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13, false); // IHDR length
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  bytes[24] = 8; // bit depth
  bytes[25] = 6; // RGBA
  return bytes;
}

function makeBlobWithName(
  data: Uint8Array | string,
  mimeType: string,
  name: string,
): Blob & { name: string } {
  const payload = typeof data === 'string' ? data : new Uint8Array(data);
  const blob = new Blob([payload], { type: mimeType }) as Blob & { name: string };
  Object.defineProperty(blob, 'name', { value: name });
  return blob;
}

async function expectIngestError(
  promise: Promise<unknown>,
  expectedCode: IngestError['code'],
): Promise<void> {
  try {
    await promise;
    expect.fail(`Expected IngestError with code "${expectedCode}", but promise resolved.`);
  } catch (error) {
    expect(error).toBeInstanceOf(IngestError);
    expect((error as IngestError).code).toBe(expectedCode);
  }
}

describe('detectImageMime', () => {
  it('detects PNG, JPEG, and WebP strictly from magic bytes', () => {
    expect(detectImageMime(PNG_MAGIC)).toBe('image/png');
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(
      detectImageMime(
        new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
      ),
    ).toBe('image/webp');
  });

  it('rejects SVG, HTML, GIF, truncated headers, empty input, and random bytes', () => {
    const encoder = new TextEncoder();
    expect(
      detectImageMime(encoder.encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
    ).toBeNull();
    expect(detectImageMime(encoder.encode('<!doctype html><html></html>'))).toBeNull();
    expect(detectImageMime(encoder.encode('GIF89a'))).toBeNull();
    expect(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
    expect(detectImageMime(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(
      detectImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x41, 0x56, 0x49, 0x20])),
    ).toBeNull();
    expect(detectImageMime(new Uint8Array(0))).toBeNull();
    expect(
      detectImageMime(new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03, 0x04])),
    ).toBeNull();
  });
});

describe('validateImageDimensions', () => {
  it('accepts valid positive dimensions up to side and pixel limits', () => {
    expect(() => validateImageDimensions(1, 1)).not.toThrow();
    expect(() => validateImageDimensions(MAX_IMAGE_DIMENSION, 4096)).not.toThrow();
    expect(MAX_IMAGE_DIMENSION * 4096).toBe(MAX_IMAGE_PIXELS);
  });

  it('rejects zero, negative, non-finite, oversized edge, and oversized pixel counts', () => {
    const badCases: Array<[number, number]> = [
      [0, 100],
      [100, 0],
      [-1, 100],
      [100, -10],
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
      [MAX_IMAGE_DIMENSION + 1, 1],
      [1, MAX_IMAGE_DIMENSION + 1],
      [MAX_IMAGE_DIMENSION, 4097],
      [6000, 6000],
    ];

    for (const [w, h] of badCases) {
      expect(() => validateImageDimensions(w, h)).toThrow(IngestError);
    }
  });
});

describe('ingestImageFile', () => {
  it('rejects oversized files exceeding MAX_FILE_BYTES', async () => {
    const oversized = makeBlobWithName(new Uint8Array([1]), 'image/png', 'huge.png');
    Object.defineProperty(oversized, 'size', { value: MAX_FILE_BYTES + 1 });
    await expectIngestError(ingestImageFile(oversized), 'file-too-large');
  });

  it('rejects empty files', async () => {
    const empty = makeBlobWithName(new Uint8Array(0), 'image/png', 'empty.png');
    await expectIngestError(ingestImageFile(empty), 'invalid-signature');
  });

  it('rejects disallowed declared MIME types such as image/svg+xml', async () => {
    const svg = makeBlobWithName('<svg></svg>', 'image/svg+xml', 'vector.svg');
    await expectIngestError(ingestImageFile(svg), 'unsupported-type');
  });

  it('rejects spoofed .png files containing SVG or text bytes', async () => {
    const spoofed = makeBlobWithName(
      '<svg><script>alert(1)</script></svg>',
      'image/png',
      'spoof.png',
    );
    await expectIngestError(ingestImageFile(spoofed), 'invalid-signature');
  });

  it('rejects a PNG whose IHDR declares 9000x9000 before image decoding', async () => {
    const bomb = makeBlobWithName(makePngWithIhdr(9000, 9000), 'image/png', 'bomb.png');
    await expectIngestError(ingestImageFile(bomb), 'dimensions-too-large');
  });
});

describe('buildExportFilename', () => {
  const fixedNow = new Date(2026, 11, 27, 14, 5, 9);

  it('formats a deterministic filename with sanitized stem and timestamp', () => {
    expect(buildExportFilename('my screenshot!.png', fixedNow)).toBe(
      'redacted-my-screenshot-20261227-140509.png',
    );
  });

  it('strips path traversal sequences and special characters', () => {
    expect(buildExportFilename('../../secret/dir/api key@prod?.jpeg', fixedNow)).toBe(
      'redacted-api-key-prod-20261227-140509.png',
    );
    expect(buildExportFilename('C:\\Users\\alice\\Desktop\\bug #12.webp', fixedNow)).toBe(
      'redacted-bug-12-20261227-140509.png',
    );
  });

  it('bounds stem length to 48 characters without trailing separators', () => {
    const longName = `${'a'.repeat(47)}-${'b'.repeat(20)}.png`;
    const result = buildExportFilename(longName, fixedNow);
    expect(result).toBe(`redacted-${'a'.repeat(47)}-20261227-140509.png`);

    const exactLong = `${'x'.repeat(80)}.png`;
    expect(buildExportFilename(exactLong, fixedNow)).toBe(
      `redacted-${'x'.repeat(48)}-20261227-140509.png`,
    );
  });

  it('falls back to "screenshot" when the stem is empty after sanitization', () => {
    expect(buildExportFilename('', fixedNow)).toBe('redacted-screenshot-20261227-140509.png');
    expect(buildExportFilename('...!!!.png', fixedNow)).toBe(
      'redacted-screenshot-20261227-140509.png',
    );
    expect(buildExportFilename('.hidden', fixedNow)).toBe('redacted-hidden-20261227-140509.png');
  });
});
