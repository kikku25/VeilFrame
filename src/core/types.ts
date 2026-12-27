export type RedactionKind = 'bar' | 'blur' | 'pixelate';

export type EditorTool = RedactionKind | 'select';

export type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export type ExportScale = 1 | 2;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Canonical redaction region stored in integer natural source-image pixels.
 * Invariant: 0 <= x, 0 <= y, x + width <= naturalWidth, y + height <= naturalHeight.
 */
export interface RedactionRegion extends Rect {
  readonly id: string;
  readonly kind: RedactionKind;
  /** Separable 3-pass box-blur radius in source pixels (6..48). */
  readonly blurRadius: number;
  /** Pixelation mosaic tile size in source pixels (6..40). */
  readonly pixelSize: number;
  /** Opaque #RRGGBB color used for solid bar redaction (alpha is always forced to 255). */
  readonly color: string;
}

export interface ToolDefaults {
  readonly blurRadius: number;
  readonly pixelSize: number;
  readonly barColor: string;
}

export interface FrameSettings {
  readonly paddingX: number;
  readonly paddingY: number;
  readonly linkPadding: boolean;
  readonly cornerRadius: number;
  readonly background: string;
  readonly transparentBg: boolean;
  readonly border: boolean;
  readonly shadow: boolean;
}

export interface FramePreset {
  readonly id: string;
  readonly label: string;
  readonly settings: Partial<FrameSettings>;
}

export interface BackgroundSwatch {
  readonly label: string;
  readonly color: string;
}

export interface ViewportTransform {
  /** CSS pixels per output-canvas pixel. */
  readonly scale: number;
  /** Top-left offset of the framed output inside the stage canvas (CSS px). */
  readonly offsetX: number;
  readonly offsetY: number;
  /** Total framed output width/height in logical 1x pixels (before exportScale). */
  readonly outputWidth: number;
  readonly outputHeight: number;
  /** Logical 1x screenshot padding offset inside outputWidth/outputHeight. */
  readonly imageOffsetX: number;
  readonly imageOffsetY: number;
}

export interface LoadedImageMeta {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: string;
}
