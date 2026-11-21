import type { ActionEvent } from '../core/game-state';
import {
  ENEMY_MOVE_SPEED_PX_S,
  ENGAGE_DIST_RATIO,
  MIN_SEPARATION_RATIO,
  OVERLOAD_STUN_MS,
  PARRY_HEAT_REDUCE,
  PARRY_STUN_MS,
  PARRY_VULN_MULT,
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_MAX_HP,
  PENITENT_MELEE_DAMAGE,
  PENITENT_SHIELD,
  PENITENT_WINDUP_MS,
  ZOMBIE_MAX_HP,
} from './combat-config';

export type EnemyId = 'penitent' | 'shield_knight' | 'executioner';

export type EnemyPhase =
  | 'approaching'
  | 'idle_ready'
  | 'windup_melee'
  | 'windup_aoe'
  | 'channel_heal'
  | 'stunned'
  | 'vulnerable';

export interface EnemyState {
  id: EnemyId;
  name: string;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  x: number;
  attackRangePx: number;
  phase: EnemyPhase;
  phaseElapsedMs: number;
  phaseDurationMs: number;
  aoeZone: { centerX: number; halfWidth: number } | null;
  vulnMult: number;
  healInterruptAccDmg: number;
  comboPatternIdx: number;
}

export interface BattleArena {
  attackRangePx: number;
  enemySpawnX: number;
  engageDistPx?: number;
  minSeparationPx?: number;
  moveSpeedPxPerS?: number;
}

export interface ResolvedBattleArena {
  attackRangePx: number;
  enemySpawnX: number;
  engageDistPx: number;
  minSeparationPx: number;
  moveSpeedPxPerS: number;
}

export interface ZombieCombatView {
  x: number;
  isParrying: boolean;
}

export interface ZombieBattleState {
  hp: number;
  maxHp: number;
}

export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

export interface BattleState {
  wave: 1 | 2 | 3;
  zombie: ZombieBattleState;
  enemy: EnemyState;
  outcome: BattleOutcome;
  arena: ResolvedBattleArena;
}

export type BattleFeedback =
  | {
      type: 'hit';
      actionType: 'slash' | 'saw' | 'rip' | 'overload' | 'seam_arc';
      damage: number;
      hpDamage: number;
      isCrit: boolean;
      isRanged: boolean;
    }
  | {
      type: 'whiff';
      actionType: 'slash' | 'saw' | 'rip';
    }
  | {
      type: 'deflect';
      actionType: 'slash' | 'saw';
      damage: number;
    }
  | {
      type: 'shatter';
      damage: number;
      hpDamage: number;
    }
  | {
      type: 'perfect_parry';
      heatDelta: number;
    }
  | {
      type: 'zombie_hit';
      damage: number;
      source: 'melee' | 'aoe';
    }
  | {
      type: 'heal_interrupted';
      reason: 'damage' | 'overload';
    }
  | {
      type: 'wave_cleared';
      wave: 1 | 2 | 3;
    }
  | {
      type: 'victory';
    }
  | {
      type: 'defeat';
    };

function resolveArena(arena: BattleArena): ResolvedBattleArena {
  const attackRangePx = Math.max(1, arena.attackRangePx);
  const engageDistPx = Math.min(
    attackRangePx,
    arena.engageDistPx ?? attackRangePx * ENGAGE_DIST_RATIO,
  );
  const minSeparationPx = Math.min(
    engageDistPx,
    arena.minSeparationPx ?? attackRangePx * MIN_SEPARATION_RATIO,
  );
  return {
    attackRangePx,
    enemySpawnX: arena.enemySpawnX,
    engageDistPx,
    minSeparationPx,
    moveSpeedPxPerS: arena.moveSpeedPxPerS ?? ENEMY_MOVE_SPEED_PX_S,
  };
}

function createPenitent(arena: ResolvedBattleArena): EnemyState {
  return {
    id: 'penitent',
    name: '教廷苦修者',
    hp: PENITENT_MAX_HP,
    maxHp: PENITENT_MAX_HP,
    shield: PENITENT_SHIELD,
    maxShield: PENITENT_SHIELD,
    x: arena.enemySpawnX,
    attackRangePx: arena.attackRangePx,
    phase: 'approaching',
    phaseElapsedMs: 0,
    phaseDurationMs: 0,
    aoeZone: null,
    vulnMult: 1.0,
    healInterruptAccDmg: 0,
    comboPatternIdx: 0,
  };
}

function enforcePushback(battle: BattleState, zombieX: number): void {
  const minX = zombieX + battle.arena.minSeparationPx;
  if (battle.enemy.x < minX) {
    battle.enemy.x = Math.min(battle.arena.enemySpawnX, minX);
  }
}

export function createBattle(arena: BattleArena): BattleState {
  const resolved = resolveArena(arena);
  return {
    wave: 1,
    zombie: {
      hp: ZOMBIE_MAX_HP,
      maxHp: ZOMBIE_MAX_HP,
    },
    enemy: createPenitent(resolved),
    outcome: 'ongoing',
    arena: resolved,
  };
}

export function resizeBattle(
  battle: BattleState,
  oldBounds: { xMin: number; enemySpawnX: number },
  newBounds: { xMin: number; enemySpawnX: number; attackRangePx: number },
  zombieX: number,
): void {
  const oldSpan = oldBounds.enemySpawnX - oldBounds.xMin;
  const newSpan = newBounds.enemySpawnX - newBounds.xMin;
  const enemyRatio =
    oldSpan > 0 ? (battle.enemy.x - oldBounds.xMin) / oldSpan : 1;
  const mappedEnemyX = newBounds.xMin + enemyRatio * newSpan;

  const resolved = resolveArena({
    attackRangePx: newBounds.attackRangePx,
    enemySpawnX: newBounds.enemySpawnX,
    moveSpeedPxPerS: battle.arena.moveSpeedPxPerS,
  });
  battle.arena = resolved;
  battle.enemy.attackRangePx = resolved.attackRangePx;

  const minX = zombieX + resolved.minSeparationPx;
  battle.enemy.x = Math.min(
    resolved.enemySpawnX,
    Math.max(minX, mappedEnemyX),
  );

  if (battle.enemy.aoeZone !== null) {
    const aoeRatio =
      oldSpan > 0
        ? (battle.enemy.aoeZone.centerX - oldBounds.xMin) / oldSpan
        : 0.5;
    battle.enemy.aoeZone.centerX = newBounds.xMin + aoeRatio * newSpan;
  }
}

export function applyPlayerActions(
  battle: BattleState,
  events: readonly ActionEvent[],
  zombie: ZombieCombatView,
  _nowMs: number,
): BattleFeedback[] {
  if (battle.outcome !== 'ongoing') {
    return [];
  }

  enforcePushback(battle, zombie.x);
  if (events.length === 0) {
    return [];
  }

  const feedbacks: BattleFeedback[] = [];
  const enemy = battle.enemy;

  for (let i = 0; i < events.length; i++) {
    if (battle.outcome !== 'ongoing') {
      break;
    }
    const ev = events[i];
    if (ev.type === 'burnout' || ev.type === 'seam_arc') {
      continue;
    }

    if (ev.type === 'slash' || ev.type === 'saw' || ev.type === 'rip') {
      const dist = enemy.x - zombie.x;
      if (dist > enemy.attackRangePx) {
        feedbacks.push({ type: 'whiff', actionType: ev.type });
        continue;
      }

      const damage = ev.baseDamage * enemy.vulnMult;
      const hpDamage = Math.min(enemy.hp, damage);
      enemy.hp = Math.max(0, enemy.hp - damage);
      feedbacks.push({
        type: 'hit',
        actionType: ev.type,
        damage,
        hpDamage,
        isCrit: ev.isCrit,
        isRanged: false,
      });

      if (enemy.hp <= 0) {
        feedbacks.push({ type: 'wave_cleared', wave: battle.wave });
        battle.outcome = 'victory';
        feedbacks.push({ type: 'victory' });
        break;
      }
      continue;
    }

    if (ev.type === 'overload') {
      const damage = ev.baseDamage * enemy.vulnMult;
      const hpDamage = Math.min(enemy.hp, damage);
      enemy.hp = Math.max(0, enemy.hp - damage);
      feedbacks.push({
        type: 'hit',
        actionType: 'overload',
        damage,
        hpDamage,
        isCrit: true,
        isRanged: true,
      });

      if (enemy.hp <= 0) {
        feedbacks.push({ type: 'wave_cleared', wave: battle.wave });
        battle.outcome = 'victory';
        feedbacks.push({ type: 'victory' });
        break;
      }

      if (
        enemy.phase === 'approaching' ||
        enemy.phase === 'idle_ready' ||
        enemy.phase === 'windup_melee' ||
        enemy.phase === 'channel_heal'
      ) {
        enemy.phase = 'stunned';
        enemy.phaseElapsedMs = 0;
        enemy.phaseDurationMs = OVERLOAD_STUN_MS;
        enemy.vulnMult = 1.0;
      }
    }
  }

  return feedbacks;
}

export function tickBattle(
  battle: BattleState,
  dtMs: number,
  zombie: ZombieCombatView,
  _nowMs: number,
): BattleFeedback[] {
  if (battle.outcome !== 'ongoing') {
    return [];
  }

  enforcePushback(battle, zombie.x);

  const feedbacks: BattleFeedback[] = [];
  let remMs = Math.max(0, dtMs);
  const enemy = battle.enemy;

  while (remMs > 0 && battle.outcome === 'ongoing') {
    const dist = enemy.x - zombie.x;

    if (enemy.phase === 'approaching') {
      if (dist <= battle.arena.engageDistPx) {
        enemy.phase = 'idle_ready';
        enemy.phaseElapsedMs = 0;
        enemy.phaseDurationMs = PENITENT_ATTACK_INTERVAL_MS;
        enemy.vulnMult = 1.0;
        continue;
      }
      const neededPx = dist - battle.arena.engageDistPx;
      const maxMovePx = (battle.arena.moveSpeedPxPerS * remMs) / 1000;
      if (maxMovePx >= neededPx) {
        const timeUsedMs =
          battle.arena.moveSpeedPxPerS > 0
            ? (neededPx / battle.arena.moveSpeedPxPerS) * 1000
            : remMs;
        enemy.x = zombie.x + battle.arena.engageDistPx;
        remMs = Math.max(0, remMs - timeUsedMs);
        enemy.phase = 'idle_ready';
        enemy.phaseElapsedMs = 0;
        enemy.phaseDurationMs = PENITENT_ATTACK_INTERVAL_MS;
        enemy.vulnMult = 1.0;
      } else {
        enemy.x -= maxMovePx;
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'idle_ready') {
      if (dist > battle.arena.engageDistPx) {
        enemy.phase = 'approaching';
        enemy.phaseElapsedMs = 0;
        enemy.phaseDurationMs = 0;
        continue;
      }
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        enemy.phase = 'windup_melee';
        enemy.phaseElapsedMs = 0;
        enemy.phaseDurationMs = PENITENT_WINDUP_MS;
      } else {
        enemy.phaseElapsedMs += remMs;
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'windup_melee') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        const hitDist = enemy.x - zombie.x;
        if (hitDist > enemy.attackRangePx) {
          enemy.phase = 'idle_ready';
          enemy.phaseElapsedMs = 0;
          enemy.phaseDurationMs = PENITENT_ATTACK_INTERVAL_MS;
        } else if (zombie.isParrying) {
          feedbacks.push({
            type: 'perfect_parry',
            heatDelta: -PARRY_HEAT_REDUCE,
          });
          enemy.phase = 'stunned';
          enemy.phaseElapsedMs = 0;
          enemy.phaseDurationMs = PARRY_STUN_MS;
          enemy.vulnMult = PARRY_VULN_MULT;
        } else {
          battle.zombie.hp = Math.max(0, battle.zombie.hp - PENITENT_MELEE_DAMAGE);
          feedbacks.push({
            type: 'zombie_hit',
            damage: PENITENT_MELEE_DAMAGE,
            source: 'melee',
          });
          if (battle.zombie.hp <= 0) {
            battle.outcome = 'defeat';
            feedbacks.push({ type: 'defeat' });
            break;
          }
          enemy.phase = 'idle_ready';
          enemy.phaseElapsedMs = 0;
          enemy.phaseDurationMs = PENITENT_ATTACK_INTERVAL_MS;
        }
      } else {
        enemy.phaseElapsedMs += remMs;
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'stunned') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        enemy.vulnMult = 1.0;
        if (enemy.x - zombie.x <= battle.arena.engageDistPx) {
          enemy.phase = 'idle_ready';
          enemy.phaseElapsedMs = 0;
          enemy.phaseDurationMs = PENITENT_ATTACK_INTERVAL_MS;
        } else {
          enemy.phase = 'approaching';
          enemy.phaseElapsedMs = 0;
          enemy.phaseDurationMs = 0;
        }
      } else {
        enemy.phaseElapsedMs += remMs;
        remMs = 0;
      }
      continue;
    }

    remMs = 0;
  }

  return feedbacks;
}
