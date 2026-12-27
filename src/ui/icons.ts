const SVG_NS = 'http://www.w3.org/2000/svg';

type PrimitiveSpec =
  | readonly ['path', Readonly<Record<string, string>>]
  | readonly ['rect', Readonly<Record<string, string>>]
  | readonly ['circle', Readonly<Record<string, string>>]
  | readonly ['line', Readonly<Record<string, string>>];

export type IconName =
  | 'logo'
  | 'shield'
  | 'upload'
  | 'folder'
  | 'undo'
  | 'redo'
  | 'eye'
  | 'copy'
  | 'download'
  | 'bar'
  | 'blur'
  | 'pixelate'
  | 'select'
  | 'trash'
  | 'link'
  | 'unlink'
  | 'zoomIn'
  | 'zoomOut'
  | 'fit'
  | 'x'
  | 'plus'
  | 'check'
  | 'alert'
  | 'image'
  | 'sliders'
  | 'chevronDown'
  | 'sparkle';

const ICON_PATHS: Readonly<Record<IconName, readonly PrimitiveSpec[]>> = {
  logo: [
    ['rect', { x: '2.5', y: '2.5', width: '19', height: '19', rx: '5' }],
    ['line', { x1: '7', y1: '7.75', x2: '17', y2: '7.75', 'stroke-opacity': '0.45' }],
    [
      'rect',
      {
        x: '5',
        y: '10.25',
        width: '14',
        height: '3.5',
        rx: '1.25',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
    ['line', { x1: '7', y1: '16.25', x2: '13.5', y2: '16.25', 'stroke-opacity': '0.45' }],
  ],
  shield: [
    [
      'path',
      {
        d: 'M12 2.75l7.25 3v5.65c0 4.72-3.09 8.95-7.25 10.35-4.16-1.4-7.25-5.63-7.25-10.35V5.75L12 2.75z',
      },
    ],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  upload: [
    ['path', { d: 'M12 15V4' }],
    ['path', { d: 'm7.5 8.5 4.5-4.5 4.5 4.5' }],
    ['path', { d: 'M4 15.5v2.75A1.75 1.75 0 0 0 5.75 20h12.5A1.75 1.75 0 0 0 20 18.25V15.5' }],
  ],
  folder: [
    ['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z' }],
  ],
  undo: [
    ['path', { d: 'M9 14 4 9l5-5' }],
    ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' }],
  ],
  redo: [
    ['path', { d: 'm15 14 5-5-5-5' }],
    ['path', { d: 'M20 9H9.5a5.5 5.5 0 0 0 0 11H13' }],
  ],
  eye: [
    [
      'path',
      { d: 'M2.25 12S5.75 5.5 12 5.5 21.75 12 21.75 12 18.25 18.5 12 18.5 2.25 12 2.25 12z' },
    ],
    ['circle', { cx: '12', cy: '12', r: '2.75' }],
  ],
  copy: [
    ['rect', { x: '9', y: '9', width: '11', height: '11', rx: '2' }],
    ['path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }],
  ],
  download: [
    ['path', { d: 'M12 4v11' }],
    ['path', { d: 'm7.5 10.5 4.5 4.5 4.5-4.5' }],
    ['path', { d: 'M4 15.5v2.75A1.75 1.75 0 0 0 5.75 20h12.5A1.75 1.75 0 0 0 20 18.25V15.5' }],
  ],
  bar: [
    [
      'rect',
      { x: '3', y: '8', width: '18', height: '8', rx: '2', fill: 'currentColor', stroke: 'none' },
    ],
  ],
  blur: [
    ['circle', { cx: '12', cy: '12', r: '2.25', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '12', cy: '12', r: '5.5', 'stroke-dasharray': '2.4 2.4' }],
    ['circle', { cx: '12', cy: '12', r: '8.75', 'stroke-opacity': '0.45' }],
  ],
  pixelate: [
    [
      'rect',
      {
        x: '4',
        y: '4',
        width: '4.5',
        height: '4.5',
        rx: '0.75',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
    ['rect', { x: '9.75', y: '4', width: '4.5', height: '4.5', rx: '0.75', 'stroke-width': '1.5' }],
    [
      'rect',
      {
        x: '15.5',
        y: '4',
        width: '4.5',
        height: '4.5',
        rx: '0.75',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
    ['rect', { x: '4', y: '9.75', width: '4.5', height: '4.5', rx: '0.75', 'stroke-width': '1.5' }],
    [
      'rect',
      {
        x: '9.75',
        y: '9.75',
        width: '4.5',
        height: '4.5',
        rx: '0.75',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
    [
      'rect',
      { x: '15.5', y: '9.75', width: '4.5', height: '4.5', rx: '0.75', 'stroke-width': '1.5' },
    ],
    [
      'rect',
      {
        x: '4',
        y: '15.5',
        width: '4.5',
        height: '4.5',
        rx: '0.75',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
    [
      'rect',
      { x: '9.75', y: '15.5', width: '4.5', height: '4.5', rx: '0.75', 'stroke-width': '1.5' },
    ],
    [
      'rect',
      {
        x: '15.5',
        y: '15.5',
        width: '4.5',
        height: '4.5',
        rx: '0.75',
        fill: 'currentColor',
        stroke: 'none',
      },
    ],
  ],
  select: [['path', { d: 'M5 3.5l14 7.5-6.2 1.6L10.5 19 5 3.5z' }]],
  trash: [
    ['path', { d: 'M4 6.5h16' }],
    ['path', { d: 'M9.5 6.5V4.75A1.25 1.25 0 0 1 10.75 3.5h2.5a1.25 1.25 0 0 1 1.25 1.25V6.5' }],
    ['path', { d: 'M6.5 6.5l.75 12.25A1.5 1.5 0 0 0 8.75 20h6.5a1.5 1.5 0 0 0 1.5-1.25L17.5 6.5' }],
    ['path', { d: 'M10 11v5' }],
    ['path', { d: 'M14 11v5' }],
  ],
  link: [
    ['path', { d: 'M10 13a4.5 4.5 0 0 0 6.54.54l2.46-2.46a4.5 4.5 0 0 0-6.36-6.36L11.2 6.16' }],
    ['path', { d: 'M14 11a4.5 4.5 0 0 0-6.54-.54L5 12.92a4.5 4.5 0 0 0 6.36 6.36l1.44-1.44' }],
  ],
  unlink: [
    ['path', { d: 'M18.84 12.25l1.72-1.71a4.5 4.5 0 0 0-6.36-6.36l-1.72 1.71' }],
    ['path', { d: 'M5.16 11.75l-1.72 1.71a4.5 4.5 0 0 0 6.36 6.36l1.72-1.71' }],
    ['path', { d: 'M8 2.5v3' }],
    ['path', { d: 'M2.5 8h3' }],
    ['path', { d: 'M16 18.5v3' }],
    ['path', { d: 'M18.5 16h3' }],
  ],
  zoomIn: [
    ['path', { d: 'M12 5.5v13', 'stroke-width': '2' }],
    ['path', { d: 'M5.5 12h13', 'stroke-width': '2' }],
  ],
  zoomOut: [['path', { d: 'M5.5 12h13', 'stroke-width': '2' }]],
  fit: [
    ['path', { d: 'M4 9V5.75A1.75 1.75 0 0 1 5.75 4H9' }],
    ['path', { d: 'M15 4h3.25A1.75 1.75 0 0 1 20 5.75V9' }],
    ['path', { d: 'M20 15v3.25A1.75 1.75 0 0 1 18.25 20H15' }],
    ['path', { d: 'M9 20H5.75A1.75 1.75 0 0 1 4 18.25V15' }],
  ],
  x: [
    ['path', { d: 'M6 6l12 12' }],
    ['path', { d: 'M18 6L6 18' }],
  ],
  plus: [
    ['path', { d: 'M12 5v14' }],
    ['path', { d: 'M5 12h14' }],
  ],
  check: [['path', { d: 'm5 12.5 4.5 4.5L19 7.5' }]],
  alert: [
    [
      'path',
      {
        d: 'M10.29 3.86L2.82 17a2 2 0 0 0 1.71 3h14.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
      },
    ],
    ['path', { d: 'M12 9.5v4' }],
    ['circle', { cx: '12', cy: '16.5', r: '0.6', fill: 'currentColor', stroke: 'none' }],
  ],
  image: [
    ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2.5' }],
    ['circle', { cx: '8.75', cy: '9.25', r: '1.5' }],
    ['path', { d: 'M21 15.5l-4.75-4.75a1.5 1.5 0 0 0-2.12 0L6.5 18.5' }],
  ],
  sliders: [
    ['path', { d: 'M4 7h4' }],
    ['path', { d: 'M12 7h8' }],
    ['circle', { cx: '10', cy: '7', r: '2' }],
    ['path', { d: 'M4 17h10' }],
    ['path', { d: 'M18 17h2' }],
    ['circle', { cx: '16', cy: '17', r: '2' }],
  ],
  chevronDown: [['path', { d: 'm6 9.5 6 6 6-6' }]],
  sparkle: [
    ['path', { d: 'M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3z' }],
    ['path', { d: 'M19 3.75v3' }],
    ['path', { d: 'M17.5 5.25h3' }],
  ],
};

function escapeAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function resolveClassName(className?: string): string {
  return className ? `vf-icon ${className}` : 'vf-icon';
}

export function iconSvg(name: IconName, className?: string): string {
  const specs = ICON_PATHS[name];
  const children = specs
    .map(([tag, attrs]) => {
      const serializedAttrs = Object.entries(attrs)
        .map(([key, value]) => `${key}="${escapeAttr(value)}"`)
        .join(' ');
      return `<${tag} ${serializedAttrs}/>`;
    })
    .join('');

  return `<svg xmlns="${SVG_NS}" class="${escapeAttr(resolveClassName(className))}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`;
}

export function createIconElement(name: IconName, className?: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', resolveClassName(className));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  for (const [tag, attrs] of ICON_PATHS[name]) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, value);
    }
    svg.appendChild(node);
  }

  return svg;
}
