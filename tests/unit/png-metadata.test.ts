import { describe, expect, it } from 'vitest';
import {
  METADATA_PNG_CHUNKS,
  SAFE_PNG_CHUNKS,
  findMetadataChunks,
  parsePngChunks,
} from '../../src/security/png';

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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

function buildChunk(type: string, data: Uint8Array = new Uint8Array(0)): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.byteLength, false);
  for (let i = 0; i < 4; i += 1) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crcInput = chunk.subarray(4, 8 + data.byteLength);
  view.setUint32(8 + data.byteLength, crc32(crcInput), false);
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

function makeIhdrData(width = 1, height = 1): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width, false);
  view.setUint32(4, height, false);
  data[8] = 8; // bit depth
  data[9] = 6; // RGBA
  return data;
}

function buildSyntheticPng(extraChunks: readonly Uint8Array[] = []): Uint8Array {
  const ihdr = buildChunk('IHDR', makeIhdrData(1, 1));
  const idat = buildChunk(
    'IDAT',
    new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]),
  );
  const iend = buildChunk('IEND');
  return concatBytes([PNG_SIGNATURE, ihdr, ...extraChunks, idat, iend]);
}

describe('parsePngChunks and findMetadataChunks', () => {
  it('parses a clean PNG and reports exact chunk types, lengths, and offsets', () => {
    const png = buildSyntheticPng();
    const chunks = parsePngChunks(png);

    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
    expect(chunks[0]?.offset).toBe(8);
    expect(chunks[0]?.length).toBe(13);
    expect(chunks[1]?.offset).toBe(8 + 12 + 13);
    expect(chunks[1]?.length).toBe(9);
    expect(chunks[2]?.offset).toBe(8 + 25 + 21);
    expect(chunks[2]?.length).toBe(0);
    expect(findMetadataChunks(png)).toEqual([]);
  });

  it('detects all injected metadata chunks (eXIf, tEXt, iTXt, zTXt, tIME)', () => {
    const encoder = new TextEncoder();
    const dirtyPng = buildSyntheticPng([
      buildChunk('eXIf', new Uint8Array([0x49, 0x49, 0x2a, 0x00])),
      buildChunk('tEXt', encoder.encode('Author\0Alice')),
      buildChunk('iTXt', encoder.encode('Description\0\0\0\0Secret')),
      buildChunk('zTXt', encoder.encode('Comment\0\0abc')),
      buildChunk('tIME', new Uint8Array([0x07, 0xea, 0x01, 0x02, 0x03, 0x04, 0x05])),
    ]);

    const found = findMetadataChunks(dirtyPng);
    expect(found.map((c) => c.type)).toEqual(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
    for (const chunkType of METADATA_PNG_CHUNKS) {
      expect(SAFE_PNG_CHUNKS.has(chunkType)).toBe(false);
    }
  });

  it('rejects bad signatures, truncated inputs, and invalid chunk structure', () => {
    // Bad signature.
    expect(() => parsePngChunks(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow(/signature/i);

    // Truncated chunk header (less than 12 bytes after signature).
    expect(() =>
      parsePngChunks(concatBytes([PNG_SIGNATURE, new Uint8Array([0, 0, 0, 1, 73])])),
    ).toThrow(/truncated chunk header/i);

    // Truncated chunk payload.
    const badLen = new Uint8Array(16);
    new DataView(badLen.buffer).setUint32(0, 50, false);
    badLen.set([0x49, 0x48, 0x44, 0x52], 4);
    expect(() => parsePngChunks(concatBytes([PNG_SIGNATURE, badLen]))).toThrow(
      /declares 50 bytes/i,
    );

    // Chunk length > PNG max (0x7fffffff).
    const hugeLen = new Uint8Array(12);
    new DataView(hugeLen.buffer).setUint32(0, 0x80000000, false);
    hugeLen.set([0x49, 0x48, 0x44, 0x52], 4);
    expect(() => parsePngChunks(concatBytes([PNG_SIGNATURE, hugeLen]))).toThrow(
      /specification limit/i,
    );

    // Leading non-IHDR chunk.
    expect(() =>
      parsePngChunks(
        concatBytes([PNG_SIGNATURE, buildChunk('IDAT', new Uint8Array([1])), buildChunk('IEND')]),
      ),
    ).toThrow(/first chunk must be IHDR/i);

    // Non-empty IEND chunk.
    expect(() =>
      parsePngChunks(
        concatBytes([
          PNG_SIGNATURE,
          buildChunk('IHDR', makeIhdrData()),
          buildChunk('IEND', new Uint8Array([1])),
        ]),
      ),
    ).toThrow(/IEND chunk must be empty/i);

    // Trailing bytes after IEND.
    expect(() =>
      parsePngChunks(concatBytes([buildSyntheticPng(), new Uint8Array([0xde, 0xad])])),
    ).toThrow(/trailing bytes/i);

    // Missing IEND chunk.
    expect(() =>
      parsePngChunks(concatBytes([PNG_SIGNATURE, buildChunk('IHDR', makeIhdrData())])),
    ).toThrow(/missing terminating IEND/i);

    // Non-alphabetic chunk type byte.
    const badType = buildChunk('IHDR', makeIhdrData());
    badType[4] = 0x31; // '1'
    expect(() => parsePngChunks(concatBytes([PNG_SIGNATURE, badType, buildChunk('IEND')]))).toThrow(
      /non-alphabetic/i,
    );
  });
});
