import { HYBRID_X_SCALE } from '../config';
import {
  createInputCurveState,
  invertPointerDeltaTheta,
  resetInputCurveState,
} from '../input/turntable-input';
import type { Layout } from '../render/layout';

export type AutoScratchMode =
  | 'forward'
  | 'reverse'
  | 'baby'
  | 'draw-slash'
  | 'overload';

interface ModeSpec {
  duration: number;
  xOffsetPx: (t: number, R: number) => number;
}

const MODE_SPECS: Record<AutoScratchMode, ModeSpec> = {
  forward: {
    duration: 3.0,
    xOffsetPx: (t, R) => 2 * Math.PI * t * HYBRID_X_SCALE * R,
  },
  reverse: {
    duration: 1.5,
    xOffsetPx: (t, R) =>
      (t <= 1.0 ? 2 * Math.PI * t : 2 * Math.PI * (2 - t)) * HYBRID_X_SCALE * R,
  },
  baby: {
    duration: 3.7,
    xOffsetPx: (t, R) => {
      const targetRad7 = (7 / 12) * Math.PI * 2;
      const basePx = targetRad7 * HYBRID_X_SCALE * R;
      if (t <= 0.6) return (basePx * t) / 0.6;
      return basePx + 24 * Math.sin(2 * Math.PI * 9 * (t - 0.6));
    },
  },
  'draw-slash': {
    duration: 1.6,
    xOffsetPx: (t, R) => {
      const pxAt = (frame: number) =>
        (frame / 12) * Math.PI * 2 * HYBRID_X_SCALE * R;
      if (t <= 0.8) return (pxAt(8.1) * t) / 0.8;
      const u = (t - 0.8) / 0.8;
      return pxAt(8.1) + (pxAt(5.9) - pxAt(8.1)) * u;
    },
  },
  overload: {
    duration: 2.6,
    xOffsetPx: (t, R) => {
      const pxAt = (frame: number) =>
        (frame / 12) * Math.PI * 2 * HYBRID_X_SCALE * R;
      if (t <= 0.4) return (pxAt(7.4) * t) / 0.4;
      if (t <= 2.0) {
        return pxAt(7.4) + 0.35 * R * Math.sin(2 * Math.PI * 8 * (t - 0.4));
      }
      const u = (t - 2.0) / 0.6;
      return pxAt(7.4) + (pxAt(9.4) - pxAt(7.4)) * u;
    },
  },
};

export function startAutoScratch(
  canvas: HTMLCanvasElement,
  getLayout: () => Layout,
  mode: AutoScratchMode,
): () => void {
  const spec = MODE_SPECS[mode];
  let intervalId: number | null = null;
  let stopped = false;
  const curveState = createInputCurveState();
  let lastTargetTheta = 0;
  let currentPx = 0;

  const dispatchHorizontal = (
    type: 'pointerdown' | 'pointermove' | 'pointerup',
    offsetPx: number,
  ): void => {
    const rect = canvas.getBoundingClientRect();
    const { cx, cy } = getLayout().disc;
    const clientX = rect.left + cx + offsetPx;
    const clientY = rect.top + cy;

    canvas.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 99,
        pointerType: 'mouse',
        isPrimary: true,
        clientX,
        clientY,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
      }),
    );
  };

  const stepToTarget = (t: number, nowMs: number): number => {
    const R = getLayout().disc.R;
    if (R <= 0) return currentPx;
    const targetTheta = spec.xOffsetPx(t, R) / (HYBRID_X_SCALE * R);
    const dTarget = targetTheta - lastTargetTheta;
    lastTargetTheta = targetTheta;
    const baseRad = invertPointerDeltaTheta(dTarget, nowMs, curveState);
    currentPx += baseRad * HYBRID_X_SCALE * R;
    return currentPx;
  };

  const timeoutId = window.setTimeout(() => {
    if (stopped) return;
    const startTs = performance.now();
    resetInputCurveState(curveState, startTs);
    lastTargetTheta = 0;
    currentPx = 0;
    dispatchHorizontal('pointerdown', 0);

    intervalId = window.setInterval(() => {
      if (stopped) return;
      const nowMs = performance.now();
      const t = (nowMs - startTs) / 1000;
      if (t >= spec.duration) {
        const finalPx = stepToTarget(spec.duration, nowMs);
        dispatchHorizontal('pointermove', finalPx);
        dispatchHorizontal('pointerup', finalPx);
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
        return;
      }
      dispatchHorizontal('pointermove', stepToTarget(t, nowMs));
    }, 4);
  }, 500);

  return () => {
    stopped = true;
    window.clearTimeout(timeoutId);
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };
}
