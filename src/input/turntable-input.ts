import {
  HYBRID_EDGE_SPAN,
  HYBRID_EDGE_START,
  HYBRID_X_SCALE,
  HYBRID_Y_SCALE,
  WHEEL_RELEASE_MS,
  WHEEL_SENSITIVITY_PX,
} from '../config';
import type { Layout } from '../render/layout';
import { INPUT_CURVE } from '../tuning';

export interface TurntableInputHandlers {
  canGrab?(x: number, y: number): boolean;
  onGrab(e: PointerEvent | WheelEvent): void;
  onSample(dTheta: number, time: number): void;
  onSampleBatchEnd(time: number): void;
  onRelease(): void;
  onPointerDownElsewhere(x: number, y: number): void;
}

export type InputCurveSource = 'pointer' | 'wheel';

export interface InputCurveState {
  streakRad: number;
  lastSign: number;
  lastTimeMs: number;
}

export interface WheelInertiaState {
  lastSign: number;
  streakPeakAbsPx: number;
  prevAbsPx: number;
  decayCount: number;
  lastTimeMs: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function createInputCurveState(): InputCurveState {
  return {
    streakRad: 0,
    lastSign: 0,
    lastTimeMs: NaN,
  };
}

export function resetInputCurveState(
  state: InputCurveState,
  lastTimeMs = NaN,
): void {
  state.streakRad = 0;
  state.lastSign = 0;
  state.lastTimeMs = lastTimeMs;
}

export function createWheelInertiaState(): WheelInertiaState {
  return {
    lastSign: 0,
    streakPeakAbsPx: 0,
    prevAbsPx: 0,
    decayCount: 0,
    lastTimeMs: NaN,
  };
}

export function resetWheelInertiaState(state: WheelInertiaState): void {
  state.lastSign = 0;
  state.streakPeakAbsPx = 0;
  state.prevAbsPx = 0;
  state.decayCount = 0;
  state.lastTimeMs = NaN;
}

export function computeHybridDeltaTheta(
  x: number,
  dx: number,
  dy: number,
  cx: number,
  R: number,
): number {
  if (R <= 0) return 0;
  const relX = x - cx;
  const rawEdge =
    (Math.abs(relX) - HYBRID_EDGE_START * R) / (HYBRID_EDGE_SPAN * R);
  const wEdge = Math.max(0, Math.min(1, rawEdge));
  return (
    dx / (HYBRID_X_SCALE * R) +
    Math.sign(relX) * (dy / (HYBRID_Y_SCALE * R)) * wEdge
  );
}

export function computeWheelRawPx(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  return (-deltaX + deltaY) * unit;
}

export function computeWheelDeltaTheta(
  deltaX: number,
  deltaY: number,
  deltaMode: number,
): number {
  return computeWheelRawPx(deltaX, deltaY, deltaMode) / WHEEL_SENSITIVITY_PX;
}

export function suppressWheelInertia(
  rawPx: number,
  nowMs: number,
  state: WheelInertiaState,
): number {
  if (!Number.isFinite(rawPx) || rawPx === 0) return 0;
  const absPx = Math.abs(rawPx);
  const sign = rawPx > 0 ? 1 : -1;
  const ts = Number.isFinite(nowMs) ? nowMs : NaN;
  const timedOut =
    !Number.isFinite(state.lastTimeMs) ||
    !Number.isFinite(ts) ||
    ts - state.lastTimeMs > INPUT_CURVE.wheelStreakResetMs;

  if (timedOut || sign !== state.lastSign) {
    state.lastSign = sign;
    state.streakPeakAbsPx = absPx;
    state.prevAbsPx = absPx;
    state.decayCount = 0;
    state.lastTimeMs = ts;
    return rawPx;
  }

  state.lastTimeMs = ts;
  if (absPx > state.streakPeakAbsPx) {
    state.streakPeakAbsPx = absPx;
    state.decayCount = 0;
    state.prevAbsPx = absPx;
    return rawPx;
  }

  if (absPx < state.prevAbsPx) {
    state.decayCount += 1;
  } else if (absPx > state.prevAbsPx) {
    state.decayCount = Math.max(0, state.decayCount - 1);
  }
  state.prevAbsPx = absPx;

  const isTail =
    state.streakPeakAbsPx >= INPUT_CURVE.wheelInertiaPeakMinPx &&
    state.decayCount >= INPUT_CURVE.wheelInertiaDecayCount &&
    absPx <= state.streakPeakAbsPx * INPUT_CURVE.wheelInertiaRatio;

  if (!isTail) return rawPx;
  if (absPx <= INPUT_CURVE.wheelInertiaCutoffPx) return 0;
  return rawPx * INPUT_CURVE.wheelInertiaDamp;
}

function evalCurveMagnitude(
  inRad: number,
  dtSec: number,
  streakBefore: number,
  source: InputCurveSource,
): number {
  const omegaIn = inRad / dtSec;
  const streakMid = streakBefore + inRad * 0.5;
  const fineGain =
    source === 'wheel'
      ? INPUT_CURVE.wheelFineGain
      : INPUT_CURVE.pointerFineGain;
  const fineT = smoothstep01(omegaIn / INPUT_CURVE.fineSpeedRadPerS);
  const baseMult = fineGain + (1.0 - fineGain) * fineT;

  const streakT = smoothstep01(
    (streakMid - INPUT_CURVE.boostStreakStartRad) /
      (INPUT_CURVE.boostStreakFullRad - INPUT_CURVE.boostStreakStartRad),
  );
  const speedT = smoothstep01(
    (omegaIn - INPUT_CURVE.boostSpeedStartRadPerS) /
      (INPUT_CURVE.boostSpeedFullRadPerS - INPUT_CURVE.boostSpeedStartRadPerS),
  );
  const sweepT = streakT * (0.55 + 0.45 * speedT);
  const sweepGain =
    source === 'wheel'
      ? INPUT_CURVE.wheelSweepGain
      : INPUT_CURVE.pointerSweepGain;
  const mult = baseMult + (sweepGain - baseMult) * sweepT;
  const maxOmega =
    source === 'wheel'
      ? INPUT_CURVE.wheelMaxOmegaRadPerS
      : INPUT_CURVE.pointerMaxOmegaRadPerS;
  return Math.min(inRad * mult, maxOmega * dtSec);
}

export function shapeInputDeltaTheta(
  baseRad: number,
  nowMs: number,
  source: InputCurveSource,
  state: InputCurveState,
): number {
  if (!Number.isFinite(baseRad) || baseRad === 0) return 0;
  const sign = baseRad > 0 ? 1 : -1;
  const absRad = Math.abs(baseRad);
  const ts = Number.isFinite(nowMs) ? nowMs : NaN;
  const hasPrev = Number.isFinite(state.lastTimeMs) && Number.isFinite(ts);
  const gapMs = hasPrev ? ts - state.lastTimeMs : NaN;
  const dtMs =
    hasPrev && gapMs > 0
      ? clamp(gapMs, INPUT_CURVE.curveMinDtMs, INPUT_CURVE.curveMaxDtMs)
      : INPUT_CURVE.curveDefaultDtMs;
  const dtSec = dtMs / 1000;

  if (!hasPrev || gapMs > INPUT_CURVE.streakResetGapMs || sign !== state.lastSign) {
    state.streakRad = 0;
  }

  const baseGain = source === 'wheel' ? INPUT_CURVE.wheelBaseGain : 1.0;
  const inRad = absRad * baseGain;
  const streakBefore = state.streakRad;
  state.streakRad = streakBefore + inRad;
  state.lastSign = sign;
  state.lastTimeMs = ts;

  return sign * evalCurveMagnitude(inRad, dtSec, streakBefore, source);
}

export function invertPointerDeltaTheta(
  targetRad: number,
  nowMs: number,
  state: InputCurveState,
): number {
  if (!Number.isFinite(targetRad) || targetRad === 0) return 0;
  const sign = targetRad > 0 ? 1 : -1;
  const want = Math.abs(targetRad);
  const ts = Number.isFinite(nowMs) ? nowMs : NaN;
  const hasPrev = Number.isFinite(state.lastTimeMs) && Number.isFinite(ts);
  const gapMs = hasPrev ? ts - state.lastTimeMs : NaN;
  const dtMs =
    hasPrev && gapMs > 0
      ? clamp(gapMs, INPUT_CURVE.curveMinDtMs, INPUT_CURVE.curveMaxDtMs)
      : INPUT_CURVE.curveDefaultDtMs;
  const dtSec = dtMs / 1000;
  const streakBefore =
    !hasPrev || gapMs > INPUT_CURVE.streakResetGapMs || sign !== state.lastSign
      ? 0
      : state.streakRad;
  const maxOut = INPUT_CURVE.pointerMaxOmegaRadPerS * dtSec;
  const clampedWant = Math.min(want, maxOut);

  let lo = 0;
  let hi = Math.max(clampedWant, clampedWant / INPUT_CURVE.pointerFineGain) * 1.25;
  while (evalCurveMagnitude(hi, dtSec, streakBefore, 'pointer') < clampedWant && hi < 64) {
    hi *= 2;
  }
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    if (evalCurveMagnitude(mid, dtSec, streakBefore, 'pointer') < clampedWant) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const solved = sign * ((lo + hi) * 0.5);
  shapeInputDeltaTheta(solved, nowMs, 'pointer', state);
  return solved;
}

export function attachTurntableInput(
  canvas: HTMLCanvasElement,
  getLayout: () => Layout,
  handlers: TurntableInputHandlers,
): () => void {
  let rectLeft = 0;
  let rectTop = 0;

  const updateRect = (): void => {
    const rect = canvas.getBoundingClientRect();
    rectLeft = rect.left;
    rectTop = rect.top;
  };
  updateRect();

  let activePointerId: number | null = null;
  let lastX = 0;
  let lastY = 0;
  let wheelActive = false;
  let wheelTimer: ReturnType<typeof setTimeout> | null = null;
  const pointerCurve = createInputCurveState();
  const wheelCurve = createInputCurveState();
  const wheelInertia = createWheelInertiaState();

  const onPointerDown = (e: PointerEvent): void => {
    if (activePointerId !== null) return;
    updateRect();

    const x = e.clientX - rectLeft;
    const y = e.clientY - rectTop;
    const layout = getLayout();
    const allowed = handlers.canGrab ? handlers.canGrab(x, y) : true;

    if (y < layout.bfH || !allowed) {
      handlers.onPointerDownElsewhere(x, y);
      return;
    }

    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
      wheelTimer = null;
    }
    const wasGrabbing = wheelActive;
    wheelActive = false;
    resetWheelInertiaState(wheelInertia);
    resetInputCurveState(wheelCurve);
    resetInputCurveState(pointerCurve, e.timeStamp);

    activePointerId = e.pointerId;
    lastX = x;
    lastY = y;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
    }
    if (!wasGrabbing) {
      handlers.onGrab(e);
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;

    const coalesced = e.getCoalescedEvents?.();
    const samples = coalesced && coalesced.length > 0 ? coalesced : [e];
    const { cx, R } = getLayout().disc;

    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      const x = sample.clientX - rectLeft;
      const y = sample.clientY - rectTop;
      const dx = x - lastX;
      const dy = y - lastY;
      lastX = x;
      lastY = y;

      const ts = sample.timeStamp === 0 ? e.timeStamp : sample.timeStamp;
      const rawDelta = computeHybridDeltaTheta(x, dx, dy, cx, R);
      const dTheta = shapeInputDeltaTheta(rawDelta, ts, 'pointer', pointerCurve);
      handlers.onSample(dTheta, ts);
    }

    handlers.onSampleBatchEnd(e.timeStamp);
  };

  const endGrab = (e: PointerEvent): void => {
    if (e.pointerId !== activePointerId) return;
    activePointerId = null;
    resetInputCurveState(pointerCurve);
    if (!wheelActive) {
      handlers.onRelease();
    }
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    updateRect();

    const x = e.clientX - rectLeft;
    const y = e.clientY - rectTop;
    if (handlers.canGrab && !handlers.canGrab(x, y)) return;
    if (activePointerId !== null) return;

    const rawPx = computeWheelRawPx(e.deltaX, e.deltaY, e.deltaMode);
    const dampedPx = suppressWheelInertia(rawPx, e.timeStamp, wheelInertia);
    const baseDelta = dampedPx / WHEEL_SENSITIVITY_PX;
    const dTheta = shapeInputDeltaTheta(
      baseDelta,
      e.timeStamp,
      'wheel',
      wheelCurve,
    );
    if (dTheta === 0 || !Number.isFinite(dTheta)) return;

    if (!wheelActive) {
      wheelActive = true;
      handlers.onGrab(e);
    }

    handlers.onSample(dTheta, e.timeStamp);
    handlers.onSampleBatchEnd(e.timeStamp);

    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
    }
    wheelTimer = globalThis.setTimeout(() => {
      wheelTimer = null;
      if (!wheelActive) return;
      wheelActive = false;
      resetInputCurveState(wheelCurve);
      resetWheelInertiaState(wheelInertia);
      if (activePointerId === null) {
        handlers.onRelease();
      }
    }, WHEEL_RELEASE_MS);
  };

  const opts: AddEventListenerOptions = { passive: true };
  canvas.addEventListener('pointerdown', onPointerDown, opts);
  canvas.addEventListener('pointermove', onPointerMove, opts);
  canvas.addEventListener('pointerup', endGrab, opts);
  canvas.addEventListener('pointercancel', endGrab, opts);
  canvas.addEventListener('lostpointercapture', endGrab, opts);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', updateRect, opts);

  return () => {
    if (wheelTimer !== null) {
      globalThis.clearTimeout(wheelTimer);
      wheelTimer = null;
    }
    wheelActive = false;
    activePointerId = null;
    resetInputCurveState(pointerCurve);
    resetInputCurveState(wheelCurve);
    resetWheelInertiaState(wheelInertia);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerup', endGrab);
    canvas.removeEventListener('pointercancel', endGrab);
    canvas.removeEventListener('lostpointercapture', endGrab);
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('resize', updateRect);
  };
}
