import { SPLICE_DEFS, type SpliceId } from '../combat/roguelike';
import {
  DISCHARGE_BOUNDARY,
  FRAMES_PER_REV,
  HIT_BOUNDARY,
  OVERLOAD_HEAT_THRESHOLD,
  RIP_TRIGGER_T,
  SECOND_SAW_BOUNDARY,
} from '../config';
import { DEMO_SECTORS } from '../record/sector';
import { MODEL_STYLE, TURNTABLE_STYLE } from '../tuning';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';

const STEP_RAD = (Math.PI * 2) / FRAMES_PER_REV;

export interface TurntableViewState {
  heat: number;
  maxHeat: number;
  burnoutActive: boolean;
  isParrying: boolean;
  sawEmbedded: boolean;
  grabbing: boolean;
  nowMs: number;
  hasSecondSawLine?: boolean;
  splices?: readonly SpliceId[];
}

export function needleTipPoint(layout: Layout): { x: number; y: number } {
  return {
    x: layout.disc.cx,
    y: layout.disc.cy - 0.87 * layout.disc.R,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function drawSpliceMarks(
  ctx: CanvasRenderingContext2D,
  R: number,
  splices: readonly SpliceId[],
): void {
  const radius = Math.max(5, 0.06 * R);
  const markR = 0.86 * R;
  const sectorTotals = new Map<string, number>();
  for (const id of splices) {
    if (id === 'seam_arc_splice') continue;
    const sector = SPLICE_DEFS[id].sector;
    sectorTotals.set(sector, (sectorTotals.get(sector) ?? 0) + 1);
  }
  const sectorSeen = new Map<string, number>();
  for (const id of splices) {
    const def = SPLICE_DEFS[id];
    const sec = DEMO_SECTORS.find((s) => s.id === def.sector);
    if (!sec) continue;
    let framePos: number;
    if (id === 'seam_arc_splice') {
      framePos = DISCHARGE_BOUNDARY;
    } else {
      const slot = sectorSeen.get(def.sector) ?? 0;
      sectorSeen.set(def.sector, slot + 1);
      const total = sectorTotals.get(def.sector) ?? 1;
      framePos =
        sec.frameStart +
        ((sec.frameEnd - sec.frameStart) * (slot + 1)) / (total + 1);
    }
    const ang = -Math.PI / 2 - framePos * STEP_RAD;
    const px = Math.cos(ang) * markR;
    const py = Math.sin(ang) * markR;
    ctx.fillStyle = PALETTE.turntable.spliceMarkFill;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.sectors[def.sector];
    ctx.lineWidth = TURNTABLE_STYLE.spliceMarkBorderWidthPx;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.thin;
    ctx.beginPath();
    ctx.arc(px, py, radius + 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }
}

let cachedBgKey = '';
let cachedBgCanvas: HTMLCanvasElement | null = null;
let cachedDiscKey = '';
let cachedDiscCanvas: HTMLCanvasElement | null = null;

function drawDiscFace(
  ctx: CanvasRenderingContext2D,
  R: number,
  view?: TurntableViewState,
): void {
  ctx.fillStyle = PALETTE.turntable.disc;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.outline;
  ctx.stroke();

  ctx.strokeStyle = PALETTE.turntable.discRim;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.arc(0, 0, 0.96 * R, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.turntable.groove;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  for (let g = 0; g < TURNTABLE_STYLE.grooveCount; g++) {
    const gr = (0.83 + g * 0.032) * R;
    ctx.moveTo(gr, 0);
    ctx.arc(0, 0, gr, 0, Math.PI * 2);
  }
  for (let g = 0; g < 3; g++) {
    const gr = (0.39 + g * 0.035) * R;
    ctx.moveTo(gr, 0);
    ctx.arc(0, 0, gr, 0, Math.PI * 2);
  }
  ctx.stroke();

  ctx.fillStyle = PALETTE.turntable.disc;
  ctx.beginPath();
  ctx.arc(0, 0, 0.25 * R, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.stroke();

  ctx.strokeStyle = PALETTE.turntable.hubMarker;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -0.25 * R);
  ctx.stroke();

  for (let i = 0; i < DEMO_SECTORS.length; i++) {
    const sec = DEMO_SECTORS[i];
    const a0 = -Math.PI / 2 - sec.frameStart * STEP_RAD;
    const a1 = -Math.PI / 2 - sec.frameEnd * STEP_RAD;
    let alpha: number = TURNTABLE_STYLE.sectorAlpha;
    if (sec.id === 'parry') {
      alpha = view?.isParrying
        ? TURNTABLE_STYLE.sectorReadyAlpha
        : TURNTABLE_STYLE.sectorAlpha;
    } else if (sec.id === 'attack') {
      alpha = view?.burnoutActive
        ? TURNTABLE_STYLE.sectorBurnoutAlpha
        : TURNTABLE_STYLE.sectorAlpha;
    } else if (sec.id === 'discharge') {
      alpha =
        view && view.heat >= OVERLOAD_HEAT_THRESHOLD && !view.burnoutActive
          ? TURNTABLE_STYLE.sectorReadyAlpha
          : TURNTABLE_STYLE.sectorAlpha;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.sectors[sec.id];
    ctx.beginPath();
    ctx.arc(0, 0, 0.78 * R, a1, a0, false);
    ctx.arc(0, 0, 0.5 * R, a0, a1, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 0.78 * R, 0, Math.PI * 2);
  ctx.arc(0, 0, 0.5 * R, 0, Math.PI * 2, true);
  ctx.clip();
  ctx.strokeStyle = PALETTE.turntable.sectorHatch;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.beginPath();
  const span = 0.8 * R;
  for (let x = -span; x < span; x += TURNTABLE_STYLE.sectorHatchStepPx) {
    ctx.moveTo(x, -span);
    ctx.lineTo(x + span * 0.45, span);
  }
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.arc(0, 0, 0.78 * R, 0, Math.PI * 2);
  ctx.moveTo(0.5 * R, 0);
  ctx.arc(0, 0, 0.5 * R, 0, Math.PI * 2);
  ctx.stroke();

  if (view?.isParrying) {
    const pA0 = -Math.PI / 2 - 5 * STEP_RAD;
    const pA1 = -Math.PI / 2 - 7 * STEP_RAD;
    ctx.strokeStyle = PALETTE.turntable.parryHighlight;
    ctx.lineWidth = LINE_WIDTHS.outline;
    ctx.beginPath();
    ctx.arc(0, 0, 0.78 * R, pA1, pA0, false);
    ctx.arc(0, 0, 0.5 * R, pA0, pA1, true);
    ctx.closePath();
    ctx.stroke();
  }

  const frameFontPx = Math.max(
    TURNTABLE_STYLE.frameFontMinPx,
    Math.round(TURNTABLE_STYLE.frameFontRatio * R),
  );
  ctx.font = `bold ${frameFontPx}px ${MODEL_STYLE.hudFontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let k = 0; k < FRAMES_PER_REV; k++) {
    const startAngle = -Math.PI / 2 - k * STEP_RAD;
    const midAngle = -Math.PI / 2 - (k + 0.5) * STEP_RAD;

    if (k !== HIT_BOUNDARY && k !== DISCHARGE_BOUNDARY) {
      ctx.strokeStyle = PALETTE.turntable.sectorDivider;
      ctx.lineWidth = LINE_WIDTHS.thin;
      ctx.beginPath();
      ctx.moveTo(
        Math.cos(startAngle) * 0.5 * R,
        Math.sin(startAngle) * 0.5 * R,
      );
      ctx.lineTo(
        Math.cos(startAngle) * 0.78 * R,
        Math.sin(startAngle) * 0.78 * R,
      );
      ctx.stroke();
    }

    ctx.fillStyle = PALETTE.turntable.frameText;
    ctx.fillText(
      String(k),
      Math.cos(midAngle) * 0.64 * R,
      Math.sin(midAngle) * 0.64 * R,
    );
  }

  const drawRadialLine = (framePos: number, color: string, width: number) => {
    const ang = -Math.PI / 2 - framePos * STEP_RAD;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = width + 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 0.5 * R, Math.sin(ang) * 0.5 * R);
    ctx.lineTo(Math.cos(ang) * 0.78 * R, Math.sin(ang) * 0.78 * R);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 0.5 * R, Math.sin(ang) * 0.5 * R);
    ctx.lineTo(Math.cos(ang) * 0.78 * R, Math.sin(ang) * 0.78 * R);
    ctx.stroke();
  };

  drawRadialLine(
    HIT_BOUNDARY,
    PALETTE.turntable.hitBoundary,
    TURNTABLE_STYLE.hitLineWidthPx,
  );

  if (view?.hasSecondSawLine) {
    drawRadialLine(
      SECOND_SAW_BOUNDARY,
      PALETTE.turntable.hitBoundary,
      TURNTABLE_STYLE.hitLineWidthPx,
    );
  }

  drawRadialLine(
    DISCHARGE_BOUNDARY,
    PALETTE.turntable.dischargeBoundary,
    TURNTABLE_STYLE.boundaryLineWidthPx,
  );

  if (view?.sawEmbedded) {
    drawRadialLine(
      RIP_TRIGGER_T,
      PALETTE.turntable.ripTrigger,
      TURNTABLE_STYLE.boundaryLineWidthPx,
    );
  }

  if (view?.splices && view.splices.length > 0) {
    drawSpliceMarks(ctx, R, view.splices);
  }
}

function drawCachedDiscFace(
  ctx: CanvasRenderingContext2D,
  R: number,
  view?: TurntableViewState,
): void {
  if (typeof document === 'undefined' || R <= 0) {
    drawDiscFace(ctx, R, view);
    return;
  }
  const dpr =
    typeof ctx.getTransform === 'function' ? Math.max(1, ctx.getTransform().a) : 1;
  const scale = Math.max(2, dpr);
  const padR = Math.ceil(R + LINE_WIDTHS.outline + 4);
  const size = padR * 2;
  const sweetReady = Boolean(
    view && view.heat >= OVERLOAD_HEAT_THRESHOLD && !view.burnoutActive,
  );
  const key = [
    R.toFixed(2),
    scale,
    Boolean(view?.isParrying),
    Boolean(view?.burnoutActive),
    sweetReady,
    Boolean(view?.hasSecondSawLine),
    Boolean(view?.sawEmbedded),
    (view?.splices ?? []).join(','),
  ].join('|');

  if (!cachedDiscCanvas || cachedDiscKey !== key) {
    const offscreen = cachedDiscCanvas ?? document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(size * scale));
    offscreen.height = Math.max(1, Math.round(size * scale));
    const octx = offscreen.getContext('2d');
    if (!octx) {
      drawDiscFace(ctx, R, view);
      return;
    }
    octx.clearRect(0, 0, offscreen.width, offscreen.height);
    octx.setTransform(scale, 0, 0, scale, padR * scale, padR * scale);
    drawDiscFace(octx, R, view);
    cachedDiscCanvas = offscreen;
    cachedDiscKey = key;
  }
  ctx.drawImage(cachedDiscCanvas, -padR, -padR, size, size);
}

function drawTurntableBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  bfH: number,
  ttH: number,
): void {
  const paint = (target: CanvasRenderingContext2D, topY: number) => {
    target.save();
    target.beginPath();
    target.rect(0, topY, W, ttH);
    target.clip();

    target.fillStyle = PALETTE.turntable.base;
    target.fillRect(0, topY, W, ttH);

    target.strokeStyle = PALETTE.turntable.hatch;
    target.lineWidth = TURNTABLE_STYLE.hatchLineWidthPx;
    target.beginPath();
    for (let x = -ttH; x < W; x += TURNTABLE_STYLE.hatchStepPx) {
      target.moveTo(x, topY + ttH);
      target.lineTo(x + ttH, topY);
    }
    target.stroke();

    target.strokeStyle = PALETTE.ink;
    target.lineWidth = LINE_WIDTHS.outline;
    target.beginPath();
    target.moveTo(0, topY + 0.5);
    target.lineTo(W, topY + 0.5);
    target.stroke();
    target.restore();
  };

  if (typeof document === 'undefined' || W <= 0 || ttH <= 0) {
    paint(ctx, bfH);
    return;
  }
  const dpr =
    typeof ctx.getTransform === 'function' ? Math.max(1, ctx.getTransform().a) : 1;
  const key = `${W}x${ttH}x${dpr}`;
  if (!cachedBgCanvas || cachedBgKey !== key) {
    const offscreen = cachedBgCanvas ?? document.createElement('canvas');
    offscreen.width = Math.max(1, Math.round(W * dpr));
    offscreen.height = Math.max(1, Math.round(ttH * dpr));
    const octx = offscreen.getContext('2d', { alpha: false });
    if (!octx) {
      paint(ctx, bfH);
      return;
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(octx, 0);
    cachedBgCanvas = offscreen;
    cachedBgKey = key;
  }
  ctx.drawImage(cachedBgCanvas, 0, bfH, W, ttH);
}

export function drawTurntable(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  theta: number,
  view?: TurntableViewState,
): void {
  const { W, bfH, ttH, disc } = layout;
  const { cx, cy, R } = disc;

  drawTurntableBackground(ctx, W, bfH, ttH);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);
  drawCachedDiscFace(ctx, R, view);
  ctx.restore();

  const needleColor = view?.isParrying
    ? PALETTE.turntable.needleParry
    : view?.burnoutActive
      ? PALETTE.turntable.needleBurnout
      : PALETTE.turntable.needleDefault;
  ctx.save();
  ctx.lineCap = 'butt';
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = TURNTABLE_STYLE.needleWidthPx + 2.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.46 * R);
  ctx.lineTo(cx, cy - 0.84 * R);
  ctx.stroke();

  ctx.strokeStyle = needleColor;
  ctx.lineWidth = TURNTABLE_STYLE.needleWidthPx;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.46 * R);
  ctx.lineTo(cx, cy - 0.84 * R);
  ctx.stroke();

  ctx.fillStyle = needleColor;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.78 * R);
  ctx.lineTo(cx - 5.5, cy - 0.875 * R);
  ctx.lineTo(cx + 5.5, cy - 0.875 * R);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const heat = view?.heat ?? 0;
  const maxHeat = Math.max(0.1, view?.maxHeat ?? 1.0);
  const burnoutActive = view?.burnoutActive ?? false;
  const nowMs = view?.nowMs ?? 0;

  const heatR = 0.34 * R;
  const trackW = Math.max(4, 0.075 * R);
  const TAU = Math.PI * 2;
  const startA = -Math.PI / 2;

  ctx.save();
  ctx.lineCap = 'butt';

  ctx.strokeStyle = PALETTE.turntable.heatTrack;
  ctx.lineWidth = trackW;
  ctx.beginPath();
  ctx.arc(cx, cy, heatR, 0, TAU);
  ctx.stroke();

  if (maxHeat > OVERLOAD_HEAT_THRESHOLD) {
    const sweetA0 = startA + (OVERLOAD_HEAT_THRESHOLD / maxHeat) * TAU;
    const sweetA1 = startA + TAU;
    ctx.strokeStyle = PALETTE.turntable.heatSweetRange;
    ctx.lineWidth = trackW;
    ctx.beginPath();
    ctx.arc(cx, cy, heatR, sweetA0, sweetA1);
    ctx.stroke();
  }

  const drawHeatTick = (val: number, color: string) => {
    if (val > maxHeat + 1e-6) return;
    const a = startA + (val / maxHeat) * TAU;
    ctx.strokeStyle = color;
    ctx.lineWidth = LINE_WIDTHS.hudBorder;
    ctx.beginPath();
    ctx.moveTo(
      cx + Math.cos(a) * (heatR - trackW * 0.65),
      cy + Math.sin(a) * (heatR - trackW * 0.65),
    );
    ctx.lineTo(
      cx + Math.cos(a) * (heatR + trackW * 0.65),
      cy + Math.sin(a) * (heatR + trackW * 0.65),
    );
    ctx.stroke();
  };
  drawHeatTick(OVERLOAD_HEAT_THRESHOLD, PALETTE.turntable.heatSweetTick);
  drawHeatTick(maxHeat, PALETTE.turntable.heatMaxTick);

  const ratio = clamp(heat / maxHeat, 0, 1);
  if (ratio > 0) {
    let heatColor: string = PALETTE.turntable.heatNormal;
    if (burnoutActive) {
      heatColor =
        Math.floor(nowMs / 100) % 2 === 0
          ? PALETTE.turntable.heatBurnoutOn
          : PALETTE.turntable.heatBurnoutOff;
    } else if (heat >= OVERLOAD_HEAT_THRESHOLD) {
      heatColor = PALETTE.turntable.heatSweetActive;
    }
    ctx.strokeStyle = heatColor;
    ctx.lineWidth = trackW;
    ctx.beginPath();
    ctx.arc(cx, cy, heatR, startA, startA + ratio * TAU);
    ctx.stroke();
  }

  ctx.fillStyle = PALETTE.turntable.centerHub;
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.arc(cx, cy, 0.16 * R, 0, TAU);
  ctx.fill();
  ctx.stroke();

  const label = burnoutActive ? '烧断' : `${Math.round(heat * 100)}%`;
  ctx.fillStyle = burnoutActive
    ? PALETTE.turntable.hubBurnoutText
    : heat >= OVERLOAD_HEAT_THRESHOLD
      ? PALETTE.turntable.hubSweetText
      : PALETTE.turntable.hubText;
  ctx.font = `bold ${Math.max(10, Math.round(TURNTABLE_STYLE.hubFontRatio * R))}px ${MODEL_STYLE.hudFontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy);

  ctx.restore();
}
