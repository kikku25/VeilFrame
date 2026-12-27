const DOWNLOAD_REVOKE_DELAY_MS = 1000;
const FALLBACK_FILENAME = 'redacted.png';

export type ExportErrorCode = 'encode-failed' | 'clipboard-unsupported' | 'clipboard-denied';

export class ExportError extends Error {
  readonly code: ExportErrorCode;

  constructor(code: ExportErrorCode, message: string, cause?: unknown) {
    if (cause !== undefined) {
      super(message, { cause });
    } else {
      super(message);
    }
    this.name = 'ExportError';
    this.code = code;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

function sanitizeDownloadFilename(filename: string): string {
  let clean = '';
  for (let i = 0; i < filename.length; i += 1) {
    const code = filename.charCodeAt(i);
    if (code < 0x20 || code === 0x7f || code === 0x2f || code === 0x5c) {
      clean += '-';
    } else {
      clean += filename.charAt(i);
    }
  }
  const trimmed = clean.trim();
  return trimmed.length > 0 ? trimmed : FALLBACK_FILENAME;
}

/**
 * Re-encodes the rendered `<canvas>` into a fresh PNG blob so the output
 * contains only browser-generated image chunks without source metadata.
 */
export function exportToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob === null) {
          reject(new ExportError('encode-failed', 'Failed to encode the canvas as a PNG image.'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    } catch (error) {
      reject(
        new ExportError('encode-failed', 'Failed to encode the canvas as a PNG image.', error),
      );
    }
  });
}

/**
 * Triggers a client-side download for a PNG blob and revokes its object URL
 * after a short macrotask so browsers finish initiating the download cleanly.
 */
export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sanitizeDownloadFilename(filename);
  anchor.rel = 'noopener';
  anchor.hidden = true;

  try {
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, DOWNLOAD_REVOKE_DELAY_MS);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    anchor.remove();
  }
}

/**
 * Writes a PNG blob promise directly into a `ClipboardItem` so transient user
 * activation is preserved in Safari as well as Chromium and Firefox.
 */
export async function copyPngToClipboard(blobPromise: Promise<Blob>): Promise<void> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.clipboard?.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    void blobPromise.catch(() => undefined);
    throw new ExportError(
      'clipboard-unsupported',
      'Image clipboard copy is not supported in this browser. Use Download PNG instead.',
    );
  }

  try {
    const item = new ClipboardItem({ 'image/png': blobPromise });
    await navigator.clipboard.write([item]);
  } catch (error) {
    if (error instanceof ExportError) {
      throw error;
    }
    throw new ExportError(
      'clipboard-denied',
      'Clipboard access was denied by the browser. Use Download PNG instead.',
      error,
    );
  }
}
