import type { BattleOutcome } from '../combat/enemy';
import { SPLICE_DEFS, type SpliceId } from '../combat/roguelike';
import { ATTRIBUTION } from '../config';
import { formatElapsed, type RunStats } from '../run-stats';
import { END_MODAL, HUD_BADGE, MODEL_STYLE } from '../tuning';
import { fitBattleFont, type Rect } from './battle-view';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';

export const SPLICE_SHORT_NAME: Record<SpliceId, string> = {
  double_edge_saw: '双刃',
  barbed_soul_hook: '倒钩',
  seam_arc_splice: '电弧',
  recoil_spring_boots: '弹簧靴',
  charged_iron_maiden: '铁处女',
  superconduct_oil: '尸油',
};

export interface EndModalView {
  outcome: Exclude<BattleOutcome, 'ongoing'>;
  stats: RunStats;
  wave: 1 | 2 | 3;
  zombieHp: number;
  zombieMaxHp: number;
  restartUnlocked: boolean;
}

export interface EndModalLayout {
  modal: Rect;
  scale: number;
  titleY: number;
  rowYs: number[];
  contentX: number;
  contentW: number;
  creditTop: number;
  creditLines: number;
  creditLineH: number;
  restartBtn: Rect;
}

export const END_MODAL_ROW_COUNT = 7;

export function computeSpliceBadgeRects(
  hudWave: Rect,
  equipped: readonly SpliceId[],
): Rect[] {
  const y = hudWave.y + hudWave.h + HUD_BADGE.rowGapPx;
  const rects: Rect[] = [];
  let x = hudWave.x;
  for (let i = 0; i < equipped.length; i++) {
    const chars = Array.from(SPLICE_SHORT_NAME[equipped[i]]).length;
    const w = Math.max(
      HUD_BADGE.minWidthPx,
      2 * HUD_BADGE.padXPx + chars * HUD_BADGE.fontPx,
    );
    rects.push({ x, y, w, h: HUD_BADGE.heightPx });
    x += w + HUD_BADGE.gapPx;
  }
  return rects;
}

export function computeEndModalLayout(layout: Layout): EndModalLayout {
  const m = END_MODAL;
  const natural =
    2 * m.padPx +
    m.titleBlockPx +
    END_MODAL_ROW_COUNT * m.rowPx +
    m.blockGapPx +
    m.creditLines * m.creditLineHeightPx +
    m.blockGapPx +
    m.buttonHeightPx;
  const scale = Math.min(1, (layout.H - 2 * m.sideMarginPx) / natural);
  const s = (v: number): number => Math.round(v * scale);

  const w = Math.min(m.maxWidthPx, layout.W - 2 * m.sideMarginPx);
  const h = s(natural);
  const x = Math.round((layout.W - w) / 2);
  const y = Math.round((layout.H - h) / 2);
  const pad = s(m.padPx);
  const contentX = x + pad;
  const contentW = w - 2 * pad;

  let cursor = y + pad;
  const titleY = cursor + Math.round(s(m.titleBlockPx) / 2);
  cursor += s(m.titleBlockPx);

  const rowH = s(m.rowPx);
  const rowYs: number[] = [];
  for (let i = 0; i < END_MODAL_ROW_COUNT; i++) {
    rowYs.push(cursor + Math.round(rowH / 2));
    cursor += rowH;
  }
  cursor += s(m.blockGapPx);

  const creditTop = cursor;
  const creditLineH = s(m.creditLineHeightPx);
  cursor += m.creditLines * creditLineH + s(m.blockGapPx);

  const btnW = Math.min(m.buttonWidthPx, contentW);
  const btnH = s(m.buttonHeightPx);
  const restartBtn: Rect = {
    x: Math.round(x + (w - btnW) / 2),
    y: cursor,
    w: btnW,
    h: btnH,
  };

  return {
    modal: { x, y, w, h },
    scale,
    titleY,
    rowYs,
    contentX,
    contentW,
    creditTop,
    creditLines: m.creditLines,
    creditLineH,
    restartBtn,
  };
}

export function endModalRows(view: EndModalView): [string, string][] {
  const { stats } = view;
  return [
    ['耗时', formatElapsed(stats.elapsedActiveMs)],
    ['最高连斩', String(stats.maxStreak)],
    ['弹反次数', String(stats.parries)],
    ['拔刀次数', String(stats.rips)],
    ['紫电爆发次数', String(stats.overloads)],
    ['到达波次', view.wave === 3 ? 'BOSS' : `Wave ${view.wave}/3`],
    ['剩余 HP', `${Math.ceil(view.zombieHp)}/${view.zombieMaxHp}`],
  ];
}

export function isRestartPress(
  layout: Layout,
  restartBtn: Rect,
  x: number,
  y: number,
): boolean {
  const inButton =
    x >= restartBtn.x &&
    x <= restartBtn.x + restartBtn.w &&
    y >= restartBtn.y &&
    y <= restartBtn.y + restartBtn.h;
  return inButton || y >= layout.bfH;
}

export function drawSpliceBadges(
  ctx: CanvasRenderingContext2D,
  rects: readonly Rect[],
  equipped: readonly SpliceId[],
  dodgeCritReady: boolean,
  nowMs: number,
): void {
  for (let i = 0; i < rects.length && i < equipped.length; i++) {
    const id = equipped[i];
    const r = rects[i];
    const ready = id === 'recoil_spring_boots' && dodgeCritReady;
    const color = PALETTE.sectors[SPLICE_DEFS[id].sector];

    ctx.save();
    ctx.fillStyle = color;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    if (ready) {
      const pulse = 0.5 + 0.5 * Math.sin(nowMs / HUD_BADGE.glowPulseMs);
      ctx.globalAlpha =
        HUD_BADGE.readyPulseAlphaMin +
        (HUD_BADGE.readyPulseAlphaMax - HUD_BADGE.readyPulseAlphaMin) * pulse;
      ctx.fillStyle = PALETTE.hud.badgeReadyOverlay;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.globalAlpha = 1;
    }

    ctx.strokeStyle = PALETTE.hud.badgeInnerBorder;
    ctx.lineWidth = LINE_WIDTHS.thin;
    ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);

    ctx.strokeStyle = ready ? PALETTE.hud.badgeReadyBorder : PALETTE.hud.badgeBorder;
    ctx.lineWidth = ready ? HUD_BADGE.readyBorderWidthPx : HUD_BADGE.borderWidthPx;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    if (ready) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = LINE_WIDTHS.thin;
      ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
    }

    const label = SPLICE_SHORT_NAME[id];
    fitBattleFont(ctx, label, HUD_BADGE.fontPx, r.w - 8, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.hud.badgeTextShadow;
    ctx.fillText(label, r.x + r.w / 2 + 1, r.y + r.h / 2 + 1);
    ctx.fillStyle = PALETTE.hud.badgeText;
    ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2);
    ctx.restore();
  }
}

function wrapWords(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const next = current === '' ? words[i] : `${current} ${words[i]}`;
    if (current !== '' && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = words[i];
    } else {
      current = next;
    }
  }
  if (current !== '') lines.push(current);
  if (lines.length > maxLines) {
    const head = lines.slice(0, maxLines - 1);
    head.push(lines.slice(maxLines - 1).join(' '));
    return head;
  }
  return lines;
}

export function drawEndModal(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: EndModalView,
): EndModalLayout {
  const m = END_MODAL;
  const g = computeEndModalLayout(layout);
  const { modal, restartBtn } = g;
  const accent =
    view.outcome === 'victory'
      ? PALETTE.modal.victoryAccent
      : PALETTE.modal.defeatAccent;
  const fontPx = (v: number): number => Math.max(10, Math.round(v * g.scale));

  ctx.save();
  ctx.fillStyle = PALETTE.modal.backdrop;
  ctx.fillRect(0, 0, layout.W, layout.H);

  ctx.fillStyle = PALETTE.modal.panelBg;
  ctx.fillRect(modal.x, modal.y, modal.w, modal.h);

  const inset = Math.max(3, Math.round(m.innerFrameInsetPx * g.scale));
  ctx.strokeStyle = PALETTE.modal.panelInnerBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.strokeRect(
    modal.x + inset,
    modal.y + inset,
    modal.w - 2 * inset,
    modal.h - 2 * inset,
  );

  ctx.strokeStyle = PALETTE.modal.panelBorder;
  ctx.lineWidth = m.panelBorderWidthPx;
  ctx.strokeRect(modal.x, modal.y, modal.w, modal.h);

  ctx.fillStyle = accent;
  ctx.fillRect(modal.x, modal.y, modal.w, Math.max(4, Math.round(6 * g.scale)));

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = `bold ${fontPx(m.titleFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
  ctx.fillText(
    view.outcome === 'victory' ? '胜利' : '战败',
    modal.x + modal.w / 2,
    g.titleY,
  );

  const rows = endModalRows(view);
  ctx.font = `${fontPx(m.rowFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
  for (let i = 0; i < rows.length; i++) {
    const y = g.rowYs[i];
    if (i > 0) {
      const divY = Math.round((g.rowYs[i - 1] + y) / 2);
      ctx.strokeStyle = PALETTE.modal.rowDivider;
      ctx.lineWidth = LINE_WIDTHS.thin;
      ctx.beginPath();
      ctx.moveTo(g.contentX, divY);
      ctx.lineTo(g.contentX + g.contentW, divY);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.modal.rowLabel;
    ctx.fillText(rows[i][0], g.contentX, y);
    ctx.textAlign = 'right';
    ctx.font = `bold ${fontPx(m.rowFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
    ctx.fillStyle = PALETTE.modal.rowValue;
    ctx.fillText(rows[i][1], g.contentX + g.contentW, y);
    ctx.font = `${fontPx(m.rowFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
  }

  ctx.font = `${fontPx(m.creditFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
  const lines = wrapWords(ctx, ATTRIBUTION, g.contentW, g.creditLines);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.modal.creditText;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(
      lines[i],
      modal.x + modal.w / 2,
      g.creditTop + i * g.creditLineH + g.creditLineH / 2,
    );
  }

  ctx.fillStyle = view.restartUnlocked
    ? PALETTE.modal.btnUnlockedBg
    : PALETTE.modal.btnLockedBg;
  ctx.fillRect(restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h);
  ctx.strokeStyle = view.restartUnlocked
    ? PALETTE.modal.btnUnlockedBorder
    : PALETTE.modal.btnLockedBorder;
  ctx.lineWidth = m.buttonBorderWidthPx;
  ctx.strokeRect(restartBtn.x, restartBtn.y, restartBtn.w, restartBtn.h);
  ctx.fillStyle = view.restartUnlocked
    ? PALETTE.modal.btnUnlockedText
    : PALETTE.modal.btnLockedText;
  ctx.font = `bold ${fontPx(m.buttonFontPx)}px ${MODEL_STYLE.hudFontFamily}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    '重开',
    restartBtn.x + restartBtn.w / 2,
    restartBtn.y + restartBtn.h / 2,
  );
  ctx.restore();

  return g;
}
