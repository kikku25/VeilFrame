import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ExportError,
  copyPngToClipboard,
  downloadPngBlob,
  exportToPngBlob,
} from '../../src/security/export';

describe('export security helpers', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('exportToPngBlob', () => {
    it('encodes canvas as image/png', async () => {
      const expected = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
      const canvas = {
        toBlob: vi.fn((cb: BlobCallback, mime?: string) => {
          expect(mime).toBe('image/png');
          cb(expected);
        }),
      } as unknown as HTMLCanvasElement;

      await expect(exportToPngBlob(canvas)).resolves.toBe(expected);
    });

    it('rejects with ExportError encode-failed when toBlob yields null', async () => {
      const canvas = {
        toBlob: vi.fn((cb: BlobCallback) => {
          cb(null);
        }),
      } as unknown as HTMLCanvasElement;

      await expect(exportToPngBlob(canvas)).rejects.toMatchObject({
        name: 'ExportError',
        code: 'encode-failed',
      });
    });

    it('wraps thrown canvas errors as ExportError encode-failed', async () => {
      const canvas = {
        toBlob: vi.fn(() => {
          throw new Error('tainted');
        }),
      } as unknown as HTMLCanvasElement;

      await expect(exportToPngBlob(canvas)).rejects.toBeInstanceOf(ExportError);
      await expect(exportToPngBlob(canvas)).rejects.toMatchObject({ code: 'encode-failed' });
    });
  });

  describe('downloadPngBlob', () => {
    it('sanitizes filename, clicks hidden anchor, removes it, and revokes URL after delay', () => {
      vi.useFakeTimers();
      const createObjectURL = vi.fn(() => 'blob:test-url');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

      let capturedDownload = '';
      let capturedRel = '';
      let capturedHidden: boolean | string = false;
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        capturedDownload = this.download;
        capturedRel = this.rel;
        capturedHidden = this.hidden;
      });

      const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
      downloadPngBlob(blob, 'a/b\\c\nname.png');

      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(capturedDownload).toBe('a-b-c-name.png');
      expect(capturedRel).toBe('noopener');
      expect(capturedHidden).toBe(true);
      expect(document.body.querySelector('a')).toBeNull();
      expect(revokeObjectURL).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1000);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-url');
    });

    it('falls back to redacted.png for whitespace filenames and revokes URL immediately on throw', () => {
      const createObjectURL = vi.fn(() => 'blob:err-url');
      const revokeObjectURL = vi.fn();
      vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
        throw new Error('blocked');
      });

      const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
      expect(() => downloadPngBlob(blob, '   ')).toThrow('blocked');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:err-url');
      expect(document.body.querySelector('a')).toBeNull();
    });
  });

  describe('copyPngToClipboard', () => {
    it('throws clipboard-unsupported and swallows blob rejection when API is absent', async () => {
      vi.stubGlobal('navigator', {});
      const rejectedBlob = Promise.reject(new Error('late failure'));

      await expect(copyPngToClipboard(rejectedBlob)).rejects.toMatchObject({
        code: 'clipboard-unsupported',
      });
    });

    it('writes a ClipboardItem carrying the PNG promise directly', async () => {
      const write = vi.fn().mockResolvedValue(undefined);
      class MockClipboardItem {
        readonly items: Record<string, unknown>;
        constructor(items: Record<string, unknown>) {
          this.items = items;
        }
      }
      vi.stubGlobal('navigator', { clipboard: { write } });
      vi.stubGlobal('ClipboardItem', MockClipboardItem);

      const blobPromise = Promise.resolve(new Blob([new Uint8Array([1])], { type: 'image/png' }));
      await expect(copyPngToClipboard(blobPromise)).resolves.toBeUndefined();
      expect(write).toHaveBeenCalledTimes(1);
    });

    it('maps clipboard permission errors to ExportError clipboard-denied', async () => {
      const write = vi.fn().mockRejectedValue(new Error('permission denied'));
      class MockClipboardItem {
        constructor(_items: Record<string, unknown>) {}
      }
      vi.stubGlobal('navigator', { clipboard: { write } });
      vi.stubGlobal('ClipboardItem', MockClipboardItem);

      const blobPromise = Promise.resolve(new Blob([new Uint8Array([1])], { type: 'image/png' }));
      await expect(copyPngToClipboard(blobPromise)).rejects.toMatchObject({
        code: 'clipboard-denied',
      });
    });
  });
});
