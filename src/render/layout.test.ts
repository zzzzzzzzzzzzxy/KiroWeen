import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout';

describe('computeLayout', () => {
  it('computes desktop 1280x720 layout', () => {
    const layout = computeLayout(1280, 720);
    expect(layout.bfH).toBe(418);
    expect(layout.ttH).toBe(302);
    expect(layout.disc.R).toBeCloseTo(0.46 * 302);
    expect(layout.disc.cy).toBe(418 + 151);
  });

  it('computes mobile 390x844 layout', () => {
    const layout = computeLayout(390, 844);
    expect(layout.disc.R).toBeCloseTo(0.46 * Math.min(390, 354));
    expect(layout.xMin).toBeLessThanOrEqual(layout.xMax);
  });

  it('clamps xMin to xMax on very narrow 100x800 viewport', () => {
    const layout = computeLayout(100, 800);
    expect(layout.xMin).toBe(layout.xMax);
  });
});
