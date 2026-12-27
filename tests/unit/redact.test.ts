import { describe, expect, it } from 'vitest';
import {
  applyBlur,
  applyPixelate,
  applyRegionsToBuffer,
  applySolidBar,
  clampRect,
  parseHexColorOpaque,
  type PixelBuffer,
} from '../../src/core/redact';
import { type Rect, type RedactionRegion } from '../../src/core/types';

function createBuffer(
  width: number,
  height: number,
  fill: readonly [number, number, number, number] = [0, 0, 0, 255],
): PixelBuffer {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const off = i * 4;
    data[off] = fill[0];
    data[off + 1] = fill[1];
    data[off + 2] = fill[2];
    data[off + 3] = fill[3];
  }
  return { data, width, height };
}

function setPixel(
  buf: PixelBuffer,
  x: number,
  y: number,
  rgba: readonly [number, number, number, number],
): void {
  const off = (y * buf.width + x) * 4;
  buf.data[off] = rgba[0];
  buf.data[off + 1] = rgba[1];
  buf.data[off + 2] = rgba[2];
  buf.data[off + 3] = rgba[3];
}

function getPixel(
  buf: PixelBuffer,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  const off = (y * buf.width + x) * 4;
  return [buf.data[off]!, buf.data[off + 1]!, buf.data[off + 2]!, buf.data[off + 3]!];
}

function isInsideRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

function makeRegion(
  overrides: Partial<RedactionRegion> & Pick<RedactionRegion, 'id' | 'kind'>,
): RedactionRegion {
  return {
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    blurRadius: 8,
    pixelSize: 4,
    color: '#000000',
    ...overrides,
  };
}

describe('parseHexColorOpaque', () => {
  it('parses valid lowercase and uppercase #RRGGBB values', () => {
    expect(parseHexColorOpaque('#000000')).toEqual([0, 0, 0]);
    expect(parseHexColorOpaque('#ffffff')).toEqual([255, 255, 255]);
    expect(parseHexColorOpaque('#FF8000')).toEqual([255, 128, 0]);
    expect(parseHexColorOpaque('#1a2B3c')).toEqual([0x1a, 0x2b, 0x3c]);
  });

  it('rejects #RGBA, #RRGGBBAA, shorthand, malformed, and empty strings', () => {
    const invalidInputs = [
      '',
      '#fff',
      '#abcd',
      '#1234',
      '#11223344',
      '#ff0000ff',
      'ff0000',
      '#zzzzzz',
      'rgb(255,0,0)',
      ' #ffffff',
      '#ffffff ',
    ];
    for (const input of invalidInputs) {
      expect(parseHexColorOpaque(input)).toEqual([0, 0, 0]);
    }
  });
});

describe('clampRect', () => {
  it('clamps negative coordinates and overflow beyond image bounds', () => {
    expect(clampRect({ x: -10, y: -5, width: 30, height: 25 }, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 20,
      height: 20,
    });
    expect(clampRect({ x: 80, y: 70, width: 50, height: 40 }, 100, 80)).toEqual({
      x: 80,
      y: 70,
      width: 20,
      height: 10,
    });
  });

  it('expands fractional rects outward to enclosing integer pixels', () => {
    expect(clampRect({ x: 1.2, y: 2.8, width: 3.3, height: 4.4 }, 20, 20)).toEqual({
      x: 1,
      y: 2,
      width: 4,
      height: 6,
    });
  });

  it('returns an empty zero rect for degenerate, outside, or non-finite inputs', () => {
    const zero = { x: 0, y: 0, width: 0, height: 0 };
    expect(clampRect({ x: 10, y: 10, width: 0, height: 5 }, 50, 50)).toEqual(zero);
    expect(clampRect({ x: 10, y: 10, width: -5, height: 5 }, 50, 50)).toEqual(zero);
    expect(clampRect({ x: 60, y: 10, width: 10, height: 10 }, 50, 50)).toEqual(zero);
    expect(clampRect({ x: -20, y: -20, width: 10, height: 10 }, 50, 50)).toEqual(zero);
    expect(clampRect({ x: Number.NaN, y: 0, width: 10, height: 10 }, 50, 50)).toEqual(zero);
    expect(clampRect({ x: 0, y: 0, width: Number.POSITIVE_INFINITY, height: 10 }, 50, 50)).toEqual(
      zero,
    );
    expect(clampRect({ x: 0, y: 0, width: 10, height: 10 }, 0, 50)).toEqual(zero);
    expect(clampRect({ x: 0, y: 0, width: 10, height: 10 }, 50, Number.NaN)).toEqual(zero);
  });
});

describe('applySolidBar', () => {
  it('overwrites every pixel inside rect with opaque RGB and leaves outside byte-identical', () => {
    const buf = createBuffer(12, 10);
    for (let y = 0; y < buf.height; y += 1) {
      for (let x = 0; x < buf.width; x += 1) {
        setPixel(buf, x, y, [x * 20, y * 25, (x + y) * 10, (x * 31) % 256]);
      }
    }
    // Ensure initially transparent pixels exist inside the target rect.
    setPixel(buf, 4, 4, [12, 34, 56, 0]);
    setPixel(buf, 5, 5, [78, 90, 12, 42]);

    const before = new Uint8ClampedArray(buf.data);
    const rect: Rect = { x: 3, y: 2, width: 5, height: 4 };

    applySolidBar(buf.data, buf.width, buf.height, rect, '#1A2b3C');

    for (let y = 0; y < buf.height; y += 1) {
      for (let x = 0; x < buf.width; x += 1) {
        const off = (y * buf.width + x) * 4;
        if (isInsideRect(x, y, rect)) {
          expect(getPixel(buf, x, y)).toEqual([0x1a, 0x2b, 0x3c, 255]);
        } else {
          expect(buf.data.slice(off, off + 4)).toEqual(before.slice(off, off + 4));
        }
      }
    }
  });

  it('falls back to opaque black on malformed hex and ignores invalid buffers or empty rects', () => {
    const buf = createBuffer(4, 4, [99, 88, 77, 128]);
    applySolidBar(
      buf.data,
      buf.width,
      buf.height,
      { x: 1, y: 1, width: 2, height: 2 },
      '#11223344',
    );
    expect(getPixel(buf, 1, 1)).toEqual([0, 0, 0, 255]);
    expect(getPixel(buf, 0, 0)).toEqual([99, 88, 77, 128]);

    const snapshot = new Uint8ClampedArray(buf.data);
    applySolidBar(buf.data, buf.width, buf.height, { x: 0, y: 0, width: 0, height: 2 }, '#ff0000');
    applySolidBar(buf.data, 0, 4, { x: 0, y: 0, width: 2, height: 2 }, '#ff0000');
    expect(buf.data).toEqual(snapshot);
  });
});

describe('applyPixelate', () => {
  it('computes exact alpha-weighted means anchored at (rect.x, rect.y) and preserves outside pixels', () => {
    const buf = createBuffer(9, 7, [200, 100, 50, 255]);
    for (let y = 0; y < buf.height; y += 1) {
      for (let x = 0; x < buf.width; x += 1) {
        setPixel(buf, x, y, [(x * 29) % 256, (y * 37) % 256, ((x + y) * 19) % 256, 255]);
      }
    }
    const before = new Uint8ClampedArray(buf.data);

    // 5x5 rect starting at (2, 1) with blockSize 4 produces tiles: 4x4, 1x4, 4x1, 1x1.
    const rect: Rect = { x: 2, y: 1, width: 5, height: 5 };
    // Top-left 4x4 tile: one opaque red pixel, one opaque green pixel, 14 fully transparent dirty pixels.
    for (let y = 1; y < 5; y += 1) {
      for (let x = 2; x < 6; x += 1) {
        setPixel(buf, x, y, [0, 0, 0, 0]);
      }
    }
    setPixel(buf, 2, 1, [240, 0, 0, 255]);
    setPixel(buf, 3, 1, [0, 120, 0, 255]);
    // Transparent neighbor must NOT darken opaque RGB.
    setPixel(buf, 4, 1, [0, 0, 255, 0]);

    // Bottom-left 4x1 partial edge tile: alpha-weighted mean of semi-transparent and opaque pixels.
    setPixel(buf, 2, 5, [200, 0, 0, 200]);
    setPixel(buf, 3, 5, [0, 200, 0, 100]);
    setPixel(buf, 4, 5, [0, 0, 0, 0]);
    setPixel(buf, 5, 5, [0, 0, 0, 0]);

    // Top-right 1x4 partial edge tile: completely transparent -> [0, 0, 0, 0].
    for (let y = 1; y < 5; y += 1) {
      setPixel(buf, 6, y, [255, 255, 255, 0]);
    }

    // Bottom-right 1x1 partial edge tile: stays identical to its own value.
    setPixel(buf, 6, 5, [11, 22, 33, 255]);

    applyPixelate(buf.data, buf.width, buf.height, rect, 4);

    // Top-left 4x4 tile: sumR=240*255, sumG=120*255, sumA=510 => avgR=120, avgG=60, avgB=0, avgA=round(510/16)=32.
    for (let y = 1; y < 5; y += 1) {
      for (let x = 2; x < 6; x += 1) {
        expect(getPixel(buf, x, y)).toEqual([120, 60, 0, 32]);
      }
    }

    // Bottom-left 4x1 tile: sumA=300, avgR=round(40000/300)=133, avgG=round(20000/300)=67, avgB=0, avgA=round(300/4)=75.
    for (let x = 2; x < 6; x += 1) {
      expect(getPixel(buf, x, 5)).toEqual([133, 67, 0, 75]);
    }

    // Top-right 1x4 fully transparent tile.
    for (let y = 1; y < 5; y += 1) {
      expect(getPixel(buf, 6, y)).toEqual([0, 0, 0, 0]);
    }

    // Bottom-right 1x1 partial tile.
    expect(getPixel(buf, 6, 5)).toEqual([11, 22, 33, 255]);

    // Every pixel outside rect must remain byte-for-byte unchanged.
    for (let y = 0; y < buf.height; y += 1) {
      for (let x = 0; x < buf.width; x += 1) {
        if (!isInsideRect(x, y, rect)) {
          const off = (y * buf.width + x) * 4;
          expect(buf.data.slice(off, off + 4)).toEqual(before.slice(off, off + 4));
        }
      }
    }
  });

  it('clamps non-finite or sub-1 blockSize to 1 without modifying pixels', () => {
    const buf = createBuffer(4, 4);
    setPixel(buf, 1, 1, [10, 20, 30, 255]);
    setPixel(buf, 2, 2, [200, 150, 100, 255]);
    const before = new Uint8ClampedArray(buf.data);

    applyPixelate(buf.data, buf.width, buf.height, { x: 0, y: 0, width: 4, height: 4 }, 0);
    expect(buf.data).toEqual(before);

    applyPixelate(buf.data, buf.width, buf.height, { x: 0, y: 0, width: 4, height: 4 }, Number.NaN);
    expect(buf.data).toEqual(before);
  });
});

describe('applyBlur', () => {
  it('smooths alternating high-contrast stripes strictly lowering interior variance', () => {
    const width = 40;
    const height = 24;
    const buf = createBuffer(width, height, [128, 128, 128, 255]);
    const rect: Rect = { x: 4, y: 4, width: 32, height: 16 };

    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        const value = x % 2 === 0 ? 0 : 255;
        setPixel(buf, x, y, [value, value, value, 255]);
      }
    }

    const beforeOutside = new Uint8ClampedArray(buf.data);
    const variance = (target: PixelBuffer): number => {
      const vals: number[] = [];
      for (let y = rect.y; y < rect.y + rect.height; y += 1) {
        for (let x = rect.x; x < rect.x + rect.width; x += 1) {
          vals.push(getPixel(target, x, y)[0]);
        }
      }
      const mean = vals.reduce((acc, v) => acc + v, 0) / vals.length;
      return vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / vals.length;
    };

    const initialVariance = variance(buf);
    applyBlur(buf.data, buf.width, buf.height, rect, 6);
    const blurredVariance = variance(buf);

    expect(initialVariance).toBeGreaterThan(16000);
    expect(blurredVariance).toBeLessThan(initialVariance * 0.05);

    // Edge pixels clamp inside rect (never pulling from outside); interior pixels converge tightly to ~127.5.
    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        const [r, g, b, a] = getPixel(buf, x, y);
        const isInterior = x >= rect.x + 12 && x < rect.x + rect.width - 12;
        if (isInterior) {
          expect(r).toBeGreaterThan(120);
          expect(r).toBeLessThan(135);
        } else {
          expect(r).toBeGreaterThan(64);
          expect(r).toBeLessThan(191);
        }
        expect(g).toBe(r);
        expect(b).toBe(r);
        expect(a).toBe(255);
      }
    }

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (!isInsideRect(x, y, rect)) {
          const off = (y * width + x) * 4;
          expect(buf.data.slice(off, off + 4)).toEqual(beforeOutside.slice(off, off + 4));
        }
      }
    }
  });

  it('prevents any outside pixel leakage even with a large blur radius', () => {
    const buf = createBuffer(24, 24, [10, 20, 30, 255]);
    const rect: Rect = { x: 6, y: 6, width: 12, height: 12 };

    // Surround rect 1px outside with bright magenta sentinel (255, 0, 255, 255).
    for (let y = rect.y - 1; y <= rect.y + rect.height; y += 1) {
      for (let x = rect.x - 1; x <= rect.x + rect.width; x += 1) {
        if (!isInsideRect(x, y, rect)) {
          setPixel(buf, x, y, [255, 0, 255, 255]);
        } else {
          setPixel(buf, x, y, [100, 100, 100, 255]);
        }
      }
    }

    applyBlur(buf.data, buf.width, buf.height, rect, 24);

    for (let y = rect.y - 1; y <= rect.y + rect.height; y += 1) {
      for (let x = rect.x - 1; x <= rect.x + rect.width; x += 1) {
        if (isInsideRect(x, y, rect)) {
          expect(getPixel(buf, x, y)).toEqual([100, 100, 100, 255]);
        } else {
          expect(getPixel(buf, x, y)).toEqual([255, 0, 255, 255]);
        }
      }
    }
  });

  it('handles blur radius larger than rect dimensions without corrupting pixels', () => {
    const buf = createBuffer(10, 10, [255, 255, 255, 255]);
    const rect: Rect = { x: 3, y: 3, width: 3, height: 2 };
    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        setPixel(buf, x, y, x === 3 ? [0, 0, 0, 255] : [180, 180, 180, 255]);
      }
    }

    applyBlur(buf.data, buf.width, buf.height, rect, 32);

    for (let y = rect.y; y < rect.y + rect.height; y += 1) {
      for (let x = rect.x; x < rect.x + rect.width; x += 1) {
        const [r, g, b, a] = getPixel(buf, x, y);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(255);
        expect(g).toBe(r);
        expect(b).toBe(r);
        expect(a).toBe(255);
      }
    }
    expect(getPixel(buf, 2, 3)).toEqual([255, 255, 255, 255]);
    expect(getPixel(buf, 6, 4)).toEqual([255, 255, 255, 255]);
  });

  it('blurs in premultiplied alpha space so transparent pixels do not bleed RGB', () => {
    const buf = createBuffer(12, 6, [0, 0, 0, 0]);
    const rect: Rect = { x: 0, y: 0, width: 12, height: 6 };

    for (let y = 0; y < 6; y += 1) {
      for (let x = 0; x < 6; x += 1) {
        setPixel(buf, x, y, [255, 0, 0, 255]);
      }
      for (let x = 6; x < 12; x += 1) {
        // Dirty green RGB on fully transparent pixels must be zeroed by premultiplication.
        setPixel(buf, x, y, [0, 255, 0, 0]);
      }
    }

    applyBlur(buf.data, buf.width, buf.height, rect, 2);

    for (let y = 0; y < 6; y += 1) {
      for (let x = 0; x < 12; x += 1) {
        const [r, g, b, a] = getPixel(buf, x, y);
        if (a === 0) {
          expect([r, g, b, a]).toEqual([0, 0, 0, 0]);
        } else {
          expect(r).toBe(255);
          expect(g).toBe(0);
          expect(b).toBe(0);
        }
      }
    }
    expect(getPixel(buf, 5, 3)[3]).toBeGreaterThan(0);
    expect(getPixel(buf, 5, 3)[3]).toBeLessThan(255);
  });

  it('is a no-op when radius is zero or negative', () => {
    const buf = createBuffer(6, 6);
    setPixel(buf, 2, 2, [255, 0, 0, 255]);
    const before = new Uint8ClampedArray(buf.data);

    applyBlur(buf.data, buf.width, buf.height, { x: 1, y: 1, width: 4, height: 4 }, 0);
    expect(buf.data).toEqual(before);

    applyBlur(buf.data, buf.width, buf.height, { x: 1, y: 1, width: 4, height: 4 }, -5);
    expect(buf.data).toEqual(before);
  });
});

describe('applyRegionsToBuffer', () => {
  it('does not mutate the source buffer and applies overlapping regions deterministically in z-order', () => {
    const source = createBuffer(20, 20, [255, 255, 255, 255]);
    for (let y = 0; y < 20; y += 1) {
      for (let x = 0; x < 20; x += 1) {
        const v = (x + y) % 2 === 0 ? 0 : 255;
        setPixel(source, x, y, [v, v, v, 255]);
      }
    }
    const sourceSnapshot = new Uint8ClampedArray(source.data);

    const blurRegion = makeRegion({
      id: 'blur-1',
      kind: 'blur',
      x: 2,
      y: 2,
      width: 14,
      height: 14,
      blurRadius: 6,
    });
    const barRegion = makeRegion({
      id: 'bar-1',
      kind: 'bar',
      x: 6,
      y: 6,
      width: 6,
      height: 6,
      color: '#ff0000',
    });

    // Order 1: bar over blur -> overlap is strictly opaque red.
    const barOverBlur = applyRegionsToBuffer(source, [blurRegion, barRegion]);
    expect(source.data).toEqual(sourceSnapshot);
    expect(barOverBlur.width).toBe(source.width);
    expect(barOverBlur.height).toBe(source.height);
    for (let y = 6; y < 12; y += 1) {
      for (let x = 6; x < 12; x += 1) {
        expect(getPixel(barOverBlur, x, y)).toEqual([255, 0, 0, 255]);
      }
    }

    // Order 2: blur over bar -> blur softens the bar edge inside blurRegion.
    const blurOverBar = applyRegionsToBuffer(source, [barRegion, blurRegion]);
    expect(source.data).toEqual(sourceSnapshot);
    const centerPixel = getPixel(blurOverBar, 8, 8);
    expect(centerPixel[0]).toBeLessThan(255);
    expect(centerPixel[1]).toBeGreaterThan(0);
    expect(centerPixel[2]).toBeGreaterThan(0);
    expect(centerPixel[3]).toBe(255);
  });

  it('returns an independent copy when regions is empty', () => {
    const source = createBuffer(4, 4, [10, 20, 30, 255]);
    const result = applyRegionsToBuffer(source, []);
    expect(result.data).not.toBe(source.data);
    expect(result.data).toEqual(source.data);
  });
});
