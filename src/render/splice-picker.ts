import { SPLICE_HEAL_HP } from '../combat/combat-config';
import { SPLICE_DEFS, type SpliceId } from '../combat/roguelike';
import type { SectorId } from '../record/sector';
import { MODEL_STYLE, PICKER_STYLE } from '../tuning';
import type { Rect } from './battle-view';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';

export const SECTOR_TAG_TEXT: Record<SectorId, string> = {
  move: '行进',
  parry: '招架',
  attack: '处刑',
  discharge: '散热',
};

export interface DraftPickerLayout {
  headerRect: Rect;
  cards: Rect[];
}

const NO_LINE_START = '，。、；：！？）%';

export function computeDraftCardRects(layout: Layout, count: number): Rect[] {
  return computeDraftPickerLayout(layout, count).cards;
}

export function computeDraftPickerLayout(
  layout: Layout,
  count: number,
): DraftPickerLayout {
  const { W, H } = layout;
  const gap = PICKER_STYLE.cardGapPx;
  const side = PICKER_STYLE.sideMarginPx;
  const titleH = PICKER_STYLE.titleBlockHeightPx;
  if (count <= 0) {
    return {
      headerRect: { x: side, y: 0, w: Math.max(0, W - 2 * side), h: 0 },
      cards: [],
    };
  }

  const cards: Rect[] = [];
  let headerTop: number;
  if (W >= PICKER_STYLE.rowMinWidthPx) {
    const cardW = Math.min(
      PICKER_STYLE.rowCardMaxWidthPx,
      Math.floor((W - 2 * side - (count - 1) * gap) / count),
    );
    const cardH = Math.min(
      PICKER_STYLE.rowCardMaxHeightPx,
      H - titleH - 2 * side - 48,
    );
    const totalW = count * cardW + (count - 1) * gap;
    const left = Math.round((W - totalW) / 2);
    const blockTop = Math.round((H - (titleH + cardH)) / 2);
    headerTop = Math.max(76, blockTop);
    const top = headerTop + titleH;
    for (let i = 0; i < count; i++) {
      cards.push({ x: left + i * (cardW + gap), y: top, w: cardW, h: cardH });
    }
  } else {
    const cardW = W - 2 * side;
    const availH = H - titleH - 2 * side - 48 - (count - 1) * gap;
    const cardH = Math.min(
      PICKER_STYLE.columnCardMaxHeightPx,
      Math.floor(availH / count),
    );
    const totalH = titleH + count * cardH + (count - 1) * gap;
    headerTop = Math.max(76, Math.round((H - totalH) / 2));
    const top = headerTop + titleH;
    for (let i = 0; i < count; i++) {
      cards.push({
        x: side,
        y: top + i * (cardH + gap),
        w: cardW,
        h: cardH,
      });
    }
  }

  return {
    headerRect: {
      x: side,
      y: headerTop,
      w: Math.max(0, W - 2 * side),
      h: titleH - 6,
    },
    cards,
  };
}

export function hitTestDraftCard(
  rects: readonly Rect[],
  x: number,
  y: number,
): number {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      return i;
    }
  }
  return -1;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    if (
      line !== '' &&
      !NO_LINE_START.includes(ch) &&
      ctx.measureText(next).width > maxWidth
    ) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

function fitTitle(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseSize: number,
  maxWidth: number,
): void {
  let size = baseSize;
  while (size > 10) {
    ctx.font = `bold ${size}px ${MODEL_STYLE.hudFontFamily}`;
    if (ctx.measureText(text).width <= maxWidth) return;
    size -= 1;
  }
  ctx.font = `bold ${size}px ${MODEL_STYLE.hudFontFamily}`;
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  spliceId: SpliceId,
): void {
  const def = SPLICE_DEFS[spliceId];
  const color = PALETTE.sectors[def.sector];
  const pad = PICKER_STYLE.cardPadPx;
  const innerW = rect.w - 2 * pad;
  const accentH = PICKER_STYLE.accentBarHeightPx;

  ctx.fillStyle = PALETTE.picker.cardBg;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  ctx.fillStyle = color;
  ctx.fillRect(rect.x, rect.y, rect.w, accentH);

  ctx.strokeStyle = PALETTE.picker.cardInnerRule;
  ctx.lineWidth = LINE_WIDTHS.thin;
  const inset = PICKER_STYLE.cardInnerInsetPx;
  ctx.strokeRect(
    rect.x + inset,
    rect.y + accentH + inset - 1,
    rect.w - inset * 2,
    rect.h - accentH - inset * 2 + 1,
  );

  ctx.strokeStyle = PALETTE.picker.cardBorder;
  ctx.lineWidth = PICKER_STYLE.cardBorderWidthPx;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

  const tagText = `${SECTOR_TAG_TEXT[def.sector]}扇区`;
  ctx.font = `bold ${PICKER_STYLE.tagFontPx}px ${MODEL_STYLE.hudFontFamily}`;
  const tagW = Math.ceil(ctx.measureText(tagText).width) + 16;
  const tagH = PICKER_STYLE.tagHeightPx;
  const tagX = rect.x + pad;
  const tagY = rect.y + pad + accentH - 2;
  ctx.fillStyle = color;
  ctx.fillRect(tagX, tagY, tagW, tagH);
  ctx.strokeStyle = PALETTE.picker.cardBorder;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(tagX, tagY, tagW, tagH);
  ctx.fillStyle = PALETTE.picker.tagText;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, tagX + 8, tagY + tagH / 2 + 0.5);

  const nameY = tagY + tagH + 10;
  ctx.fillStyle = PALETTE.picker.titleText;
  fitTitle(ctx, def.name, PICKER_STYLE.titleFontPx, innerW);
  ctx.textBaseline = 'top';
  ctx.fillText(def.name, rect.x + pad, nameY);

  const ruleY = nameY + 30;
  ctx.strokeStyle = PALETTE.picker.cardInnerRule;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  ctx.moveTo(rect.x + pad, ruleY);
  ctx.lineTo(rect.x + rect.w - pad, ruleY);
  ctx.stroke();

  const bodyTop = ruleY + 8;
  const bodyH = rect.y + rect.h - pad - bodyTop;
  let size = PICKER_STYLE.bodyFontMaxPx;
  let lines: string[] = [];
  let lineH = 0;
  while (size >= PICKER_STYLE.bodyFontMinPx) {
    ctx.font = `${size}px ${MODEL_STYLE.hudFontFamily}`;
    lines = wrapText(ctx, def.effectText, innerW);
    lineH = Math.round(size * 1.45);
    if (lines.length * lineH <= bodyH) break;
    size -= 1;
  }
  ctx.fillStyle = PALETTE.picker.bodyText;
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], rect.x + pad, bodyTop + i * lineH);
  }
}

export function drawSplicePicker(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  choices: readonly SpliceId[],
): void {
  const { W, H } = layout;
  const { headerRect, cards } = computeDraftPickerLayout(layout, choices.length);

  ctx.save();
  ctx.fillStyle = PALETTE.picker.overlayBg;
  ctx.fillRect(0, 0, W, H);

  if (cards.length > 0) {
    const titleBottom = headerRect.y + headerRect.h - 4;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = PALETTE.picker.headerTitle;
    fitTitle(
      ctx,
      '选择一张黑胶采样贴片',
      PICKER_STYLE.headerTitleFontPx,
      headerRect.w,
    );
    ctx.fillText('选择一张黑胶采样贴片', W / 2, titleBottom - 24);
    ctx.fillStyle = PALETTE.picker.headerSubtitle;
    ctx.font = `${PICKER_STYLE.headerSubtitleFontPx}px ${MODEL_STYLE.hudFontFamily}`;
    ctx.fillText(
      `点一张卡片装备，回复 ${SPLICE_HEAL_HP} 点生命`,
      W / 2,
      titleBottom,
    );
  }

  for (let i = 0; i < cards.length; i++) {
    drawCard(ctx, cards[i], choices[i]);
  }
  ctx.restore();
}
