import { ATTACK_RANGE_HZ_RATIO } from '../combat/combat-config';
import {
  BATTLEFIELD_RATIO,
  DISC_RADIUS_RATIO,
  STRIDE_RATIO,
  WALK_FRAMES,
} from '../config';

export interface Layout {
  W: number;
  H: number;
  bfH: number;
  ttH: number;
  groundY: number;
  Hz: number;
  attackRangePx: number;
  enemySpawnX: number;
  stump: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  xMin: number;
  xMax: number;
  stridePx: number;
  initialX: number;
  disc: {
    cx: number;
    cy: number;
    R: number;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function computeLayout(W: number, H: number): Layout {
  const bfH = Math.round(BATTLEFIELD_RATIO * H);
  const ttH = H - bfH;
  const groundY = 0.85 * bfH;
  const Hz = 0.55 * bfH;
  const attackRangePx = ATTACK_RANGE_HZ_RATIO * Hz;

  const stumpW = 0.06 * W;
  const stumpH = 0.35 * bfH;
  const stumpX = 0.78 * W;
  const stumpY = groundY - stumpH;

  const xMax = stumpX - 0.35 * Hz;
  let xMin = 0.06 * W + 0.25 * Hz;
  if (xMin > xMax) {
    xMin = xMax;
  }

  const stridePx = STRIDE_RATIO * W;
  const initialX = clamp(xMax - WALK_FRAMES * stridePx, xMin, xMax);

  const cx = W / 2;
  const cy = bfH + ttH / 2;
  const R = DISC_RADIUS_RATIO * Math.min(W, ttH);

  return {
    W,
    H,
    bfH,
    ttH,
    groundY,
    Hz,
    attackRangePx,
    enemySpawnX: stumpX,
    stump: {
      x: stumpX,
      y: stumpY,
      w: stumpW,
      h: stumpH,
    },
    xMin,
    xMax,
    stridePx,
    initialX,
    disc: {
      cx,
      cy,
      R,
    },
  };
}
