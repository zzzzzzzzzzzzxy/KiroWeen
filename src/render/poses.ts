import type { BattleFeedback, BattleOutcome, EnemyPhase } from '../combat/enemy';
import { BURNOUT_MS } from '../config';
import type { ActionEvent, GameState } from '../core/game-state';
import { POSE_STYLE } from '../tuning';

export type EnemyPoseId =
  | 'idle'
  | 'windup'
  | 'strike'
  | 'hit'
  | 'stunned'
  | 'dead';

export type ZombiePoseId =
  | 'walk'
  | 'hit'
  | 'burnout'
  | 'victory'
  | 'defeat';

export interface EnemyPose {
  id: EnemyPoseId;
  progress: number;
}

export interface ZombiePose {
  id: ZombiePoseId;
  progress: number;
}

export interface EnemyPoseSource {
  readonly phase: EnemyPhase;
  readonly phaseElapsedMs: number;
  readonly phaseDurationMs: number;
  readonly hp: number;
}

export interface RecentPoseFeedback {
  readonly type: BattleFeedback['type'];
  readonly ageMs: number;
}

export interface PoseMemory {
  readonly lastWave: 1 | 2 | 3;
  readonly enemyHitAtMs: number | null;
  readonly enemyStrikeAtMs: number | null;
  readonly enemyDefeatedAtMs: number | null;
  readonly zombieHitAtMs: number | null;
  readonly burnoutAtMs: number | null;
  readonly runEndedAtMs: number | null;
  readonly runOutcome: 'victory' | 'defeat' | null;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function cycleProgress(ms: number, periodMs: number): number {
  if (!Number.isFinite(ms) || periodMs <= 0 || ms <= 0) return 0;
  return (ms % periodMs) / periodMs;
}

function isRecent(atMs: number | null | undefined, nowMs: number, windowMs: number): number | null {
  if (atMs === null || atMs === undefined || !Number.isFinite(atMs)) return null;
  const age = nowMs - atMs;
  if (age < 0 || age >= windowMs) return null;
  return age;
}

export function createPoseMemory(wave: 1 | 2 | 3 = 1): PoseMemory {
  return {
    lastWave: wave,
    enemyHitAtMs: null,
    enemyStrikeAtMs: null,
    enemyDefeatedAtMs: null,
    zombieHitAtMs: null,
    burnoutAtMs: null,
    runEndedAtMs: null,
    runOutcome: null,
  };
}

export function resetPoseMemoryForWave(
  memory: PoseMemory,
  wave: 1 | 2 | 3,
): PoseMemory {
  if (memory.lastWave === wave) return memory;
  return {
    ...memory,
    lastWave: wave,
    enemyHitAtMs: null,
    enemyStrikeAtMs: null,
    enemyDefeatedAtMs: null,
  };
}

export function recordPoseActions(
  memory: PoseMemory,
  actions: readonly Pick<ActionEvent, 'type'>[],
  nowMs: number,
): PoseMemory {
  let burnoutAtMs = memory.burnoutAtMs;
  for (let i = 0; i < actions.length; i++) {
    if (actions[i].type === 'burnout') {
      burnoutAtMs = nowMs;
    }
  }
  if (burnoutAtMs === memory.burnoutAtMs) return memory;
  return { ...memory, burnoutAtMs };
}

export function recordPoseFeedbacks(
  memory: PoseMemory,
  feedbacks: readonly BattleFeedback[],
  nowMs: number,
  wave: 1 | 2 | 3,
): PoseMemory {
  let next = resetPoseMemoryForWave(memory, wave);
  for (let i = 0; i < feedbacks.length; i++) {
    const fb = feedbacks[i];
    switch (fb.type) {
      case 'hit':
      case 'deflect':
      case 'shatter':
      case 'heal_interrupted':
        next = { ...next, enemyHitAtMs: nowMs };
        break;
      case 'zombie_hit':
        next = {
          ...next,
          zombieHitAtMs: nowMs,
          enemyStrikeAtMs: fb.source === 'melee' ? nowMs : next.enemyStrikeAtMs,
        };
        break;
      case 'dodge':
        next = { ...next, enemyStrikeAtMs: nowMs };
        break;
      case 'wave_cleared':
        next = { ...next, enemyDefeatedAtMs: nowMs };
        break;
      case 'victory':
        next = {
          ...next,
          enemyDefeatedAtMs: next.enemyDefeatedAtMs ?? nowMs,
          runEndedAtMs: nowMs,
          runOutcome: 'victory',
        };
        break;
      case 'defeat':
        next = {
          ...next,
          runEndedAtMs: nowMs,
          runOutcome: 'defeat',
        };
        break;
      default:
        break;
    }
  }
  return next;
}

export function computeEnemyPose(
  enemy: EnemyPoseSource,
  nowMs: number,
  memory?: Pick<PoseMemory, 'enemyHitAtMs' | 'enemyStrikeAtMs' | 'enemyDefeatedAtMs'>,
  recentFeedback?: RecentPoseFeedback | null,
  idleClockMs?: number,
): EnemyPose {
  if (
    enemy.hp <= 0 ||
    recentFeedback?.type === 'wave_cleared' ||
    recentFeedback?.type === 'victory'
  ) {
    const elapsed =
      recentFeedback && (recentFeedback.type === 'wave_cleared' || recentFeedback.type === 'victory')
        ? recentFeedback.ageMs
        : memory?.enemyDefeatedAtMs !== null && memory?.enemyDefeatedAtMs !== undefined
          ? Math.max(0, nowMs - memory.enemyDefeatedAtMs)
          : POSE_STYLE.enemyDeadMs;
    return {
      id: 'dead',
      progress: clamp01(elapsed / POSE_STYLE.enemyDeadMs),
    };
  }

  if (
    enemy.phase === 'stunned' ||
    enemy.phase === 'vulnerable' ||
    recentFeedback?.type === 'perfect_parry'
  ) {
    if (enemy.phase === 'stunned' || enemy.phase === 'vulnerable') {
      const progress =
        enemy.phaseDurationMs > 0
          ? clamp01(enemy.phaseElapsedMs / enemy.phaseDurationMs)
          : 0;
      return { id: 'stunned', progress };
    }
    return {
      id: 'stunned',
      progress: clamp01((recentFeedback?.ageMs ?? 0) / POSE_STYLE.enemyStunFallbackMs),
    };
  }

  if (
    enemy.phase === 'windup_melee' ||
    enemy.phase === 'windup_aoe' ||
    enemy.phase === 'channel_heal'
  ) {
    const progress =
      enemy.phaseDurationMs > 0
        ? clamp01(enemy.phaseElapsedMs / enemy.phaseDurationMs)
        : 0;
    return { id: 'windup', progress };
  }

  let strikeAge: number | null = null;
  let hitAge: number | null = null;

  if (recentFeedback) {
    if (
      (recentFeedback.type === 'zombie_hit' || recentFeedback.type === 'dodge') &&
      recentFeedback.ageMs >= 0 &&
      recentFeedback.ageMs < POSE_STYLE.enemyStrikeMs
    ) {
      strikeAge = recentFeedback.ageMs;
    } else if (
      (recentFeedback.type === 'hit' ||
        recentFeedback.type === 'shatter' ||
        recentFeedback.type === 'deflect' ||
        recentFeedback.type === 'heal_interrupted') &&
      recentFeedback.ageMs >= 0 &&
      recentFeedback.ageMs < POSE_STYLE.enemyHitMs
    ) {
      hitAge = recentFeedback.ageMs;
    }
  } else if (memory) {
    strikeAge = isRecent(memory.enemyStrikeAtMs, nowMs, POSE_STYLE.enemyStrikeMs);
    hitAge = isRecent(memory.enemyHitAtMs, nowMs, POSE_STYLE.enemyHitMs);
  }

  if (strikeAge !== null && (hitAge === null || strikeAge <= hitAge)) {
    return {
      id: 'strike',
      progress: clamp01(strikeAge / POSE_STYLE.enemyStrikeMs),
    };
  }

  if (hitAge !== null) {
    return {
      id: 'hit',
      progress: clamp01(hitAge / POSE_STYLE.enemyHitMs),
    };
  }

  if (enemy.phase === 'idle_ready' && enemy.phaseDurationMs > 0) {
    return {
      id: 'idle',
      progress: clamp01(enemy.phaseElapsedMs / enemy.phaseDurationMs),
    };
  }

  const clock =
    enemy.phaseElapsedMs > 0
      ? enemy.phaseElapsedMs
      : idleClockMs !== undefined
        ? idleClockMs
        : 0;
  return {
    id: 'idle',
    progress: cycleProgress(clock, POSE_STYLE.enemyIdleCycleMs),
  };
}

export function computeZombiePose(
  state: Pick<GameState, 'frameIndex' | 'T' | 'burnoutActive' | 'heatState'>,
  runPhase: string,
  battleOutcome: BattleOutcome,
  nowMs: number,
  memory?: Pick<PoseMemory, 'zombieHitAtMs' | 'burnoutAtMs' | 'runEndedAtMs'>,
  recentFeedback?: RecentPoseFeedback | null,
): ZombiePose {
  if (
    runPhase === 'defeat' ||
    battleOutcome === 'defeat' ||
    recentFeedback?.type === 'defeat'
  ) {
    const elapsed =
      recentFeedback?.type === 'defeat'
        ? recentFeedback.ageMs
        : memory?.runEndedAtMs !== null && memory?.runEndedAtMs !== undefined
          ? Math.max(0, nowMs - memory.runEndedAtMs)
          : POSE_STYLE.zombieEndMs;
    return {
      id: 'defeat',
      progress: clamp01(elapsed / POSE_STYLE.zombieEndMs),
    };
  }

  if (
    runPhase === 'victory' ||
    battleOutcome === 'victory' ||
    recentFeedback?.type === 'victory'
  ) {
    const elapsed =
      recentFeedback?.type === 'victory'
        ? recentFeedback.ageMs
        : memory?.runEndedAtMs !== null && memory?.runEndedAtMs !== undefined
          ? Math.max(0, nowMs - memory.runEndedAtMs)
          : POSE_STYLE.zombieEndMs;
    return {
      id: 'victory',
      progress: clamp01(elapsed / POSE_STYLE.zombieEndMs),
    };
  }

  let hitAge: number | null = null;
  if (
    recentFeedback?.type === 'zombie_hit' &&
    recentFeedback.ageMs >= 0 &&
    recentFeedback.ageMs < POSE_STYLE.zombieHitMs
  ) {
    hitAge = recentFeedback.ageMs;
  } else if (memory) {
    hitAge = isRecent(memory.zombieHitAtMs, nowMs, POSE_STYLE.zombieHitMs);
  }

  if (hitAge !== null) {
    return {
      id: 'hit',
      progress: clamp01(hitAge / POSE_STYLE.zombieHitMs),
    };
  }

  if (state.burnoutActive) {
    let progress = 0;
    if (state.heatState.burnoutUntilMs > 0) {
      const rem = Math.max(0, state.heatState.burnoutUntilMs - nowMs);
      progress = clamp01(1 - rem / BURNOUT_MS);
    } else if (memory?.burnoutAtMs !== null && memory?.burnoutAtMs !== undefined) {
      progress = clamp01((nowMs - memory.burnoutAtMs) / BURNOUT_MS);
    }
    return { id: 'burnout', progress };
  }

  const rawFrame = Number.isFinite(state.T) ? state.T : state.frameIndex;
  const modT = ((rawFrame % 12) + 12) % 12;
  return {
    id: 'walk',
    progress: clamp01(modT / 12),
  };
}
