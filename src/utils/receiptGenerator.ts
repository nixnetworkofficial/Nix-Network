import { getActiveReceiptAccent } from './studioCms';

export interface ReceiptLineItem {
  itemId?: string;
  title: string;
  category: string;
  quantity: number;
  amountLabel: string;
  lineNote?: string;
}

export interface ReceiptData {
  orderRef: string;
  orderId: string;
  clientName: string;
  discordTag: string;
  contact: string;
  totalLabel: string;
  budgetLabel: string;
  items: ReceiptLineItem[];
  itemCount: number;
  notes?: string;
  timestampIso: string;
  discordOk: boolean;
  emailOk: boolean;
}

const LOGICAL_WIDTH = 900;
const LOGICAL_HEIGHT = 1200;
const SCALE = 2;

const EMERALD = '#00ff88';
const BG_BLACK = '#000000';
const SURFACE_CARD = '#080808';
const SURFACE_DARK = '#070707';
const BORDER = '#18181b';
const TEXT_WHITE = '#ffffff';
const TEXT_LIGHT = '#e4e4e7';
const TEXT_MUTED = '#a1a1aa';
const TEXT_DIM = '#71717a';

const SANS_FONT = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const MONO_FONT = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let result = text;
  while (result.length > 0 && ctx.measureText(result + ellipsis).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return result + ellipsis;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const testLine = current ? `${current} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      current = testLine;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length === maxLines) {
          const remaining = [word, ...words.slice(i + 1)].join(' ');
          lines[maxLines - 1] = truncateText(
            ctx,
            `${lines[maxLines - 1]} ${remaining}`,
            maxWidth
          );
          return lines;
        }
        current = word;
      } else {
        lines.push(truncateText(ctx, word, maxWidth));
        if (lines.length === maxLines) return lines;
        current = '';
      }
    }
  }
  if (current) lines.push(truncateText(ctx, current, maxWidth));
  return lines;
}

function drawNixBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number
) {
  // Exact viewBox coordinates from BrandMark.tsx ("2 6 98 73")
  const scale = width / 98;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-2, -6);

  ctx.lineJoin = 'miter';
  ctx.miterLimit = 6;

  // Left hollow curved outer leg
  ctx.beginPath();
  ctx.moveTo(29, 10);
  ctx.lineTo(8, 74);
  ctx.bezierCurveTo(23.5, 74, 34.5, 65.5, 41.2, 44);
  ctx.lineTo(29, 10);
  ctx.closePath();
  ctx.fillStyle = BG_BLACK;
  ctx.fill();
  ctx.lineWidth = 2.9;
  ctx.strokeStyle = TEXT_WHITE;
  ctx.stroke();

  // Right hollow curved outer leg
  ctx.beginPath();
  ctx.moveTo(52, 74);
  ctx.lineTo(75, 74);
  ctx.lineTo(96, 10);
  ctx.bezierCurveTo(80, 10, 69.2, 18.5, 63.1, 40);
  ctx.lineTo(52, 74);
  ctx.closePath();
  ctx.fillStyle = BG_BLACK;
  ctx.fill();
  ctx.lineWidth = 2.9;
  ctx.strokeStyle = TEXT_WHITE;
  ctx.stroke();

  // Solid white central diagonal stroke
  ctx.beginPath();
  ctx.moveTo(29, 10);
  ctx.lineTo(52, 10);
  ctx.lineTo(63.1, 40);
  ctx.lineTo(52, 74);
  ctx.lineTo(29, 10);
  ctx.closePath();
  ctx.fillStyle = TEXT_WHITE;
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = TEXT_WHITE;
  ctx.stroke();

  // Neon emerald dot with subtle studio glow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 255, 136, 0.85)';
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(89.5, 68.5, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = EMERALD;
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawWatermark(ctx: CanvasRenderingContext2D) {
  ctx.save();
  ctx.font = `800 92px ${SANS_FONT}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.022)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const positions = [
    { x: LOGICAL_WIDTH * 0.5, y: LOGICAL_HEIGHT * 0.34 },
    { x: LOGICAL_WIDTH * 0.5, y: LOGICAL_HEIGHT * 0.62 },
  ];

  for (const pos of positions) {
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate((-24 * Math.PI) / 180);
    ctx.fillText('NIX NETWORK', 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

function drawBarcodeDecor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  seed: string
) {
  // Deterministic subtle studio invoice barcode graphic
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let cursor = x;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let i = 0; i < 36; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const width = (Math.abs(hash) % 3) + 1;
    const gap = ((Math.abs(hash >> 4) % 3) + 1.5);
    if (i % 7 === 0) {
      ctx.fillStyle = 'rgba(0, 255, 136, 0.48)';
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    }
    ctx.fillRect(cursor, y, width, height);
    cursor += width + gap;
  }
}

function formatReceiptDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}  •  ${timePart.toUpperCase()}`;
}

export async function generateReceiptPngBlob(data: ReceiptData): Promise<Blob> {
  // Wait briefly for loaded webfonts so typography renders crisply without stalling checkout
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 250)),
      ]);
    } catch {
      // Fallback fonts apply automatically
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = LOGICAL_WIDTH * SCALE;
  canvas.height = LOGICAL_HEIGHT * SCALE;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';

  const padX = 56;
  const contentW = LOGICAL_WIDTH - padX * 2; // 788

  const accentInfo = getActiveReceiptAccent();
  const activeAccent = accentInfo.hex;

  // 1. Pitch-black OLED background + subtle ambient studio lighting
  ctx.fillStyle = BG_BLACK;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const topGlow = ctx.createRadialGradient(
    LOGICAL_WIDTH - 120,
    40,
    10,
    LOGICAL_WIDTH - 120,
    40,
    460
  );
  topGlow.addColorStop(0, 'rgba(0, 255, 136, 0.11)');
  topGlow.addColorStop(0.5, 'rgba(0, 255, 136, 0.03)');
  topGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, 520);

  const bottomGlow = ctx.createRadialGradient(
    130,
    LOGICAL_HEIGHT - 80,
    10,
    130,
    LOGICAL_HEIGHT - 80,
    420
  );
  bottomGlow.addColorStop(0, 'rgba(0, 255, 136, 0.075)');
  bottomGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, LOGICAL_HEIGHT - 500, LOGICAL_WIDTH, 500);

  // Subtle diagonal brand watermark
  drawWatermark(ctx);

  // Outer sleek hairline invoice frame
  roundRectPath(ctx, 20, 20, LOGICAL_WIDTH - 40, LOGICAL_HEIGHT - 40, 20);
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Top subtle accent edge highlight bar
  const topBarGrad = ctx.createLinearGradient(padX, 0, LOGICAL_WIDTH - padX, 0);
  if (accentInfo.isRgbChroma) {
    topBarGrad.addColorStop(0, '#ff3b5c');
    topBarGrad.addColorStop(0.2, '#ffb700');
    topBarGrad.addColorStop(0.4, '#00ff88');
    topBarGrad.addColorStop(0.6, '#00e5ff');
    topBarGrad.addColorStop(0.8, '#7c3aed');
    topBarGrad.addColorStop(1, '#ec4899');
  } else if (accentInfo.isSpectrum) {
    topBarGrad.addColorStop(0, '#00ff88');
    topBarGrad.addColorStop(0.5, '#00e5ff');
    topBarGrad.addColorStop(1, '#a855f7');
  } else {
    topBarGrad.addColorStop(0, 'rgba(0, 255, 136, 0)');
    topBarGrad.addColorStop(0.5, activeAccent);
    topBarGrad.addColorStop(1, 'rgba(0, 255, 136, 0)');
  }
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(padX, 20, contentW, 2.5);

  // 2. Top Header
  const headerY = 62;
  drawNixBrandMark(ctx, padX, headerY + 2, 62);

  // Wordmark + tagline
  const brandTextX = padX + 78;
  ctx.fillStyle = TEXT_WHITE;
  ctx.font = `800 30px ${SANS_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('Nix Network', brandTextX, headerY + 1);

  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `600 10.5px ${SANS_FONT}`;
  ctx.fillText('CREATIVE  •  DIGITAL  •  STRATEGY', brandTextX + 1, headerY + 38);

  // Right side: "OFFICIAL RECEIPT" pill badge + live date/time
  const badgeText = 'OFFICIAL RECEIPT';
  ctx.font = `700 11px ${MONO_FONT}`;
  const badgeW = ctx.measureText(badgeText).width + 40;
  const badgeH = 28;
  const badgeX = LOGICAL_WIDTH - padX - badgeW;
  const badgeY = headerY + 3;

  roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 14);
  ctx.fillStyle = 'rgba(0, 255, 136, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Emerald indicator dot inside pill
  ctx.beginPath();
  ctx.arc(badgeX + 14, badgeY + badgeH / 2, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = EMERALD;
  ctx.fill();

  ctx.fillStyle = EMERALD;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, badgeX + 25, badgeY + badgeH / 2 + 0.5);

  ctx.textBaseline = 'top';
  ctx.textAlign = 'right';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `500 11.5px ${MONO_FONT}`;
  ctx.fillText(
    formatReceiptDate(data.timestampIso),
    LOGICAL_WIDTH - padX,
    badgeY + badgeH + 11
  );

  // 3. Accent Divider
  const dividerY = 148;
  const dividerGrad = ctx.createLinearGradient(padX, dividerY, LOGICAL_WIDTH - padX, dividerY);
  if (accentInfo.isSpectrum) {
    dividerGrad.addColorStop(0, '#00ff88');
    dividerGrad.addColorStop(0.5, '#00e5ff');
    dividerGrad.addColorStop(1, '#a855f7');
  } else {
    dividerGrad.addColorStop(0, activeAccent);
    dividerGrad.addColorStop(0.55, `${activeAccent}66`);
    dividerGrad.addColorStop(1, 'rgba(24, 24, 27, 0.9)');
  }
  ctx.fillStyle = dividerGrad;
  ctx.fillRect(padX, dividerY, contentW, 1.5);

  // Section intro strip
  let cursorY = dividerY + 26;
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 11px ${MONO_FONT}`;
  ctx.fillText('01  /  ORDER & CLIENT DETAILS', padX, cursorY);

  cursorY += 26;

  // 4. Order & Client Metadata 2x2 Grid
  const cardGap = 16;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 82;

  const metaCards = [
    {
      label: 'ORDER REFERENCE',
      value: data.orderRef,
      color: EMERALD,
      mono: true,
      accent: true,
    },
    {
      label: 'ORDER ID',
      value: data.orderId,
      color: TEXT_WHITE,
      mono: true,
      accent: false,
    },
    {
      label: 'CLIENT NAME',
      value: data.clientName,
      color: TEXT_WHITE,
      mono: false,
      accent: false,
    },
    {
      label: 'DISCORD HANDLE',
      value: data.discordTag,
      color: EMERALD,
      mono: true,
      accent: false,
    },
  ];

  metaCards.forEach((card, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = padX + col * (cardW + cardGap);
    const cy = cursorY + row * (cardH + cardGap);

    roundRectPath(ctx, cx, cy, cardW, cardH, 14);
    ctx.fillStyle = SURFACE_CARD;
    ctx.fill();
    ctx.strokeStyle = card.accent ? 'rgba(0, 255, 136, 0.35)' : BORDER;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_DIM;
    ctx.font = `600 10.5px ${MONO_FONT}`;
    ctx.fillText(card.label, cx + 20, cy + 19);

    ctx.fillStyle = card.color;
    ctx.font = card.mono ? `700 20px ${MONO_FONT}` : `700 19px ${SANS_FONT}`;
    ctx.fillText(truncateText(ctx, card.value, cardW - 40), cx + 20, cy + 43);
  });

  cursorY += cardH * 2 + cardGap + 14;

  // Compact contact bar
  roundRectPath(ctx, padX, cursorY, contentW, 44, 12);
  ctx.fillStyle = SURFACE_DARK;
  ctx.fill();
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 10.5px ${MONO_FONT}`;
  ctx.fillText('CONTACT', padX + 18, cursorY + 22);

  ctx.fillStyle = TEXT_LIGHT;
  ctx.font = `500 13.5px ${MONO_FONT}`;
  ctx.fillText(truncateText(ctx, data.contact, 405), padX + 94, cursorY + 22);

  ctx.textAlign = 'right';
  ctx.fillStyle = EMERALD;
  ctx.font = `600 10px ${MONO_FONT}`;
  ctx.fillText('• DISCORD • TELEGRAM • EMAIL SENT', LOGICAL_WIDTH - padX - 18, cursorY + 22);

  ctx.textBaseline = 'top';
  cursorY += 44 + 34;

  // 5. Itemized Services & Packs Breakdown
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 11px ${MONO_FONT}`;
  ctx.fillText('02  /  ITEMIZED SERVICES & PACKS', padX, cursorY);

  const countLabel = `${data.itemCount} ${data.itemCount === 1 ? 'ITEM' : 'ITEMS'}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = TEXT_MUTED;
  ctx.fillText(countLabel, LOGICAL_WIDTH - padX, cursorY);

  cursorY += 24;

  // Layout constraints so the table always fits neatly above the financial summary
  const summarySectionY = 824;
  const maxTableHeight = summarySectionY - cursorY - 26;
  const tableHeaderH = 42;
  const maxRowsArea = maxTableHeight - tableHeaderH;

  const totalItems = data.items.length;
  const maxVisibleRows = totalItems > 8 ? 7 : totalItems;
  const overflowCount = totalItems - maxVisibleRows;
  const displayRowCount = overflowCount > 0 ? maxVisibleRows + 1 : totalItems;

  const naturalRowH = displayRowCount <= 5 ? 58 : displayRowCount <= 7 ? 50 : 44;
  const rowH = Math.max(38, Math.min(naturalRowH, Math.floor(maxRowsArea / Math.max(1, displayRowCount))));
  const tableH = tableHeaderH + Math.max(1, displayRowCount) * rowH;

  roundRectPath(ctx, padX, cursorY, contentW, tableH, 14);
  ctx.fillStyle = SURFACE_DARK;
  ctx.fill();
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Header bar inside clipped table
  ctx.save();
  roundRectPath(ctx, padX, cursorY, contentW, tableH, 14);
  ctx.clip();

  ctx.fillStyle = '#0d0d10';
  ctx.fillRect(padX, cursorY, contentW, tableHeaderH);

  ctx.fillStyle = BORDER;
  ctx.fillRect(padX, cursorY + tableHeaderH, contentW, 1);

  const colItemX = padX + 22;
  const colCatX = padX + 430;
  const colQtyX = padX + 615;
  const colAmtX = LOGICAL_WIDTH - padX - 22;

  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 10.5px ${MONO_FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText('ITEM / SERVICE', colItemX, cursorY + tableHeaderH / 2);
  ctx.fillText('CATEGORY', colCatX, cursorY + tableHeaderH / 2);
  ctx.textAlign = 'center';
  ctx.fillText('QTY', colQtyX, cursorY + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', colAmtX, cursorY + tableHeaderH / 2);

  // Table rows
  const itemsToDraw = data.items.slice(0, maxVisibleRows);
  itemsToDraw.forEach((item, index) => {
    const ry = cursorY + tableHeaderH + index * rowH;
    const midY = ry + rowH / 2;

    if (index % 2 === 1) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.014)';
      ctx.fillRect(padX, ry, contentW, rowH);
    }

    if (index < displayRowCount - 1) {
      ctx.fillStyle = '#141418';
      ctx.fillRect(padX + 18, ry + rowH - 1, contentW - 36, 1);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_WHITE;
    ctx.font = `600 ${rowH <= 44 ? 13.5 : 14.5}px ${SANS_FONT}`;
    ctx.fillText(truncateText(ctx, item.title, 385), colItemX, midY);

    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 11.5px ${MONO_FONT}`;
    ctx.fillText(truncateText(ctx, item.category, 145), colCatX, midY);

    ctx.textAlign = 'center';
    ctx.fillStyle = TEXT_LIGHT;
    ctx.font = `600 13px ${MONO_FONT}`;
    ctx.fillText(`×${item.quantity}`, colQtyX, midY);

    const displayAmountLabel =
      item.amountLabel === '₹0 / FREE DROP'
        ? 'FREE DROP (₹0)'
        : item.amountLabel;
    const isFreeItem =
      displayAmountLabel === 'FREE' ||
      displayAmountLabel === 'Free Request' ||
      displayAmountLabel.includes('FREE DROP') ||
      displayAmountLabel === '₹0';

    ctx.textAlign = 'right';
    ctx.fillStyle = isFreeItem ? EMERALD : TEXT_WHITE;
    ctx.font = `700 ${displayAmountLabel.includes('FREE DROP') ? 12 : 13.5}px ${MONO_FONT}`;
    ctx.fillText(displayAmountLabel, colAmtX, midY);
  });

  if (overflowCount > 0) {
    const ry = cursorY + tableHeaderH + maxVisibleRows * rowH;
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = `500 12.5px ${MONO_FONT}`;
    ctx.fillText(
      `+ ${overflowCount} additional ${overflowCount === 1 ? 'item' : 'items'} included in order brief`,
      colItemX,
      ry + rowH / 2
    );
  }

  ctx.restore();

  // 6. Financial Summary Box
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 11px ${MONO_FONT}`;
  ctx.fillText('03  /  FINANCIAL SUMMARY', padX, summarySectionY);

  const summaryBoxY = summarySectionY + 24;
  const summaryBoxH = 148;

  roundRectPath(ctx, padX, summaryBoxY, contentW, summaryBoxH, 16);
  ctx.fillStyle = SURFACE_CARD;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.35)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Subtle emerald left accent strip inside summary box
  ctx.save();
  roundRectPath(ctx, padX, summaryBoxY, contentW, summaryBoxH, 16);
  ctx.clip();
  const accentGrad = ctx.createLinearGradient(0, summaryBoxY, 0, summaryBoxY + summaryBoxH);
  if (accentInfo.isSpectrum) {
    accentGrad.addColorStop(0, '#00ff88');
    accentGrad.addColorStop(0.5, '#00e5ff');
    accentGrad.addColorStop(1, '#a855f7');
  } else {
    accentGrad.addColorStop(0, activeAccent);
    accentGrad.addColorStop(1, `${activeAccent}40`);
  }
  ctx.fillStyle = accentGrad;
  ctx.fillRect(padX, summaryBoxY, 4, summaryBoxH);
  ctx.restore();

  // Estimated Total (left column)
  ctx.textAlign = 'left';
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 11px ${MONO_FONT}`;
  ctx.fillText('ESTIMATED TOTAL (INR)', padX + 28, summaryBoxY + 24);

  ctx.fillStyle = EMERALD;
  const isLongTotal = data.totalLabel.length > 14;
  ctx.font = `800 ${isLongTotal ? 24 : 34}px ${MONO_FONT}`;
  ctx.fillText(truncateText(ctx, data.totalLabel, 430), padX + 28, summaryBoxY + (isLongTotal ? 48 : 44));

  // Client Budget below inside summary box
  ctx.fillStyle = TEXT_DIM;
  ctx.font = `600 10.5px ${MONO_FONT}`;
  ctx.fillText('CLIENT BUDGET:', padX + 28, summaryBoxY + 106);

  ctx.fillStyle = EMERALD;
  ctx.font = `700 14.5px ${MONO_FONT}`;
  ctx.fillText(truncateText(ctx, data.budgetLabel, 300), padX + 148, summaryBoxY + 104);

  // Confirmed & Dispatched Official Stamp (right side)
  const stampW = 248;
  const stampH = 74;
  const stampX = LOGICAL_WIDTH - padX - 28 - stampW;
  const stampY = summaryBoxY + (summaryBoxH - stampH) / 2;

  ctx.save();
  ctx.translate(stampX + stampW / 2, stampY + stampH / 2);
  ctx.rotate((-2.5 * Math.PI) / 180);

  roundRectPath(ctx, -stampW / 2, -stampH / 2, stampW, stampH, 10);
  ctx.fillStyle = 'rgba(0, 255, 136, 0.08)';
  ctx.fill();
  ctx.strokeStyle = EMERALD;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  roundRectPath(ctx, -stampW / 2 + 5, -stampH / 2 + 5, stampW - 10, stampH - 10, 7);
  ctx.strokeStyle = 'rgba(0, 255, 136, 0.35)';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 255, 136, 0.8)';
  ctx.font = `700 9.5px ${MONO_FONT}`;
  ctx.fillText('STATUS', 0, -14);

  ctx.fillStyle = EMERALD;
  ctx.font = `800 12.5px ${MONO_FONT}`;
  ctx.fillText('CONFIRMED & DISPATCHED', 0, 8);

  ctx.restore();

  // 7. Project Brief / Authenticity Strip between summary & footer
  const extraY = summaryBoxY + summaryBoxH + 22;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if (data.notes && data.notes.trim().length > 0) {
    roundRectPath(ctx, padX, extraY, contentW, 66, 12);
    ctx.fillStyle = SURFACE_DARK;
    ctx.fill();
    ctx.strokeStyle = BORDER;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = TEXT_DIM;
    ctx.font = `600 9.5px ${MONO_FONT}`;
    ctx.fillText('PROJECT BRIEF', padX + 18, extraY + 13);

    ctx.fillStyle = TEXT_LIGHT;
    ctx.font = `400 12.5px ${SANS_FONT}`;
    const noteLines = wrapText(ctx, data.notes, contentW - 36, 2);
    noteLines.forEach((line, i) => {
      ctx.fillText(line, padX + 18, extraY + 30 + i * 16);
    });
  } else {
    // Sleek verification bar with deterministic barcode graphic
    ctx.fillStyle = TEXT_DIM;
    ctx.font = `500 11px ${SANS_FONT}`;
    ctx.fillText(
      'Our production desk will reach out promptly via Discord or WhatsApp to finalize your deliverables.',
      padX + 2,
      extraY + 12
    );
    drawBarcodeDecor(ctx, padX + 2, extraY + 36, 24, `${data.orderRef}-${data.orderId}`);

    ctx.textAlign = 'right';
    ctx.fillStyle = TEXT_DIM;
    ctx.font = `500 10.5px ${MONO_FONT}`;
    ctx.fillText(`REF  ${data.orderRef}  •  ${data.orderId}`, LOGICAL_WIDTH - padX - 2, extraY + 42);
  }

  // 8. Branded Footer Bar
  const footerLineY = LOGICAL_HEIGHT - 102;
  const footerGrad = ctx.createLinearGradient(padX, footerLineY, LOGICAL_WIDTH - padX, footerLineY);
  footerGrad.addColorStop(0, 'rgba(24, 24, 27, 0.2)');
  footerGrad.addColorStop(0.5, 'rgba(0, 255, 136, 0.45)');
  footerGrad.addColorStop(1, 'rgba(24, 24, 27, 0.2)');
  ctx.fillStyle = footerGrad;
  ctx.fillRect(padX, footerLineY, contentW, 1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = TEXT_LIGHT;
  ctx.font = `600 12px ${MONO_FONT}`;
  ctx.fillText(
    'discord.gg/CU4jcQCpx2  •  youtube.com/@nixnetworkofficial',
    LOGICAL_WIDTH / 2,
    footerLineY + 28
  );

  ctx.fillStyle = TEXT_DIM;
  ctx.font = `500 10.5px ${SANS_FONT}`;
  ctx.fillText(
    'Electronically issued by Nix Network Order Desk  •  Creative, Digital & Strategy',
    LOGICAL_WIDTH / 2,
    footerLineY + 54
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
          return;
        }
        try {
          const dataUrl = canvas.toDataURL('image/png');
          const binary = atob(dataUrl.split(',')[1]);
          const array = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) {
            array[i] = binary.charCodeAt(i);
          }
          resolve(new Blob([array], { type: 'image/png' }));
        } catch (err) {
          reject(err);
        }
      },
      'image/png',
      1.0
    );
  });
}

export async function downloadReceiptPng(data: ReceiptData): Promise<void> {
  const blob = await generateReceiptPngBlob(data);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Nix-Network-Receipt-${data.orderRef}.png`;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
