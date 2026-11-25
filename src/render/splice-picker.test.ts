import { describe, expect, it } from 'vitest';
import { computeLayout } from './layout';
import { computeDraftCardRects, hitTestDraftCard } from './splice-picker';

const viewports: [string, number, number][] = [
  ['1280x720', 1280, 720],
  ['390x844', 390, 844],
];

describe('splice picker layout', () => {
  for (const [name, w, h] of viewports) {
    it(`${name}: 3 disjoint tappable cards inside the canvas`, () => {
      const rects = computeDraftCardRects(computeLayout(w, h), 3);
      expect(rects).toHaveLength(3);
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(0);
        expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(w);
        expect(r.y + r.h).toBeLessThanOrEqual(h);
        expect(r.w).toBeGreaterThanOrEqual(90);
        expect(r.h).toBeGreaterThanOrEqual(120);
      }
      for (let i = 0; i < 3; i++) {
        for (let j = i + 1; j < 3; j++) {
          const a = rects[i];
          const b = rects[j];
          const disjoint =
            a.x + a.w <= b.x ||
            b.x + b.w <= a.x ||
            a.y + a.h <= b.y ||
            b.y + b.h <= a.y;
          expect(disjoint).toBe(true);
        }
      }
    });

    it(`${name}: cards stay below the top HUD row`, () => {
      const rects = computeDraftCardRects(computeLayout(w, h), 3);
      for (const r of rects) {
        expect(r.y).toBeGreaterThan(80);
      }
    });
  }

  it('hitTestDraftCard returns the card index or -1', () => {
    const rects = computeDraftCardRects(computeLayout(1280, 720), 3);
    for (let i = 0; i < 3; i++) {
      const r = rects[i];
      expect(hitTestDraftCard(rects, r.x + r.w / 2, r.y + r.h / 2)).toBe(i);
    }
    expect(hitTestDraftCard(rects, 1, 1)).toBe(-1);
    expect(hitTestDraftCard(rects, 640, 5)).toBe(-1);
  });

  it('returns no rects for zero cards', () => {
    expect(computeDraftCardRects(computeLayout(1280, 720), 0)).toEqual([]);
  });
});
