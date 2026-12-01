import { describe, expect, it } from 'vitest';
import { SPLICE_IDS } from '../combat/roguelike';
import type { Rect } from './battle-view';
import { computeSpliceBadgeRects } from './combat-hud';
import { computeLayout } from './layout';
import { getTopHudRects } from './renderer';
import {
  computeDraftCardRects,
  computeDraftPickerLayout,
  hitTestDraftCard,
} from './splice-picker';

const viewports: [string, number, number][] = [
  ['1280x720', 1280, 720],
  ['390x844', 390, 844],
];

function overlaps(a: Rect, b: Rect): boolean {
  return !(
    a.x + a.w <= b.x ||
    b.x + b.w <= a.x ||
    a.y + a.h <= b.y ||
    b.y + b.h <= a.y
  );
}

describe('splice picker layout', () => {
  for (const [name, w, h] of viewports) {
    const layout = computeLayout(w, h);
    const top = getTopHudRects(layout);
    const badges = computeSpliceBadgeRects(top.hudWave, [
      SPLICE_IDS[0],
      SPLICE_IDS[2],
    ]);

    it(`${name}: 3 disjoint tappable cards inside the canvas`, () => {
      const rects = computeDraftCardRects(layout, 3);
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
          expect(overlaps(rects[i], rects[j])).toBe(false);
        }
      }
    });

    it(`${name}: header and cards stay below the top HUD and mutually disjoint`, () => {
      const picker = computeDraftPickerLayout(layout, 3);
      expect(picker.headerRect.x).toBeGreaterThanOrEqual(0);
      expect(picker.headerRect.y).toBeGreaterThan(68);
      expect(picker.headerRect.x + picker.headerRect.w).toBeLessThanOrEqual(w);
      expect(overlaps(picker.headerRect, top.muteBtn)).toBe(false);
      expect(overlaps(picker.headerRect, top.hudWave)).toBe(false);
      expect(overlaps(picker.headerRect, top.hudHp)).toBe(false);
      for (const b of badges) {
        expect(overlaps(picker.headerRect, b)).toBe(false);
      }
      for (const r of picker.cards) {
        expect(r.y).toBeGreaterThan(80);
        expect(overlaps(r, picker.headerRect)).toBe(false);
        expect(overlaps(r, top.muteBtn)).toBe(false);
        expect(overlaps(r, top.hudWave)).toBe(false);
        expect(overlaps(r, top.hudHp)).toBe(false);
        for (const b of badges) {
          expect(overlaps(r, b)).toBe(false);
        }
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
