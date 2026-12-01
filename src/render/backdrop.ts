import { HUD_BADGE, MODEL_STYLE, WAVE_BANNER } from '../tuning';
import { fitBattleFont, type Rect } from './battle-view';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';

export type BackdropId = 'cathedral_cloister' | 'silver_gate' | 'gallows_square';

export interface BackdropSpec {
  id: BackdropId;
  wave: 1 | 2 | 3;
  name: string;
}

export interface BackdropSnapshot {
  id: BackdropId;
  wave: 1 | 2 | 3;
  rect: Rect;
}

export interface WaveBannerView {
  wave: 1 | 2 | 3;
  enemyName: string;
  startedAtMs: number;
  durationMs: number;
}

export interface WaveBannerSnapshot {
  visible: boolean;
  wave: 1 | 2 | 3;
  waveText: string;
  enemyName: string;
  rect: Rect | null;
}

const BACKDROP_SPECS: Record<1 | 2 | 3, BackdropSpec> = {
  1: { id: 'cathedral_cloister', wave: 1, name: '教堂外廊' },
  2: { id: 'silver_gate', wave: 2, name: '圣银城门' },
  3: { id: 'gallows_square', wave: 3, name: '断头台刑场' },
};

export function backdropSpecForWave(wave: 1 | 2 | 3): BackdropSpec {
  return BACKDROP_SPECS[wave];
}

export function computeBackdropRect(layout: Layout): Rect {
  return { x: 0, y: 0, w: layout.W, h: layout.bfH };
}

export function backdropSnapshot(wave: 1 | 2 | 3, layout: Layout): BackdropSnapshot {
  const spec = backdropSpecForWave(wave);
  return {
    id: spec.id,
    wave: spec.wave,
    rect: computeBackdropRect(layout),
  };
}

export function formatWaveLabel(wave: 1 | 2 | 3): string {
  return wave === 3 ? 'BOSS' : `Wave ${wave}/3`;
}

export function computeWaveBannerRect(layout: Layout): Rect {
  const topHudBottom = 12 + 28 + HUD_BADGE.rowGapPx + HUD_BADGE.heightPx;
  const muteBottom = 12 + 36;
  const minY = Math.max(topHudBottom, muteBottom) + WAVE_BANNER.topGapPx;
  const w = Math.max(
    120,
    Math.min(WAVE_BANNER.maxWidthPx, layout.W - 2 * WAVE_BANNER.sideMarginPx),
  );
  const availH = Math.max(24, layout.bfH - minY - 6);
  const h = Math.min(WAVE_BANNER.heightPx, availH);
  const x = Math.round((layout.W - w) / 2);
  return { x, y: minY, w, h };
}

export function waveBannerAlpha(elapsedMs: number, durationMs: number): number {
  if (durationMs <= 0 || elapsedMs < 0 || elapsedMs >= durationMs) return 0;
  const fadeIn = Math.min(WAVE_BANNER.fadeInMs, durationMs * 0.25);
  const fadeOut = Math.min(WAVE_BANNER.fadeOutMs, durationMs * 0.35);
  const inAlpha = fadeIn > 0 ? Math.min(1, elapsedMs / fadeIn) : 1;
  const rem = durationMs - elapsedMs;
  const outAlpha = fadeOut > 0 ? Math.min(1, rem / fadeOut) : 1;
  return Math.max(0, Math.min(1, Math.min(inAlpha, outAlpha)));
}

export function computeWaveBannerState(
  layout: Layout,
  view: WaveBannerView | undefined,
  nowMs: number,
  fallbackWave: 1 | 2 | 3 = 1,
  fallbackEnemyName = '',
): WaveBannerSnapshot {
  if (!view) {
    return {
      visible: false,
      wave: fallbackWave,
      waveText: formatWaveLabel(fallbackWave),
      enemyName: fallbackEnemyName,
      rect: null,
    };
  }
  const elapsed = nowMs - view.startedAtMs;
  const visible = elapsed >= 0 && elapsed < view.durationMs;
  return {
    visible,
    wave: view.wave,
    waveText: formatWaveLabel(view.wave),
    enemyName: view.enemyName,
    rect: visible ? computeWaveBannerRect(layout) : null,
  };
}

function drawClippedHatch(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  step = 6,
): void {
  const w = x1 - x0;
  const h = y1 - y0;
  if (w < 2 || h < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, w, h);
  ctx.clip();
  ctx.strokeStyle = PALETTE.backdrop.distantHatch;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  for (let x = x0 - h; x < x1 + h; x += step) {
    ctx.moveTo(x, y1);
    ctx.lineTo(x + h, y0);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly (readonly [number, number])[],
  fill: string,
  stroke?: string,
  lineWidth = 1.4,
): void {
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawGothicArchPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  springY: number,
  apexY: number,
  bottomY: number,
): void {
  const cx = x + w / 2;
  ctx.beginPath();
  ctx.moveTo(x, bottomY);
  ctx.lineTo(x, springY);
  ctx.quadraticCurveTo(x, apexY + (springY - apexY) * 0.35, cx, apexY);
  ctx.quadraticCurveTo(x + w, apexY + (springY - apexY) * 0.35, x + w, springY);
  ctx.lineTo(x + w, bottomY);
  ctx.closePath();
}

function drawCathedralCloister(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
): void {
  const { W, bfH, groundY } = layout;
  const bayCount = W < 600 ? 3 : 5;
  const bayW = W / bayCount;
  const roofY = Math.max(12, groundY - 0.78 * bfH);
  const corniceY = groundY - 0.68 * bfH;
  const archApexY = corniceY + 0.05 * bfH;
  const archSpringY = groundY - 0.38 * bfH;
  const parapetTop = groundY - 0.11 * bfH;
  const glassColors = [
    PALETTE.backdrop.stainedGlassBlue,
    PALETTE.backdrop.stainedGlassRose,
    PALETTE.backdrop.stainedGlassGold,
  ];

  ctx.save();
  ctx.fillStyle = PALETTE.backdrop.distantFillLight;
  ctx.fillRect(0, roofY, W, corniceY - roofY);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, roofY);
  ctx.lineTo(W, roofY);
  ctx.moveTo(0, corniceY);
  ctx.lineTo(W, corniceY);
  ctx.stroke();

  const pierW = Math.max(12, Math.min(24, bayW * 0.14));
  for (let i = 0; i < bayCount; i++) {
    const bx = i * bayW;
    const openX = bx + pierW * 0.6;
    const openW = bayW - pierW * 1.2;

    drawGothicArchPath(ctx, openX, openW, archSpringY, archApexY, parapetTop);
    ctx.fillStyle = PALETTE.backdrop.distantFillLight;
    ctx.fill();
    ctx.strokeStyle = PALETTE.backdrop.distantStroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const winW = openW * 0.56;
    const winX = openX + (openW - winW) / 2;
    const winApexY = archApexY + 0.05 * bfH;
    const winSpringY = archSpringY + 0.04 * bfH;
    const winBotY = parapetTop - 6;

    ctx.save();
    drawGothicArchPath(ctx, winX, winW, winSpringY, winApexY, winBotY);
    ctx.fillStyle = glassColors[i % glassColors.length];
    ctx.fill();
    ctx.strokeStyle = PALETTE.backdrop.distantStroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.clip();

    const midX = winX + winW / 2;
    ctx.beginPath();
    ctx.moveTo(midX, winApexY + 4);
    ctx.lineTo(midX, winBotY);
    ctx.moveTo(winX, winSpringY);
    ctx.lineTo(winX + winW, winSpringY);
    const roseY = (winApexY + winSpringY) * 0.54;
    const roseR = Math.min(winW * 0.22, (winSpringY - winApexY) * 0.34);
    if (roseR > 3) {
      ctx.moveTo(midX + roseR, roseY);
      ctx.arc(midX, roseY, roseR, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i <= bayCount; i++) {
    const px = i * bayW - pierW / 2;
    ctx.fillStyle = PALETTE.backdrop.distantFillMid;
    ctx.fillRect(px, corniceY, pierW, groundY - corniceY);
    drawClippedHatch(ctx, px + pierW * 0.45, corniceY, px + pierW, groundY, 6);
    ctx.strokeStyle = PALETTE.backdrop.distantStroke;
    ctx.lineWidth = 1.3;
    ctx.strokeRect(px, corniceY, pierW, groundY - corniceY);

    ctx.fillStyle = PALETTE.backdrop.distantFillDark;
    ctx.fillRect(px - 2, archSpringY - 3, pierW + 4, 6);
    ctx.strokeRect(px - 2, archSpringY - 3, pierW + 4, 6);
  }

  ctx.fillStyle = PALETTE.backdrop.distantFillDark;
  ctx.fillRect(0, parapetTop, W, groundY - parapetTop);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, parapetTop);
  ctx.lineTo(W, parapetTop);
  ctx.stroke();

  const railStep = Math.max(18, bayW / 4);
  for (let rx = 8; rx < W - 8; rx += railStep) {
    ctx.fillStyle = PALETTE.backdrop.distantFillMid;
    ctx.fillRect(rx, parapetTop + 5, railStep * 0.45, groundY - parapetTop - 8);
    ctx.strokeRect(rx, parapetTop + 5, railStep * 0.45, groundY - parapetTop - 8);
  }
  ctx.restore();
}

function drawCrenellations(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  baseY: number,
  merlonW: number,
  merlonH: number,
  fill: string,
): void {
  const step = merlonW * 1.75;
  ctx.fillStyle = fill;
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.3;
  for (let x = x0; x + merlonW <= x1 + 1; x += step) {
    ctx.fillRect(x, baseY - merlonH, merlonW, merlonH);
    ctx.strokeRect(x, baseY - merlonH, merlonW, merlonH);
  }
}

function drawSilverGate(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
): void {
  const { W, bfH, groundY } = layout;
  const wallTop = groundY - 0.34 * bfH;
  const gateCx = W * 0.46;
  const gateSpan = Math.min(W * 0.56, bfH * 0.72);
  const towerW = gateSpan * 0.28;
  const archW = gateSpan * 0.44;
  const archX = gateCx - archW / 2;
  const leftTowerX = archX - towerW;
  const rightTowerX = archX + archW;
  const towerTop = groundY - 0.64 * bfH;
  const gatehouseTop = groundY - 0.52 * bfH;
  const merlonH = Math.max(8, 0.03 * bfH);

  ctx.save();

  ctx.fillStyle = PALETTE.backdrop.distantFillMid;
  ctx.fillRect(0, wallTop, W, groundY - wallTop);
  drawClippedHatch(ctx, 0, wallTop, W, groundY, 8);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, wallTop);
  ctx.lineTo(W, wallTop);
  ctx.stroke();
  drawCrenellations(ctx, 4, leftTowerX - 4, wallTop, 14, merlonH, PALETTE.backdrop.distantFillMid);
  drawCrenellations(
    ctx,
    rightTowerX + towerW + 4,
    W - 4,
    wallTop,
    14,
    merlonH,
    PALETTE.backdrop.distantFillMid,
  );

  ctx.fillStyle = PALETTE.backdrop.silverGateTint;
  ctx.fillRect(archX, gatehouseTop, archW, groundY - gatehouseTop);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.strokeRect(archX, gatehouseTop, archW, groundY - gatehouseTop);
  drawCrenellations(
    ctx,
    archX + 3,
    archX + archW - 3,
    gatehouseTop,
    Math.max(10, archW * 0.14),
    merlonH,
    PALETTE.backdrop.silverGateTint,
  );

  const archInset = archW * 0.12;
  const openX = archX + archInset;
  const openW = archW - archInset * 2;
  const openApexY = gatehouseTop + 0.08 * bfH;
  const openSpringY = groundY - 0.24 * bfH;

  drawGothicArchPath(ctx, openX, openW, openSpringY, openApexY, groundY);
  ctx.fillStyle = PALETTE.backdrop.distantSilhouette;
  ctx.fill();
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.save();
  drawGothicArchPath(ctx, openX, openW, openSpringY, openApexY, groundY);
  ctx.clip();
  const portBottom = groundY - 0.18 * bfH;
  ctx.strokeStyle = PALETTE.backdrop.silverGateTint;
  ctx.lineWidth = 2.2;
  const barCount = 5;
  ctx.beginPath();
  for (let i = 1; i <= barCount; i++) {
    const bx = openX + (openW * i) / (barCount + 1);
    ctx.moveTo(bx, openApexY);
    ctx.lineTo(bx, portBottom);
    ctx.moveTo(bx - 3, portBottom - 5);
    ctx.lineTo(bx, portBottom + 3);
    ctx.lineTo(bx + 3, portBottom - 5);
  }
  for (let row = 1; row <= 3; row++) {
    const ry = openApexY + ((portBottom - openApexY) * row) / 3.6;
    ctx.moveTo(openX, ry);
    ctx.lineTo(openX + openW, ry);
  }
  ctx.stroke();
  ctx.restore();

  for (const tx of [leftTowerX, rightTowerX]) {
    ctx.fillStyle = PALETTE.backdrop.distantFillLight;
    ctx.fillRect(tx, towerTop, towerW, groundY - towerTop);
    drawClippedHatch(ctx, tx + towerW * 0.5, towerTop, tx + towerW, groundY, 6);
    ctx.strokeStyle = PALETTE.backdrop.distantStroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx, towerTop, towerW, groundY - towerTop);
    drawCrenellations(
      ctx,
      tx + 2,
      tx + towerW - 2,
      towerTop,
      Math.max(8, towerW * 0.22),
      merlonH,
      PALETTE.backdrop.distantFillLight,
    );

    const slitX = tx + towerW / 2;
    const slitY = towerTop + (groundY - towerTop) * 0.24;
    const slitH = (groundY - towerTop) * 0.18;
    ctx.fillStyle = PALETTE.backdrop.distantSilhouette;
    ctx.fillRect(slitX - 2, slitY, 4, slitH);
    ctx.fillRect(slitX - 6, slitY + slitH * 0.28, 12, 3);

    const sx = tx + towerW / 2;
    const sy = towerTop + (groundY - towerTop) * 0.58;
    const sw = towerW * 0.38;
    const sh = sw * 1.25;
    drawPoly(
      ctx,
      [
        [sx - sw / 2, sy],
        [sx + sw / 2, sy],
        [sx + sw / 2, sy + sh * 0.65],
        [sx, sy + sh],
        [sx - sw / 2, sy + sh * 0.65],
      ],
      PALETTE.backdrop.silverGateTint,
      PALETTE.backdrop.distantStroke,
      1.2,
    );
  }

  ctx.restore();
}

function createDeterministicRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawGallowsSquare(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
): void {
  const { W, bfH, groundY } = layout;
  ctx.save();

  const mx = W * 0.22;
  const my = bfH * 0.25;
  const mr = Math.min(W, bfH) * 0.085;
  ctx.fillStyle = PALETTE.backdrop.moonFill;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = PALETTE.backdrop.moonCrater;
  ctx.beginPath();
  ctx.arc(mx - mr * 0.28, my - mr * 0.18, mr * 0.22, 0, Math.PI * 2);
  ctx.arc(mx + mr * 0.24, my + mr * 0.22, mr * 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, Math.PI * 2);
  ctx.stroke();

  const rand = createDeterministicRng(17);
  ctx.fillStyle = PALETTE.backdrop.distantSilhouette;
  ctx.beginPath();
  for (let cx = -8; cx < W + 10; cx += 14 + rand() * 10) {
    const hh = bfH * (0.055 + rand() * 0.05);
    const bodyW = hh * 0.72;
    const headR = hh * 0.3;
    ctx.moveTo(cx + headR, groundY - hh);
    ctx.arc(cx, groundY - hh, headR, 0, Math.PI * 2);
    ctx.rect(cx - bodyW / 2, groundY - hh, bodyW, hh);
  }
  ctx.fill();

  const gx = W * 0.36;
  const gw = Math.min(W * 0.18, bfH * 0.3);
  const gh = bfH * 0.6;
  const top = groundY - gh;
  const postW = gw * 0.13;

  for (const px of [gx, gx + gw]) {
    ctx.fillStyle = PALETTE.backdrop.gallowsWood;
    ctx.fillRect(px, top, postW, gh);
    drawClippedHatch(ctx, px + postW * 0.4, top, px + postW, groundY, 5);
    ctx.strokeStyle = PALETTE.backdrop.distantStroke;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(px, top, postW, gh);
  }

  const beamX = gx - gw * 0.12;
  const beamW = gw * 1.36;
  const beamY = top - gh * 0.06;
  const beamH = gh * 0.09;
  ctx.fillStyle = PALETTE.backdrop.gallowsWood;
  ctx.fillRect(beamX, beamY, beamW, beamH);
  drawClippedHatch(ctx, beamX, beamY + beamH * 0.4, beamX + beamW, beamY + beamH, 5);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.strokeRect(beamX, beamY, beamW, beamH);

  const by = top + gh * 0.17;
  drawPoly(
    ctx,
    [
      [gx + postW, by],
      [gx + gw, by - gh * 0.09],
      [gx + gw, by + gh * 0.08],
      [gx + postW, by + gh * 0.08],
    ],
    PALETTE.backdrop.gallowsBlade,
    PALETTE.backdrop.distantStroke,
    1.4,
  );
  ctx.strokeStyle = PALETTE.backdrop.gallowsBladeEdge;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(gx + postW + 1, by + gh * 0.075);
  ctx.lineTo(gx + gw - 1, by + gh * 0.075);
  ctx.stroke();

  const daisX = gx - gw * 0.24;
  const daisW = gw * 1.62;
  const daisH = gh * 0.12;
  const daisY = groundY - daisH;
  ctx.fillStyle = PALETTE.backdrop.gallowsWood;
  ctx.fillRect(daisX, daisY, daisW, daisH);
  drawClippedHatch(ctx, daisX, daisY + daisH * 0.35, daisX + daisW, groundY, 5);
  ctx.strokeStyle = PALETTE.backdrop.distantStroke;
  ctx.strokeRect(daisX, daisY, daisW, daisH);

  ctx.restore();
}

function renderBackdropScene(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  wave: 1 | 2 | 3,
): void {
  const { W, bfH, groundY } = layout;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, bfH);
  ctx.clip();

  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, PALETTE.battlefield.skyTop);
  sky.addColorStop(1, PALETTE.battlefield.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, groundY);

  if (wave === 1) {
    drawCathedralCloister(ctx, layout);
  } else if (wave === 2) {
    drawSilverGate(ctx, layout);
  } else {
    drawGallowsSquare(ctx, layout);
  }

  ctx.fillStyle = PALETTE.battlefield.ground;
  ctx.fillRect(0, groundY, W, bfH - groundY);

  ctx.strokeStyle = PALETTE.battlefield.groundHatch;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  for (let y = groundY + 6; y < bfH; y += 6) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + 2);
  }
  ctx.stroke();

  ctx.strokeStyle = PALETTE.battlefield.groundLine;
  ctx.lineWidth = LINE_WIDTHS.outline;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(W, groundY);
  ctx.stroke();

  ctx.restore();
}

let cachedBackdropKey = '';
let cachedBackdropCanvas: HTMLCanvasElement | null = null;

export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  wave: 1 | 2 | 3,
): void {
  if (typeof document === 'undefined' || layout.W <= 0 || layout.bfH <= 0) {
    renderBackdropScene(ctx, layout, wave);
    return;
  }
  const dpr =
    typeof ctx.getTransform === 'function' ? Math.max(1, ctx.getTransform().a) : 1;
  const key = `${layout.W}x${layout.bfH}x${layout.groundY}x${wave}x${dpr}`;
  if (!cachedBackdropCanvas || cachedBackdropKey !== key) {
    const offscreen = cachedBackdropCanvas ?? document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(layout.W * dpr));
    offscreen.height = Math.max(1, Math.round(layout.bfH * dpr));
    const octx = offscreen.getContext('2d', { alpha: false });
    if (!octx) {
      renderBackdropScene(ctx, layout, wave);
      return;
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderBackdropScene(octx, layout, wave);
    cachedBackdropCanvas = offscreen;
    cachedBackdropKey = key;
  }
  ctx.drawImage(cachedBackdropCanvas, 0, 0, layout.W, layout.bfH);
}

export function drawWaveBanner(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: WaveBannerView,
  nowMs: number,
): void {
  const state = computeWaveBannerState(layout, view, nowMs);
  if (!state.visible || !state.rect) return;
  const alpha = waveBannerAlpha(nowMs - view.startedAtMs, view.durationMs);
  if (alpha <= 0) return;

  const r = state.rect;
  const chipW = Math.min(WAVE_BANNER.waveChipWidthPx, Math.round(r.w * 0.34));
  const isBoss = view.wave === 3;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();

  ctx.globalAlpha = alpha;
  ctx.fillStyle = PALETTE.hud.bannerBg;
  ctx.fillRect(r.x, r.y, r.w, r.h);

  ctx.fillStyle = isBoss ? PALETTE.hud.bannerBossBg : PALETTE.hud.bannerWaveBg;
  ctx.fillRect(r.x, r.y, chipW, r.h);

  ctx.strokeStyle = PALETTE.hud.bannerInnerBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  const inset = WAVE_BANNER.innerInsetPx;
  ctx.strokeRect(
    r.x + chipW + inset,
    r.y + inset,
    r.w - chipW - inset * 2,
    r.h - inset * 2,
  );

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = WAVE_BANNER.borderWidthPx;
  ctx.strokeRect(r.x, r.y, r.w, r.h);
  ctx.beginPath();
  ctx.moveTo(r.x + chipW, r.y);
  ctx.lineTo(r.x + chipW, r.y + r.h);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isBoss ? PALETTE.hud.bannerBossText : PALETTE.hud.bannerWaveText;
  fitBattleFont(ctx, state.waveText, WAVE_BANNER.waveFontPx, chipW - 8, true);
  ctx.fillText(state.waveText, r.x + chipW / 2, r.y + r.h / 2 + 0.5);

  const nameCenterX = r.x + chipW + (r.w - chipW) / 2;
  ctx.fillStyle = PALETTE.hud.bannerTitleText;
  fitBattleFont(ctx, state.enemyName, WAVE_BANNER.nameFontPx, r.w - chipW - 18, true);
  ctx.fillText(state.enemyName, nameCenterX, r.y + r.h / 2 + 0.5);

  ctx.restore();
}
