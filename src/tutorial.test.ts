import { describe, expect, it } from 'vitest';
import { computeLayout } from './render/layout';
import { getTopHudRects } from './render/renderer';
import { computeSpliceBadgeRects } from './render/combat-hud';
import { computeWaveBannerRect } from './render/backdrop';
import {
  advanceTutorial,
  computeTutorialHintLayout,
  createTutorialState,
  currentTutorialStep,
  endFirstRun,
  isTutorialVisible,
  skipTutorial,
  TUTORIAL_STEPS,
  tutorialSnapshot,
} from './tutorial';
import { TUTORIAL_STYLE } from './tuning';

describe('tutorial: pure state transitions', () => {
  it('starts at scratch step on first run Wave 1 and advances through parry and rip without mutating inputs', () => {
    const layout = computeLayout(1280, 720);
    const s0 = Object.freeze(createTutorialState());
    expect(currentTutorialStep(s0)).toBe('scratch');
    expect(isTutorialVisible(s0, 'title', 1)).toBe(false);
    expect(isTutorialVisible(s0, 'playing', 1)).toBe(true);
    expect(isTutorialVisible(s0, 'playing', 2)).toBe(false);
    expect(isTutorialVisible(s0, 'drafting', 1)).toBe(false);

    const tinyScratch = advanceTutorial(s0, {
      runPhase: 'playing',
      wave: 1,
      playerScratchDeltaRad: TUTORIAL_STYLE.scratchMinRad * 0.4,
    });
    expect(currentTutorialStep(tinyScratch)).toBe('scratch');
    expect(s0.scratchRad).toBe(0);

    const s1 = advanceTutorial(tinyScratch, {
      runPhase: 'playing',
      wave: 1,
      playerScratchDeltaRad: TUTORIAL_STYLE.scratchMinRad * 0.7,
    });
    expect(currentTutorialStep(s1)).toBe('parry');

    const ignoredRipAtParry = advanceTutorial(s1, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'rip' }],
    });
    expect(currentTutorialStep(ignoredRipAtParry)).toBe('parry');

    const s2 = advanceTutorial(s1, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'perfect_parry' }],
    });
    expect(currentTutorialStep(s2)).toBe('rip');

    const s3 = advanceTutorial(s2, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'rip' }],
    });
    expect(s3.completed).toBe(true);
    expect(s3.skipped).toBe(false);
    expect(currentTutorialStep(s3)).toBeNull();
    expect(isTutorialVisible(s3, 'playing', 1)).toBe(false);

    const snapDone = tutorialSnapshot(s3, layout, 'playing', 1);
    expect(snapDone.visible).toBe(false);
    expect(snapDone.step).toBeNull();
    expect(snapDone.rect).toBeNull();
    expect(snapDone.skipRect).toBeNull();
  });

  it('supports advancing step 1 via action/feedback and step 3 via rip hit or shatter feedback', () => {
    const s0 = createTutorialState();
    const s1 = advanceTutorial(s0, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'slash' }],
    });
    expect(currentTutorialStep(s1)).toBe('parry');

    const s2 = advanceTutorial(s1, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'perfect_parry' }],
    });
    expect(currentTutorialStep(s2)).toBe('rip');

    const s3 = advanceTutorial(s2, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'shatter' }],
    });
    expect(s3.completed).toBe(true);
    expect(s3.skipped).toBe(false);
  });

  it('allows skipping at any step and hides tutorial on subsequent runs', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
      let st = createTutorialState();
      if (i >= 1) {
        st = advanceTutorial(st, { actions: [{ type: 'slash' }] });
      }
      if (i >= 2) {
        st = advanceTutorial(st, { feedbacks: [{ type: 'perfect_parry' }] });
      }
      expect(currentTutorialStep(st)).toBe(TUTORIAL_STEPS[i].id);
      const skipped = skipTutorial(st);
      expect(skipped.completed).toBe(true);
      expect(skipped.skipped).toBe(true);
      expect(currentTutorialStep(skipped)).toBeNull();
      expect(isTutorialVisible(skipped, 'playing', 1)).toBe(false);
    }

    const secondRun = endFirstRun(createTutorialState());
    expect(isTutorialVisible(secondRun, 'playing', 1)).toBe(false);
    expect(currentTutorialStep(secondRun)).toBeNull();
  });

  it('does not advance outside playing or Wave 1', () => {
    const s0 = createTutorialState();
    expect(
      advanceTutorial(s0, { runPhase: 'title', wave: 1, actions: [{ type: 'slash' }] }),
    ).toBe(s0);
    expect(
      advanceTutorial(s0, { runPhase: 'playing', wave: 2, actions: [{ type: 'slash' }] }),
    ).toBe(s0);
  });
});

describe('tutorial: layout bounds and non-overlap in both viewports', () => {
  const viewports: [string, number, number][] = [
    ['1280x720', 1280, 720],
    ['390x844', 390, 844],
  ];

  function overlaps(
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ): boolean {
    return !(
      a.x + a.w <= b.x ||
      b.x + b.w <= a.x ||
      a.y + a.h <= b.y ||
      b.y + b.h <= a.y
    );
  }

  for (const [name, w, h] of viewports) {
    it(`${name}: tutorialHint rect stays in battlefield and avoids HUD, mute, banner, and turntable`, () => {
      const layout = computeLayout(w, h);
      const geom = computeTutorialHintLayout(layout);
      const top = getTopHudRects(layout);
      const banner = computeWaveBannerRect(layout);
      const badges = computeSpliceBadgeRects(top.hudWave, ['double_edge_saw', 'recoil_spring_boots']);

      expect(geom.rect.x).toBeGreaterThanOrEqual(0);
      expect(geom.rect.y).toBeGreaterThanOrEqual(0);
      expect(geom.rect.x + geom.rect.w).toBeLessThanOrEqual(w);
      expect(geom.rect.y + geom.rect.h).toBeLessThanOrEqual(layout.bfH);

      expect(geom.skipRect.x).toBeGreaterThanOrEqual(geom.rect.x);
      expect(geom.skipRect.y).toBeGreaterThanOrEqual(geom.rect.y);
      expect(geom.skipRect.x + geom.skipRect.w).toBeLessThanOrEqual(geom.rect.x + geom.rect.w);
      expect(geom.skipRect.y + geom.skipRect.h).toBeLessThanOrEqual(geom.rect.y + geom.rect.h);
      expect(geom.skipRect.w).toBeGreaterThanOrEqual(70);
      expect(geom.skipRect.h).toBeGreaterThanOrEqual(24);

      expect(overlaps(geom.rect, top.muteBtn)).toBe(false);
      expect(overlaps(geom.rect, top.hudWave)).toBe(false);
      expect(overlaps(geom.rect, top.hudHp)).toBe(false);
      expect(overlaps(geom.rect, banner)).toBe(false);
      for (const b of badges) {
        expect(overlaps(geom.rect, b)).toBe(false);
      }

      const snap = tutorialSnapshot(createTutorialState(), layout, 'playing', 1);
      expect(snap.visible).toBe(true);
      expect(snap.step).toBe('scratch');
      expect(snap.rect).toEqual(geom.rect);
      expect(snap.skipRect).toEqual(geom.skipRect);
    });
  }
});


describe('tutorial: idle motor guard (M5-fix)', () => {
  it('does not advance scratch or rip when fromPlayer is false, while still allowing tickBattle perfect_parry', () => {
    const s0 = createTutorialState();

    const afterMotorWhiff = advanceTutorial(s0, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'slash' }],
      feedbacks: [{ type: 'whiff' }],
      playerScratchDeltaRad: Math.PI,
      fromPlayer: false,
    });
    expect(currentTutorialStep(afterMotorWhiff)).toBe('scratch');
    expect(afterMotorWhiff.scratchRad).toBe(0);

    const afterMotorDeflect = advanceTutorial(afterMotorWhiff, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'deflect' }],
      fromPlayer: false,
    });
    expect(currentTutorialStep(afterMotorDeflect)).toBe('scratch');

    const afterPlayerHit = advanceTutorial(afterMotorDeflect, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'hit' }],
      fromPlayer: true,
    });
    expect(currentTutorialStep(afterPlayerHit)).toBe('parry');

    const afterTickParry = advanceTutorial(afterPlayerHit, {
      runPhase: 'playing',
      wave: 1,
      feedbacks: [{ type: 'perfect_parry' }],
      fromPlayer: false,
    });
    expect(currentTutorialStep(afterTickParry)).toBe('rip');

    const afterNonPlayerRip = advanceTutorial(afterTickParry, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'rip' }],
      feedbacks: [{ type: 'shatter' }],
      fromPlayer: false,
    });
    expect(currentTutorialStep(afterNonPlayerRip)).toBe('rip');

    const afterPlayerRip = advanceTutorial(afterNonPlayerRip, {
      runPhase: 'playing',
      wave: 1,
      actions: [{ type: 'rip' }],
      fromPlayer: true,
    });
    expect(currentTutorialStep(afterPlayerRip)).toBeNull();
    expect(afterPlayerRip.completed).toBe(true);
  });
});
