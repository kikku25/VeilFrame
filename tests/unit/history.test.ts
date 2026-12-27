import { describe, expect, it } from 'vitest';
import { FRAME_PRESETS } from '../../src/core/presets';
import { type RedactionRegion } from '../../src/core/types';
import {
  MAX_HISTORY,
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../../src/state/history';
import { createEditorStore, regionsEqual } from '../../src/state/store';

function makeCanvas(width = 400, height = 300): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeRegion(id: string, overrides: Partial<RedactionRegion> = {}): RedactionRegion {
  return {
    id,
    kind: 'bar',
    x: 10,
    y: 20,
    width: 40,
    height: 30,
    blurRadius: 18,
    pixelSize: 14,
    color: '#000000',
    ...overrides,
  };
}

describe('history', () => {
  it('initializes empty immutable history with default or normalized maxSize', () => {
    const defaultHist = createHistory('a');
    expect(defaultHist.present).toBe('a');
    expect(defaultHist.past).toEqual([]);
    expect(defaultHist.future).toEqual([]);
    expect(defaultHist.maxSize).toBe(MAX_HISTORY);
    expect(canUndo(defaultHist)).toBe(false);
    expect(canRedo(defaultHist)).toBe(false);

    expect(createHistory(0, -5).maxSize).toBe(0);
    expect(createHistory(0, 3.9).maxSize).toBe(3);
    expect(createHistory(0, Number.NaN).maxSize).toBe(MAX_HISTORY);
  });

  it('pushes snapshots, truncates redo branch, and leaves prior states unmutated', () => {
    const h0 = createHistory(0);
    const h1 = pushHistory(h0, 1);
    const h2 = pushHistory(h1, 2);
    const hUndo = undoHistory(h2);
    expect(hUndo.present).toBe(1);
    expect(hUndo.past).toEqual([0]);
    expect(hUndo.future).toEqual([2]);
    expect(canUndo(hUndo)).toBe(true);
    expect(canRedo(hUndo)).toBe(true);

    const hBranched = pushHistory(hUndo, 99);
    expect(hBranched.present).toBe(99);
    expect(hBranched.past).toEqual([0, 1]);
    expect(hBranched.future).toEqual([]);
    expect(canRedo(hBranched)).toBe(false);

    // Original snapshots must remain unchanged.
    expect(h0.past).toEqual([]);
    expect(h2.present).toBe(2);
    expect(hUndo.future).toEqual([2]);
  });

  it('enforces bounded maxSize including maxSize = 0', () => {
    let state = createHistory(0, 3);
    for (let i = 1; i <= 5; i += 1) {
      state = pushHistory(state, i);
    }
    expect(state.present).toBe(5);
    expect(state.past).toEqual([2, 3, 4]);
    expect(state.past).toHaveLength(3);

    const zeroCap = createHistory('a', 0);
    const zeroNext = pushHistory(zeroCap, 'b');
    expect(zeroNext.present).toBe('b');
    expect(zeroNext.past).toEqual([]);
    expect(zeroNext.future).toEqual([]);
    expect(canUndo(zeroNext)).toBe(false);
  });

  it('suppresses duplicates using default Object.is and custom equals (regionsEqual)', () => {
    const numHist = createHistory(42);
    expect(pushHistory(numHist, 42)).toBe(numHist);

    const r1 = makeRegion('r1');
    const regHist = createHistory<readonly RedactionRegion[]>([r1]);
    const sameContentCopy = [makeRegion('r1')];
    expect(pushHistory(regHist, sameContentCopy, regionsEqual)).toBe(regHist);

    const modified = [makeRegion('r1', { x: 15 })];
    const nextRegHist = pushHistory(regHist, modified, regionsEqual);
    expect(nextRegHist).not.toBe(regHist);
    expect(nextRegHist.past).toEqual([[r1]]);
    expect(nextRegHist.present).toEqual(modified);
  });

  it('supports undoHistory and redoHistory boundaries without mutating state', () => {
    const h0 = createHistory('start');
    expect(undoHistory(h0)).toBe(h0);
    expect(redoHistory(h0)).toBe(h0);

    const h1 = pushHistory(h0, 'mid');
    const h2 = pushHistory(h1, 'end');
    const u1 = undoHistory(h2);
    const u2 = undoHistory(u1);
    expect(u2.present).toBe('start');
    expect(u2.future).toEqual(['mid', 'end']);
    expect(undoHistory(u2)).toBe(u2);

    const r1 = redoHistory(u2);
    const r2 = redoHistory(r1);
    expect(r2.present).toBe('end');
    expect(r2.past).toEqual(['start', 'mid']);
    expect(r2.future).toEqual([]);
    expect(redoHistory(r2)).toBe(r2);
  });
});

describe('createEditorStore', () => {
  it('coalesces previewRegions + commitPreviewedRegions into a single undo entry', () => {
    const store = createEditorStore();
    store.setImage(makeCanvas(200, 150), {
      name: 'shot.png',
      width: 200,
      height: 150,
      mimeType: 'image/png',
    });

    const added = store.addRegion({ x: 10, y: 10, width: 40, height: 20 });
    expect(added).not.toBeNull();
    const beforeDrag = store.getState().regions;
    const pastDepthBeforeDrag = store.getState().history.past.length;

    store.previewRegions([{ ...added!, x: 20, y: 15 }]);
    store.previewRegions([{ ...added!, x: 35, y: 25 }]);
    store.previewRegions([{ ...added!, x: 50, y: 30 }]);
    store.commitPreviewedRegions(beforeDrag);

    expect(store.getState().history.past).toHaveLength(pastDepthBeforeDrag + 1);
    expect(store.getState().regions[0]?.x).toBe(50);

    store.undo();
    expect(store.getState().regions[0]?.x).toBe(10);
    expect(store.getState().canRedo).toBe(true);

    store.redo();
    expect(store.getState().regions[0]?.x).toBe(50);
    expect(store.getState().canRedo).toBe(false);

    // No-op commit when preview ends at the original snapshot.
    const unchangedSnapshot = store.getState().regions;
    const depthBeforeNoop = store.getState().history.past.length;
    store.previewRegions([{ ...store.getState().regions[0]!, x: 90 }]);
    store.previewRegions(unchangedSnapshot);
    store.commitPreviewedRegions(unchangedSnapshot);
    expect(store.getState().history.past).toHaveLength(depthBeforeNoop);
  });

  it('supports addRegion, setRegionKind, deleteRegion, applyPreset, zoomBy, and clearImage', () => {
    const store = createEditorStore();
    expect(store.addRegion({ x: 0, y: 0, width: 10, height: 10 })).toBeNull();

    store.setImage(makeCanvas(300, 200), {
      name: 'ui.png',
      width: 300,
      height: 200,
      mimeType: 'image/png',
    });

    const region = store.addRegion({ x: -10, y: 20, width: 50, height: 40 });
    expect(region).not.toBeNull();
    expect(region).toMatchObject({ x: 0, y: 20, width: 40, height: 40, kind: 'bar' });
    expect(store.getState().selectedRegionId).toBe(region!.id);

    store.setRegionKind(region!.id, 'blur');
    expect(store.getState().regions[0]?.kind).toBe('blur');

    const rawPreset = FRAME_PRESETS.find((preset) => preset.id === 'raw')!;
    store.applyPreset(rawPreset);
    expect(store.getState().frame.paddingX).toBe(0);
    expect(store.getState().frame.paddingY).toBe(0);
    expect(store.getState().frame.transparentBg).toBe(true);

    store.zoomBy(2, 1);
    expect(store.getState().zoom).toBe(2);
    store.zoomBy(100);
    expect(store.getState().zoom).toBe(16);
    store.zoomBy(0.0001);
    expect(store.getState().zoom).toBe(0.05);

    store.deleteRegion(region!.id);
    expect(store.getState().regions).toEqual([]);
    expect(store.getState().selectedRegionId).toBeNull();

    store.clearImage();
    expect(store.getState().sourceCanvas).toBeNull();
    expect(store.getState().imageMeta).toBeNull();
    expect(store.getState().regions).toEqual([]);
    expect(store.getState().canUndo).toBe(false);
    expect(store.getState().canRedo).toBe(false);
    expect(store.getState().zoom).toBe('fit');
  });
});
