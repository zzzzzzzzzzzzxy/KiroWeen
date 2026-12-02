import { computeTutorialHintLayout, type TutorialHintSnapshot } from '../tutorial';
import { MODEL_STYLE, TITLE_STYLE, TUTORIAL_STYLE } from '../tuning';
import { fitBattleFont, type Rect } from './battle-view';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';

export interface TitleLayout {
  panel: Rect;
  startBtn: Rect;
}

const NO_LINE_START = '，。、；：！？）%·';

export function computeTitleLayout(layout: Layout): TitleLayout {
  const { W, bfH } = layout;
  const topSafe = TITLE_STYLE.topSafePx;
  const availH = Math.max(
    TITLE_STYLE.minPanelHeightPx,
    bfH - topSafe - TITLE_STYLE.bottomPadPx,
  );
  const w = Math.min(
    TITLE_STYLE.maxWidthPx,
    Math.max(200, W - 2 * TITLE_STYLE.sideMarginPx),
  );
  const h = Math.min(TITLE_STYLE.maxPanelHeightPx, availH);
  const x = Math.round((W - w) / 2);
  const y = Math.min(
    bfH - h - TITLE_STYLE.bottomPadPx,
    Math.round(topSafe + Math.max(0, availH - h) / 2),
  );

  const btnW = Math.min(
    TITLE_STYLE.buttonWidthPx,
    Math.max(120, w - 2 * TITLE_STYLE.padXPx),
  );
  const btnH = Math.min(
    TITLE_STYLE.buttonHeightPx,
    Math.max(34, Math.round(h * 0.2)),
  );
  const startBtn: Rect = {
    x: Math.round(x + (w - btnW) / 2),
    y: y + h - TITLE_STYLE.padYPx - btnH - 18,
    w: btnW,
    h: btnH,
  };

  return {
    panel: { x, y, w, h },
    startBtn,
  };
}

function wrapChars(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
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
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines - 1);
    kept.push(lines.slice(maxLines - 1).join(''));
    return kept;
  }
  return lines;
}

export function drawTitleScreen(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  songLoading: boolean,
): TitleLayout {
  const geom = computeTitleLayout(layout);
  const { panel, startBtn } = geom;
  const innerW = panel.w - 2 * TITLE_STYLE.padXPx;
  const centerX = panel.x + panel.w / 2;

  ctx.save();

  ctx.fillStyle = PALETTE.modal.panelBg;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);

  ctx.fillStyle = PALETTE.modal.defeatAccent;
  ctx.fillRect(panel.x, panel.y, panel.w, TITLE_STYLE.accentBarHeightPx);

  const inset = TITLE_STYLE.innerInsetPx;
  ctx.strokeStyle = PALETTE.modal.panelInnerBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.strokeRect(
    panel.x + inset,
    panel.y + TITLE_STYLE.accentBarHeightPx + inset - 1,
    panel.w - 2 * inset,
    panel.h - TITLE_STYLE.accentBarHeightPx - 2 * inset + 1,
  );

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = TITLE_STYLE.borderWidthPx;
  ctx.strokeRect(panel.x, panel.y, panel.w, panel.h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const titleY = panel.y + TITLE_STYLE.accentBarHeightPx + TITLE_STYLE.padYPx + 14;
  ctx.fillStyle = PALETTE.ink;
  fitBattleFont(ctx, 'NECRO-JOCKEY', TITLE_STYLE.titleFontPx, innerW, true);
  ctx.fillText('NECRO-JOCKEY', centerX, titleY);

  const subY = titleY + 26;
  ctx.fillStyle = PALETTE.modal.defeatAccent;
  fitBattleFont(ctx, '搓盘赶尸人：死灵黑胶', TITLE_STYLE.subtitleFontPx, innerW, true);
  ctx.fillText('搓盘赶尸人：死灵黑胶', centerX, subY);

  const ruleY = subY + 18;
  ctx.strokeStyle = PALETTE.picker.cardInnerRule;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  ctx.moveTo(panel.x + TITLE_STYLE.padXPx, ruleY);
  ctx.lineTo(panel.x + panel.w - TITLE_STYLE.padXPx, ruleY);
  ctx.stroke();

  const tagline =
    '按住下半屏搓盘：绿行进 · 蓝急刹弹反 · 红连斩拔刀 · 满热滑紫放紫电';
  const taglineAreaTop = ruleY + 10;
  const taglineAreaBottom = startBtn.y - 8;
  const taglineAvailH = Math.max(16, taglineAreaBottom - taglineAreaTop);

  let fontSize: number = TITLE_STYLE.taglineFontPx;
  let lines: string[] = [];
  let lineH = 18;
  while (fontSize >= TITLE_STYLE.taglineMinFontPx) {
    ctx.font = `${fontSize}px ${MODEL_STYLE.hudFontFamily}`;
    lines = wrapChars(ctx, tagline, innerW, 2);
    lineH = Math.round(fontSize * 1.4);
    if (lines.length * lineH <= taglineAvailH) break;
    fontSize -= 1;
  }

  ctx.fillStyle = PALETTE.picker.bodyText;
  const blockTop =
    taglineAreaTop + Math.max(0, (taglineAvailH - lines.length * lineH) / 2);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], centerX, blockTop + i * lineH + lineH / 2);
  }

  ctx.fillStyle = PALETTE.modal.btnUnlockedBg;
  ctx.fillRect(startBtn.x, startBtn.y, startBtn.w, startBtn.h);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.hudBorder;
  ctx.strokeRect(startBtn.x, startBtn.y, startBtn.w, startBtn.h);

  ctx.strokeStyle = PALETTE.hud.badgeInnerBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.strokeRect(
    startBtn.x + 2,
    startBtn.y + 2,
    startBtn.w - 4,
    startBtn.h - 4,
  );

  ctx.fillStyle = PALETTE.modal.btnUnlockedText;
  fitBattleFont(ctx, '按下开始', TITLE_STYLE.buttonFontPx, startBtn.w - 16, true);
  ctx.fillText(
    '按下开始',
    startBtn.x + startBtn.w / 2,
    startBtn.y + startBtn.h / 2 + 0.5,
  );

  const footText = songLoading
    ? '点击任意处 或 按 Enter / 空格 开始（音频加载中）'
    : '点击任意处 或 按 Enter / 空格 开始';
  ctx.fillStyle = PALETTE.modal.rowLabel;
  fitBattleFont(ctx, footText, TITLE_STYLE.promptFontPx, innerW, false);
  ctx.fillText(footText, centerX, startBtn.y + startBtn.h + 13);

  ctx.restore();
  return geom;
}

export function drawTutorialHint(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  hint: TutorialHintSnapshot,
): void {
  if (!hint.visible || !hint.sector) return;
  const { rect, chipRect, textRect, skipRect } = computeTutorialHintLayout(layout);
  const sectorColor = PALETTE.sectors[hint.sector];

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();

  ctx.fillStyle = PALETTE.hud.panelBg;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const inset = TUTORIAL_STYLE.innerInsetPx;
  ctx.strokeStyle = PALETTE.hud.bannerInnerBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.strokeRect(
    rect.x + inset,
    rect.y + inset,
    rect.w - 2 * inset,
    rect.h - 2 * inset,
  );

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = TUTORIAL_STYLE.borderWidthPx;
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

  ctx.fillStyle = sectorColor;
  ctx.fillRect(chipRect.x, chipRect.y, chipRect.w, chipRect.h);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(chipRect.x, chipRect.y, chipRect.w, chipRect.h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.hud.badgeText;
  fitBattleFont(ctx, hint.chipText, TUTORIAL_STYLE.chipFontPx, chipRect.w - 8, true);
  ctx.fillText(
    hint.chipText,
    chipRect.x + chipRect.w / 2,
    chipRect.y + chipRect.h / 2 + 0.5,
  );

  let size: number = TUTORIAL_STYLE.bodyFontPx;
  let lines: string[] = [];
  let lineH = 16;
  while (size >= TUTORIAL_STYLE.bodyMinFontPx) {
    ctx.font = `bold ${size}px ${MODEL_STYLE.hudFontFamily}`;
    lines = wrapChars(ctx, hint.text, textRect.w, 2);
    lineH = Math.round(size * 1.3);
    if (lines.length * lineH <= textRect.h) break;
    size -= 1;
  }

  ctx.fillStyle = PALETTE.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const textBlockTop =
    textRect.y + Math.max(0, (textRect.h - lines.length * lineH) / 2);
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(
      lines[i],
      textRect.x,
      textBlockTop + i * lineH + lineH / 2 + 0.5,
    );
  }

  ctx.fillStyle = PALETTE.linen;
  ctx.fillRect(skipRect.x, skipRect.y, skipRect.w, skipRect.h);
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(skipRect.x, skipRect.y, skipRect.w, skipRect.h);

  ctx.fillStyle = PALETTE.boneBright;
  ctx.textAlign = 'center';
  fitBattleFont(
    ctx,
    '跳过教学',
    TUTORIAL_STYLE.skipFontPx,
    skipRect.w - TUTORIAL_STYLE.skipPadXPx,
    true,
  );
  ctx.fillText(
    '跳过教学',
    skipRect.x + skipRect.w / 2,
    skipRect.y + skipRect.h / 2 + 0.5,
  );

  ctx.restore();
}
