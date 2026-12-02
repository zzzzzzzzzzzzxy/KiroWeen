import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HYBRID_X_SCALE,
  HYBRID_Y_SCALE,
  WHEEL_RELEASE_MS,
  WHEEL_SENSITIVITY_PX,
} from '../config';
import { computeLayout } from '../render/layout';
import { INPUT_CURVE } from '../tuning';
import {
  attachTurntableInput,
  computeHybridDeltaTheta,
  computeWheelDeltaTheta,
  createInputCurveState,
  createWheelInertiaState,
  invertPointerDeltaTheta,
  shapeInputDeltaTheta,
  suppressWheelInertia,
} from './turntable-input';

type Listener = (ev: unknown) => void;

function makeEventTarget() {
  const map = new Map<string, Set<Listener>>();
  return {
    addEventListener(type: string, fn: Listener) {
      let set = map.get(type);
      if (!set) {
        set = new Set();
        map.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      map.get(type)?.delete(fn);
    },
    dispatch(type: string, ev: unknown) {
      for (const fn of map.get(type) ?? []) {
        fn(ev);
      }
    },
    listenerCount(type: string) {
      return map.get(type)?.size ?? 0;
    },
  };
}

describe('turntable-input hybrid & full lower-screen grab', () => {
  const origWindow = globalThis.window;

  beforeEach(() => {
    vi.useFakeTimers();
    const winTarget = makeEventTarget();
    (globalThis as unknown as { window: unknown }).window = {
      addEventListener: winTarget.addEventListener,
      removeEventListener: winTarget.removeEventListener,
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    (globalThis as unknown as { window: unknown }).window = origWindow;
  });

  it('computes horizontal-primary delta without center inversion or deadzone', () => {
    const cx = 640;
    const R = 140;
    expect(computeHybridDeltaTheta(cx, 20, 0, cx, R)).toBeCloseTo(
      20 / (HYBRID_X_SCALE * R),
      8,
    );
    expect(computeHybridDeltaTheta(cx, 0, 20, cx, R)).toBe(0);
    expect(computeHybridDeltaTheta(cx + 0.85 * R, 0, 20, cx, R)).toBeCloseTo(
      20 / (HYBRID_Y_SCALE * R),
      8,
    );
    expect(computeHybridDeltaTheta(cx - 0.85 * R, 0, 20, cx, R)).toBeCloseTo(
      -20 / (HYBRID_Y_SCALE * R),
      8,
    );
  });

  it('computes wheel delta across pixel and line modes', () => {
    expect(computeWheelDeltaTheta(0, WHEEL_SENSITIVITY_PX, 0)).toBeCloseTo(1, 8);
    expect(computeWheelDeltaTheta(WHEEL_SENSITIVITY_PX, 0, 0)).toBeCloseTo(-1, 8);
    expect(computeWheelDeltaTheta(0, 10, 1)).toBeCloseTo(
      (10 * 16) / WHEEL_SENSITIVITY_PX,
      8,
    );
  });

  it('allows grabbing anywhere in y >= bfH and delegates elsewhere or blocked', () => {
    const target = makeEventTarget();
    const canvas = {
      ...target,
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const layout = computeLayout(1280, 720);

    const grabs: unknown[] = [];
    const samples: Array<{ dTheta: number; time: number }> = [];
    const batches: number[] = [];
    const releases: number[] = [];
    const elsewhere: Array<{ x: number; y: number }> = [];
    let allowGrab = true;

    const detach = attachTurntableInput(canvas, () => layout, {
      canGrab: () => allowGrab,
      onGrab: (e) => grabs.push(e),
      onSample: (dTheta, time) => samples.push({ dTheta, time }),
      onSampleBatchEnd: (time) => batches.push(time),
      onRelease: () => releases.push(1),
      onPointerDownElsewhere: (x, y) => elsewhere.push({ x, y }),
    });

    target.dispatch('pointerdown', {
      pointerId: 1,
      clientX: 40,
      clientY: layout.bfH - 1,
      timeStamp: 10,
    });
    expect(elsewhere).toEqual([{ x: 40, y: layout.bfH - 1 }]);
    expect(grabs.length).toBe(0);

    target.dispatch('pointerdown', {
      pointerId: 1,
      clientX: 12,
      clientY: layout.H - 12,
      timeStamp: 20,
    });
    expect(grabs.length).toBe(1);

    target.dispatch('pointermove', {
      pointerId: 1,
      clientX: 32,
      clientY: layout.H - 12,
      timeStamp: 36,
    });
    expect(samples.length).toBe(1);
    expect(samples[0].dTheta).toBeGreaterThan(0);
    expect(batches).toEqual([36]);

    target.dispatch('pointerup', { pointerId: 1, timeStamp: 50 });
    expect(releases.length).toBe(1);

    allowGrab = false;
    target.dispatch('pointerdown', {
      pointerId: 2,
      clientX: layout.disc.cx,
      clientY: layout.disc.cy,
      timeStamp: 60,
    });
    expect(grabs.length).toBe(1);
    expect(elsewhere.length).toBe(2);

    detach();
    expect(target.listenerCount('pointerdown')).toBe(0);
    expect(target.listenerCount('wheel')).toBe(0);
  });

  it('handles wheel scratching with transient grab and 140ms auto-release', () => {
    const target = makeEventTarget();
    const canvas = {
      ...target,
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const layout = computeLayout(1280, 720);

    const grabs: number[] = [];
    const samples: number[] = [];
    const releases: number[] = [];

    const detach = attachTurntableInput(canvas, () => layout, {
      onGrab: () => grabs.push(1),
      onSample: (dTheta) => samples.push(dTheta),
      onSampleBatchEnd: () => {},
      onRelease: () => releases.push(1),
      onPointerDownElsewhere: () => {},
    });

    const preventDefault = vi.fn();
    target.dispatch('wheel', {
      preventDefault,
      clientX: layout.disc.cx,
      clientY: layout.disc.cy,
      deltaX: -110,
      deltaY: 0,
      deltaMode: 0,
      timeStamp: 100,
    });
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(grabs.length).toBe(1);
    expect(samples[0]).toBeCloseTo(110 / WHEEL_SENSITIVITY_PX, 8);
    expect(releases.length).toBe(0);

    vi.advanceTimersByTime(WHEEL_RELEASE_MS - 20);
    target.dispatch('wheel', {
      preventDefault,
      clientX: layout.disc.cx,
      clientY: layout.disc.cy,
      deltaX: 110,
      deltaY: 0,
      deltaMode: 0,
      timeStamp: 220,
    });
    expect(grabs.length).toBe(1);
    expect(releases.length).toBe(0);

    vi.advanceTimersByTime(WHEEL_RELEASE_MS);
    expect(releases.length).toBe(1);

    detach();
  });

  it('keeps single-sector pointer oscillations linear and accelerates sustained sweeps', () => {
    const oscState = createInputCurveState();
    for (let i = 0; i < 6; i++) {
      const sign = i % 2 === 0 ? 1 : -1;
      const out = shapeInputDeltaTheta(sign * 0.35, 100 + i * 24, 'pointer', oscState);
      expect(out).toBeCloseTo(sign * 0.35, 8);
    }

    const sweepState = createInputCurveState();
    let totalOut = 0;
    let totalIn = 0;
    for (let i = 0; i < 12; i++) {
      const stepRad = 0.25;
      totalIn += stepRad;
      totalOut += shapeInputDeltaTheta(stepRad, 100 + i * 16, 'pointer', sweepState);
    }
    expect(totalOut).toBeGreaterThan(totalIn * 1.45);
    expect(totalOut).toBeLessThan(totalIn * INPUT_CURVE.pointerSweepGain);
  });

  it('attenuates slow trackpad wiggles, caps runaway wheel velocity, and suppresses inertial tails', () => {
    const wheelState = createInputCurveState();
    const firstSlow = shapeInputDeltaTheta(0.015, 100, 'wheel', wheelState);
    const slowOut = shapeInputDeltaTheta(0.015, 132, 'wheel', wheelState);
    expect(Math.abs(firstSlow)).toBeLessThan(0.015);
    expect(Math.abs(slowOut)).toBeCloseTo(0.015 * INPUT_CURVE.wheelFineGain, 3);

    const fastOut = shapeInputDeltaTheta(2.5, 148, 'wheel', wheelState);
    expect(fastOut).toBeLessThanOrEqual(INPUT_CURVE.wheelMaxOmegaRadPerS * 0.016 + 1e-9);

    const inertia = createWheelInertiaState();
    expect(suppressWheelInertia(80, 100, inertia)).toBe(80);
    expect(suppressWheelInertia(60, 116, inertia)).toBe(60);
    expect(suppressWheelInertia(42, 132, inertia)).toBe(42);
    expect(suppressWheelInertia(28, 148, inertia)).toBeCloseTo(28 * INPUT_CURVE.wheelInertiaDamp, 8);
    expect(suppressWheelInertia(16, 164, inertia)).toBeCloseTo(16 * INPUT_CURVE.wheelInertiaDamp, 8);
    expect(suppressWheelInertia(5, 180, inertia)).toBe(0);
    expect(suppressWheelInertia(-12, 196, inertia)).toBe(-12);
  });

  it('invertPointerDeltaTheta recovers exact pointer trajectory across sweep acceleration', () => {
    const forwardState = createInputCurveState();
    const inverseState = createInputCurveState();
    const targets = [0.3, 0.5, 0.7, 0.7, 0.6, -0.4, -0.7];
    for (let i = 0; i < targets.length; i++) {
      const ts = 100 + i * 16;
      const base = invertPointerDeltaTheta(targets[i], ts, inverseState);
      const actual = shapeInputDeltaTheta(base, ts, 'pointer', forwardState);
      expect(actual).toBeCloseTo(targets[i], 3);
    }
  });

  it('suppressed zero wheel tail does not keep extending wheel auto-release timer', () => {
    const target = makeEventTarget();
    const canvas = {
      ...target,
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture: vi.fn(),
    } as unknown as HTMLCanvasElement;
    const layout = computeLayout(1280, 720);

    const samples: number[] = [];
    const releases: number[] = [];
    const detach = attachTurntableInput(canvas, () => layout, {
      onGrab: () => {},
      onSample: (dTheta) => samples.push(dTheta),
      onSampleBatchEnd: () => {},
      onRelease: () => releases.push(1),
      onPointerDownElsewhere: () => {},
    });

    const deltas = [80, 60, 42, 28];
    deltas.forEach((dy, i) => {
      target.dispatch('wheel', {
        preventDefault: vi.fn(),
        clientX: layout.disc.cx,
        clientY: layout.disc.cy,
        deltaX: 0,
        deltaY: dy,
        deltaMode: 0,
        timeStamp: 100 + i * 16,
      });
    });
    const countBeforeTail = samples.length;
    vi.advanceTimersByTime(WHEEL_RELEASE_MS - 30);
    target.dispatch('wheel', {
      preventDefault: vi.fn(),
      clientX: layout.disc.cx,
      clientY: layout.disc.cy,
      deltaX: 0,
      deltaY: 4,
      deltaMode: 0,
      timeStamp: 164,
    });
    expect(samples.length).toBe(countBeforeTail);
    vi.advanceTimersByTime(35);
    expect(releases.length).toBe(1);

    detach();
  });
});
