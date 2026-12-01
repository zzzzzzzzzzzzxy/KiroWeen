import { describe, expect, it } from 'vitest';
import { SPLICE_IDS } from '../combat/roguelike';
import { createRunStats } from '../run-stats';
import type { Rect } from './battle-view';
import {
  computeEndModalLayout,
  computeSpliceBadgeRects,
  END_MODAL_ROW_COUNT,
  endModalRows,
  isRestartPress,
  SPLICE_SHORT_NAME,
  type EndModalView,
} from './combat-hud';
import { computeLayout } from './layout';
import { getTopHudRects } from './renderer';

const viewports: [string, number, number][] = [
  ['1280x720', 1280, 720],
  ['390x844', 390, 844],
  ['667x375', 667, 375],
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
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

describe('splice badge short names', () => {
  it('uses the six grill short names', () => {
    expect(SPLICE_SHORT_NAME).toEqual({
      double_edge_saw: '双刃',
      barbed_soul_hook: '倒钩',
      seam_arc_splice: '电弧',
      recoil_spring_boots: '弹簧靴',
      charged_iron_maiden: '铁处女',
      superconduct_oil: '尸油',
    });
  });
});

describe('splice badge rects', () => {
  for (const [name, w, h] of viewports) {
    const layout = computeLayout(w, h);
    const top = getTopHudRects(layout);

    it(`${name}: no equipped splice gives no rects`, () => {
      expect(computeSpliceBadgeRects(top.hudWave, [])).toEqual([]);
    });

    it(`${name}: every pair of equipped splices sits under Wave and HP, inside bfH`, () => {
      for (const a of SPLICE_IDS) {
        for (const b of SPLICE_IDS) {
          if (a === b) continue;
          const rects = computeSpliceBadgeRects(top.hudWave, [a, b]);
          expect(rects).toHaveLength(2);
          for (const r of rects) {
            expect(r.y).toBeGreaterThanOrEqual(top.hudWave.y + top.hudWave.h);
            expect(r.y + r.h).toBeLessThanOrEqual(layout.bfH);
            expect(r.x).toBeGreaterThanOrEqual(0);
            expect(r.x + r.w).toBeLessThanOrEqual(layout.W);
            expect(overlaps(r, top.hudWave)).toBe(false);
            expect(overlaps(r, top.hudHp)).toBe(false);
            expect(overlaps(r, top.muteBtn)).toBe(false);
          }
          expect(overlaps(rects[0], rects[1])).toBe(false);
        }
      }
    });

    it(`${name}: badges keep equip order left to right`, () => {
      const rects = computeSpliceBadgeRects(top.hudWave, [
        'superconduct_oil',
        'double_edge_saw',
      ]);
      expect(rects[0].x).toBeLessThan(rects[1].x);
    });
  }
});

describe('end modal layout', () => {
  for (const [name, w, h] of viewports) {
    const layout = computeLayout(w, h);
    const g = computeEndModalLayout(layout);
    const top = getTopHudRects(layout);

    it(`${name}: modal fits the canvas and avoids the sound button`, () => {
      expect(g.modal.x).toBeGreaterThanOrEqual(0);
      expect(g.modal.y).toBeGreaterThanOrEqual(0);
      expect(g.modal.x + g.modal.w).toBeLessThanOrEqual(w);
      expect(g.modal.y + g.modal.h).toBeLessThanOrEqual(h);
      expect(overlaps(g.modal, top.muteBtn)).toBe(false);
    });

    if (w !== 667) {
      it(`${name}: modal avoids top HUD Wave, HP and splice badges`, () => {
        const badges = computeSpliceBadgeRects(top.hudWave, [
          SPLICE_IDS[0],
          SPLICE_IDS[1],
        ]);
        expect(overlaps(g.modal, top.hudWave)).toBe(false);
        expect(overlaps(g.modal, top.hudHp)).toBe(false);
        for (const badge of badges) {
          expect(overlaps(g.modal, badge)).toBe(false);
        }
      });
    }

    it(`${name}: restart button is inside the modal and at least 100x36`, () => {
      expect(inside(g.restartBtn, g.modal)).toBe(true);
      expect(g.restartBtn.w).toBeGreaterThanOrEqual(100);
      expect(g.restartBtn.h).toBeGreaterThanOrEqual(36);
    });

    it(`${name}: title, seven rows, credit and button stack top to bottom inside the modal`, () => {
      expect(g.rowYs).toHaveLength(END_MODAL_ROW_COUNT);
      expect(g.titleY).toBeGreaterThan(g.modal.y);
      expect(g.rowYs[0]).toBeGreaterThan(g.titleY);
      for (let i = 1; i < g.rowYs.length; i++) {
        expect(g.rowYs[i]).toBeGreaterThan(g.rowYs[i - 1]);
      }
      const lastRow = g.rowYs[g.rowYs.length - 1];
      expect(g.creditTop).toBeGreaterThan(lastRow);
      expect(g.creditTop + g.creditLines * g.creditLineH).toBeLessThanOrEqual(
        g.restartBtn.y,
      );
      expect(g.restartBtn.y + g.restartBtn.h).toBeLessThanOrEqual(
        g.modal.y + g.modal.h,
      );
      expect(g.contentX).toBeGreaterThanOrEqual(g.modal.x);
      expect(g.contentX + g.contentW).toBeLessThanOrEqual(g.modal.x + g.modal.w);
    });
  }
});

describe('end modal rows', () => {
  const stats = createRunStats();
  stats.elapsedActiveMs = 83_456;
  stats.maxStreak = 9;
  stats.parries = 3;
  stats.rips = 2;
  stats.overloads = 4;
  const view: EndModalView = {
    outcome: 'defeat',
    stats,
    wave: 2,
    zombieHp: 0,
    zombieMaxHp: 100,
    restartUnlocked: false,
  };

  it('lists the five stats, reached wave and remaining HP in order', () => {
    expect(endModalRows(view)).toEqual([
      ['耗时', '1:23.4'],
      ['最高连斩', '9'],
      ['弹反次数', '3'],
      ['拔刀次数', '2'],
      ['紫电爆发次数', '4'],
      ['到达波次', 'Wave 2/3'],
      ['剩余 HP', '0/100'],
    ]);
  });

  it('writes BOSS for wave 3 and rounds HP up', () => {
    const rows = endModalRows({ ...view, wave: 3, zombieHp: 12.2 });
    expect(rows[5]).toEqual(['到达波次', 'BOSS']);
    expect(rows[6]).toEqual(['剩余 HP', '13/100']);
  });
});

describe('restart press', () => {
  for (const [name, w, h] of viewports) {
    const layout = computeLayout(w, h);
    const g = computeEndModalLayout(layout);

    it(`${name}: button centre and lower half restart, upper half outside the button does not`, () => {
      const b = g.restartBtn;
      expect(isRestartPress(layout, b, b.x + b.w / 2, b.y + b.h / 2)).toBe(true);
      expect(isRestartPress(layout, b, layout.disc.cx, layout.disc.cy)).toBe(true);
      expect(isRestartPress(layout, b, 5, layout.bfH)).toBe(true);
      expect(isRestartPress(layout, b, 5, 5)).toBe(false);
      expect(isRestartPress(layout, b, g.modal.x + 2, g.modal.y + 2)).toBe(false);
    });
  }
});
