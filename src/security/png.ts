const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const MAX_PNG_CHUNK_LENGTH = 0x7fffffff;
const CHUNK_OVERHEAD_BYTES = 12;

export const SAFE_PNG_CHUNKS: ReadonlySet<string> = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'sRGB',
  'gAMA',
  'cHRM',
  'pHYs',
  'sBIT',
]);

export const METADATA_PNG_CHUNKS: ReadonlySet<string> = new Set([
  'eXIf',
  'tEXt',
  'iTXt',
  'zTXt',
  'tIME',
]);

export interface PngChunk {
  readonly type: string;
  readonly length: number;
  readonly offset: number;
  readonly crc: number;
}

function isAsciiLetter(byte: number): boolean {
  return (byte >= 0x41 && byte <= 0x5a) || (byte >= 0x61 && byte <= 0x7a);
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PNG_SIGNATURE.length) {
    return false;
  }
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Parses top-level PNG chunks without allocating chunk payloads.
 * Works identically in browsers and Node/Vitest. Throws on invalid,
 * truncated, or trailing-byte-corrupted PNG streams.
 */
export function parsePngChunks(bytes: Uint8Array): PngChunk[] {
  if (!hasPngSignature(bytes)) {
    throw new Error('Invalid PNG: input does not begin with the 8-byte PNG signature.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  let offset = PNG_SIGNATURE.length;
  let sawIend = false;

  while (offset < bytes.byteLength) {
    if (bytes.byteLength - offset < CHUNK_OVERHEAD_BYTES) {
      throw new Error(`Invalid PNG: truncated chunk header at byte offset ${offset}.`);
    }

    const length = view.getUint32(offset, false);
    if (length > MAX_PNG_CHUNK_LENGTH) {
      throw new Error(`Invalid PNG: chunk length ${length} exceeds PNG specification limit.`);
    }

    const remainingDataBytes = bytes.byteLength - offset - CHUNK_OVERHEAD_BYTES;
    if (length > remainingDataBytes) {
      throw new Error(
        `Invalid PNG: chunk at byte offset ${offset} declares ${length} bytes, ` +
          `but only ${remainingDataBytes} bytes remain.`,
      );
    }

    const typeBytes: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const code = view.getUint8(offset + 4 + i);
      if (!isAsciiLetter(code)) {
        throw new Error(`Invalid PNG: non-alphabetic chunk type byte at offset ${offset + 4 + i}.`);
      }
      typeBytes.push(code);
    }

    const type = String.fromCharCode(...typeBytes);
    const crcOffset = offset + 8 + length;
    const crc = view.getUint32(crcOffset, false);

    chunks.push({ type, length, offset, crc });
    offset = crcOffset + 4;

    if (type === 'IEND') {
      if (length !== 0) {
        throw new Error(`Invalid PNG: IEND chunk must be empty, got ${length} bytes.`);
      }
      sawIend = true;
      if (offset !== bytes.byteLength) {
        throw new Error(
          `Invalid PNG: unexpected ${bytes.byteLength - offset} trailing bytes after IEND.`,
        );
      }
      break;
    }
  }

  if (chunks.length === 0 || chunks[0]?.type !== 'IHDR') {
    throw new Error('Invalid PNG: first chunk must be IHDR.');
  }

  if (!sawIend) {
    throw new Error('Invalid PNG: missing terminating IEND chunk.');
  }

  return chunks;
}

/**
 * Returns any known metadata-carrying PNG chunks found in the byte stream.
 */
export function findMetadataChunks(bytes: Uint8Array): PngChunk[] {
  return parsePngChunks(bytes).filter((chunk) => METADATA_PNG_CHUNKS.has(chunk.type));
}
