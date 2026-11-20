import {
  ATTACK_FRAME_END,
  ATTACK_FRAME_START,
  BURNOUT_MS,
  DEMO_MOVE_FRAMES,
  DISCHARGE_BOUNDARY,
  DISCHARGE_FRAME_START,
  FRAMES_PER_REV,
  HEAT_COOL_DISCHARGE,
  HEAT_COOL_NORMAL,
  HEAT_COOL_RED_IDLE,
  HEAT_GAIN_PER_RAD,
  HEAT_MAX_DEFAULT,
  HIT_BOUNDARY,
  INTERP_MAX_GAP_MS,
  LOCK_EPS_MS,
  LOCK_MS,
  MOTOR_MAX_DT_S,
  MOVE_BACK_MULT,
  MOVE_FORWARD_MULT,
  OMEGA_0,
  OVERLOAD_BASE_DAMAGE,
  OVERLOAD_HEAT_THRESHOLD,
  PARRY_FRAME_END,
  PARRY_FRAME_START,
  PARRY_GRACE_MS,
  PARRY_OMEGA_MAX,
  RIP_ARM_T,
  RIP_BASE_DAMAGE,
  RIP_TRIGGER_T,
  SAW_BASE_DAMAGE,
  SEAM_ARC_BASE_DAMAGE,
  SEAM_ARC_COOLDOWN_MS,
  SECOND_SAW_BOUNDARY,
  SLASH_BASE_DAMAGE,
  SLASH_COOLDOWN_MS,
  WALK_FRAMES,
} from '../config';
import { BONE_SAW_SECTOR } from '../record/sector';
import { crossingLines, frameIndexOf, thetaToT, walkOverlap } from './timeline';

export interface HitEvent {
  crit: boolean;
  damage: number;
  time: number;
}

export interface HeatState {
  heat: number;
  maxHeat: number;
  burnoutUntilMs: number;
}

export type ActionEventType =
  | 'slash'
  | 'saw'
  | 'rip'
  | 'discharge'
  | 'seam_arc'
  | 'burnout';

export interface ActionEvent {
  type: ActionEventType;
  time: number;
  baseDamage: number;
  isCrit: boolean;
  isRanged: boolean;
  shattersShield: boolean;
}

export interface DemoModifiers {
  hasSecondSawLine?: boolean;
  backstepMult?: number;
  seamArcEnabled?: boolean;
  maxHeat?: number;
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

  // Demo 4-sector, motor, heat & parry fields
  omega: number;
  heatState: HeatState;
  burnoutActive: boolean;
  isParrying: boolean;
  parryEnteredAtMs: number;
  sawEmbedded: boolean;
  lastDemoSampleTime: number;
  lastRotationTimeMs: number;
  lastBoundary7LockMs: number;
  lastBoundary75LockMs: number;
  lastRedHitMs: number;
  lastSeamArcMs: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function modFpr(T: number, fpr: number): number {
  return ((T % fpr) + fpr) % fpr;
}

function isInParrySector(frameIndex: number): boolean {
  return frameIndex >= PARRY_FRAME_START && frameIndex < PARRY_FRAME_END;
}

function redRadOverlap(a: number, b: number, fpr: number): number {
  const frames = Math.abs(
    walkOverlap(
      a - ATTACK_FRAME_START,
      b - ATTACK_FRAME_START,
      ATTACK_FRAME_END - ATTACK_FRAME_START,
      fpr,
    ),
  );
  return (frames / fpr) * (2 * Math.PI);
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

    omega: 0,
    heatState: {
      heat: 0,
      maxHeat: HEAT_MAX_DEFAULT,
      burnoutUntilMs: 0,
    },
    burnoutActive: false,
    isParrying: false,
    parryEnteredAtMs: NaN,
    sawEmbedded: false,
    lastDemoSampleTime: NaN,
    lastRotationTimeMs: NaN,
    lastBoundary7LockMs: -Infinity,
    lastBoundary75LockMs: -Infinity,
    lastRedHitMs: -Infinity,
    lastSeamArcMs: -Infinity,
  };
}

/** 开始一次搓盘（pointerdown 抓取成功时调用，time = 该 pointerdown 的 timeStamp）：s.lastSampleTime = time */
export function beginGrab(s: GameState, time: number): void {
  s.lastSampleTime = time;
  s.lastDemoSampleTime = time;
  s.lastRotationTimeMs = time;
  s.omega = 0;
  if (isInParrySector(s.frameIndex)) {
    if (!Number.isFinite(s.parryEnteredAtMs)) {
      s.parryEnteredAtMs = time;
    }
    s.isParrying = true;
  } else {
    s.parryEnteredAtMs = NaN;
    s.isParrying = false;
  }
}

export function endGrab(s: GameState): void {
  s.grabbing = false;
  s.isParrying = false;
}

export function computeIsParrying(s: GameState, nowMs: number): boolean {
  if (!s.grabbing || !isInParrySector(s.frameIndex)) return false;
  const still = Math.abs(s.omega) < PARRY_OMEGA_MAX;
  const inGrace =
    Number.isFinite(s.parryEnteredAtMs) &&
    nowMs - s.parryEnteredAtMs <= PARRY_GRACE_MS;
  return still || inGrace;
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

function pruneHitTimes(s: GameState, nowMs: number): void {
  const cutoff = nowMs - 1000;
  let writeIdx = 0;
  for (let i = 0; i < s.hitTimes.length; i++) {
    if (s.hitTimes[i] > cutoff) {
      s.hitTimes[writeIdx++] = s.hitTimes[i];
    }
  }
  s.hitTimes.length = writeIdx;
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
  pruneHitTimes(s, time);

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

function syncBurnoutAndMaxHeat(
  s: GameState,
  nowMs: number,
  modifiers?: DemoModifiers,
): void {
  s.heatState.maxHeat = modifiers?.maxHeat ?? HEAT_MAX_DEFAULT;
  if (s.burnoutActive && nowMs >= s.heatState.burnoutUntilMs) {
    s.burnoutActive = false;
    s.heatState.heat = 0;
  }
}

function coolHeat(s: GameState, dtSec: number): void {
  if (s.burnoutActive || dtSec <= 0) return;
  let rate = HEAT_COOL_NORMAL;
  if (s.frameIndex >= DISCHARGE_FRAME_START) {
    rate = HEAT_COOL_DISCHARGE;
  } else if (
    s.frameIndex >= ATTACK_FRAME_START &&
    s.frameIndex < ATTACK_FRAME_END
  ) {
    rate = HEAT_COOL_RED_IDLE;
  }
  s.heatState.heat = Math.max(0, s.heatState.heat - rate * dtSec);
}

function stepDemoRotation(
  s: GameState,
  dTheta: number,
  nowMs: number,
  modifiers?: DemoModifiers,
): ActionEvent[] {
  syncBurnoutAndMaxHeat(s, nowMs, modifiers);

  const fpr = FRAMES_PER_REV;
  const a = s.T;
  const prevFrame = s.frameIndex;
  s.theta += dTheta;
  const b = (s.T = thetaToT(s.theta, fpr));
  s.frameIndex = frameIndexOf(b, fpr);
  const dT = b - a;

  const overlap = walkOverlap(a, b, DEMO_MOVE_FRAMES, fpr);
  if (overlap !== 0) {
    const mult =
      overlap > 0
        ? MOVE_FORWARD_MULT
        : MOVE_BACK_MULT * (modifiers?.backstepMult ?? 1.0);
    s.x = clamp(s.x + overlap * s.stridePx * mult, s.xMin, s.xMax);
  }

  if (isInParrySector(s.frameIndex)) {
    if (!isInParrySector(prevFrame) || !Number.isFinite(s.parryEnteredAtMs)) {
      s.parryEnteredAtMs = nowMs;
    }
  } else {
    s.parryEnteredAtMs = NaN;
  }
  s.isParrying = computeIsParrying(s, nowMs);

  const dtMs = nowMs - s.lastDemoSampleTime;
  const canInterp =
    Number.isFinite(s.lastDemoSampleTime) &&
    dtMs > 0 &&
    dtMs <= INTERP_MAX_GAP_MS &&
    b !== a;
  const tcOf = (line: number) =>
    canInterp ? s.lastDemoSampleTime + ((line - a) / dT) * dtMs : nowMs;

  const events: ActionEvent[] = [];

  // Red sector heating & burnout check (ordered before 9.0 discharge)
  const redRad = redRadOverlap(a, b, fpr);
  if (!s.burnoutActive && redRad > 0) {
    s.heatState.heat += redRad * HEAT_GAIN_PER_RAD;
    if (s.heatState.heat >= s.heatState.maxHeat) {
      s.heatState.heat = s.heatState.maxHeat;
      s.heatState.burnoutUntilMs = nowMs + BURNOUT_MS;
      s.burnoutActive = true;
      s.sawEmbedded = false;
      events.push({
        type: 'burnout',
        time: nowMs,
        baseDamage: 0,
        isCrit: false,
        isRanged: false,
        shattersShield: false,
      });
    }
  }

  // Reverse Draw-Slash (sawEmbedded) arm / trigger / disarm
  const wasSawEmbeddedOnEntry = s.sawEmbedded;
  let ripTriggered = false;

  if (!s.burnoutActive && dT > 0) {
    const modB = modFpr(b, fpr);
    if (
      crossingLines(a, b, RIP_ARM_T, fpr).some((c) => c.dir === 1) ||
      (modB >= RIP_ARM_T - LOCK_EPS_MS && modB < DISCHARGE_FRAME_START)
    ) {
      s.sawEmbedded = true;
    }
  }

  if (!s.burnoutActive && s.sawEmbedded && dT < 0) {
    const ripCrossings = crossingLines(a, b, RIP_TRIGGER_T, fpr).filter(
      (c) => c.dir === -1,
    );
    const modA = modFpr(a, fpr);
    const modB = modFpr(b, fpr);
    if (
      ripCrossings.length > 0 ||
      (modB <= RIP_TRIGGER_T + LOCK_EPS_MS && modA > RIP_TRIGGER_T - LOCK_EPS_MS)
    ) {
      const tc = ripCrossings.length > 0 ? tcOf(ripCrossings[0].line) : nowMs;
      s.sawEmbedded = false;
      ripTriggered = true;
      s.lastRedHitMs = tc;
      events.push({
        type: 'rip',
        time: tc,
        baseDamage: RIP_BASE_DAMAGE,
        isCrit: true,
        isRanged: false,
        shattersShield: true,
      });
    }
  }

  if (crossingLines(a, b, DISCHARGE_BOUNDARY, fpr).some((c) => c.dir === 1)) {
    s.sawEmbedded = false;
  }

  // Red sector boundary crossings (7.0 Cleave/Chainsaw & Patch #1 7.5 Chainsaw)
  if (!s.burnoutActive) {
    for (const { dir, line } of crossingLines(a, b, HIT_BOUNDARY, fpr)) {
      const tc = tcOf(line);
      if (tc - s.lastBoundary7LockMs < LOCK_MS - LOCK_EPS_MS) {
        continue;
      }
      if (dir === 1) {
        const isSlash =
          !Number.isFinite(s.lastRedHitMs) ||
          tc - s.lastRedHitMs >= SLASH_COOLDOWN_MS;
        s.lastBoundary7LockMs = tc;
        s.lastRedHitMs = tc;
        events.push({
          type: isSlash ? 'slash' : 'saw',
          time: tc,
          baseDamage: isSlash ? SLASH_BASE_DAMAGE : SAW_BASE_DAMAGE,
          isCrit: false,
          isRanged: false,
          shattersShield: false,
        });
      } else {
        if (wasSawEmbeddedOnEntry || ripTriggered) {
          continue;
        }
        s.lastBoundary7LockMs = tc;
        s.lastRedHitMs = tc;
        events.push({
          type: 'saw',
          time: tc,
          baseDamage: SAW_BASE_DAMAGE,
          isCrit: false,
          isRanged: false,
          shattersShield: false,
        });
      }
    }

    if (modifiers?.hasSecondSawLine) {
      for (const { line } of crossingLines(a, b, SECOND_SAW_BOUNDARY, fpr)) {
        const tc = tcOf(line);
        if (tc - s.lastBoundary75LockMs < LOCK_MS - LOCK_EPS_MS) {
          continue;
        }
        s.lastBoundary75LockMs = tc;
        s.lastRedHitMs = tc;
        events.push({
          type: 'saw',
          time: tc,
          baseDamage: SAW_BASE_DAMAGE,
          isCrit: false,
          isRanged: false,
          shattersShield: false,
        });
      }
    }
  }

  // Purple sector 9.0 crossings (Overload Burst & Patch #3 Seam Arc)
  for (const { dir, line } of crossingLines(a, b, DISCHARGE_BOUNDARY, fpr)) {
    const tc = tcOf(line);
    let discharged = false;
    if (
      dir === 1 &&
      !s.burnoutActive &&
      s.heatState.heat >= OVERLOAD_HEAT_THRESHOLD &&
      s.heatState.heat < s.heatState.maxHeat
    ) {
      s.heatState.heat = 0;
      discharged = true;
      events.push({
        type: 'discharge',
        time: tc,
        baseDamage: OVERLOAD_BASE_DAMAGE,
        isCrit: true,
        isRanged: true,
        shattersShield: false,
      });
    } else if (
      modifiers?.seamArcEnabled &&
      !discharged &&
      tc - s.lastSeamArcMs >= SEAM_ARC_COOLDOWN_MS - LOCK_EPS_MS
    ) {
      s.lastSeamArcMs = tc;
      events.push({
        type: 'seam_arc',
        time: tc,
        baseDamage: SEAM_ARC_BASE_DAMAGE,
        isCrit: false,
        isRanged: true,
        shattersShield: false,
      });
    }
  }

  events.sort((x, y) => x.time - y.time);
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.type === 'burnout') continue;
    if (ev.isCrit) {
      s.hitsCrit += 1;
    } else {
      s.hitsNormal += 1;
    }
    s.hitTimes.push(ev.time);
  }
  pruneHitTimes(s, nowMs);

  s.lastDemoSampleTime = nowMs;
  return events;
}

export function applyDemoRotation(
  s: GameState,
  dTheta: number,
  nowMs: number,
  modifiers?: DemoModifiers,
): ActionEvent[] {
  const dtMs = nowMs - s.lastRotationTimeMs;
  if (Number.isFinite(s.lastRotationTimeMs) && dtMs > 0) {
    s.omega = dTheta / (dtMs / 1000);
  } else {
    s.omega = dTheta / (1 / 60);
  }
  s.lastRotationTimeMs = nowMs;
  return stepDemoRotation(s, dTheta, nowMs, modifiers);
}

export function tickMotor(
  s: GameState,
  dtSec: number,
  nowMs: number,
  paused = false,
  modifiers?: DemoModifiers,
): ActionEvent[] {
  if (paused) {
    s.omega = 0;
    s.isParrying = false;
    return [];
  }
  const clampedDt = Math.max(0, Math.min(dtSec, MOTOR_MAX_DT_S));
  syncBurnoutAndMaxHeat(s, nowMs, modifiers);
  coolHeat(s, clampedDt);

  if (!s.grabbing) {
    s.omega = OMEGA_0;
    const dTheta = OMEGA_0 * clampedDt;
    const events = stepDemoRotation(s, dTheta, nowMs, modifiers);
    s.isParrying = false;
    return events;
  }

  if (
    !Number.isFinite(s.lastRotationTimeMs) ||
    nowMs - s.lastRotationTimeMs > 30
  ) {
    s.omega = 0;
  }
  s.isParrying = computeIsParrying(s, nowMs);
  return [];
}
