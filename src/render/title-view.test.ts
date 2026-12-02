/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import type { Rect } from './battle-view';
import { computeSpliceBadgeRects } from './combat-hud';
import { computeLayout } from './layout';
import { getTopHudRects } from './renderer';
import { computeTitleLayout } from './title-view';
import titleViewRaw from './title-view.ts?raw';

const VIEWPORTS: [string, number, number][] = [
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

function inside(inner: Rect, outer: Rect): boolean {
  return (
    inner.w > 0 &&
    inner.h > 0 &&
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

describe('title-view: layout bounds and HUD safety', () => {
  for (const [name, w, h] of VIEWPORTS) {
    const layout = computeLayout(w, h);
    const top = getTopHudRects(layout);
    const badges = computeSpliceBadgeRects(top.hudWave, [
      'double_edge_saw',
      'recoil_spring_boots',
    ]);

    it(`${name}: title panel and start button stay inside battlefield and avoid HUD and mute button`, () => {
      const geom = computeTitleLayout(layout);
      const battlefield: Rect = { x: 0, y: 0, w: layout.W, h: layout.bfH };
      expect(inside(geom.panel, battlefield)).toBe(true);
      expect(inside(geom.startBtn, geom.panel)).toBe(true);
      expect(geom.startBtn.w).toBeGreaterThanOrEqual(120);
      expect(geom.startBtn.h).toBeGreaterThanOrEqual(34);

      expect(overlaps(geom.panel, top.muteBtn)).toBe(false);
      expect(overlaps(geom.panel, top.hudWave)).toBe(false);
      expect(overlaps(geom.panel, top.hudHp)).toBe(false);
      for (const b of badges) {
        expect(overlaps(geom.panel, b)).toBe(false);
      }
    });
  }
});

describe('title-view: gothic woodcut styling guardrails', () => {
  it('uses PALETTE and serif hudFontFamily with no hex literals or shadowBlur', () => {
    expect(titleViewRaw).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
    expect(titleViewRaw).not.toContain("'#");
    expect(titleViewRaw).not.toContain('"#');
    expect(titleViewRaw).not.toContain('shadowBlur');
    expect(titleViewRaw).toContain('PALETTE.');
    expect(titleViewRaw).toContain('MODEL_STYLE.hudFontFamily');
    expect(titleViewRaw).not.toContain('sans-serif');
  });
});
