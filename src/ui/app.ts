import { buildRedactedCanvas, renderFramedCanvas, renderStage } from '../core/compositor';
import {
  MIN_REGION_SIZE,
  cursorForHandle,
  hitTestHandle,
  hitTestRegion,
  moveRect,
  normalizeRect,
  nudgeRect,
  resizeRect,
} from '../core/geometry';
import {
  BACKGROUND_SWATCHES,
  BAR_COLOR_SWATCHES,
  BLUR_RANGE,
  FRAME_PRESETS,
  PADDING_RANGE,
  PIXEL_RANGE,
  RADIUS_RANGE,
} from '../core/presets';
import { SAMPLE_IMAGE_NAME, createSampleScreenshotCanvas } from '../core/sample';
import {
  type EditorTool,
  type ExportScale,
  type FramePreset,
  type FrameSettings,
  type HandleId,
  type Point,
  type Rect,
  type RedactionKind,
  type RedactionRegion,
  type ViewportTransform,
} from '../core/types';
import {
  clientToImagePoint,
  computeFrameDimensions,
  computeViewportTransform,
} from '../core/viewport';
import { copyPngToClipboard, downloadPngBlob, exportToPngBlob } from '../security/export';
import { buildExportFilename, ingestImageFile } from '../security/ingest';
import {
  type EditorState,
  type EditorStore,
  type ToastState,
  createEditorStore,
} from '../state/store';
import { type IconName, createIconElement } from './icons';

export interface MountedApp {
  readonly store: EditorStore;
  readonly destroy: () => void;
}

type Interaction =
  | {
      readonly kind: 'draw';
      readonly pointerId: number;
      readonly startImg: Point;
      currentImg: Point;
    }
  | {
      readonly kind: 'move';
      readonly pointerId: number;
      readonly regionId: string;
      readonly startImg: Point;
      readonly initialRect: Rect;
      readonly beforeSnapshot: readonly RedactionRegion[];
    }
  | {
      readonly kind: 'resize';
      readonly pointerId: number;
      readonly regionId: string;
      readonly handle: HandleId;
      readonly startImg: Point;
      readonly initialRect: Rect;
      readonly beforeSnapshot: readonly RedactionRegion[];
    }
  | {
      readonly kind: 'pan';
      readonly pointerId: number;
      readonly startClientX: number;
      readonly startClientY: number;
      readonly initialPan: Point;
    };

interface SliderControl {
  readonly row: HTMLDivElement;
  readonly labelText: HTMLSpanElement;
  readonly valueText: HTMLSpanElement;
  readonly input: HTMLInputElement;
}

interface ToggleControl {
  readonly row: HTMLDivElement;
  readonly button: HTMLButtonElement;
}

interface SwatchEntry {
  readonly color: string;
  readonly button: HTMLButtonElement;
}

interface PresetEntry {
  readonly preset: FramePreset;
  readonly button: HTMLButtonElement;
}

interface ToolEntry {
  readonly tool: EditorTool;
  readonly button: HTMLButtonElement;
}

const STRICT_HEX_REGEX = /^#[0-9a-fA-F]{6}$/;
const ZOOM_STEP_FACTOR = 1.25;
const TOAST_AUTO_DISMISS_MS = 3600;
const STAGE_MARGIN_CSS = 12;
const HANDLE_HIT_RADIUS_CSS = 10;
const ACCEPTED_FILE_INPUT = 'image/png,image/jpeg,image/webp';
const PRIVACY_POPOVER_ID = 'vf-privacy-popover';

const KIND_ORDER: readonly RedactionKind[] = ['bar', 'blur', 'pixelate'];

const KIND_LABELS: Readonly<Record<RedactionKind, string>> = {
  bar: 'Solid Bar',
  blur: 'Blur',
  pixelate: 'Pixelate',
};

const TOOL_LABELS: Readonly<Record<EditorTool, string>> = {
  bar: 'Bar',
  blur: 'Blur',
  pixelate: 'Pixelate',
  select: 'Select',
};

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className !== undefined && className.length > 0) {
    el.className = className;
  }
  if (text !== undefined) {
    el.textContent = text;
  }
  return el;
}

function makeButton(
  className: string,
  options?: {
    readonly testId?: string;
    readonly ariaLabel?: string;
    readonly title?: string;
    readonly icon?: IconName;
    readonly iconClass?: string;
    readonly label?: string;
  },
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className;

  if (options?.testId !== undefined) {
    btn.dataset.testid = options.testId;
  }
  if (options?.ariaLabel !== undefined) {
    btn.setAttribute('aria-label', options.ariaLabel);
  }
  if (options?.title !== undefined) {
    btn.title = options.title;
  }
  if (options?.icon !== undefined) {
    btn.appendChild(createIconElement(options.icon, options.iconClass));
  }
  if (options?.label !== undefined) {
    const span = makeEl('span', undefined, options.label);
    btn.appendChild(span);
  }

  return btn;
}

function makeSliderControl(
  label: string,
  range: { readonly min: number; readonly max: number; readonly step: number },
  testId?: string,
): SliderControl {
  const row = makeEl('div', 'vf-control-row');
  const labelRow = makeEl('div', 'vf-control-label');
  const labelText = makeEl('span', undefined, label);
  const valueText = makeEl('span', 'vf-control-value', `${range.min} px`);
  labelRow.append(labelText, valueText);

  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'vf-slider';
  input.min = String(range.min);
  input.max = String(range.max);
  input.step = String(range.step);
  input.setAttribute('aria-label', label);
  if (testId !== undefined) {
    input.dataset.testid = testId;
  }

  row.append(labelRow, input);
  return { row, labelText, valueText, input };
}

function makeToggleControl(label: string, testId: string): ToggleControl {
  const row = makeEl('div', 'vf-toggle-row');
  const labelEl = makeEl('span', undefined, label);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vf-toggle';
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', 'false');
  button.setAttribute('aria-label', label);
  button.dataset.testid = testId;

  row.append(labelEl, button);
  row.addEventListener('click', (event) => {
    if (event.target === button) {
      return;
    }
    button.click();
  });

  return { row, button };
}

function nextRedactionKind(kind: RedactionKind): RedactionKind {
  const idx = KIND_ORDER.indexOf(kind);
  return KIND_ORDER[(idx + 1) % KIND_ORDER.length] ?? 'bar';
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    return true;
  }
  if (target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLSelectElement) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return false;
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    const type = target.type.toLowerCase();
    return type !== 'range' && type !== 'color' && type !== 'button' && type !== 'checkbox';
  }
  if (target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) {
    return true;
  }
  return false;
}

function hasFileTransfer(dataTransfer: DataTransfer | null): boolean {
  if (dataTransfer === null) {
    return false;
  }
  return Array.from(dataTransfer.types).includes('Files');
}

function frameMatchesPreset(frame: FrameSettings, preset: FramePreset): boolean {
  const entries = Object.entries(preset.settings) as ReadonlyArray<
    [keyof FrameSettings, FrameSettings[keyof FrameSettings]]
  >;
  for (const [key, value] of entries) {
    if (frame[key] !== value) {
      return false;
    }
  }
  return true;
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }
  return 'An unexpected error occurred while processing the image.';
}

function getSelectedRegion(state: EditorState): RedactionRegion | null {
  if (state.selectedRegionId === null) {
    return null;
  }
  return state.regions.find((region) => region.id === state.selectedRegionId) ?? null;
}

function buildHintItem(keyLabel: string, text: string): HTMLSpanElement {
  const hint = makeEl('span', 'vf-hint');
  hint.append(makeEl('kbd', undefined, keyLabel), document.createTextNode(text));
  return hint;
}

function buildPrivacyItem(text: string): HTMLLIElement {
  const li = document.createElement('li');
  li.append(createIconElement('check', 'vf-icon-sm'), makeEl('span', undefined, text));
  return li;
}

/**
 * Mounts the VeilFrame studio UI onto `root` and returns a teardown handle.
 */
export function mountApp(root: HTMLElement): MountedApp {
  const store = createEditorStore();
  root.textContent = '';

  const shell = makeEl('div', 'vf-shell');

  // Hidden file input
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = ACCEPTED_FILE_INPUT;
  fileInput.className = 'vf-file-input';
  fileInput.dataset.testid = 'file-input';
  fileInput.setAttribute('aria-label', 'Choose screenshot image file');

  // Screen-reader status announcer
  const srAnnouncer = makeEl('div', 'vf-sr-only');
  srAnnouncer.setAttribute('role', 'status');
  srAnnouncer.setAttribute('aria-live', 'polite');
  srAnnouncer.setAttribute('aria-atomic', 'true');

  // Header
  const header = makeEl('header', 'vf-header');
  const headerLeft = makeEl('div', 'vf-header-left');

  const brand = makeEl('div', 'vf-brand');
  const brandMark = makeEl('span', 'vf-brand-mark');
  brandMark.appendChild(createIconElement('logo', 'vf-icon-sm'));
  brand.append(brandMark, makeEl('span', 'vf-brand-name', 'VeilFrame'));

  const popoverWrap = makeEl('div', 'vf-popover-wrap');
  const localPill = document.createElement('button');
  localPill.type = 'button';
  localPill.className = 'vf-local-pill';
  localPill.dataset.testid = 'local-pill';
  localPill.setAttribute('aria-expanded', 'false');
  localPill.setAttribute('aria-controls', PRIVACY_POPOVER_ID);
  localPill.append(makeEl('span', 'vf-local-dot'), makeEl('span', undefined, 'Local only'));

  const privacyPopover = makeEl('div', 'vf-popover');
  privacyPopover.id = PRIVACY_POPOVER_ID;
  privacyPopover.dataset.testid = 'privacy-popover';
  privacyPopover.setAttribute('role', 'dialog');
  privacyPopover.setAttribute('aria-label', 'Local privacy guarantees');
  privacyPopover.hidden = true;

  const popoverTitle = makeEl('p', 'vf-popover-title');
  popoverTitle.append(
    createIconElement('shield', 'vf-icon-sm'),
    makeEl('span', undefined, '100% Local Processing'),
  );

  const popoverList = makeEl('ul', 'vf-popover-list');
  popoverList.append(
    buildPrivacyItem('Zero network uploads — images stay inside this browser tab.'),
    buildPrivacyItem('Strict CSP blocks external scripts, fonts, and outbound requests.'),
    buildPrivacyItem('EXIF, GPS & PNG text metadata stripped via canvas rasterization.'),
    buildPrivacyItem('Memory-only state — nothing stored in localStorage or cookies.'),
  );

  const popoverFooter = makeEl(
    'p',
    'vf-popover-footer',
    'Verify anytime in DevTools → Network: zero outbound traffic.',
  );

  privacyPopover.append(popoverTitle, popoverList, popoverFooter);
  popoverWrap.append(localPill, privacyPopover);
  headerLeft.append(brand, popoverWrap);

  const headerActions = makeEl('div', 'vf-header-actions');
  const openBtn = makeButton('vf-btn', {
    testId: 'open-file',
    icon: 'folder',
    iconClass: 'vf-icon-sm',
    label: 'Open',
    title: 'Open screenshot image',
  });
  const clearBtn = makeButton('vf-btn vf-btn-ghost', {
    testId: 'clear-image',
    icon: 'x',
    iconClass: 'vf-icon-sm',
    label: 'New',
    title: 'Clear image and start over',
  });
  const undoBtn = makeButton('vf-btn vf-btn-icon', {
    testId: 'undo-btn',
    icon: 'undo',
    iconClass: 'vf-icon-sm',
    ariaLabel: 'Undo',
    title: 'Undo (Ctrl+Z)',
  });
  const redoBtn = makeButton('vf-btn vf-btn-icon', {
    testId: 'redo-btn',
    icon: 'redo',
    iconClass: 'vf-icon-sm',
    ariaLabel: 'Redo',
    title: 'Redo (Ctrl+Shift+Z)',
  });
  const compareBtn = makeButton('vf-btn vf-btn-ghost', {
    testId: 'compare-btn',
    icon: 'eye',
    iconClass: 'vf-icon-sm',
    label: 'Compare',
    ariaLabel: 'Hold to compare original image',
    title: 'Hold to compare original (\\)',
  });
  const copyBtn = makeButton('vf-btn', {
    testId: 'copy-btn',
    icon: 'copy',
    iconClass: 'vf-icon-sm',
    label: 'Copy PNG',
    title: 'Copy PNG to clipboard (Ctrl+C)',
  });
  const downloadBtn = makeButton('vf-btn vf-btn-primary', {
    testId: 'download-btn',
    icon: 'download',
    iconClass: 'vf-icon-sm',
    label: 'Download PNG',
    title: 'Download PNG (Ctrl+S)',
  });

  headerActions.append(
    openBtn,
    clearBtn,
    makeEl('span', 'vf-divider'),
    undoBtn,
    redoBtn,
    compareBtn,
    makeEl('span', 'vf-divider'),
    copyBtn,
    downloadBtn,
  );
  header.append(headerLeft, headerActions);

  // Workspace
  const workspace = makeEl('main', 'vf-workspace');

  // Stage
  const stage = makeEl('section', 'vf-stage');
  stage.dataset.testid = 'stage';
  stage.setAttribute('aria-label', 'Screenshot editing stage');

  const emptyState = makeEl('div', 'vf-empty');
  const emptyIcon = makeEl('div', 'vf-empty-icon');
  emptyIcon.appendChild(createIconElement('image', 'vf-icon-xl'));
  const emptyTitle = makeEl('h1', 'vf-empty-title', 'Drop screenshot, browse, or press Ctrl+V');
  const emptySubtitle = makeEl(
    'p',
    'vf-empty-subtitle',
    'Redact sensitive details and frame screenshots locally. PNG, JPEG, or WebP — nothing leaves your device.',
  );
  const emptyActions = makeEl('div', 'vf-empty-actions');
  const browseEmptyBtn = makeButton('vf-btn vf-btn-primary vf-btn-lg', {
    icon: 'upload',
    iconClass: 'vf-icon-sm',
    label: 'Browse image',
  });
  const sampleBtn = makeButton('vf-btn vf-btn-lg', {
    testId: 'try-sample',
    icon: 'sparkle',
    iconClass: 'vf-icon-sm',
    label: 'Try sample screenshot',
  });
  emptyActions.append(browseEmptyBtn, sampleBtn);

  const emptyHints = makeEl('div', 'vf-empty-hints');
  emptyHints.append(
    buildHintItem('1', 'Bar'),
    buildHintItem('2', 'Blur'),
    buildHintItem('3', 'Pixelate'),
    buildHintItem('V', 'Select'),
    buildHintItem('\\', 'Compare'),
  );
  emptyState.append(emptyIcon, emptyTitle, emptySubtitle, emptyActions, emptyHints);

  const canvasWrap = makeEl('div', 'vf-canvas-wrap');
  canvasWrap.hidden = true;

  const canvas = document.createElement('canvas');
  canvas.className = 'vf-canvas is-draw';
  canvas.dataset.testid = 'canvas';
  canvas.setAttribute('aria-label', 'Screenshot redaction canvas');
  // Stage canvas spans the viewport so frame shadow belongs only to the rendered screenshot.
  canvas.style.boxShadow = 'none';
  canvas.style.borderRadius = '0';
  canvasWrap.appendChild(canvas);

  const dropOverlay = makeEl('div', 'vf-drop-overlay');
  dropOverlay.hidden = true;
  const dropPill = makeEl('div', 'vf-drop-pill');
  dropPill.append(
    createIconElement('upload', 'vf-icon-sm'),
    makeEl('span', undefined, 'Drop PNG, JPEG, or WebP to open locally'),
  );
  dropOverlay.appendChild(dropPill);

  const zoomBar = makeEl('div', 'vf-zoom-bar');
  zoomBar.hidden = true;
  const zoomOutBtn = makeButton('vf-zoom-btn', {
    testId: 'zoom-out',
    icon: 'zoomOut',
    iconClass: 'vf-icon-sm',
    ariaLabel: 'Zoom out',
    title: 'Zoom out (-)',
  });
  const zoomFitBtn = makeButton('vf-zoom-readout', {
    testId: 'zoom-fit',
    label: '100%',
    ariaLabel: 'Reset zoom to fit view',
    title: 'Fit to view (0)',
  });
  const zoomInBtn = makeButton('vf-zoom-btn', {
    testId: 'zoom-in',
    icon: 'zoomIn',
    iconClass: 'vf-icon-sm',
    ariaLabel: 'Zoom in',
    title: 'Zoom in (+)',
  });
  const zoomSep = makeEl('span', 'vf-zoom-sep');
  const dimsReadout = makeEl('span', 'vf-zoom-dims', '');
  dimsReadout.dataset.testid = 'dims-readout';
  zoomBar.append(zoomOutBtn, zoomFitBtn, zoomInBtn, zoomSep, dimsReadout);

  stage.append(emptyState, canvasWrap, dropOverlay, zoomBar);

  // Inspector
  const inspector = makeEl('aside', 'vf-inspector');
  inspector.setAttribute('aria-label', 'Redaction and framing inspector');

  // Section 1: Redact Tool
  const toolSection = makeEl('section', 'vf-section');
  const toolHead = makeEl('div', 'vf-section-head');
  toolHead.appendChild(makeEl('h2', 'vf-section-title', 'Redact Tool'));
  const toolMeta = makeEl('span', 'vf-section-meta', 'Bar');
  toolHead.appendChild(toolMeta);

  const toolGrid = makeEl('div', 'vf-tool-grid');
  toolGrid.setAttribute('role', 'group');
  toolGrid.setAttribute('aria-label', 'Redaction tools');

  const toolDefs: ReadonlyArray<{
    readonly tool: EditorTool;
    readonly shortLabel: string;
    readonly testId: string;
    readonly icon: IconName;
    readonly title: string;
  }> = [
    { tool: 'bar', shortLabel: 'Bar', testId: 'tool-bar', icon: 'bar', title: 'Solid Bar (1)' },
    { tool: 'blur', shortLabel: 'Blur', testId: 'tool-blur', icon: 'blur', title: 'Blur (2)' },
    {
      tool: 'pixelate',
      shortLabel: 'Pixel',
      testId: 'tool-pixelate',
      icon: 'pixelate',
      title: 'Pixelate (3)',
    },
    {
      tool: 'select',
      shortLabel: 'Select',
      testId: 'tool-select',
      icon: 'select',
      title: 'Select / Move (V)',
    },
  ];

  const toolEntries: ToolEntry[] = [];
  for (const def of toolDefs) {
    const btn = makeButton('vf-tool-btn', {
      testId: def.testId,
      icon: def.icon,
      iconClass: 'vf-icon-sm',
      label: def.shortLabel,
      title: def.title,
    });
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      store.setTool(def.tool);
    });
    toolGrid.appendChild(btn);
    toolEntries.push({ tool: def.tool, button: btn });
  }

  // Contextual tool params
  const barParamsWrap = makeEl('div', 'vf-control-row');
  const barColorLabelRow = makeEl('div', 'vf-control-label');
  barColorLabelRow.appendChild(makeEl('span', undefined, 'Bar Color'));
  const barColorValue = makeEl('span', 'vf-control-value', '#000000');
  barColorLabelRow.appendChild(barColorValue);

  const barSwatchesWrap = makeEl('div', 'vf-swatches');
  const barSwatches: SwatchEntry[] = [];
  for (const swatch of BAR_COLOR_SWATCHES) {
    const btn = makeButton('vf-swatch', {
      ariaLabel: `Solid bar color ${swatch.label}`,
      title: `${swatch.label} (${swatch.color})`,
    });
    btn.style.setProperty('--swatch-color', swatch.color);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      store.updateSelectedRegionParams({ barColor: swatch.color });
      barHexInput.classList.remove('is-invalid');
    });
    barSwatchesWrap.appendChild(btn);
    barSwatches.push({ color: swatch.color.toLowerCase(), button: btn });
  }

  const barHexRow = makeEl('div', 'vf-hex-row');
  const barHexInput = document.createElement('input');
  barHexInput.type = 'text';
  barHexInput.className = 'vf-hex-input';
  barHexInput.maxLength = 7;
  barHexInput.placeholder = '#000000';
  barHexInput.setAttribute('aria-label', 'Solid bar hex color');
  const barColorInput = document.createElement('input');
  barColorInput.type = 'color';
  barColorInput.className = 'vf-color-input';
  barColorInput.setAttribute('aria-label', 'Pick solid bar color');
  barHexRow.append(barHexInput, barColorInput);
  barParamsWrap.append(barColorLabelRow, barSwatchesWrap, barHexRow);

  const blurControl = makeSliderControl('Blur Radius', BLUR_RANGE);
  const pixelControl = makeSliderControl('Tile Size', PIXEL_RANGE);

  const selectHint = makeEl(
    'p',
    'vf-region-empty',
    'Click a region to select, drag to move, or drag handles to resize.',
  );

  const securityNote = makeEl('div', 'vf-security-note');
  securityNote.hidden = true;
  securityNote.append(
    createIconElement('alert', 'vf-icon-sm'),
    makeEl(
      'span',
      undefined,
      'Blur and pixelate may be partially reversible. Use Solid Bar for IDs, tokens, and passwords.',
    ),
  );

  toolSection.append(
    toolHead,
    toolGrid,
    barParamsWrap,
    blurControl.row,
    pixelControl.row,
    selectHint,
    securityNote,
  );

  // Section 2: Regions
  const regionsSection = makeEl('section', 'vf-section');
  const regionsHead = makeEl('div', 'vf-section-head');
  const regionsTitleWrap = makeEl('div', 'vf-control-row-inline');
  regionsTitleWrap.appendChild(makeEl('h2', 'vf-section-title', 'Regions'));
  const regionsCount = makeEl('span', 'vf-section-meta', '0');
  regionsTitleWrap.appendChild(regionsCount);
  const regionsClearBtn = makeButton('vf-btn vf-btn-sm vf-btn-danger', {
    testId: 'regions-clear',
    label: 'Clear all',
    title: 'Remove all redaction regions',
  });
  regionsHead.append(regionsTitleWrap, regionsClearBtn);

  const regionList = makeEl('div', 'vf-region-list');
  regionList.dataset.testid = 'region-list';
  regionList.setAttribute('role', 'listbox');
  regionList.setAttribute('aria-label', 'Redaction regions');
  regionsSection.append(regionsHead, regionList);

  // Section 3: Frame
  const frameSection = makeEl('section', 'vf-section');
  const frameHead = makeEl('div', 'vf-section-head');
  frameHead.appendChild(makeEl('h2', 'vf-section-title', 'Frame'));
  frameSection.appendChild(frameHead);

  const presetGrid = makeEl('div', 'vf-preset-grid');
  const presetEntries: PresetEntry[] = [];
  for (const preset of FRAME_PRESETS) {
    const btn = makeButton('vf-preset-btn', {
      ariaLabel: `Apply ${preset.label} preset`,
      title: preset.label,
    });
    btn.setAttribute('aria-pressed', 'false');
    const swatch = makeEl('span', 'vf-preset-swatch');
    if (preset.settings.transparentBg) {
      swatch.classList.add('vf-checker');
    } else if (preset.settings.background !== undefined) {
      swatch.style.setProperty('--preset-bg', preset.settings.background);
    }
    const name = makeEl('span', 'vf-preset-name', preset.label);
    btn.append(swatch, name);
    btn.addEventListener('click', () => {
      store.applyPreset(preset);
    });
    presetGrid.appendChild(btn);
    presetEntries.push({ preset, button: btn });
  }
  frameSection.appendChild(presetGrid);

  // Padding controls + link toggle
  const paddingXControl = makeSliderControl('Padding', PADDING_RANGE, 'padding-slider');
  const linkBtn = makeButton('vf-link-btn', {
    icon: 'link',
    iconClass: 'vf-icon-sm',
    ariaLabel: 'Link horizontal and vertical padding',
    title: 'Link horizontal and vertical padding',
  });
  linkBtn.setAttribute('aria-pressed', 'true');
  const padXRight = makeEl('div', 'vf-control-row-inline');
  padXRight.append(paddingXControl.valueText, linkBtn);
  const padXLabelRow = paddingXControl.row.firstElementChild;
  if (padXLabelRow !== null) {
    padXLabelRow.appendChild(padXRight);
  }
  frameSection.appendChild(paddingXControl.row);

  const paddingYControl = makeSliderControl('Padding Y', PADDING_RANGE);
  paddingYControl.row.hidden = true;
  frameSection.appendChild(paddingYControl.row);

  const radiusControl = makeSliderControl('Corner Radius', RADIUS_RANGE, 'radius-slider');
  frameSection.appendChild(radiusControl.row);

  // Background swatches & hex
  const bgRow = makeEl('div', 'vf-control-row');
  const bgLabelRow = makeEl('div', 'vf-control-label');
  bgLabelRow.appendChild(makeEl('span', undefined, 'Background'));
  const bgValueText = makeEl('span', 'vf-control-value', '#f4f4f5');
  bgLabelRow.appendChild(bgValueText);

  const bgSwatchesWrap = makeEl('div', 'vf-swatches');
  const bgSwatches: SwatchEntry[] = [];
  for (const swatch of BACKGROUND_SWATCHES) {
    const btn = makeButton('vf-swatch', {
      ariaLabel: `Background color ${swatch.label}`,
      title: `${swatch.label} (${swatch.color})`,
    });
    btn.style.setProperty('--swatch-color', swatch.color);
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      store.setFrame({ background: swatch.color, transparentBg: false });
      bgHexInput.classList.remove('is-invalid');
    });
    bgSwatchesWrap.appendChild(btn);
    bgSwatches.push({ color: swatch.color.toLowerCase(), button: btn });
  }

  const bgHexRow = makeEl('div', 'vf-hex-row');
  const bgHexInput = document.createElement('input');
  bgHexInput.type = 'text';
  bgHexInput.className = 'vf-hex-input';
  bgHexInput.maxLength = 7;
  bgHexInput.placeholder = '#f4f4f5';
  bgHexInput.setAttribute('aria-label', 'Frame background hex color');
  const bgColorInput = document.createElement('input');
  bgColorInput.type = 'color';
  bgColorInput.className = 'vf-color-input';
  bgColorInput.setAttribute('aria-label', 'Pick frame background color');
  bgHexRow.append(bgHexInput, bgColorInput);
  bgRow.append(bgLabelRow, bgSwatchesWrap, bgHexRow);
  frameSection.appendChild(bgRow);

  // Toggles
  const transparentToggle = makeToggleControl('Transparent background', 'transparent-toggle');
  const borderToggle = makeToggleControl('Hairline border', 'border-toggle');
  const shadowToggle = makeToggleControl('Subtle shadow', 'shadow-toggle');
  frameSection.append(transparentToggle.row, borderToggle.row, shadowToggle.row);

  // Export scale (1x / 2x)
  const scaleRow = makeEl('div', 'vf-control-row');
  const scaleLabelRow = makeEl('div', 'vf-control-label');
  scaleLabelRow.appendChild(makeEl('span', undefined, 'Export Scale'));
  const scaleDimsText = makeEl('span', 'vf-control-value', '');
  scaleLabelRow.appendChild(scaleDimsText);

  const scaleSeg = makeEl('div', 'vf-scale-seg');
  scaleSeg.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
  const scale1Btn = makeButton('vf-scale-btn', {
    testId: 'scale-1',
    label: '1×',
    ariaLabel: 'Export at 1x scale',
  });
  scale1Btn.setAttribute('aria-pressed', 'true');
  const scale2Btn = makeButton('vf-scale-btn', {
    testId: 'scale-2',
    label: '2×',
    ariaLabel: 'Export at 2x scale',
  });
  scale2Btn.setAttribute('aria-pressed', 'false');
  scaleSeg.append(scale1Btn, scale2Btn);
  scaleRow.append(scaleLabelRow, scaleSeg);
  frameSection.appendChild(scaleRow);

  inspector.append(toolSection, regionsSection, frameSection);
  workspace.append(stage, inspector);

  // Toast
  const toastEl = makeEl('div', 'vf-toast');
  toastEl.dataset.testid = 'toast';
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.hidden = true;
  const toastIconWrap = makeEl('span');
  const toastMessage = makeEl('span');
  toastEl.append(toastIconWrap, toastMessage);

  shell.append(fileInput, srAnnouncer, header, workspace, toastEl);
  root.appendChild(shell);

  // Runtime caches & transient state
  let cachedSourceForRedaction: HTMLCanvasElement | null = null;
  let cachedRegionsForRedaction: readonly RedactionRegion[] | null = null;
  let cachedRedactedCanvas: HTMLCanvasElement | null = null;

  let cachedRedactedForFrame: HTMLCanvasElement | null = null;
  let cachedRedactedFrameKey: FrameSettings | null = null;
  let cachedRedactedFramedCanvas: HTMLCanvasElement | null = null;

  let cachedOriginalForFrame: HTMLCanvasElement | null = null;
  let cachedOriginalFrameKey: FrameSettings | null = null;
  let cachedOriginalFramedCanvas: HTMLCanvasElement | null = null;

  let lastRenderedRegionsRef: readonly RedactionRegion[] | null = null;
  let lastRenderedSelectedId: string | null = null;
  let lastRenderedLinkPadding: boolean | null = null;
  let lastTransform: ViewportTransform | null = null;
  let lastToastId: number | null = null;
  let toastTimer: number | null = null;
  let rafId: number | null = null;
  let destroyed = false;

  let dragDepth = 0;
  let spacePressed = false;
  let interaction: Interaction | null = null;
  let draftRect: Rect | null = null;

  let pendingSliderSnapshot: readonly RedactionRegion[] | null = null;
  let pendingSliderRegionId: string | null = null;

  function announce(message: string): void {
    srAnnouncer.textContent = message;
  }

  function flushPendingSliderCommit(): void {
    if (pendingSliderSnapshot !== null) {
      const before = pendingSliderSnapshot;
      pendingSliderSnapshot = null;
      pendingSliderRegionId = null;
      store.commitPreviewedRegions(before);
    }
  }

  function setDropActive(active: boolean): void {
    stage.classList.toggle('vf-stage--drop-active', active);
    dropOverlay.hidden = !active;
  }

  function releaseCanvasCache(target: HTMLCanvasElement | null): void {
    if (target !== null) {
      target.width = 0;
      target.height = 0;
    }
  }

  function clearRenderCaches(clearOriginalSource = false): void {
    const previousSource = cachedSourceForRedaction;
    const previousOriginalFrameSource = cachedOriginalForFrame;
    releaseCanvasCache(cachedRedactedCanvas);
    releaseCanvasCache(cachedRedactedFramedCanvas);
    releaseCanvasCache(cachedOriginalFramedCanvas);
    if (clearOriginalSource) {
      releaseCanvasCache(previousSource);
      if (previousOriginalFrameSource !== previousSource) {
        releaseCanvasCache(previousOriginalFrameSource);
      }
    }
    cachedSourceForRedaction = null;
    cachedRegionsForRedaction = null;
    cachedRedactedCanvas = null;
    cachedRedactedForFrame = null;
    cachedRedactedFrameKey = null;
    cachedRedactedFramedCanvas = null;
    cachedOriginalForFrame = null;
    cachedOriginalFrameKey = null;
    cachedOriginalFramedCanvas = null;
    lastTransform = null;
  }

  function cancelActiveInteraction(): void {
    if (interaction === null) {
      if (draftRect !== null) {
        draftRect = null;
        scheduleRender();
      }
      return;
    }
    const active = interaction;
    interaction = null;
    try {
      if (canvas.hasPointerCapture(active.pointerId)) {
        canvas.releasePointerCapture(active.pointerId);
      }
    } catch {
      // Ignore release errors when capture was already dropped.
    }
    if (active.kind === 'draw') {
      draftRect = null;
      scheduleRender();
    } else if (active.kind === 'move' || active.kind === 'resize') {
      store.previewRegions(active.beforeSnapshot);
    }
  }

  function ensureRedactedCanvas(
    sourceCanvas: HTMLCanvasElement,
    regions: readonly RedactionRegion[],
  ): HTMLCanvasElement {
    if (
      cachedRedactedCanvas !== null &&
      cachedSourceForRedaction === sourceCanvas &&
      cachedRegionsForRedaction === regions
    ) {
      return cachedRedactedCanvas;
    }
    const next = buildRedactedCanvas(sourceCanvas, regions);
    cachedSourceForRedaction = sourceCanvas;
    cachedRegionsForRedaction = regions;
    cachedRedactedCanvas = next;
    return next;
  }

  function ensureFramedDisplayCanvas(
    baseCanvas: HTMLCanvasElement,
    frame: FrameSettings,
    isOriginal: boolean,
  ): HTMLCanvasElement {
    if (isOriginal) {
      if (
        cachedOriginalFramedCanvas !== null &&
        cachedOriginalForFrame === baseCanvas &&
        cachedOriginalFrameKey === frame
      ) {
        return cachedOriginalFramedCanvas;
      }
      const next = renderFramedCanvas(baseCanvas, frame, 1);
      cachedOriginalForFrame = baseCanvas;
      cachedOriginalFrameKey = frame;
      cachedOriginalFramedCanvas = next;
      return next;
    }

    if (
      cachedRedactedFramedCanvas !== null &&
      cachedRedactedForFrame === baseCanvas &&
      cachedRedactedFrameKey === frame
    ) {
      return cachedRedactedFramedCanvas;
    }
    const next = renderFramedCanvas(baseCanvas, frame, 1);
    cachedRedactedForFrame = baseCanvas;
    cachedRedactedFrameKey = frame;
    cachedRedactedFramedCanvas = next;
    return next;
  }

  function buildExportCanvas(state: EditorState): HTMLCanvasElement {
    if (state.sourceCanvas === null) {
      throw new Error('No screenshot loaded to export.');
    }
    const redacted = ensureRedactedCanvas(state.sourceCanvas, state.regions);
    // Always render into a fresh detached canvas so clearing/editing cannot race an in-flight toBlob.
    return renderFramedCanvas(redacted, state.frame, state.exportScale);
  }

  function updateCanvasCursor(state: EditorState, pointerImg?: Point): void {
    if (state.sourceCanvas === null) {
      canvas.style.cursor = '';
      return;
    }

    if (interaction?.kind === 'pan') {
      canvas.classList.add('is-grabbing');
      canvas.classList.remove('is-grab', 'is-draw', 'is-select');
      canvas.style.cursor = '';
      return;
    }

    if (spacePressed) {
      canvas.classList.add('is-grab');
      canvas.classList.remove('is-grabbing', 'is-draw', 'is-select');
      canvas.style.cursor = '';
      return;
    }

    canvas.classList.remove('is-grab', 'is-grabbing');
    if (state.activeTool === 'select') {
      canvas.classList.add('is-select');
      canvas.classList.remove('is-draw');
    } else {
      canvas.classList.add('is-draw');
      canvas.classList.remove('is-select');
    }

    if (interaction?.kind === 'resize') {
      canvas.style.cursor = cursorForHandle(interaction.handle);
      return;
    }
    if (interaction?.kind === 'move') {
      canvas.style.cursor = 'move';
      return;
    }
    if (interaction?.kind === 'draw') {
      canvas.style.cursor = 'crosshair';
      return;
    }

    if (pointerImg !== undefined && lastTransform !== null) {
      const selected = getSelectedRegion(state);
      if (selected !== null) {
        const handle = hitTestHandle(
          pointerImg,
          selected,
          lastTransform.scale,
          HANDLE_HIT_RADIUS_CSS,
        );
        if (handle !== null) {
          canvas.style.cursor = cursorForHandle(handle);
          return;
        }
      }
      if (state.activeTool === 'select') {
        const hit = hitTestRegion(pointerImg, state.regions);
        canvas.style.cursor = hit !== null ? 'move' : '';
        return;
      }
    }

    canvas.style.cursor = '';
  }

  function renderCanvasNow(): void {
    rafId = null;
    if (destroyed) {
      return;
    }
    const state = store.getState();
    const sourceCanvas = state.sourceCanvas;
    const meta = state.imageMeta;
    if (sourceCanvas === null || meta === null) {
      lastTransform = null;
      return;
    }

    const stageW = Math.max(1, canvasWrap.clientWidth || meta.width);
    const stageH = Math.max(1, canvasWrap.clientHeight || meta.height);
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const pixelW = Math.max(1, Math.round(stageW * dpr));
    const pixelH = Math.max(1, Math.round(stageH * dpr));

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const cssW = `${stageW}px`;
    const cssH = `${stageH}px`;
    if (canvas.style.width !== cssW) {
      canvas.style.width = cssW;
    }
    if (canvas.style.height !== cssH) {
      canvas.style.height = cssH;
    }

    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return;
    }

    const transform = computeViewportTransform(
      stageW,
      stageH,
      meta.width,
      meta.height,
      state.frame,
      state.zoom,
      state.pan,
      STAGE_MARGIN_CSS,
    );
    lastTransform = transform;

    let displayCanvas: HTMLCanvasElement;
    try {
      const baseCanvas = state.comparing
        ? sourceCanvas
        : ensureRedactedCanvas(sourceCanvas, state.regions);
      displayCanvas = ensureFramedDisplayCanvas(baseCanvas, state.frame, state.comparing);
    } catch (error) {
      store.showToast(formatErrorMessage(error), 'error');
      return;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderStage(ctx, stageW, stageH, displayCanvas, transform, {
      regions: state.regions,
      selectedId: state.selectedRegionId,
      hoveredId: state.hoveredRegionId,
      draftRect,
      showOverlays: !state.comparing,
      transparentBg: state.frame.transparentBg,
    });

    zoomFitBtn.textContent = `${Math.round(transform.scale * 100)}%`;
  }

  function scheduleRender(): void {
    if (destroyed || rafId !== null) {
      return;
    }
    rafId = window.requestAnimationFrame(renderCanvasNow);
  }

  function syncRegionList(state: EditorState): void {
    regionsCount.textContent = String(state.regions.length);
    regionsClearBtn.disabled = state.regions.length === 0;

    if (
      lastRenderedRegionsRef === state.regions &&
      lastRenderedSelectedId === state.selectedRegionId
    ) {
      return;
    }

    lastRenderedRegionsRef = state.regions;
    lastRenderedSelectedId = state.selectedRegionId;
    regionList.textContent = '';

    if (state.regions.length === 0) {
      regionList.appendChild(
        makeEl('div', 'vf-region-empty', 'Drag on the screenshot to add a redaction region.'),
      );
      return;
    }

    for (let i = 0; i < state.regions.length; i += 1) {
      const region = state.regions[i];
      if (region === undefined) {
        continue;
      }
      const isSelected = region.id === state.selectedRegionId;
      const item = makeEl('div', isSelected ? 'vf-region-item is-selected' : 'vf-region-item');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isSelected));
      item.tabIndex = 0;
      item.dataset.regionId = region.id;

      const icon = createIconElement(region.kind, 'vf-icon-sm');
      const metaWrap = makeEl('div', 'vf-region-meta');
      metaWrap.append(
        makeEl('span', 'vf-region-label', `${KIND_LABELS[region.kind]} #${i + 1}`),
        makeEl('span', 'vf-region-dims', `${region.width} × ${region.height}`),
      );

      const actions = makeEl('div', 'vf-region-actions');
      const cycleKind = nextRedactionKind(region.kind);
      const cycleBtn = makeButton('vf-btn vf-btn-icon vf-btn-sm vf-btn-ghost', {
        icon: cycleKind,
        iconClass: 'vf-icon-sm',
        ariaLabel: `Switch region ${i + 1} to ${KIND_LABELS[cycleKind]}`,
        title: `Switch to ${KIND_LABELS[cycleKind]}`,
      });
      cycleBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        flushPendingSliderCommit();
        store.setRegionKind(region.id, cycleKind);
        announce(`Changed region ${i + 1} to ${KIND_LABELS[cycleKind]}.`);
      });

      const deleteBtn = makeButton('vf-btn vf-btn-icon vf-btn-sm vf-btn-danger', {
        icon: 'trash',
        iconClass: 'vf-icon-sm',
        ariaLabel: `Delete region ${i + 1}`,
        title: 'Delete region',
      });
      deleteBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        flushPendingSliderCommit();
        store.deleteRegion(region.id);
        announce(`Deleted region ${i + 1}.`);
      });

      actions.append(cycleBtn, deleteBtn);
      item.append(icon, metaWrap, actions);

      item.addEventListener('click', () => {
        flushPendingSliderCommit();
        store.selectRegion(region.id);
      });
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          flushPendingSliderCommit();
          store.selectRegion(region.id);
        }
      });

      regionList.appendChild(item);
    }
  }

  function syncToast(toast: ToastState | null): void {
    if (toast === null) {
      toastEl.hidden = true;
      lastToastId = null;
      return;
    }
    if (toast.id === lastToastId) {
      return;
    }
    lastToastId = toast.id;
    toastEl.hidden = false;
    toastEl.className = 'vf-toast';
    if (toast.kind === 'success') {
      toastEl.classList.add('is-success');
    } else if (toast.kind === 'error') {
      toastEl.classList.add('is-error');
    }

    toastIconWrap.textContent = '';
    const iconName: IconName =
      toast.kind === 'success' ? 'check' : toast.kind === 'error' ? 'alert' : 'shield';
    toastIconWrap.appendChild(createIconElement(iconName, 'vf-icon-sm'));
    toastMessage.textContent = toast.message;
    announce(toast.message);

    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      store.clearToast(toast.id);
    }, TOAST_AUTO_DISMISS_MS);
  }

  function syncUI(state: EditorState): void {
    const hasImage = state.sourceCanvas !== null && state.imageMeta !== null;

    if (pendingSliderSnapshot !== null && state.selectedRegionId !== pendingSliderRegionId) {
      flushPendingSliderCommit();
      if (store.getState() !== state) {
        return;
      }
    }

    // Header buttons
    clearBtn.disabled = !hasImage;
    undoBtn.disabled = !hasImage || !state.canUndo;
    redoBtn.disabled = !hasImage || !state.canRedo;
    compareBtn.disabled = !hasImage;
    compareBtn.setAttribute('aria-pressed', String(state.comparing));
    copyBtn.disabled = !hasImage;
    downloadBtn.disabled = !hasImage;

    // Privacy popover
    localPill.setAttribute('aria-expanded', String(state.privacyOpen));
    privacyPopover.hidden = !state.privacyOpen;

    // Stage visibility
    emptyState.hidden = hasImage;
    canvasWrap.hidden = !hasImage;
    zoomBar.hidden = !hasImage;

    // Tool selector
    toolMeta.textContent = TOOL_LABELS[state.activeTool];
    for (const entry of toolEntries) {
      const active = state.activeTool === entry.tool;
      entry.button.classList.toggle('is-active', active);
      entry.button.setAttribute('aria-pressed', String(active));
    }

    // Contextual parameters (selected region wins over active tool)
    const selected = getSelectedRegion(state);
    const paramMode: EditorTool = selected !== null ? selected.kind : state.activeTool;
    const activeColor = (
      selected !== null ? selected.color : state.toolDefaults.barColor
    ).toLowerCase();
    const activeBlur = selected !== null ? selected.blurRadius : state.toolDefaults.blurRadius;
    const activePixel = selected !== null ? selected.pixelSize : state.toolDefaults.pixelSize;

    barParamsWrap.hidden = paramMode !== 'bar';
    blurControl.row.hidden = paramMode !== 'blur';
    pixelControl.row.hidden = paramMode !== 'pixelate';
    selectHint.hidden = paramMode !== 'select';
    securityNote.hidden = paramMode !== 'blur' && paramMode !== 'pixelate';

    barColorValue.textContent = activeColor;
    if (document.activeElement !== barHexInput) {
      barHexInput.value = activeColor;
      barHexInput.classList.remove('is-invalid');
    }
    if (document.activeElement !== barColorInput) {
      barColorInput.value = activeColor;
    }
    for (const entry of barSwatches) {
      const active = entry.color === activeColor;
      entry.button.classList.toggle('is-active', active);
      entry.button.setAttribute('aria-pressed', String(active));
    }

    blurControl.input.value = String(activeBlur);
    blurControl.valueText.textContent = `${activeBlur} px`;
    pixelControl.input.value = String(activePixel);
    pixelControl.valueText.textContent = `${activePixel} px`;

    // Regions
    syncRegionList(state);

    // Frame presets
    for (const entry of presetEntries) {
      const active = frameMatchesPreset(state.frame, entry.preset);
      entry.button.classList.toggle('is-active', active);
      entry.button.setAttribute('aria-pressed', String(active));
    }

    // Padding & link
    paddingXControl.labelText.textContent = state.frame.linkPadding ? 'Padding' : 'Padding X';
    paddingXControl.input.value = String(state.frame.paddingX);
    paddingXControl.valueText.textContent = `${state.frame.paddingX} px`;
    paddingYControl.row.hidden = state.frame.linkPadding;
    paddingYControl.input.value = String(state.frame.paddingY);
    paddingYControl.valueText.textContent = `${state.frame.paddingY} px`;
    linkBtn.setAttribute('aria-pressed', String(state.frame.linkPadding));
    linkBtn.classList.toggle('is-active', state.frame.linkPadding);
    if (lastRenderedLinkPadding !== state.frame.linkPadding) {
      lastRenderedLinkPadding = state.frame.linkPadding;
      linkBtn.textContent = '';
      linkBtn.appendChild(
        createIconElement(state.frame.linkPadding ? 'link' : 'unlink', 'vf-icon-sm'),
      );
    }

    // Radius
    radiusControl.input.value = String(state.frame.cornerRadius);
    radiusControl.valueText.textContent = `${state.frame.cornerRadius} px`;

    // Background
    const bgColor = state.frame.background.toLowerCase();
    bgValueText.textContent = state.frame.transparentBg ? 'Transparent' : bgColor;
    bgHexInput.disabled = state.frame.transparentBg;
    bgColorInput.disabled = state.frame.transparentBg;
    if (document.activeElement !== bgHexInput) {
      bgHexInput.value = bgColor;
      bgHexInput.classList.remove('is-invalid');
    }
    if (document.activeElement !== bgColorInput) {
      bgColorInput.value = bgColor;
    }
    for (const entry of bgSwatches) {
      const active = !state.frame.transparentBg && entry.color === bgColor;
      entry.button.classList.toggle('is-active', active);
      entry.button.setAttribute('aria-pressed', String(active));
    }

    // Switches
    transparentToggle.button.setAttribute('aria-checked', String(state.frame.transparentBg));
    borderToggle.button.setAttribute('aria-checked', String(state.frame.border));
    shadowToggle.button.setAttribute('aria-checked', String(state.frame.shadow));

    // Export scale & dimension readouts
    scale1Btn.classList.toggle('is-active', state.exportScale === 1);
    scale1Btn.setAttribute('aria-pressed', String(state.exportScale === 1));
    scale2Btn.classList.toggle('is-active', state.exportScale === 2);
    scale2Btn.setAttribute('aria-pressed', String(state.exportScale === 2));

    if (state.imageMeta !== null) {
      const outDims = computeFrameDimensions(
        state.imageMeta.width,
        state.imageMeta.height,
        state.frame,
        state.exportScale,
      );
      dimsReadout.textContent = `${state.imageMeta.width} × ${state.imageMeta.height} → ${outDims.width} × ${outDims.height}`;
      scaleDimsText.textContent = `${outDims.width} × ${outDims.height}`;
    } else {
      dimsReadout.textContent = '';
      scaleDimsText.textContent = '';
    }

    syncToast(state.toast);
    updateCanvasCursor(state);
    if (hasImage) {
      renderCanvasNow();
    } else {
      clearRenderCaches(true);
    }
  }

  async function handleIngestFile(file: Blob & { name?: string }): Promise<void> {
    try {
      const { canvas: imgCanvas, meta } = await ingestImageFile(file);
      if (destroyed) {
        return;
      }
      cancelActiveInteraction();
      store.setImage(imgCanvas, meta);
      store.showToast(`Loaded ${meta.width}×${meta.height} screenshot locally.`, 'success');
    } catch (error) {
      if (destroyed) {
        return;
      }
      store.showToast(formatErrorMessage(error), 'error');
    }
  }

  function handleDownloadPng(): void {
    const state = store.getState();
    if (state.sourceCanvas === null || state.imageMeta === null) {
      return;
    }
    const dims = computeFrameDimensions(
      state.imageMeta.width,
      state.imageMeta.height,
      state.frame,
      state.exportScale,
    );
    if (dims.exceedsLimit) {
      store.showToast(
        `Export size ${dims.width}×${dims.height}px exceeds safe canvas limits.`,
        'error',
      );
      return;
    }

    let exportCanvas: HTMLCanvasElement;
    try {
      exportCanvas = buildExportCanvas(state);
    } catch (error) {
      store.showToast(formatErrorMessage(error), 'error');
      return;
    }

    const filename = buildExportFilename(state.imageMeta.name);
    void exportToPngBlob(exportCanvas).then(
      (blob) => {
        if (destroyed) {
          return;
        }
        downloadPngBlob(blob, filename);
        store.showToast(`Downloaded ${filename}.`, 'success');
      },
      (error: unknown) => {
        if (destroyed) {
          return;
        }
        store.showToast(formatErrorMessage(error), 'error');
      },
    );
  }

  function handleCopyPng(): void {
    const state = store.getState();
    if (state.sourceCanvas === null || state.imageMeta === null) {
      return;
    }
    const dims = computeFrameDimensions(
      state.imageMeta.width,
      state.imageMeta.height,
      state.frame,
      state.exportScale,
    );
    if (dims.exceedsLimit) {
      store.showToast(
        `Export size ${dims.width}×${dims.height}px exceeds safe canvas limits.`,
        'error',
      );
      return;
    }

    let blobPromise: Promise<Blob>;
    try {
      const exportCanvas = buildExportCanvas(state);
      blobPromise = exportToPngBlob(exportCanvas);
    } catch (error) {
      store.showToast(formatErrorMessage(error), 'error');
      return;
    }

    // Call ClipboardItem synchronously inside the user gesture for Safari compatibility.
    void copyPngToClipboard(blobPromise).then(
      () => {
        if (destroyed) {
          return;
        }
        store.showToast('Copied PNG to clipboard.', 'success');
      },
      (error: unknown) => {
        if (destroyed) {
          return;
        }
        store.showToast(formatErrorMessage(error), 'error');
      },
    );
  }

  function handleLoadSample(): void {
    cancelActiveInteraction();
    const sampleCanvas = createSampleScreenshotCanvas();
    store.setImage(sampleCanvas, {
      name: SAMPLE_IMAGE_NAME,
      width: sampleCanvas.width,
      height: sampleCanvas.height,
      mimeType: 'image/png',
    });
    store.showToast('Sample screenshot loaded. Drag to redact sensitive fields.', 'info');
  }

  function handleOpenPicker(): void {
    fileInput.click();
  }

  // Control event wiring
  openBtn.addEventListener('click', handleOpenPicker);
  browseEmptyBtn.addEventListener('click', handleOpenPicker);
  sampleBtn.addEventListener('click', handleLoadSample);

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (file !== undefined) {
      void handleIngestFile(file);
    }
  });

  clearBtn.addEventListener('click', () => {
    flushPendingSliderCommit();
    cancelActiveInteraction();
    store.clearImage();
    clearRenderCaches(true);
    announce('Cleared screenshot.');
  });

  undoBtn.addEventListener('click', () => {
    flushPendingSliderCommit();
    store.undo();
    announce('Undid last redaction change.');
  });

  redoBtn.addEventListener('click', () => {
    flushPendingSliderCommit();
    store.redo();
    announce('Redid redaction change.');
  });

  compareBtn.addEventListener('pointerdown', () => {
    if (store.getState().sourceCanvas !== null) {
      store.setComparing(true);
    }
  });
  const endCompare = (): void => {
    store.setComparing(false);
  };
  compareBtn.addEventListener('pointerup', endCompare);
  compareBtn.addEventListener('pointercancel', endCompare);
  compareBtn.addEventListener('pointerleave', endCompare);
  compareBtn.addEventListener('keydown', (event) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      if (store.getState().sourceCanvas !== null) {
        store.setComparing(true);
      }
    }
  });
  compareBtn.addEventListener('keyup', (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      endCompare();
    }
  });
  compareBtn.addEventListener('blur', endCompare);

  copyBtn.addEventListener('click', handleCopyPng);
  downloadBtn.addEventListener('click', handleDownloadPng);

  localPill.addEventListener('click', () => {
    store.setPrivacyOpen(!store.getState().privacyOpen);
  });

  regionsClearBtn.addEventListener('click', () => {
    flushPendingSliderCommit();
    store.clearRegions();
    announce('Cleared all redaction regions.');
  });

  // Bar color inputs
  barHexInput.addEventListener('input', () => {
    const value = barHexInput.value.trim();
    if (STRICT_HEX_REGEX.test(value)) {
      barHexInput.classList.remove('is-invalid');
      store.updateSelectedRegionParams({ barColor: value });
    } else {
      barHexInput.classList.add('is-invalid');
    }
  });
  barHexInput.addEventListener('blur', () => {
    const state = store.getState();
    const selected = getSelectedRegion(state);
    const fallback = (
      selected !== null ? selected.color : state.toolDefaults.barColor
    ).toLowerCase();
    if (!STRICT_HEX_REGEX.test(barHexInput.value.trim())) {
      barHexInput.value = fallback;
    }
    barHexInput.classList.remove('is-invalid');
  });
  barColorInput.addEventListener('input', () => {
    store.updateSelectedRegionParams({ barColor: barColorInput.value });
  });

  // Blur / Pixelate sliders with single-entry undo commit on release
  const bindRegionSlider = (control: SliderControl, kind: 'blurRadius' | 'pixelSize'): void => {
    control.input.addEventListener('input', () => {
      const value = Number(control.input.value);
      const state = store.getState();
      const selected = getSelectedRegion(state);
      control.valueText.textContent = `${value} px`;
      if (selected === null) {
        if (kind === 'blurRadius') {
          store.updateSelectedRegionParams({ blurRadius: value });
        } else {
          store.updateSelectedRegionParams({ pixelSize: value });
        }
        return;
      }

      if (pendingSliderSnapshot === null) {
        pendingSliderSnapshot = state.regions;
        pendingSliderRegionId = selected.id;
      }
      const nextRegions = state.regions.map((region) => {
        if (region.id !== selected.id) {
          return region;
        }
        return kind === 'blurRadius'
          ? { ...region, blurRadius: value }
          : { ...region, pixelSize: value };
      });
      store.previewRegions(nextRegions);
    });
    control.input.addEventListener('change', () => {
      flushPendingSliderCommit();
      const value = Number(control.input.value);
      if (kind === 'blurRadius') {
        store.updateSelectedRegionParams({ blurRadius: value });
      } else {
        store.updateSelectedRegionParams({ pixelSize: value });
      }
    });
    control.input.addEventListener('blur', flushPendingSliderCommit);
  };
  bindRegionSlider(blurControl, 'blurRadius');
  bindRegionSlider(pixelControl, 'pixelSize');

  // Frame controls
  paddingXControl.input.addEventListener('input', () => {
    store.setFrame({ paddingX: Number(paddingXControl.input.value) });
  });
  paddingYControl.input.addEventListener('input', () => {
    store.setFrame({ paddingY: Number(paddingYControl.input.value) });
  });
  linkBtn.addEventListener('click', () => {
    store.setFrame({ linkPadding: !store.getState().frame.linkPadding });
  });
  radiusControl.input.addEventListener('input', () => {
    store.setFrame({ cornerRadius: Number(radiusControl.input.value) });
  });

  bgHexInput.addEventListener('input', () => {
    const value = bgHexInput.value.trim();
    if (STRICT_HEX_REGEX.test(value)) {
      bgHexInput.classList.remove('is-invalid');
      store.setFrame({ background: value, transparentBg: false });
    } else {
      bgHexInput.classList.add('is-invalid');
    }
  });
  bgHexInput.addEventListener('blur', () => {
    if (!STRICT_HEX_REGEX.test(bgHexInput.value.trim())) {
      bgHexInput.value = store.getState().frame.background.toLowerCase();
    }
    bgHexInput.classList.remove('is-invalid');
  });
  bgColorInput.addEventListener('input', () => {
    store.setFrame({ background: bgColorInput.value, transparentBg: false });
  });

  transparentToggle.button.addEventListener('click', () => {
    store.setFrame({ transparentBg: !store.getState().frame.transparentBg });
  });
  borderToggle.button.addEventListener('click', () => {
    store.setFrame({ border: !store.getState().frame.border });
  });
  shadowToggle.button.addEventListener('click', () => {
    store.setFrame({ shadow: !store.getState().frame.shadow });
  });

  const setScale = (scale: ExportScale): void => {
    store.setExportScale(scale);
  };
  scale1Btn.addEventListener('click', () => setScale(1));
  scale2Btn.addEventListener('click', () => setScale(2));

  // Zoom bar controls
  zoomOutBtn.addEventListener('click', () => {
    store.zoomBy(1 / ZOOM_STEP_FACTOR, lastTransform?.scale);
  });
  zoomInBtn.addEventListener('click', () => {
    store.zoomBy(ZOOM_STEP_FACTOR, lastTransform?.scale);
  });
  zoomFitBtn.addEventListener('click', () => {
    store.resetView();
  });

  // Canvas pointer state machine
  const onCanvasPointerDown = (event: PointerEvent): void => {
    const state = store.getState();
    if (state.sourceCanvas === null || state.imageMeta === null || lastTransform === null) {
      return;
    }
    flushPendingSliderCommit();
    if (state.privacyOpen) {
      store.setPrivacyOpen(false);
    }

    if (event.button === 1 || (event.button === 0 && spacePressed)) {
      event.preventDefault();
      interaction = {
        kind: 'pan',
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        initialPan: { ...state.pan },
      };
      canvas.setPointerCapture(event.pointerId);
      updateCanvasCursor(state);
      return;
    }

    if (event.button !== 0 || state.comparing) {
      return;
    }

    const imgPoint = clientToImagePoint(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
      lastTransform,
    );

    const selected = getSelectedRegion(state);
    if (selected !== null) {
      const handle = hitTestHandle(imgPoint, selected, lastTransform.scale, HANDLE_HIT_RADIUS_CSS);
      if (handle !== null) {
        event.preventDefault();
        interaction = {
          kind: 'resize',
          pointerId: event.pointerId,
          regionId: selected.id,
          handle,
          startImg: imgPoint,
          initialRect: {
            x: selected.x,
            y: selected.y,
            width: selected.width,
            height: selected.height,
          },
          beforeSnapshot: state.regions,
        };
        canvas.setPointerCapture(event.pointerId);
        updateCanvasCursor(state, imgPoint);
        return;
      }
    }

    if (state.activeTool === 'select') {
      const hit = hitTestRegion(imgPoint, state.regions);
      if (hit !== null) {
        event.preventDefault();
        store.selectRegion(hit.id);
        interaction = {
          kind: 'move',
          pointerId: event.pointerId,
          regionId: hit.id,
          startImg: imgPoint,
          initialRect: { x: hit.x, y: hit.y, width: hit.width, height: hit.height },
          beforeSnapshot: state.regions,
        };
        canvas.setPointerCapture(event.pointerId);
        updateCanvasCursor(state, imgPoint);
      } else {
        store.selectRegion(null);
      }
      return;
    }

    event.preventDefault();
    draftRect = null;
    interaction = {
      kind: 'draw',
      pointerId: event.pointerId,
      startImg: imgPoint,
      currentImg: imgPoint,
    };
    canvas.setPointerCapture(event.pointerId);
    updateCanvasCursor(state, imgPoint);
  };

  const onCanvasPointerMove = (event: PointerEvent): void => {
    const state = store.getState();
    const meta = state.imageMeta;
    if (meta === null || lastTransform === null) {
      return;
    }

    if (interaction === null) {
      const imgPoint = clientToImagePoint(
        event.clientX,
        event.clientY,
        canvas.getBoundingClientRect(),
        lastTransform,
      );
      if (state.activeTool === 'select' && !spacePressed) {
        const hit = hitTestRegion(imgPoint, state.regions);
        store.setHoveredRegion(hit?.id ?? null);
      } else {
        store.setHoveredRegion(null);
      }
      updateCanvasCursor(state, imgPoint);
      return;
    }

    if (interaction.pointerId !== event.pointerId) {
      return;
    }

    if (interaction.kind === 'pan') {
      const dx = event.clientX - interaction.startClientX;
      const dy = event.clientY - interaction.startClientY;
      store.setPan({
        x: interaction.initialPan.x + dx,
        y: interaction.initialPan.y + dy,
      });
      return;
    }

    const imgPoint = clientToImagePoint(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
      lastTransform,
    );
    const bounds = { width: meta.width, height: meta.height };

    if (interaction.kind === 'draw') {
      interaction.currentImg = imgPoint;
      const normalized = normalizeRect(interaction.startImg, imgPoint, bounds);
      draftRect = normalized.width > 0 && normalized.height > 0 ? normalized : null;
      scheduleRender();
      return;
    }

    const dx = imgPoint.x - interaction.startImg.x;
    const dy = imgPoint.y - interaction.startImg.y;
    const nextRect =
      interaction.kind === 'move'
        ? moveRect(interaction.initialRect, dx, dy, bounds)
        : resizeRect(interaction.initialRect, interaction.handle, dx, dy, bounds, MIN_REGION_SIZE);

    const targetId = interaction.regionId;
    const nextRegions = state.regions.map((region) =>
      region.id === targetId ? { ...region, ...nextRect } : region,
    );
    store.previewRegions(nextRegions);
  };

  const finishInteraction = (event: PointerEvent, cancelled: boolean): void => {
    if (interaction === null || interaction.pointerId !== event.pointerId) {
      return;
    }
    const active = interaction;
    interaction = null;

    try {
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors when pointer capture was already dropped by the browser.
    }

    const meta = store.getState().imageMeta;
    if (active.kind === 'draw') {
      draftRect = null;
      if (!cancelled && meta !== null) {
        const rect = normalizeRect(active.startImg, active.currentImg, {
          width: meta.width,
          height: meta.height,
        });
        if (rect.width >= MIN_REGION_SIZE && rect.height >= MIN_REGION_SIZE) {
          const added = store.addRegion(rect);
          if (added !== null) {
            announce(`Added ${KIND_LABELS[added.kind]} region ${added.width} by ${added.height}.`);
          }
        }
      }
      scheduleRender();
    } else if (active.kind === 'move' || active.kind === 'resize') {
      if (cancelled) {
        store.previewRegions(active.beforeSnapshot);
      } else {
        store.commitPreviewedRegions(active.beforeSnapshot);
      }
    }

    updateCanvasCursor(store.getState());
  };

  const onCanvasPointerUp = (event: PointerEvent): void => finishInteraction(event, false);
  const onCanvasPointerCancel = (event: PointerEvent): void => finishInteraction(event, true);
  const onCanvasPointerLeave = (): void => {
    if (interaction === null) {
      store.setHoveredRegion(null);
    }
  };

  const onCanvasWheel = (event: WheelEvent): void => {
    if (!(event.ctrlKey || event.metaKey)) {
      return;
    }
    event.preventDefault();
    if (store.getState().sourceCanvas === null) {
      return;
    }
    const factor = Math.max(0.5, Math.min(2, Math.exp(-event.deltaY * 0.0022)));
    store.zoomBy(factor, lastTransform?.scale);
  };

  canvas.addEventListener('pointerdown', onCanvasPointerDown);
  canvas.addEventListener('pointermove', onCanvasPointerMove);
  canvas.addEventListener('pointerup', onCanvasPointerUp);
  canvas.addEventListener('pointercancel', onCanvasPointerCancel);
  canvas.addEventListener('pointerleave', onCanvasPointerLeave);
  canvasWrap.addEventListener('wheel', onCanvasWheel, { passive: false });

  // Window-level listeners
  const onWindowPointerDown = (event: PointerEvent): void => {
    if (!store.getState().privacyOpen) {
      return;
    }
    if (event.target instanceof Node && popoverWrap.contains(event.target)) {
      return;
    }
    store.setPrivacyOpen(false);
  };

  const onWindowDragEnter = (event: DragEvent): void => {
    if (!hasFileTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    dragDepth += 1;
    setDropActive(true);
  };

  const onWindowDragOver = (event: DragEvent): void => {
    if (!hasFileTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    if (event.dataTransfer !== null) {
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const onWindowDragLeave = (event: DragEvent): void => {
    if (!hasFileTransfer(event.dataTransfer)) {
      return;
    }
    if (dragDepth > 0) {
      dragDepth -= 1;
    }
    if (dragDepth === 0) {
      setDropActive(false);
    }
  };

  const onWindowDrop = (event: DragEvent): void => {
    dragDepth = 0;
    setDropActive(false);
    if (!hasFileTransfer(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file !== undefined) {
      void handleIngestFile(file);
    }
  };

  const onWindowPaste = (event: ClipboardEvent): void => {
    if (isTextInputTarget(event.target)) {
      return;
    }
    const clipboard = event.clipboardData;
    if (clipboard === null) {
      return;
    }

    let imageFile: File | null = null;
    for (const item of Array.from(clipboard.items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        imageFile = item.getAsFile();
        if (imageFile !== null) {
          break;
        }
      }
    }
    if (imageFile === null) {
      const firstFile = clipboard.files[0];
      if (firstFile !== undefined) {
        imageFile = firstFile;
      }
    }
    if (imageFile === null) {
      return;
    }

    event.preventDefault();
    void handleIngestFile(imageFile);
  };

  const onWindowKeyDown = (event: KeyboardEvent): void => {
    if (isEditableTarget(event.target)) {
      if (event.key === 'Escape' && store.getState().privacyOpen) {
        store.setPrivacyOpen(false);
      }
      return;
    }

    const state = store.getState();
    const hasMod = event.ctrlKey || event.metaKey;
    const keyLower = event.key.toLowerCase();

    if (event.key === 'Escape') {
      if (state.privacyOpen) {
        store.setPrivacyOpen(false);
      } else if (state.selectedRegionId !== null) {
        store.selectRegion(null);
      }
      return;
    }

    if (hasMod) {
      if (keyLower === 'z') {
        if (state.sourceCanvas === null) {
          return;
        }
        event.preventDefault();
        flushPendingSliderCommit();
        if (event.shiftKey) {
          store.redo();
        } else {
          store.undo();
        }
        return;
      }
      if (keyLower === 'y') {
        if (state.sourceCanvas === null) {
          return;
        }
        event.preventDefault();
        flushPendingSliderCommit();
        store.redo();
        return;
      }
      if (keyLower === 's') {
        if (state.sourceCanvas === null) {
          return;
        }
        event.preventDefault();
        handleDownloadPng();
        return;
      }
      if (keyLower === 'c') {
        const selectedText = window.getSelection()?.toString() ?? '';
        if (selectedText.length > 0 || state.sourceCanvas === null) {
          return;
        }
        event.preventDefault();
        handleCopyPng();
        return;
      }
      return;
    }

    if (event.altKey) {
      return;
    }

    if (
      event.key === ' ' &&
      !event.defaultPrevented &&
      !(event.target instanceof HTMLButtonElement) &&
      !(event.target instanceof HTMLElement && event.target.getAttribute('role') === 'option')
    ) {
      event.preventDefault();
      if (!spacePressed) {
        spacePressed = true;
        updateCanvasCursor(state);
      }
      return;
    }

    if (event.key === '\\') {
      if (state.sourceCanvas !== null && !event.repeat) {
        event.preventDefault();
        store.setComparing(true);
      }
      return;
    }

    switch (keyLower) {
      case '1':
        store.setTool('bar');
        return;
      case '2':
        store.setTool('blur');
        return;
      case '3':
        store.setTool('pixelate');
        return;
      case 'v':
        store.setTool('select');
        return;
      case '0':
        if (state.sourceCanvas !== null) {
          event.preventDefault();
          store.resetView();
        }
        return;
      case '+':
      case '=':
        if (state.sourceCanvas !== null) {
          event.preventDefault();
          store.zoomBy(ZOOM_STEP_FACTOR, lastTransform?.scale);
        }
        return;
      case '-':
      case '_':
        if (state.sourceCanvas !== null) {
          event.preventDefault();
          store.zoomBy(1 / ZOOM_STEP_FACTOR, lastTransform?.scale);
        }
        return;
      default:
        break;
    }

    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (state.selectedRegionId !== null) {
        event.preventDefault();
        flushPendingSliderCommit();
        store.deleteRegion(state.selectedRegionId);
        announce('Deleted selected region.');
      }
      return;
    }

    if (
      state.selectedRegionId !== null &&
      state.imageMeta !== null &&
      (event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      const bounds = { width: state.imageMeta.width, height: state.imageMeta.height };
      const targetId = state.selectedRegionId;
      const nextRegions = state.regions.map((region) =>
        region.id === targetId ? { ...region, ...nudgeRect(region, dx, dy, bounds) } : region,
      );
      store.commitRegions(nextRegions);
    }
  };

  const onWindowKeyUp = (event: KeyboardEvent): void => {
    if (event.key === '\\') {
      store.setComparing(false);
    }
    if (event.key === ' ') {
      spacePressed = false;
      updateCanvasCursor(store.getState());
    }
  };

  const onWindowBlur = (): void => {
    spacePressed = false;
    dragDepth = 0;
    setDropActive(false);
    cancelActiveInteraction();
    store.setComparing(false);
    updateCanvasCursor(store.getState());
  };

  window.addEventListener('pointerdown', onWindowPointerDown);
  window.addEventListener('dragenter', onWindowDragEnter);
  window.addEventListener('dragover', onWindowDragOver);
  window.addEventListener('dragleave', onWindowDragLeave);
  window.addEventListener('drop', onWindowDrop);
  window.addEventListener('paste', onWindowPaste);
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('keyup', onWindowKeyUp);
  window.addEventListener('blur', onWindowBlur);

  const resizeObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          scheduleRender();
        })
      : null;
  resizeObserver?.observe(canvasWrap);

  const unsubscribe = store.subscribe(syncUI);
  syncUI(store.getState());

  return {
    store,
    destroy(): void {
      destroyed = true;
      unsubscribe();
      resizeObserver?.disconnect();
      clearRenderCaches(false);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (toastTimer !== null) {
        window.clearTimeout(toastTimer);
        toastTimer = null;
      }
      window.removeEventListener('pointerdown', onWindowPointerDown);
      window.removeEventListener('dragenter', onWindowDragEnter);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('dragleave', onWindowDragLeave);
      window.removeEventListener('drop', onWindowDrop);
      window.removeEventListener('paste', onWindowPaste);
      window.removeEventListener('keydown', onWindowKeyDown);
      window.removeEventListener('keyup', onWindowKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      canvas.removeEventListener('pointercancel', onCanvasPointerCancel);
      canvas.removeEventListener('pointerleave', onCanvasPointerLeave);
      canvasWrap.removeEventListener('wheel', onCanvasWheel);
      root.textContent = '';
    },
  };
}
