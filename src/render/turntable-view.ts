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
import type { Layout } from './layout';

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
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = sec.color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export function drawTurntable(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  theta: number,
  view?: TurntableViewState,
): void {
  const { W, bfH, ttH, disc } = layout;
  const { cx, cy, R } = disc;

  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, bfH, W, ttH);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);

  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#2d2d2d';
  ctx.lineWidth = 0.2 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.9 * R, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#242424';
  ctx.lineWidth = 0.28 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.64 * R, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#2a2a2a';
  ctx.lineWidth = 0.2 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.38 * R, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#444';
  ctx.beginPath();
  ctx.arc(0, 0, 0.25 * R, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -0.25 * R);
  ctx.stroke();

  for (let i = 0; i < DEMO_SECTORS.length; i++) {
    const sec = DEMO_SECTORS[i];
    const a0 = -Math.PI / 2 - sec.frameStart * STEP_RAD;
    const a1 = -Math.PI / 2 - sec.frameEnd * STEP_RAD;
    let alpha = 0.44;
    if (sec.id === 'parry') {
      alpha = view?.isParrying ? 0.85 : 0.45;
    } else if (sec.id === 'attack') {
      alpha = view?.burnoutActive ? 0.22 : 0.52;
    } else if (sec.id === 'discharge') {
      alpha =
        view && view.heat >= OVERLOAD_HEAT_THRESHOLD && !view.burnoutActive
          ? 0.65
          : 0.45;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = sec.color;
    ctx.beginPath();
    ctx.arc(0, 0, 0.78 * R, a1, a0, false);
    ctx.arc(0, 0, 0.5 * R, a0, a1, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (view?.isParrying) {
    const pA0 = -Math.PI / 2 - 5 * STEP_RAD;
    const pA1 = -Math.PI / 2 - 7 * STEP_RAD;
    ctx.strokeStyle = '#79c0ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 0.78 * R, pA1, pA0, false);
    ctx.arc(0, 0, 0.5 * R, pA0, pA1, true);
    ctx.closePath();
    ctx.stroke();
  }

  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let k = 0; k < FRAMES_PER_REV; k++) {
    const startAngle = -Math.PI / 2 - k * STEP_RAD;
    const midAngle = -Math.PI / 2 - (k + 0.5) * STEP_RAD;

    if (k !== HIT_BOUNDARY && k !== DISCHARGE_BOUNDARY) {
      ctx.strokeStyle = '#888';
      ctx.lineWidth = 1;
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

    ctx.fillStyle = '#f0f0f0';
    ctx.fillText(
      String(k),
      Math.cos(midAngle) * 0.64 * R,
      Math.sin(midAngle) * 0.64 * R,
    );
  }

  const drawRadialLine = (framePos: number, color: string, width: number) => {
    const ang = -Math.PI / 2 - framePos * STEP_RAD;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 0.5 * R, Math.sin(ang) * 0.5 * R);
    ctx.lineTo(Math.cos(ang) * 0.78 * R, Math.sin(ang) * 0.78 * R);
    ctx.stroke();
  };

  drawRadialLine(HIT_BOUNDARY, '#ff4040', 3);

  if (view?.hasSecondSawLine) {
    drawRadialLine(SECOND_SAW_BOUNDARY, '#ff4040', 3);
  }

  drawRadialLine(DISCHARGE_BOUNDARY, '#d2a8ff', 2.5);

  if (view?.sawEmbedded) {
    drawRadialLine(RIP_TRIGGER_T, '#ffa657', 2.5);
  }

  if (view?.splices && view.splices.length > 0) {
    drawSpliceMarks(ctx, R, view.splices);
  }

  ctx.restore();

  const needleColor = view?.isParrying
    ? '#79c0ff'
    : view?.burnoutActive
      ? '#ff4d4d'
      : '#ffffff';
  ctx.strokeStyle = needleColor;
  ctx.lineWidth = 4;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.46 * R);
  ctx.lineTo(cx, cy - 0.84 * R);
  ctx.stroke();

  ctx.fillStyle = needleColor;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.78 * R);
  ctx.lineTo(cx - 5, cy - 0.87 * R);
  ctx.lineTo(cx + 5, cy - 0.87 * R);
  ctx.closePath();
  ctx.fill();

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

  ctx.strokeStyle = '#222222';
  ctx.lineWidth = trackW;
  ctx.beginPath();
  ctx.arc(cx, cy, heatR, 0, TAU);
  ctx.stroke();

  if (maxHeat > OVERLOAD_HEAT_THRESHOLD) {
    const sweetA0 = startA + (OVERLOAD_HEAT_THRESHOLD / maxHeat) * TAU;
    const sweetA1 = startA + TAU;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = trackW;
    ctx.beginPath();
    ctx.arc(cx, cy, heatR, sweetA0, sweetA1);
    ctx.stroke();
  }

  const drawHeatTick = (val: number, color: string) => {
    if (val > maxHeat + 1e-6) return;
    const a = startA + (val / maxHeat) * TAU;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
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
  drawHeatTick(OVERLOAD_HEAT_THRESHOLD, '#facc15');
  drawHeatTick(maxHeat, '#ff4444');

  const ratio = clamp(heat / maxHeat, 0, 1);
  if (ratio > 0) {
    let heatColor = '#f59e0b';
    if (burnoutActive) {
      heatColor = Math.floor(nowMs / 100) % 2 === 0 ? '#ff2d2d' : '#7f1d1d';
    } else if (heat >= OVERLOAD_HEAT_THRESHOLD) {
      heatColor = '#c084fc';
    }
    ctx.strokeStyle = heatColor;
    ctx.lineWidth = trackW;
    ctx.beginPath();
    ctx.arc(cx, cy, heatR, startA, startA + ratio * TAU);
    ctx.stroke();
  }

  ctx.fillStyle = '#181818';
  ctx.beginPath();
  ctx.arc(cx, cy, 0.15 * R, 0, TAU);
  ctx.fill();

  const label = burnoutActive ? '烧断' : `${Math.round(heat * 100)}%`;
  ctx.fillStyle = burnoutActive
    ? '#ff5555'
    : heat >= OVERLOAD_HEAT_THRESHOLD
      ? '#e9d5ff'
      : '#f0f0f0';
  ctx.font = `bold ${Math.max(10, Math.round(0.085 * R))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy);

  ctx.restore();
}
