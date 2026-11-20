import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HYBRID_X_SCALE,
  HYBRID_Y_SCALE,
  WHEEL_RELEASE_MS,
  WHEEL_SENSITIVITY_PX,
} from '../config';
import { computeLayout } from '../render/layout';
import {
  attachTurntableInput,
  computeHybridDeltaTheta,
  computeWheelDeltaTheta,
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
    // Pure horizontal right at center gives dx / (0.45 * R)
    expect(computeHybridDeltaTheta(cx, 20, 0, cx, R)).toBeCloseTo(
      20 / (HYBRID_X_SCALE * R),
      8,
    );
    // Vertical drag at center (|relX| <= 0.35R) has wEdge = 0
    expect(computeHybridDeltaTheta(cx, 0, 20, cx, R)).toBe(0);
    // Vertical drag on far right edge (|relX| >= 0.80R) has wEdge = 1, clockwise
    expect(computeHybridDeltaTheta(cx + 0.85 * R, 0, 20, cx, R)).toBeCloseTo(
      20 / (HYBRID_Y_SCALE * R),
      8,
    );
    // Vertical drag on far left edge (dy > 0 -> counter-clockwise)
    expect(computeHybridDeltaTheta(cx - 0.85 * R, 0, 20, cx, R)).toBeCloseTo(
      -20 / (HYBRID_Y_SCALE * R),
      8,
    );
  });

  it('computes wheel delta across pixel and line modes', () => {
    expect(computeWheelDeltaTheta(0, 220, 0)).toBeCloseTo(1, 8);
    expect(computeWheelDeltaTheta(220, 0, 0)).toBeCloseTo(-1, 8);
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

    // Upper screen y < bfH -> elsewhere
    target.dispatch('pointerdown', {
      pointerId: 1,
      clientX: 40,
      clientY: layout.bfH - 1,
      timeStamp: 10,
    });
    expect(elsewhere).toEqual([{ x: 40, y: layout.bfH - 1 }]);
    expect(grabs.length).toBe(0);

    // Corner of lower screen y >= bfH (far outside old 0.83R ring!) -> grabs
    target.dispatch('pointerdown', {
      pointerId: 1,
      clientX: 12,
      clientY: layout.H - 12,
      timeStamp: 20,
    });
    expect(grabs.length).toBe(1);

    // Horizontal move drives rotation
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

    // canGrab returning false delegates to elsewhere even when y >= bfH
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

    // Another wheel event before 140ms extends the transient grab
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
});
