import { describe, expect, it } from 'vitest';
import type { EnemyId, EnemyPhase } from '../combat/enemy';
import { SPLICE_IDS } from '../combat/roguelike';
import { WAVE_BANNER } from '../tuning';
import {
  backdropSnapshot,
  backdropSpecForWave,
  computeBackdropRect,
  computeWaveBannerRect,
  computeWaveBannerState,
  waveBannerAlpha,
} from './backdrop';
import {
  computeEnemyOverheadLayout,
  computeEnemyTopY,
  type Rect,
} from './battle-view';
import { computeSpliceBadgeRects } from './combat-hud';
import { computeLayout } from './layout';
import { contrastRatio, PALETTE } from './palette';
import { getTopHudRects } from './renderer';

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

describe('backdrop: wave selection and bounds', () => {
  it('maps each wave to its gothic woodcut backdrop spec', () => {
    expect(backdropSpecForWave(1)).toEqual({
      id: 'cathedral_cloister',
      wave: 1,
      name: '教堂外廊',
    });
    expect(backdropSpecForWave(2)).toEqual({
      id: 'silver_gate',
      wave: 2,
      name: '圣银城门',
    });
    expect(backdropSpecForWave(3)).toEqual({
      id: 'gallows_square',
      wave: 3,
      name: '断头台刑场',
    });
  });

  for (const [name, w, h] of VIEWPORTS) {
    const layout = computeLayout(w, h);
    const battlefieldRect: Rect = { x: 0, y: 0, w: layout.W, h: layout.bfH };
    const turntableRect: Rect = {
      x: 0,
      y: layout.bfH,
      w: layout.W,
      h: layout.ttH,
    };

    it(`${name}: backdrop rect stays inside battlefield and disjoint from turntable`, () => {
      for (const wave of [1, 2, 3] as const) {
        const snap = backdropSnapshot(wave, layout);
        expect(snap.rect).toEqual(computeBackdropRect(layout));
        expect(inside(snap.rect, battlefieldRect)).toBe(true);
        expect(overlaps(snap.rect, turntableRect)).toBe(false);
      }
    });
  }

  it('keeps distant backdrop contrast lower than foreground character colors', () => {
    const sky = [PALETTE.battlefield.skyTop, PALETTE.battlefield.skyBottom];
    const distantColors = [
      PALETTE.backdrop.distantFillLight,
      PALETTE.backdrop.distantFillMid,
      PALETTE.backdrop.distantFillDark,
      PALETTE.backdrop.distantSilhouette,
      PALETTE.backdrop.distantStroke,
      PALETTE.backdrop.gallowsWood,
    ];
    const fgMinContrast = Math.min(
      ...(['penitent', 'shield_knight', 'executioner'] as const).flatMap((id) =>
        sky.map((bg) => contrastRatio(PALETTE.enemies[id].primary, bg)),
      ),
      ...sky.map((bg) => contrastRatio(PALETTE.zombie.coat, bg)),
    );
    for (const color of distantColors) {
      for (const bg of sky) {
        expect(contrastRatio(color, bg)).toBeLessThan(fgMinContrast);
      }
    }
  });
});

describe('waveBanner: timing, labels, and layout', () => {
  it('shows during [startedAtMs, startedAtMs + durationMs) and hides outside', () => {
    const layout = computeLayout(1280, 720);
    const view = {
      wave: 3 as const,
      enemyName: '断头台处刑官',
      startedAtMs: 1000,
      durationMs: WAVE_BANNER.durationMs,
    };

    const before = computeWaveBannerState(layout, view, 999);
    expect(before.visible).toBe(false);
    expect(before.rect).toBeNull();

    const active = computeWaveBannerState(layout, view, 1200);
    expect(active.visible).toBe(true);
    expect(active.waveText).toBe('BOSS');
    expect(active.enemyName).toBe('断头台处刑官');
    expect(active.rect).toEqual(computeWaveBannerRect(layout));

    const expired = computeWaveBannerState(
      layout,
      view,
      1000 + WAVE_BANNER.durationMs,
    );
    expect(expired.visible).toBe(false);
    expect(expired.rect).toBeNull();

    const inactive = computeWaveBannerState(layout, undefined, 1200, 2, '圣银重盾卫');
    expect(inactive.visible).toBe(false);
    expect(inactive.waveText).toBe('Wave 2/3');
    expect(inactive.rect).toBeNull();
  });

  it('computes smooth fade-in and fade-out alpha within duration', () => {
    expect(waveBannerAlpha(-1, WAVE_BANNER.durationMs)).toBe(0);
    expect(waveBannerAlpha(0, WAVE_BANNER.durationMs)).toBe(0);
    expect(
      waveBannerAlpha(WAVE_BANNER.fadeInMs, WAVE_BANNER.durationMs),
    ).toBeCloseTo(1);
    expect(
      waveBannerAlpha(WAVE_BANNER.durationMs / 2, WAVE_BANNER.durationMs),
    ).toBe(1);
    expect(
      waveBannerAlpha(WAVE_BANNER.durationMs - 10, WAVE_BANNER.durationMs),
    ).toBeGreaterThan(0);
    expect(
      waveBannerAlpha(WAVE_BANNER.durationMs, WAVE_BANNER.durationMs),
    ).toBe(0);
  });

  for (const [name, w, h] of VIEWPORTS) {
    const layout = computeLayout(w, h);
    const battlefieldRect: Rect = { x: 0, y: 0, w: layout.W, h: layout.bfH };
    const top = getTopHudRects(layout);
    const badges = computeSpliceBadgeRects(top.hudWave, [
      SPLICE_IDS[0],
      SPLICE_IDS[3],
    ]);

    it(`${name}: waveBanner sits inside battlefield and avoids HUD, mute button, and badges`, () => {
      const banner = computeWaveBannerRect(layout);
      expect(inside(banner, battlefieldRect)).toBe(true);
      expect(overlaps(banner, top.muteBtn)).toBe(false);
      expect(overlaps(banner, top.hudWave)).toBe(false);
      expect(overlaps(banner, top.hudHp)).toBe(false);
      for (const badge of badges) {
        expect(overlaps(banner, badge)).toBe(false);
      }
    });
  }
});

describe('nameplate and enemy overhead HUD layout', () => {
  const enemies: readonly {
    id: EnemyId;
    name: string;
    wave: 1 | 2 | 3;
    maxShield: number;
  }[] = [
    { id: 'penitent', name: '教廷苦修者', wave: 1, maxShield: 0 },
    { id: 'shield_knight', name: '圣银重盾卫', wave: 2, maxShield: 100 },
    { id: 'executioner', name: '断头台处刑官', wave: 3, maxShield: 0 },
  ];
  const phases: readonly EnemyPhase[] = [
    'approaching',
    'idle_ready',
    'windup_melee',
    'windup_aoe',
    'channel_heal',
    'stunned',
    'vulnerable',
  ];

  for (const [name, w, h] of VIEWPORTS) {
    const layout = computeLayout(w, h);
    const battlefieldRect: Rect = { x: 0, y: 0, w: layout.W, h: layout.bfH };
    const top = getTopHudRects(layout);
    const badges = computeSpliceBadgeRects(top.hudWave, [
      SPLICE_IDS[0],
      SPLICE_IDS[3],
    ]);
    const banner = computeWaveBannerRect(layout);

    it(`${name}: nameplate and bars stay in battlefield, disjoint from each other and top HUD`, () => {
      const positions = [
        layout.enemySpawnX,
        layout.xMin + layout.attackRangePx * 0.55,
      ];
      for (const enemySpec of enemies) {
        for (const phase of phases) {
          for (const cx of positions) {
            const enemy = {
              id: enemySpec.id,
              name: enemySpec.name,
              phase,
              phaseDurationMs:
                phase === 'windup_melee' || phase === 'windup_aoe' ? 800 : 0,
              shield: enemySpec.maxShield,
              maxShield: enemySpec.maxShield,
            };
            const topY = computeEnemyTopY(layout, enemy);
            const rects = computeEnemyOverheadLayout(layout, enemy, cx, topY);
            const list: Rect[] = [
              rects.nameplate,
              rects.phaseBadge,
              rects.hpBar,
            ];
            if (rects.shieldBar) list.push(rects.shieldBar);
            if (rects.windupBar) list.push(rects.windupBar);

            for (const r of list) {
              expect(inside(r, battlefieldRect)).toBe(true);
              expect(overlaps(r, top.muteBtn)).toBe(false);
              expect(overlaps(r, top.hudWave)).toBe(false);
              expect(overlaps(r, top.hudHp)).toBe(false);
              for (const b of badges) {
                expect(overlaps(r, b)).toBe(false);
              }
            }
            for (let i = 0; i < list.length; i++) {
              for (let j = i + 1; j < list.length; j++) {
                expect(overlaps(list[i], list[j])).toBe(false);
              }
            }
            if (cx === layout.enemySpawnX) {
              for (const r of list) {
                expect(overlaps(r, banner)).toBe(false);
              }
            }
          }
        }
      }
    });
  }
});
