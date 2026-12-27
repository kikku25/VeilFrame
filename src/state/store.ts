import {
  BLUR_RANGE,
  DEFAULT_FRAME_SETTINGS,
  DEFAULT_TOOL_DEFAULTS,
  PADDING_RANGE,
  PIXEL_RANGE,
  RADIUS_RANGE,
} from '../core/presets';
import { clampRect } from '../core/redact';
import {
  type EditorTool,
  type ExportScale,
  type FramePreset,
  type FrameSettings,
  type LoadedImageMeta,
  type Point,
  type Rect,
  type RedactionKind,
  type RedactionRegion,
  type ToolDefaults,
} from '../core/types';
import {
  type HistoryState,
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';

export type ToastKind = 'info' | 'success' | 'error';

export interface ToastState {
  readonly message: string;
  readonly kind: ToastKind;
  readonly id: number;
}

export interface RegionParamPatch {
  readonly blurRadius?: number;
  readonly pixelSize?: number;
  readonly barColor?: string;
}

export interface EditorState {
  readonly sourceCanvas: HTMLCanvasElement | null;
  readonly imageMeta: LoadedImageMeta | null;
  readonly history: HistoryState<readonly RedactionRegion[]>;
  readonly regions: readonly RedactionRegion[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly selectedRegionId: string | null;
  readonly hoveredRegionId: string | null;
  readonly activeTool: EditorTool;
  readonly toolDefaults: ToolDefaults;
  readonly frame: FrameSettings;
  readonly exportScale: ExportScale;
  readonly zoom: number | 'fit';
  readonly pan: Point;
  readonly comparing: boolean;
  readonly privacyOpen: boolean;
  readonly toast: ToastState | null;
}

export type EditorListener = (state: EditorState) => void;

export interface EditorStore {
  getState(): EditorState;
  subscribe(listener: EditorListener): () => void;
  setImage(canvas: HTMLCanvasElement, meta: LoadedImageMeta): void;
  clearImage(): void;
  setTool(tool: EditorTool): void;
  selectRegion(id: string | null): void;
  setHoveredRegion(id: string | null): void;
  commitRegions(next: readonly RedactionRegion[]): void;
  previewRegions(next: readonly RedactionRegion[]): void;
  commitPreviewedRegions(beforeSnapshot: readonly RedactionRegion[]): void;
  addRegion(rect: Rect): RedactionRegion | null;
  updateSelectedRegionParams(patch: RegionParamPatch): void;
  setRegionKind(id: string, kind: RedactionKind): void;
  deleteRegion(id: string): void;
  clearRegions(): void;
  undo(): void;
  redo(): void;
  setFrame(patch: Partial<FrameSettings>): void;
  applyPreset(preset: FramePreset): void;
  setExportScale(scale: ExportScale): void;
  setZoom(zoom: number | 'fit'): void;
  zoomBy(factor: number, baseScale?: number): void;
  resetView(): void;
  setPan(pan: Point): void;
  setComparing(value: boolean): void;
  setPrivacyOpen(value: boolean): void;
  showToast(message: string, kind?: ToastKind): void;
  clearToast(id?: number): void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 16;
const STRICT_HEX_REGEX = /^#[0-9a-fA-F]{6}$/;

let fallbackRegionCounter = 0;

function generateRegionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackRegionCounter += 1;
  return `region-${fallbackRegionCounter}`;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.max(min, Math.min(max, value));
}

function sanitizeOpaqueHex(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (STRICT_HEX_REGEX.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return fallback;
}

function cloneRegions(regions: readonly RedactionRegion[]): readonly RedactionRegion[] {
  return regions.map((region) => ({ ...region }));
}

export function regionsEqual(
  a: readonly RedactionRegion[],
  b: readonly RedactionRegion[],
): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (left === undefined || right === undefined) {
      return false;
    }
    if (
      left.id !== right.id ||
      left.kind !== right.kind ||
      left.x !== right.x ||
      left.y !== right.y ||
      left.width !== right.width ||
      left.height !== right.height ||
      left.blurRadius !== right.blurRadius ||
      left.pixelSize !== right.pixelSize ||
      left.color !== right.color
    ) {
      return false;
    }
  }
  return true;
}

function resolveExistingId(id: string | null, regions: readonly RedactionRegion[]): string | null {
  if (id === null) {
    return null;
  }
  return regions.some((region) => region.id === id) ? id : null;
}

function createHistoryDerivedFields(history: HistoryState<readonly RedactionRegion[]>): {
  readonly history: HistoryState<readonly RedactionRegion[]>;
  readonly regions: readonly RedactionRegion[];
  readonly canUndo: boolean;
  readonly canRedo: boolean;
} {
  return {
    history,
    regions: history.present,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
  };
}

function normalizeFrameSettings(
  current: FrameSettings,
  patch: Partial<FrameSettings>,
): FrameSettings {
  const linkPadding = patch.linkPadding ?? current.linkPadding;
  let paddingX =
    patch.paddingX !== undefined
      ? Math.round(clamp(patch.paddingX, PADDING_RANGE.min, PADDING_RANGE.max))
      : current.paddingX;
  let paddingY =
    patch.paddingY !== undefined
      ? Math.round(clamp(patch.paddingY, PADDING_RANGE.min, PADDING_RANGE.max))
      : current.paddingY;

  if (linkPadding) {
    if (patch.paddingY !== undefined && patch.paddingX === undefined) {
      paddingX = paddingY;
    } else {
      paddingY = paddingX;
    }
  }

  const cornerRadius =
    patch.cornerRadius !== undefined
      ? Math.round(clamp(patch.cornerRadius, RADIUS_RANGE.min, RADIUS_RANGE.max))
      : current.cornerRadius;

  const background =
    patch.background !== undefined
      ? sanitizeOpaqueHex(patch.background, current.background)
      : current.background;

  return {
    paddingX,
    paddingY,
    linkPadding,
    cornerRadius,
    background,
    transparentBg: patch.transparentBg ?? current.transparentBg,
    border: patch.border ?? current.border,
    shadow: patch.shadow ?? current.shadow,
  };
}

function frameEquals(a: FrameSettings, b: FrameSettings): boolean {
  return (
    a.paddingX === b.paddingX &&
    a.paddingY === b.paddingY &&
    a.linkPadding === b.linkPadding &&
    a.cornerRadius === b.cornerRadius &&
    a.background === b.background &&
    a.transparentBg === b.transparentBg &&
    a.border === b.border &&
    a.shadow === b.shadow
  );
}

/**
 * Creates an ephemeral in-memory pub/sub store for VeilFrame.
 * Zero persistence (no localStorage, sessionStorage, cookies, or IndexedDB).
 */
export function createEditorStore(): EditorStore {
  const listeners = new Set<EditorListener>();
  let nextToastId = 0;

  const initialHistory = createHistory<readonly RedactionRegion[]>([]);
  let state: EditorState = {
    sourceCanvas: null,
    imageMeta: null,
    ...createHistoryDerivedFields(initialHistory),
    selectedRegionId: null,
    hoveredRegionId: null,
    activeTool: 'bar',
    toolDefaults: { ...DEFAULT_TOOL_DEFAULTS },
    frame: { ...DEFAULT_FRAME_SETTINGS },
    exportScale: 1,
    zoom: 'fit',
    pan: { x: 0, y: 0 },
    comparing: false,
    privacyOpen: false,
    toast: null,
  };

  function emit(nextState: EditorState): void {
    state = nextState;
    for (const listener of listeners) {
      listener(state);
    }
  }

  function applyHistory(nextHistory: HistoryState<readonly RedactionRegion[]>): void {
    emit({
      ...state,
      ...createHistoryDerivedFields(nextHistory),
      selectedRegionId: resolveExistingId(state.selectedRegionId, nextHistory.present),
      hoveredRegionId: resolveExistingId(state.hoveredRegionId, nextHistory.present),
    });
  }

  return {
    getState(): EditorState {
      return state;
    },

    subscribe(listener: EditorListener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    setImage(canvas: HTMLCanvasElement, meta: LoadedImageMeta): void {
      const emptyHistory = createHistory<readonly RedactionRegion[]>([]);
      emit({
        ...state,
        sourceCanvas: canvas,
        imageMeta: { ...meta },
        ...createHistoryDerivedFields(emptyHistory),
        selectedRegionId: null,
        hoveredRegionId: null,
        zoom: 'fit',
        pan: { x: 0, y: 0 },
        comparing: false,
        privacyOpen: false,
      });
    },

    clearImage(): void {
      if (state.sourceCanvas === null && state.imageMeta === null) {
        return;
      }
      const emptyHistory = createHistory<readonly RedactionRegion[]>([]);
      emit({
        ...state,
        sourceCanvas: null,
        imageMeta: null,
        ...createHistoryDerivedFields(emptyHistory),
        selectedRegionId: null,
        hoveredRegionId: null,
        zoom: 'fit',
        pan: { x: 0, y: 0 },
        comparing: false,
      });
    },

    setTool(tool: EditorTool): void {
      if (state.activeTool === tool) {
        return;
      }
      emit({ ...state, activeTool: tool });
    },

    selectRegion(id: string | null): void {
      const resolved = resolveExistingId(id, state.regions);
      if (state.selectedRegionId === resolved) {
        return;
      }
      emit({ ...state, selectedRegionId: resolved });
    },

    setHoveredRegion(id: string | null): void {
      const resolved = resolveExistingId(id, state.regions);
      if (state.hoveredRegionId === resolved) {
        return;
      }
      emit({ ...state, hoveredRegionId: resolved });
    },

    commitRegions(next: readonly RedactionRegion[]): void {
      const cloned = cloneRegions(next);
      const nextHistory = pushHistory(state.history, cloned, regionsEqual);
      if (nextHistory === state.history) {
        return;
      }
      applyHistory(nextHistory);
    },

    previewRegions(next: readonly RedactionRegion[]): void {
      const cloned = cloneRegions(next);
      if (regionsEqual(state.history.present, cloned)) {
        return;
      }
      const previewHistory: HistoryState<readonly RedactionRegion[]> = {
        ...state.history,
        present: cloned,
      };
      applyHistory(previewHistory);
    },

    commitPreviewedRegions(beforeSnapshot: readonly RedactionRegion[]): void {
      const before = cloneRegions(beforeSnapshot);
      const after = cloneRegions(state.history.present);
      if (regionsEqual(before, after)) {
        return;
      }
      const baseHistory: HistoryState<readonly RedactionRegion[]> = {
        ...state.history,
        present: before,
      };
      const committedHistory = pushHistory(baseHistory, after, regionsEqual);
      applyHistory(committedHistory);
    },

    addRegion(rect: Rect): RedactionRegion | null {
      const meta = state.imageMeta;
      if (meta === null) {
        return null;
      }

      const bounds = clampRect(rect, meta.width, meta.height);
      if (bounds.width <= 0 || bounds.height <= 0) {
        return null;
      }

      const kind: RedactionKind = state.activeTool === 'select' ? 'bar' : state.activeTool;
      const newRegion: RedactionRegion = {
        id: generateRegionId(),
        kind,
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        blurRadius: state.toolDefaults.blurRadius,
        pixelSize: state.toolDefaults.pixelSize,
        color: state.toolDefaults.barColor,
      };

      const nextRegions = [...cloneRegions(state.regions), newRegion];
      const nextHistory = pushHistory(state.history, nextRegions, regionsEqual);
      emit({
        ...state,
        ...createHistoryDerivedFields(nextHistory),
        selectedRegionId: newRegion.id,
        hoveredRegionId: resolveExistingId(state.hoveredRegionId, nextHistory.present),
      });
      return newRegion;
    },

    updateSelectedRegionParams(patch: RegionParamPatch): void {
      const nextDefaults: ToolDefaults = {
        blurRadius:
          patch.blurRadius !== undefined
            ? Math.round(clamp(patch.blurRadius, BLUR_RANGE.min, BLUR_RANGE.max))
            : state.toolDefaults.blurRadius,
        pixelSize:
          patch.pixelSize !== undefined
            ? Math.round(clamp(patch.pixelSize, PIXEL_RANGE.min, PIXEL_RANGE.max))
            : state.toolDefaults.pixelSize,
        barColor:
          patch.barColor !== undefined
            ? sanitizeOpaqueHex(patch.barColor, state.toolDefaults.barColor)
            : state.toolDefaults.barColor,
      };

      const defaultsChanged =
        nextDefaults.blurRadius !== state.toolDefaults.blurRadius ||
        nextDefaults.pixelSize !== state.toolDefaults.pixelSize ||
        nextDefaults.barColor !== state.toolDefaults.barColor;

      if (state.selectedRegionId === null) {
        if (defaultsChanged) {
          emit({ ...state, toolDefaults: nextDefaults });
        }
        return;
      }

      const targetId = state.selectedRegionId;
      const nextRegions = state.regions.map((region) => {
        if (region.id !== targetId) {
          return { ...region };
        }
        return {
          ...region,
          blurRadius: patch.blurRadius !== undefined ? nextDefaults.blurRadius : region.blurRadius,
          pixelSize: patch.pixelSize !== undefined ? nextDefaults.pixelSize : region.pixelSize,
          color: patch.barColor !== undefined ? nextDefaults.barColor : region.color,
        };
      });

      const nextHistory = pushHistory(state.history, nextRegions, regionsEqual);
      if (nextHistory === state.history && !defaultsChanged) {
        return;
      }

      emit({
        ...state,
        toolDefaults: nextDefaults,
        ...createHistoryDerivedFields(nextHistory),
      });
    },

    setRegionKind(id: string, kind: RedactionKind): void {
      const existing = state.regions.find((region) => region.id === id);
      if (existing === undefined || existing.kind === kind) {
        return;
      }
      const nextRegions = state.regions.map((region) =>
        region.id === id ? { ...region, kind } : { ...region },
      );
      const nextHistory = pushHistory(state.history, nextRegions, regionsEqual);
      applyHistory(nextHistory);
    },

    deleteRegion(id: string): void {
      const nextRegions = state.regions.filter((region) => region.id !== id).map((r) => ({ ...r }));
      if (nextRegions.length === state.regions.length) {
        return;
      }
      const nextHistory = pushHistory(state.history, nextRegions, regionsEqual);
      applyHistory(nextHistory);
    },

    clearRegions(): void {
      if (state.regions.length === 0) {
        return;
      }
      const nextHistory = pushHistory(state.history, [], regionsEqual);
      applyHistory(nextHistory);
    },

    undo(): void {
      const nextHistory = undoHistory(state.history);
      if (nextHistory === state.history) {
        return;
      }
      applyHistory(nextHistory);
    },

    redo(): void {
      const nextHistory = redoHistory(state.history);
      if (nextHistory === state.history) {
        return;
      }
      applyHistory(nextHistory);
    },

    setFrame(patch: Partial<FrameSettings>): void {
      const nextFrame = normalizeFrameSettings(state.frame, patch);
      if (frameEquals(state.frame, nextFrame)) {
        return;
      }
      emit({ ...state, frame: nextFrame });
    },

    applyPreset(preset: FramePreset): void {
      const nextFrame = normalizeFrameSettings(state.frame, preset.settings);
      if (frameEquals(state.frame, nextFrame)) {
        return;
      }
      emit({ ...state, frame: nextFrame });
    },

    setExportScale(scale: ExportScale): void {
      if (state.exportScale === scale) {
        return;
      }
      emit({ ...state, exportScale: scale });
    },

    setZoom(zoom: number | 'fit'): void {
      if (zoom === 'fit') {
        if (state.zoom === 'fit' && state.pan.x === 0 && state.pan.y === 0) {
          return;
        }
        emit({ ...state, zoom: 'fit', pan: { x: 0, y: 0 } });
        return;
      }

      const nextZoom = Number(clamp(zoom, MIN_ZOOM, MAX_ZOOM).toFixed(4));
      if (state.zoom === nextZoom) {
        return;
      }
      emit({ ...state, zoom: nextZoom });
    },

    zoomBy(factor: number, baseScale?: number): void {
      if (!Number.isFinite(factor) || factor <= 0) {
        return;
      }
      const currentScale =
        baseScale !== undefined && Number.isFinite(baseScale) && baseScale > 0
          ? baseScale
          : state.zoom === 'fit'
            ? 1
            : state.zoom;
      const nextZoom = Number(clamp(currentScale * factor, MIN_ZOOM, MAX_ZOOM).toFixed(4));
      if (state.zoom === nextZoom) {
        return;
      }
      emit({ ...state, zoom: nextZoom });
    },

    resetView(): void {
      if (state.zoom === 'fit' && state.pan.x === 0 && state.pan.y === 0) {
        return;
      }
      emit({ ...state, zoom: 'fit', pan: { x: 0, y: 0 } });
    },

    setPan(pan: Point): void {
      const nextX = Number.isFinite(pan.x) ? Math.round(pan.x) : 0;
      const nextY = Number.isFinite(pan.y) ? Math.round(pan.y) : 0;
      if (state.pan.x === nextX && state.pan.y === nextY) {
        return;
      }
      emit({ ...state, pan: { x: nextX, y: nextY } });
    },

    setComparing(value: boolean): void {
      if (state.comparing === value) {
        return;
      }
      emit({ ...state, comparing: value });
    },

    setPrivacyOpen(value: boolean): void {
      if (state.privacyOpen === value) {
        return;
      }
      emit({ ...state, privacyOpen: value });
    },

    showToast(message: string, kind: ToastKind = 'info'): void {
      nextToastId += 1;
      emit({
        ...state,
        toast: { message, kind, id: nextToastId },
      });
    },

    clearToast(id?: number): void {
      if (state.toast === null) {
        return;
      }
      if (id !== undefined && state.toast.id !== id) {
        return;
      }
      emit({ ...state, toast: null });
    },
  };
}
