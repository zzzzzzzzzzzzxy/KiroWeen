import { describe, expect, it } from 'vitest';
import type { EnemyPhase } from '../combat/enemy';
import { BURNOUT_MS } from '../config';
import { createGameState } from '../core/game-state';
import { POSE_STYLE } from '../tuning';
import {
  computeEnemyPose,
  computeZombiePose,
  createPoseMemory,
  recordPoseActions,
  recordPoseFeedbacks,
  resetPoseMemoryForWave,
  type EnemyPoseSource,
} from './poses';

function makeEnemy(overrides: Partial<EnemyPoseSource> = {}): EnemyPoseSource {
  return {
    phase: 'idle_ready',
    phaseElapsedMs: 0,
    phaseDurationMs: 3500,
    hp: 200,
    ...overrides,
  };
}

describe('poses: enemy pose selection across all EnemyPhases', () => {
  it('covers every EnemyPhase deterministically and keeps progress in [0, 1]', () => {
    const cases: {
      phase: EnemyPhase;
      elapsed: number;
      duration: number;
      expectedId: string;
      expectedProgress: number;
    }[] = [
      {
        phase: 'approaching',
        elapsed: 0,
        duration: 0,
        expectedId: 'idle',
        expectedProgress: 0.25,
      },
      {
        phase: 'idle_ready',
        elapsed: 1750,
        duration: 3500,
        expectedId: 'idle',
        expectedProgress: 0.5,
      },
      {
        phase: 'windup_melee',
        elapsed: 400,
        duration: 800,
        expectedId: 'windup',
        expectedProgress: 0.5,
      },
      {
        phase: 'windup_aoe',
        elapsed: 250,
        duration: 1000,
        expectedId: 'windup',
        expectedProgress: 0.25,
      },
      {
        phase: 'channel_heal',
        elapsed: 1250,
        duration: 2500,
        expectedId: 'windup',
        expectedProgress: 0.5,
      },
      {
        phase: 'stunned',
        elapsed: 750,
        duration: 1500,
        expectedId: 'stunned',
        expectedProgress: 0.5,
      },
      {
        phase: 'vulnerable',
        elapsed: 1000,
        duration: 2500,
        expectedId: 'stunned',
        expectedProgress: 0.4,
      },
    ];

    for (const c of cases) {
      const enemy = Object.freeze(
        makeEnemy({
          phase: c.phase,
          phaseElapsedMs: c.elapsed,
          phaseDurationMs: c.duration,
        }),
      );
      const pose = computeEnemyPose(
        enemy,
        1000,
        undefined,
        null,
        c.phase === 'approaching' ? POSE_STYLE.enemyIdleCycleMs * 0.25 : 0,
      );
      expect(pose.id).toBe(c.expectedId);
      expect(pose.progress).toBeCloseTo(c.expectedProgress);
      expect(pose.progress).toBeGreaterThanOrEqual(0);
      expect(pose.progress).toBeLessThanOrEqual(1);
    }
  });

  it('derives strike, hit, stunned, and dead from recent feedbacks without mutating inputs', () => {
    const idleEnemy = Object.freeze(makeEnemy({ phase: 'idle_ready' }));

    const strikePose = computeEnemyPose(idleEnemy, 1000, undefined, {
      type: 'zombie_hit',
      ageMs: POSE_STYLE.enemyStrikeMs / 2,
    });
    expect(strikePose.id).toBe('strike');
    expect(strikePose.progress).toBeCloseTo(0.5);

    const dodgeStrike = computeEnemyPose(idleEnemy, 1000, undefined, {
      type: 'dodge',
      ageMs: 0,
    });
    expect(dodgeStrike).toEqual({ id: 'strike', progress: 0 });

    const hitPose = computeEnemyPose(idleEnemy, 1000, undefined, {
      type: 'hit',
      ageMs: POSE_STYLE.enemyHitMs / 2,
    });
    expect(hitPose.id).toBe('hit');
    expect(hitPose.progress).toBeCloseTo(0.5);

    const shatterHit = computeEnemyPose(idleEnemy, 1000, undefined, {
      type: 'shatter',
      ageMs: 40,
    });
    expect(shatterHit.id).toBe('hit');

    const parryStun = computeEnemyPose(idleEnemy, 1000, undefined, {
      type: 'perfect_parry',
      ageMs: POSE_STYLE.enemyStunFallbackMs / 2,
    });
    expect(parryStun.id).toBe('stunned');
    expect(parryStun.progress).toBeCloseTo(0.5);

    const deadByHp = computeEnemyPose(
      Object.freeze(makeEnemy({ hp: 0 })),
      2000,
      {
        enemyHitAtMs: null,
        enemyStrikeAtMs: null,
        enemyDefeatedAtMs: 1750,
      },
    );
    expect(deadByHp.id).toBe('dead');
    expect(deadByHp.progress).toBeCloseTo(250 / POSE_STYLE.enemyDeadMs);

    const deadByFeedback = computeEnemyPose(idleEnemy, 2000, undefined, {
      type: 'wave_cleared',
      ageMs: POSE_STYLE.enemyDeadMs * 2,
    });
    expect(deadByFeedback).toEqual({ id: 'dead', progress: 1 });
  });

  it('keeps windup and stunned telegraphs intact when hit feedbacks arrive', () => {
    const windupEnemy = Object.freeze(
      makeEnemy({ phase: 'windup_melee', phaseElapsedMs: 400, phaseDurationMs: 800 }),
    );
    expect(
      computeEnemyPose(windupEnemy, 1000, undefined, { type: 'hit', ageMs: 20 }),
    ).toEqual({ id: 'windup', progress: 0.5 });

    const stunnedEnemy = Object.freeze(
      makeEnemy({ phase: 'stunned', phaseElapsedMs: 600, phaseDurationMs: 1500 }),
    );
    expect(
      computeEnemyPose(stunnedEnemy, 1000, undefined, { type: 'hit', ageMs: 20 }),
    ).toEqual({ id: 'stunned', progress: 0.4 });
  });

  it('falls back to idle once strike and hit windows expire', () => {
    let mem = createPoseMemory(1);
    mem = recordPoseFeedbacks(
      mem,
      [{ type: 'hit', actionType: 'slash', damage: 12, hpDamage: 12, isCrit: false, isRanged: false }],
      1000,
      1,
    );
    const enemy = makeEnemy({ phase: 'idle_ready', phaseElapsedMs: 700, phaseDurationMs: 3500 });
    expect(computeEnemyPose(enemy, 1050, mem).id).toBe('hit');
    expect(computeEnemyPose(enemy, 1000 + POSE_STYLE.enemyHitMs + 1, mem).id).toBe('idle');

    mem = recordPoseFeedbacks(mem, [{ type: 'zombie_hit', damage: 15, source: 'melee' }], 1500, 1);
    expect(computeEnemyPose(enemy, 1550, mem).id).toBe('strike');
    expect(computeEnemyPose(enemy, 1500 + POSE_STYLE.enemyStrikeMs + 1, mem).id).toBe('idle');

    mem = resetPoseMemoryForWave(mem, 2);
    expect(mem.enemyHitAtMs).toBeNull();
    expect(mem.enemyStrikeAtMs).toBeNull();
  });
});

describe('poses: zombie four special poses plus 12-frame walk', () => {
  it('covers walk, hit, burnout, victory, and defeat without mutating GameState', () => {
    const state = createGameState({ xMin: 100, xMax: 500, stridePx: 20 });
    state.T = 6;
    state.frameIndex = 6;
    const frozenState = Object.freeze({
      ...state,
      heatState: Object.freeze({ ...state.heatState }),
    });

    const walkPose = computeZombiePose(frozenState, 'playing', 'ongoing', 1000);
    expect(walkPose).toEqual({ id: 'walk', progress: 0.5 });

    const hitPose = computeZombiePose(frozenState, 'playing', 'ongoing', 1000, undefined, {
      type: 'zombie_hit',
      ageMs: POSE_STYLE.zombieHitMs / 2,
    });
    expect(hitPose.id).toBe('hit');
    expect(hitPose.progress).toBeCloseTo(0.5);

    const burnoutState = Object.freeze({
      ...state,
      burnoutActive: true,
      heatState: Object.freeze({
        heat: 1,
        maxHeat: 1,
        burnoutUntilMs: 1000 + BURNOUT_MS,
      }),
    });
    const burnoutPose = computeZombiePose(
      burnoutState,
      'playing',
      'ongoing',
      1000 + BURNOUT_MS / 2,
    );
    expect(burnoutPose.id).toBe('burnout');
    expect(burnoutPose.progress).toBeCloseTo(0.5);

    const victoryPose = computeZombiePose(frozenState, 'victory', 'victory', 2000, {
      zombieHitAtMs: null,
      burnoutAtMs: null,
      runEndedAtMs: 1760,
    });
    expect(victoryPose.id).toBe('victory');
    expect(victoryPose.progress).toBeCloseTo(240 / POSE_STYLE.zombieEndMs);

    const defeatPose = computeZombiePose(frozenState, 'defeat', 'defeat', 3000, {
      zombieHitAtMs: null,
      burnoutAtMs: null,
      runEndedAtMs: 2500,
    });
    expect(defeatPose.id).toBe('defeat');
    expect(defeatPose.progress).toBe(1);
  });

  it('tracks burnout action timestamps in PoseMemory immutably', () => {
    const m0 = createPoseMemory(1);
    const m1 = recordPoseActions(m0, [{ type: 'burnout' }], 1200);
    expect(m0.burnoutAtMs).toBeNull();
    expect(m1.burnoutAtMs).toBe(1200);
  });
});
