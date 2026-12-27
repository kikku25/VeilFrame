import { drawRoundedRectPath } from './compositor';

export const SAMPLE_IMAGE_NAME = 'sample-bug-report.png';

const SAMPLE_WIDTH = 1040;
const SAMPLE_HEIGHT = 640;

const SANS_FONT = 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function drawCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string = '#ffffff',
  stroke: string = '#e4e4e7',
): void {
  drawRoundedRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  bg: string,
  fg: string,
): number {
  ctx.save();
  ctx.font = `600 12px ${SANS_FONT}`;
  const textW = ctx.measureText(label).width;
  const pillW = Math.ceil(textW + 20);
  const pillH = 24;

  drawRoundedRectPath(ctx, x, y, pillW, pillH, 12);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 10, y + pillH / 2 + 0.5);
  ctx.restore();
  return pillW;
}

function drawFieldRow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
  mono: boolean,
  highlightBg?: string,
): void {
  ctx.fillStyle = '#71717a';
  ctx.font = `500 12px ${SANS_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(label, x, y);

  if (highlightBg !== undefined) {
    drawRoundedRectPath(ctx, x - 6, y + 6, width + 12, 30, 6);
    ctx.fillStyle = highlightBg;
    ctx.fill();
  }

  ctx.fillStyle = '#09090b';
  ctx.font = mono ? `500 13.5px ${MONO_FONT}` : `500 14px ${SANS_FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y + 21);
}

/**
 * Generates a crisp 1040x640 synthetic bug-report dashboard screenshot with clearly
 * fake personal/credential fields for testing redaction and framing offline.
 */
export function createSampleScreenshotCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SAMPLE_WIDTH;
  canvas.height = SAMPLE_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (ctx === null) {
    throw new Error('Could not acquire 2D canvas context for sample screenshot.');
  }

  // Base surface
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);

  // Top bar
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, SAMPLE_WIDTH, 52);
  ctx.fillStyle = '#e4e4e7';
  ctx.fillRect(0, 52, SAMPLE_WIDTH, 1);

  // Minimal window dots
  const dotColors = ['#d4d4d8', '#d4d4d8', '#d4d4d8'];
  for (let i = 0; i < dotColors.length; i++) {
    ctx.beginPath();
    ctx.arc(24 + i * 18, 26, 5, 0, Math.PI * 2);
    ctx.fillStyle = dotColors[i] ?? '#d4d4d8';
    ctx.fill();
  }

  // Breadcrumb
  const breadcrumbPrefix = 'Support Desk  /  Orders  /  ';
  ctx.font = `500 13px ${SANS_FONT}`;
  ctx.fillStyle = '#71717a';
  ctx.textBaseline = 'middle';
  ctx.fillText(breadcrumbPrefix, 96, 26.5);
  const breadcrumbOffset = 96 + ctx.measureText(breadcrumbPrefix).width;
  ctx.fillStyle = '#18181b';
  ctx.font = `600 13px ${MONO_FONT}`;
  ctx.fillText('ORD-8429-DEMO', breadcrumbOffset, 26.5);

  drawPill(ctx, 840, 14, 'Escalated', '#fef2f2', '#b91c1c');
  ctx.font = `500 12px ${SANS_FONT}`;
  ctx.fillStyle = '#71717a';
  ctx.textAlign = 'right';
  ctx.fillText('Dec 27, 2026', 1012, 26.5);
  ctx.textAlign = 'left';

  // Sidebar
  const sidebarW = 204;
  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 53, sidebarW, SAMPLE_HEIGHT - 53);
  ctx.fillStyle = '#e4e4e7';
  ctx.fillRect(sidebarW, 53, 1, SAMPLE_HEIGHT - 53);

  ctx.font = `600 11px ${SANS_FONT}`;
  ctx.fillStyle = '#a1a1aa';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('WORKSPACE', 22, 86);

  const navItems = ['Overview', 'Orders', 'Customers', 'API Keys', 'Audit Log', 'Billing'];
  for (let i = 0; i < navItems.length; i++) {
    const label = navItems[i] ?? '';
    const itemY = 102 + i * 38;
    const isActive = label === 'Orders';

    if (isActive) {
      drawRoundedRectPath(ctx, 12, itemY, sidebarW - 24, 32, 7);
      ctx.fillStyle = '#f4f4f5';
      ctx.fill();
      ctx.strokeStyle = '#e4e4e7';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = isActive ? '#09090b' : '#52525b';
    ctx.font = isActive ? `600 13.5px ${SANS_FONT}` : `500 13.5px ${SANS_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 24, itemY + 16.5);
  }

  // Synthetic data badge at bottom of sidebar
  drawRoundedRectPath(ctx, 16, 566, sidebarW - 32, 52, 8);
  ctx.fillStyle = '#f4f4f5';
  ctx.fill();
  ctx.font = `600 11px ${SANS_FONT}`;
  ctx.fillStyle = '#3f3f46';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('SYNTHETIC SAMPLE', 28, 588);
  ctx.font = `400 11.5px ${SANS_FONT}`;
  ctx.fillStyle = '#71717a';
  ctx.fillText('Safe to redact & share', 28, 606);

  // Main panel header
  const mainX = sidebarW + 32;
  const mainW = SAMPLE_WIDTH - mainX - 32;

  ctx.fillStyle = '#09090b';
  ctx.font = `700 22px ${SANS_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Order Incident · ORD-8429-DEMO', mainX, 94);

  ctx.fillStyle = '#52525b';
  ctx.font = `400 13.5px ${SANS_FONT}`;
  ctx.fillText(
    'Checkout webhook retry timed out after 30s (HTTP 504). Review fields before attaching to issue.',
    mainX,
    118,
  );

  // Metric cards
  const cardGap = 16;
  const metricW = (mainW - cardGap * 2) / 3;
  const metrics = [
    { label: 'Error Rate', value: '2.4%', note: '+0.8% in last hour', accent: '#b91c1c' },
    { label: 'Order Total', value: '$1,284.00', note: '4 retry attempts', accent: '#18181b' },
    { label: 'Response Time', value: '30.2s', note: 'Exceeded 30s limit', accent: '#b45309' },
  ];

  for (let i = 0; i < metrics.length; i++) {
    const metric = metrics[i];
    if (metric === undefined) {
      continue;
    }
    const cx = mainX + i * (metricW + cardGap);
    drawCard(ctx, cx, 138, metricW, 88);

    ctx.fillStyle = '#71717a';
    ctx.font = `500 12px ${SANS_FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(metric.label, cx + 18, 164);

    ctx.fillStyle = metric.accent;
    ctx.font = `700 24px ${SANS_FONT}`;
    ctx.fillText(metric.value, cx + 18, 195);

    ctx.fillStyle = '#71717a';
    ctx.font = `400 12px ${SANS_FONT}`;
    ctx.fillText(metric.note, cx + 18, 214);
  }

  // Two-column detail cards
  const colW = (mainW - cardGap) / 2;
  const detailY = 246;
  const detailH = 224;

  // Left card: Customer contact (synthetic PII)
  drawCard(ctx, mainX, detailY, colW, detailH);
  ctx.fillStyle = '#09090b';
  ctx.font = `600 14px ${SANS_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Customer Details', mainX + 20, detailY + 30);
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(mainX + 1, detailY + 42, colW - 2, 1);

  drawFieldRow(
    ctx,
    mainX + 20,
    detailY + 66,
    colW - 40,
    'Customer Email',
    'alex.rivera@example.test',
    true,
    '#f4f4f5',
  );
  drawFieldRow(
    ctx,
    mainX + 20,
    detailY + 120,
    colW - 40,
    'Phone Number',
    '+1 (555) 014-8920',
    true,
    '#f4f4f5',
  );
  drawFieldRow(
    ctx,
    mainX + 20,
    detailY + 174,
    colW - 40,
    'Order ID',
    'ORD-8429-DEMO',
    true,
    '#f4f4f5',
  );

  // Right card: Integration & API credentials (synthetic secret)
  const rightX = mainX + colW + cardGap;
  drawCard(ctx, rightX, detailY, colW, detailH);
  ctx.fillStyle = '#09090b';
  ctx.font = `600 14px ${SANS_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Webhook & Credentials', rightX + 20, detailY + 30);
  ctx.fillStyle = '#f4f4f5';
  ctx.fillRect(rightX + 1, detailY + 42, colW - 2, 1);

  drawFieldRow(
    ctx,
    rightX + 20,
    detailY + 66,
    colW - 40,
    'API Key (test)',
    'sk_test_0000_DEMO_NOT_REAL',
    true,
    '#fef3c7',
  );
  drawFieldRow(
    ctx,
    rightX + 20,
    detailY + 120,
    colW - 40,
    'Webhook Endpoint',
    'POST /v2/webhooks/checkout',
    true,
  );
  drawFieldRow(
    ctx,
    rightX + 20,
    detailY + 174,
    colW - 40,
    'Trace ID',
    'trc_demo_99182_local',
    true,
  );

  // Bottom event table
  const tableY = 490;
  const tableH = 128;
  drawCard(ctx, mainX, tableY, mainW, tableH);

  ctx.fillStyle = '#09090b';
  ctx.font = `600 13.5px ${SANS_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Recent Delivery Events', mainX + 20, tableY + 28);
  ctx.fillStyle = '#e4e4e7';
  ctx.fillRect(mainX + 1, tableY + 40, mainW - 2, 1);

  const events = [
    {
      time: '14:02:11 UTC',
      message: 'POST /v2/webhooks/checkout timed out',
      status: '504 Timeout',
      bg: '#fef2f2',
      fg: '#b91c1c',
    },
    {
      time: '14:01:40 UTC',
      message: 'Retry #2 scheduled for ORD-8429-DEMO',
      status: 'Retrying',
      bg: '#fffbeb',
      fg: '#b45309',
    },
    {
      time: '14:01:08 UTC',
      message: 'Payment authorized ($1,284.00)',
      status: '200 OK',
      bg: '#ecfdf5',
      fg: '#047857',
    },
  ];

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev === undefined) {
      continue;
    }
    const rowY = tableY + 56 + i * 26;
    ctx.font = `500 12px ${MONO_FONT}`;
    ctx.fillStyle = '#71717a';
    ctx.textBaseline = 'middle';
    ctx.fillText(ev.time, mainX + 20, rowY);

    ctx.font = `400 12.5px ${SANS_FONT}`;
    ctx.fillStyle = '#18181b';
    ctx.fillText(ev.message, mainX + 136, rowY);

    ctx.font = `600 11.5px ${SANS_FONT}`;
    const badgeW = ctx.measureText(ev.status).width + 14;
    const badgeX = mainX + mainW - 20 - badgeW;
    drawRoundedRectPath(ctx, badgeX, rowY - 10, badgeW, 20, 10);
    ctx.fillStyle = ev.bg;
    ctx.fill();
    ctx.fillStyle = ev.fg;
    ctx.textAlign = 'center';
    ctx.fillText(ev.status, badgeX + badgeW / 2, rowY + 0.5);
    ctx.textAlign = 'left';
  }

  return canvas;
}
