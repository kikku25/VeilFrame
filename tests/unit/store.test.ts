import { describe, expect, it, vi } from 'vitest';
import { FRAME_PRESETS } from '../../src/core/presets';
import { createEditorStore } from '../../src/state/store';

function makeCanvas(width = 800, height = 600): HTMLCanvasElement {
  return { width, height } as HTMLCanvasElement;
}

describe('editor store', () => {
  it('manages image lifecycle, listeners, and toast notifications', () => {
    const store = createEditorStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.setImage(makeCanvas(640, 480), {
      name: 'shot.png',
      width: 640,
      height: 480,
      mimeType: 'image/png',
    });
    expect(store.getState().imageMeta?.name).toBe('shot.png');
    expect(listener).toHaveBeenCalledTimes(1);

    store.showToast('Saved', 'success');
    const toastId = store.getState().toast?.id;
    expect(store.getState().toast?.message).toBe('Saved');
    store.clearToast(9999);
    expect(store.getState().toast).not.toBeNull();
    store.clearToast(toastId);
    expect(store.getState().toast).toBeNull();

    unsubscribe();
    store.setPrivacyOpen(true);
    expect(store.getState().privacyOpen).toBe(true);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('adds, updates, switches kind, clears, undoes, and redoes regions', () => {
    const store = createEditorStore();
    expect(store.addRegion({ x: 0, y: 0, width: 10, height: 10 })).toBeNull();

    store.setImage(makeCanvas(400, 300), {
      name: 'a.png',
      width: 400,
      height: 300,
      mimeType: 'image/png',
    });

    store.setTool('blur');
    const added = store.addRegion({ x: -10, y: 20, width: 100, height: 50 });
    expect(added).not.toBeNull();
    expect(added?.x).toBe(0);
    expect(added?.kind).toBe('blur');

    store.updateSelectedRegionParams({ blurRadius: 99, pixelSize: 2, barColor: '#ABCDEF' });
    const updated = store.getState().regions[0]!;
    expect(updated.blurRadius).toBe(48);
    expect(updated.pixelSize).toBe(6);
    expect(updated.color).toBe('#abcdef');

    // Invalid hex falls back to existing color
    store.updateSelectedRegionParams({ barColor: 'not-a-color' });
    expect(store.getState().toolDefaults.barColor).toBe('#abcdef');

    store.setHoveredRegion(updated.id);
    expect(store.getState().hoveredRegionId).toBe(updated.id);

    store.setRegionKind(updated.id, 'pixelate');
    expect(store.getState().regions[0]?.kind).toBe('pixelate');

    store.clearRegions();
    expect(store.getState().regions).toHaveLength(0);
    expect(store.getState().canUndo).toBe(true);

    store.undo();
    expect(store.getState().regions).toHaveLength(1);
    store.redo();
    expect(store.getState().regions).toHaveLength(0);
  });

  it('handles frame linking, presets, export scale, zoom, pan, and compare', () => {
    const store = createEditorStore();
    store.setFrame({ paddingX: 40 });
    expect(store.getState().frame.paddingX).toBe(40);
    expect(store.getState().frame.paddingY).toBe(40);

    store.setFrame({ paddingY: 24 });
    expect(store.getState().frame.paddingX).toBe(24);

    store.setFrame({ linkPadding: false });
    store.setFrame({ paddingX: 999, paddingY: -5, cornerRadius: 999, background: '#112233' });
    expect(store.getState().frame.paddingX).toBe(160);
    expect(store.getState().frame.paddingY).toBe(0);
    expect(store.getState().frame.cornerRadius).toBe(64);
    expect(store.getState().frame.background).toBe('#112233');

    // Identical frame update is a no-op
    const listener = vi.fn();
    store.subscribe(listener);
    store.setFrame({ background: '#112233' });
    expect(listener).not.toHaveBeenCalled();

    const raw = FRAME_PRESETS.find((preset) => preset.id === 'raw')!;
    store.applyPreset(raw);
    expect(store.getState().frame.transparentBg).toBe(true);

    store.setExportScale(2);
    expect(store.getState().exportScale).toBe(2);

    store.setZoom(1.5);
    store.zoomBy(2);
    expect(store.getState().zoom).toBe(3);
    store.setPan({ x: 12, y: -8 });
    expect(store.getState().pan).toEqual({ x: 12, y: -8 });
    store.resetView();
    expect(store.getState().zoom).toBe('fit');
    expect(store.getState().pan).toEqual({ x: 0, y: 0 });

    store.setComparing(true);
    expect(store.getState().comparing).toBe(true);
  });

  it('commits no-op preview cleanly without growing undo history', () => {
    const store = createEditorStore();
    store.setImage(makeCanvas(400, 300), {
      name: 'b.png',
      width: 400,
      height: 300,
      mimeType: 'image/png',
    });
    const r = store.addRegion({ x: 10, y: 10, width: 40, height: 30 })!;
    const before = store.getState().regions;
    const pastBefore = store.getState().history.past.length;

    store.previewRegions(before);
    store.commitPreviewedRegions(before);
    expect(store.getState().history.past.length).toBe(pastBefore);

    store.selectRegion(r.id);
    store.selectRegion('does-not-exist');
    expect(store.getState().selectedRegionId).toBeNull();
  });
});
