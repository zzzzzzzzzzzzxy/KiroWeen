import type { Layout } from '../render/layout';

export type AutoScratchMode = 'forward' | 'reverse' | 'baby';

interface ModeSpec {
  duration: number;
  phiDeg: (t: number) => number;
}

const MODE_SPECS: Record<AutoScratchMode, ModeSpec> = {
  forward: {
    duration: 3.0,
    phiDeg: (t) => 360 * t,
  },
  reverse: {
    duration: 1.5,
    phiDeg: (t) => (t <= 1.0 ? 360 * t : 360 - 360 * (t - 1)),
  },
  baby: {
    duration: 3.7,
    phiDeg: (t) =>
      t <= 0.7
        ? (210 * t) / 0.7
        : 210 + 12 * Math.sin(2 * Math.PI * 9.25 * (t - 0.7)),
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

  const dispatchAt = (
    type: 'pointerdown' | 'pointermove' | 'pointerup',
    degFromTop: number,
  ): void => {
    const rect = canvas.getBoundingClientRect();
    const { cx, cy, R } = getLayout().disc;
    const r = 0.64 * R;
    const rad = ((-90 + degFromTop) * Math.PI) / 180;
    const clientX = rect.left + cx + r * Math.cos(rad);
    const clientY = rect.top + cy + r * Math.sin(rad);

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

  const timeoutId = window.setTimeout(() => {
    if (stopped) return;
    const startTs = performance.now();
    dispatchAt('pointerdown', 0);

    intervalId = window.setInterval(() => {
      if (stopped) return;
      const t = (performance.now() - startTs) / 1000;
      if (t >= spec.duration) {
        const finalDeg = spec.phiDeg(spec.duration);
        dispatchAt('pointermove', finalDeg);
        dispatchAt('pointerup', finalDeg);
        if (intervalId !== null) {
          window.clearInterval(intervalId);
          intervalId = null;
        }
        return;
      }
      dispatchAt('pointermove', spec.phiDeg(t));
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
