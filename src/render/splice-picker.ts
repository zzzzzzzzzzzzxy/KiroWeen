import { SPLICE_HEAL_HP } from '../combat/combat-config';
import { SPLICE_DEFS, type SpliceId } from '../combat/roguelike';
import { DEMO_SECTORS, type SectorId } from '../record/sector';
import type { Rect } from './battle-view';
import type { Layout } from './layout';

export const SECTOR_TAG_TEXT: Record<SectorId, string> = {
  move: '行进',
  parry: '招架',
  attack: '处刑',
  discharge: '散热',
};

const CARD_GAP = 12;
const SIDE_MARGIN = 16;
const TITLE_BLOCK_H = 64;
const ROW_MIN_W = 720;
const ROW_CARD_MAX_W = 340;
const ROW_CARD_MAX_H = 240;
const COLUMN_CARD_MAX_H = 190;
const CARD_PAD = 14;
const NO_LINE_START = '，。、；：！？）%';

function sectorColor(id: SectorId): string {
  return DEMO_SECTORS.find((sec) => sec.id === id)?.color ?? '#888888';
}

export function computeDraftCardRects(layout: Layout, count: number): Rect[] {
  if (count <= 0) return [];
  const { W, H } = layout;
  const rects: Rect[] = [];

  if (W >= ROW_MIN_W) {
    const cardW = Math.min(
      ROW_CARD_MAX_W,
      Math.floor((W - 2 * SIDE_MARGIN - (count - 1) * CARD_GAP) / count),
    );
    const cardH = Math.min(ROW_CARD_MAX_H, H - TITLE_BLOCK_H - 2 * SIDE_MARGIN - 48);
    const totalW = count * cardW + (count - 1) * CARD_GAP;
    const left = Math.round((W - totalW) / 2);
    const top = Math.round((H - (TITLE_BLOCK_H + cardH)) / 2) + TITLE_BLOCK_H;
    for (let i = 0; i < count; i++) {
      rects.push({ x: left + i * (cardW + CARD_GAP), y: top, w: cardW, h: cardH });
    }
    return rects;
  }

  const cardW = W - 2 * SIDE_MARGIN;
  const availH = H - TITLE_BLOCK_H - 2 * SIDE_MARGIN - 48 - (count - 1) * CARD_GAP;
  const cardH = Math.min(COLUMN_CARD_MAX_H, Math.floor(availH / count));
  const totalH = TITLE_BLOCK_H + count * cardH + (count - 1) * CARD_GAP;
  const top = Math.round((H - totalH) / 2) + TITLE_BLOCK_H;
  for (let i = 0; i < count; i++) {
    rects.push({
      x: SIDE_MARGIN,
      y: top + i * (cardH + CARD_GAP),
      w: cardW,
      h: cardH,
    });
  }
  return rects;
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
    ctx.font = `bold ${size}px sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return;
    size -= 1;
  }
  ctx.font = `bold ${size}px sans-serif`;
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  spliceId: SpliceId,
): void {
  const def = SPLICE_DEFS[spliceId];
  const color = sectorColor(def.sector);
  const innerW = rect.w - 2 * CARD_PAD;

  ctx.fillStyle = '#1c1c24';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);

  const tagText = `${SECTOR_TAG_TEXT[def.sector]}扇区`;
  ctx.font = 'bold 13px sans-serif';
  const tagW = Math.ceil(ctx.measureText(tagText).width) + 16;
  const tagH = 22;
  const tagX = rect.x + CARD_PAD;
  const tagY = rect.y + CARD_PAD;
  ctx.fillStyle = color;
  ctx.fillRect(tagX, tagY, tagW, tagH);
  ctx.fillStyle = '#0b0b0f';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, tagX + 8, tagY + tagH / 2 + 1);

  const nameY = tagY + tagH + 10;
  ctx.fillStyle = '#ffffff';
  fitTitle(ctx, def.name, 24, innerW);
  ctx.textBaseline = 'top';
  ctx.fillText(def.name, rect.x + CARD_PAD, nameY);

  const bodyTop = nameY + 36;
  const bodyH = rect.y + rect.h - CARD_PAD - bodyTop;
  let size = 17;
  let lines: string[] = [];
  let lineH = 0;
  while (size >= 11) {
    ctx.font = `${size}px sans-serif`;
    lines = wrapText(ctx, def.effectText, innerW);
    lineH = Math.round(size * 1.45);
    if (lines.length * lineH <= bodyH) break;
    size -= 1;
  }
  ctx.fillStyle = '#d4d4d8';
  ctx.textBaseline = 'top';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], rect.x + CARD_PAD, bodyTop + i * lineH);
  }
}

export function drawSplicePicker(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  choices: readonly SpliceId[],
): void {
  const { W, H } = layout;
  const rects = computeDraftCardRects(layout, choices.length);

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  ctx.fillRect(0, 0, W, H);

  if (rects.length > 0) {
    const titleBottom = rects[0].y - 14;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fbbf24';
    fitTitle(ctx, '选择一张黑胶采样贴片', 26, W - 2 * SIDE_MARGIN);
    ctx.fillText('选择一张黑胶采样贴片', W / 2, titleBottom - 24);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '14px sans-serif';
    ctx.fillText(
      `点一张卡片装备，回复 ${SPLICE_HEAL_HP} 点生命`,
      W / 2,
      titleBottom,
    );
  }

  for (let i = 0; i < rects.length; i++) {
    drawCard(ctx, rects[i], choices[i]);
  }
  ctx.restore();
}
