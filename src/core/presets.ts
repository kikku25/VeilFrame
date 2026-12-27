import {
  type BackgroundSwatch,
  type FramePreset,
  type FrameSettings,
  type ToolDefaults,
} from './types';

export interface NumericRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const DEFAULT_FRAME_SETTINGS: FrameSettings = {
  paddingX: 32,
  paddingY: 32,
  linkPadding: true,
  cornerRadius: 14,
  background: '#f4f4f5',
  transparentBg: false,
  border: true,
  shadow: false,
};

export const DEFAULT_TOOL_DEFAULTS: ToolDefaults = {
  blurRadius: 18,
  pixelSize: 14,
  barColor: '#000000',
};

export const BLUR_RANGE: NumericRange = { min: 6, max: 48, step: 1 };
export const PIXEL_RANGE: NumericRange = { min: 6, max: 40, step: 1 };
export const PADDING_RANGE: NumericRange = { min: 0, max: 160, step: 2 };
export const RADIUS_RANGE: NumericRange = { min: 0, max: 64, step: 1 };

export const BACKGROUND_SWATCHES: readonly BackgroundSwatch[] = [
  { label: 'Pure White', color: '#ffffff' },
  { label: 'Paper Gray', color: '#f4f4f5' },
  { label: 'Cool Slate', color: '#e4e4e7' },
  { label: 'Soft Mist', color: '#dbeafe' },
  { label: 'Sage Tint', color: '#d9e6df' },
  { label: 'Warm Linen', color: '#f5efe6' },
  { label: 'Graphite', color: '#18181b' },
  { label: 'Obsidian', color: '#09090b' },
];

export const BAR_COLOR_SWATCHES: readonly BackgroundSwatch[] = [
  { label: 'Black', color: '#000000' },
  { label: 'Charcoal', color: '#111827' },
  { label: 'Slate', color: '#374151' },
  { label: 'Paper Gray', color: '#f4f4f5' },
  { label: 'White', color: '#ffffff' },
];

export const FRAME_PRESETS: readonly FramePreset[] = [
  {
    id: 'bug-report',
    label: 'Bug Report',
    settings: {
      paddingX: 32,
      paddingY: 32,
      linkPadding: true,
      cornerRadius: 14,
      background: '#f4f4f5',
      transparentBg: false,
      border: true,
      shadow: false,
    },
  },
  {
    id: 'slack-chat',
    label: 'Slack / Chat',
    settings: {
      paddingX: 20,
      paddingY: 20,
      linkPadding: true,
      cornerRadius: 10,
      background: '#ffffff',
      transparentBg: false,
      border: true,
      shadow: false,
    },
  },
  {
    id: 'presentation',
    label: 'Presentation',
    settings: {
      paddingX: 64,
      paddingY: 48,
      linkPadding: false,
      cornerRadius: 16,
      background: '#f5efe6',
      transparentBg: false,
      border: true,
      shadow: true,
    },
  },
  {
    id: 'tight',
    label: 'Tight',
    settings: {
      paddingX: 12,
      paddingY: 12,
      linkPadding: true,
      cornerRadius: 8,
      background: '#f4f4f5',
      transparentBg: false,
      border: true,
      shadow: false,
    },
  },
  {
    id: 'raw',
    label: 'Raw',
    settings: {
      paddingX: 0,
      paddingY: 0,
      linkPadding: true,
      cornerRadius: 0,
      background: '#f4f4f5',
      transparentBg: true,
      border: false,
      shadow: false,
    },
  },
];
