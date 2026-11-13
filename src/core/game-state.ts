import { INTERP_MAX_GAP_MS, LOCK_EPS_MS, WALK_FRAMES } from '../config';
import { BONE_SAW_SECTOR } from '../record/sector';
import { crossingLines, frameIndexOf, thetaToT, walkOverlap } from './timeline';

export interface HitEvent {
  crit: boolean;
  damage: number;
  time: number;
}

export interface GameState {
  theta: number;
  T: number;
  frameIndex: number;
  x: number;
  xMin: number;
  xMax: number;
  stridePx: number;
  lastHitTime: number;
  hitsNormal: number;
  hitsCrit: number;
  hitTimes: number[];
  lastSampleTime: number;
  grabbing: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createGameState(bounds: {
  xMin: number;
  xMax: number;
  stridePx: number;
}): GameState {
  const initialX = clamp(
    bounds.xMax - WALK_FRAMES * bounds.stridePx,
    bounds.xMin,
    bounds.xMax,
  );
  return {
    theta: 0,
    T: 0,
    frameIndex: 0,
    x: initialX,
    xMin: bounds.xMin,
    xMax: bounds.xMax,
    stridePx: bounds.stridePx,
    lastHitTime: -Infinity,
    hitsNormal: 0,
    hitsCrit: 0,
    hitTimes: [],
    lastSampleTime: NaN,
    grabbing: false,
  };
}

/** 开始一次搓盘（pointerdown 抓取成功时调用，time = 该 pointerdown 的 timeStamp）：s.lastSampleTime = time */
export function beginGrab(s: GameState, time: number): void {
  s.lastSampleTime = time;
}

/** 更新可变边界（窗口 resize 时调用）。x 按比例重映射：
 *  ratio = oldMax > oldMin ? (x − oldMin) / (oldMax − oldMin) : 1；
 *  x = newMin + ratio × (newMax − newMin)，再 clamp */
export function setBounds(
  s: GameState,
  b: { xMin: number; xMax: number; stridePx: number },
): void {
  const ratio =
    s.xMax > s.xMin ? (s.x - s.xMin) / (s.xMax - s.xMin) : 1;
  s.xMin = b.xMin;
  s.xMax = b.xMax;
  s.stridePx = b.stridePx;
  s.x = clamp(b.xMin + ratio * (b.xMax - b.xMin), b.xMin, b.xMax);
}

/** 每个输入样本调用一次。time 用 PointerEvent.timeStamp（毫秒）。返回本样本产生的命中 */
export function applyRotation(
  s: GameState,
  dTheta: number,
  time: number,
): HitEvent[] {
  const fpr = BONE_SAW_SECTOR.framesPerRevolution;
  const hitbox = BONE_SAW_SECTOR.keyframeHitboxes[0];
  const { base, forwardMult, reverseMult } = BONE_SAW_SECTOR.damage;

  const a = s.T;
  s.theta += dTheta;
  const b = (s.T = thetaToT(s.theta, fpr));
  s.frameIndex = frameIndexOf(b, fpr);

  s.x = clamp(
    s.x + walkOverlap(a, b, WALK_FRAMES, fpr) * s.stridePx,
    s.xMin,
    s.xMax,
  );

  const hits: HitEvent[] = [];
  const dt = time - s.lastSampleTime;
  const canInterp =
    Number.isFinite(s.lastSampleTime) &&
    dt > 0 &&
    dt <= INTERP_MAX_GAP_MS &&
    b !== a;
  const dT = b - a;

  for (const { dir, line } of crossingLines(a, b, hitbox.boundary, fpr)) {
    const tc = canInterp
      ? s.lastSampleTime + ((line - a) / dT) * dt
      : time;
    if (tc - s.lastHitTime < hitbox.lockMs - LOCK_EPS_MS) {
      continue;
    }
    const crit = dir === -1;
    const damage = base * (crit ? reverseMult : forwardMult);
    s.lastHitTime = tc;
    if (crit) {
      s.hitsCrit += 1;
    } else {
      s.hitsNormal += 1;
    }
    s.hitTimes.push(tc);
    hits.push({ crit, damage, time: tc });
  }
  s.lastSampleTime = time;

  const cutoff = time - 1000;
  let writeIdx = 0;
  for (let i = 0; i < s.hitTimes.length; i++) {
    if (s.hitTimes[i] > cutoff) {
      s.hitTimes[writeIdx++] = s.hitTimes[i];
    }
  }
  s.hitTimes.length = writeIdx;

  return hits;
}

export function hitsPerSecond(s: GameState, now: number): number {
  const cutoff = now - 1000;
  let count = 0;
  for (let i = 0; i < s.hitTimes.length; i++) {
    if (s.hitTimes[i] > cutoff) {
      count += 1;
    }
  }
  return count;
}
