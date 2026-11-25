import { OVERLOAD_BASE_DAMAGE } from '../config';
import type { ActionEvent } from '../core/game-state';
import {
  DEFLECT_DAMAGE,
  ENEMY_MOVE_SPEED_PX_S,
  ENGAGE_DIST_RATIO,
  EXECUTIONER_AOE_DAMAGE,
  EXECUTIONER_AOE_HALF_WIDTH_PX,
  EXECUTIONER_AOE_WINDUP_MS,
  EXECUTIONER_ATTACK_INTERVAL_MS,
  EXECUTIONER_MAX_HP,
  EXECUTIONER_MELEE_COMBO_COUNT,
  EXECUTIONER_MELEE_DAMAGE,
  EXECUTIONER_MELEE_WINDUP_MS,
  EXECUTIONER_SHIELD,
  EXECUTIONER_VULNERABLE_MS,
  EXECUTIONER_VULN_MULT,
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
  SHATTER_STUN_MS,
  SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_DURATION_MS,
  SHIELD_KNIGHT_HEAL_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_INTERRUPT_DMG,
  SHIELD_KNIGHT_HEAL_PER_S,
  SHIELD_KNIGHT_MAX_HP,
  SHIELD_KNIGHT_MELEE_DAMAGE,
  SHIELD_KNIGHT_SHIELD,
  SHIELD_KNIGHT_WINDUP_MS,
  SPLICE_DODGE_CRIT_MULT,
  SPLICE_HEAL_HP,
  SPLICE_HIGH_HEAT_THRESHOLD,
  SPLICE_PARRY_SET_HEAT,
  ZOMBIE_MAX_HP,
} from './combat-config';
import {
  computeModifiers,
  drawSpliceChoices,
  type SpliceId,
  type SpliceModifiers,
} from './roguelike';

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
  windupStartedInRange: boolean;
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
  heat?: number;
  burnoutActive?: boolean;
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
  meleeCooldownMs: number;
  healCooldownMs: number | null;
  equipped: SpliceId[];
  draftChoices: SpliceId[];
  dodgeCritReady: boolean;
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
      setHeat?: number;
    }
  | {
      type: 'dodge';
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

interface EnemySpec {
  id: EnemyId;
  name: string;
  maxHp: number;
  maxShield: number;
  meleeDamage: number;
  windupMs: number;
  attackIntervalMs: number;
}

const DIST_EPS = 1e-9;

const ENEMY_SPECS: Record<EnemyId, EnemySpec> = {
  penitent: {
    id: 'penitent',
    name: '教廷苦修者',
    maxHp: PENITENT_MAX_HP,
    maxShield: PENITENT_SHIELD,
    meleeDamage: PENITENT_MELEE_DAMAGE,
    windupMs: PENITENT_WINDUP_MS,
    attackIntervalMs: PENITENT_ATTACK_INTERVAL_MS,
  },
  shield_knight: {
    id: 'shield_knight',
    name: '圣银重盾卫',
    maxHp: SHIELD_KNIGHT_MAX_HP,
    maxShield: SHIELD_KNIGHT_SHIELD,
    meleeDamage: SHIELD_KNIGHT_MELEE_DAMAGE,
    windupMs: SHIELD_KNIGHT_WINDUP_MS,
    attackIntervalMs: SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
  },
  executioner: {
    id: 'executioner',
    name: '断头台处刑官',
    maxHp: EXECUTIONER_MAX_HP,
    maxShield: EXECUTIONER_SHIELD,
    meleeDamage: EXECUTIONER_MELEE_DAMAGE,
    windupMs: EXECUTIONER_MELEE_WINDUP_MS,
    attackIntervalMs: EXECUTIONER_ATTACK_INTERVAL_MS,
  },
};

function getEnemySpec(id: EnemyId): EnemySpec {
  return ENEMY_SPECS[id];
}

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

function createEnemy(id: EnemyId, arena: ResolvedBattleArena): EnemyState {
  const spec = ENEMY_SPECS[id];
  return {
    id: spec.id,
    name: spec.name,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    shield: spec.maxShield,
    maxShield: spec.maxShield,
    x: arena.enemySpawnX,
    attackRangePx: arena.attackRangePx,
    phase: 'approaching',
    phaseElapsedMs: 0,
    phaseDurationMs: 0,
    aoeZone: null,
    vulnMult: 1.0,
    healInterruptAccDmg: 0,
    comboPatternIdx: 0,
    windupStartedInRange: false,
  };
}

function enforcePushback(battle: BattleState, zombieX: number): void {
  const minX = zombieX + battle.arena.minSeparationPx;
  if (battle.enemy.x < minX) {
    battle.enemy.x = Math.min(battle.arena.enemySpawnX, minX);
  }
}

function advanceHealCooldown(battle: BattleState, stepMs: number): void {
  if (battle.healCooldownMs !== null && battle.enemy.phase !== 'channel_heal') {
    battle.healCooldownMs = Math.max(0, battle.healCooldownMs - stepMs);
  }
}

function startWindupMelee(battle: BattleState, zombieX: number): void {
  const spec = getEnemySpec(battle.enemy.id);
  battle.enemy.windupStartedInRange =
    battle.enemy.x - zombieX <= battle.enemy.attackRangePx;
  battle.enemy.phase = 'windup_melee';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = spec.windupMs;
  battle.meleeCooldownMs = spec.attackIntervalMs;
}

function startWindupAoe(battle: BattleState, zombieX: number): void {
  battle.enemy.phase = 'windup_aoe';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = EXECUTIONER_AOE_WINDUP_MS;
  battle.enemy.vulnMult = 1.0;
  battle.enemy.aoeZone = {
    centerX: zombieX,
    halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
  };
}

function startVulnerable(battle: BattleState): void {
  battle.enemy.phase = 'vulnerable';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = EXECUTIONER_VULNERABLE_MS;
  battle.enemy.vulnMult = EXECUTIONER_VULN_MULT;
  battle.enemy.comboPatternIdx = 0;
}

function startChannelHeal(battle: BattleState): void {
  battle.enemy.phase = 'channel_heal';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = SHIELD_KNIGHT_HEAL_DURATION_MS;
  battle.enemy.healInterruptAccDmg = 0;
}

function enterStunned(
  battle: BattleState,
  durationMs: number,
  vulnMult: number,
): void {
  const spec = getEnemySpec(battle.enemy.id);
  battle.enemy.phase = 'stunned';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = durationMs;
  battle.enemy.vulnMult = vulnMult;
  battle.meleeCooldownMs = spec.attackIntervalMs;
}

function enterApproaching(battle: BattleState): void {
  battle.enemy.phase = 'approaching';
  battle.enemy.phaseElapsedMs = 0;
  battle.enemy.phaseDurationMs = 0;
}

function enterIdleReady(battle: BattleState, zombieX: number): void {
  const spec = getEnemySpec(battle.enemy.id);
  battle.enemy.vulnMult = 1.0;
  if (
    battle.enemy.id === 'executioner' &&
    battle.enemy.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT
  ) {
    startWindupAoe(battle, zombieX);
    return;
  }
  if (battle.meleeCooldownMs <= 0) {
    startWindupMelee(battle, zombieX);
    return;
  }
  if (battle.healCooldownMs !== null && battle.healCooldownMs <= 0) {
    startChannelHeal(battle);
    return;
  }
  battle.enemy.phase = 'idle_ready';
  battle.enemy.phaseDurationMs = spec.attackIntervalMs;
  battle.enemy.phaseElapsedMs = Math.max(
    0,
    spec.attackIntervalMs - battle.meleeCooldownMs,
  );
}

function enterIdleReadyOrApproach(battle: BattleState, zombieX: number): void {
  if (
    battle.enemy.id === 'executioner' &&
    battle.enemy.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT
  ) {
    startWindupAoe(battle, zombieX);
    return;
  }
  const maxStartDist =
    battle.enemy.id === 'executioner'
      ? battle.enemy.attackRangePx
      : battle.arena.engageDistPx;
  if (battle.enemy.x - zombieX <= maxStartDist + DIST_EPS) {
    enterIdleReady(battle, zombieX);
  } else {
    enterApproaching(battle);
  }
}

const battleRngs = new WeakMap<BattleState, () => number>();

export function isDrafting(battle: BattleState): boolean {
  return battle.draftChoices.length > 0;
}

function handleEnemyDefeated(
  battle: BattleState,
  feedbacks: BattleFeedback[],
): void {
  battle.enemy.aoeZone = null;
  feedbacks.push({ type: 'wave_cleared', wave: battle.wave });
  if (battle.wave === 3) {
    battle.outcome = 'victory';
    feedbacks.push({ type: 'victory' });
    return;
  }
  battle.dodgeCritReady = false;
  battle.draftChoices = drawSpliceChoices(
    battle.equipped,
    battleRngs.get(battle) ?? Math.random,
  );
}

function spawnNextEnemy(battle: BattleState): void {
  if (battle.wave === 1) {
    battle.wave = 2;
    battle.enemy = createEnemy('shield_knight', battle.arena);
    battle.meleeCooldownMs = SHIELD_KNIGHT_ATTACK_INTERVAL_MS;
    battle.healCooldownMs = null;
    return;
  }
  battle.wave = 3;
  battle.enemy = createEnemy('executioner', battle.arena);
  battle.meleeCooldownMs = EXECUTIONER_ATTACK_INTERVAL_MS;
  battle.healCooldownMs = null;
}

function startHealCycleIfBroken(
  battle: BattleState,
  shieldBefore: number,
): void {
  if (
    shieldBefore > 0 &&
    battle.enemy.shield <= 0 &&
    battle.enemy.id === 'shield_knight' &&
    battle.healCooldownMs === null
  ) {
    battle.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS;
  }
}

export function createBattle(
  arena: BattleArena,
  rng: () => number = Math.random,
): BattleState {
  const resolved = resolveArena(arena);
  const battle: BattleState = {
    wave: 1,
    zombie: {
      hp: ZOMBIE_MAX_HP,
      maxHp: ZOMBIE_MAX_HP,
    },
    enemy: createEnemy('penitent', resolved),
    outcome: 'ongoing',
    arena: resolved,
    meleeCooldownMs: PENITENT_ATTACK_INTERVAL_MS,
    healCooldownMs: null,
    equipped: [],
    draftChoices: [],
    dodgeCritReady: false,
  };
  battleRngs.set(battle, rng);
  return battle;
}

export function chooseSplice(
  battle: BattleState,
  spliceId: SpliceId,
): BattleFeedback[] {
  if (battle.outcome !== 'ongoing' || !battle.draftChoices.includes(spliceId)) {
    return [];
  }
  battle.equipped.push(spliceId);
  battle.draftChoices = [];
  healZombie(battle, SPLICE_HEAL_HP);
  spawnNextEnemy(battle);
  return [];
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

function healZombie(battle: BattleState, hp: number): void {
  battle.zombie.hp = Math.min(battle.zombie.maxHp, battle.zombie.hp + hp);
}

function registerDodge(
  battle: BattleState,
  feedbacks: BattleFeedback[],
): void {
  feedbacks.push({ type: 'dodge' });
  if (battle.equipped.includes('recoil_spring_boots')) {
    battle.dodgeCritReady = true;
  }
}

function strikeDamage(
  battle: BattleState,
  mods: SpliceModifiers,
  ev: ActionEvent,
  heat: number,
): number {
  let damage = ev.baseDamage;
  if (ev.type === 'rip') {
    damage *= mods.ripDamageMult;
  }
  if (ev.type !== 'saw' && battle.dodgeCritReady) {
    damage *= SPLICE_DODGE_CRIT_MULT;
    battle.dodgeCritReady = false;
  }
  if (heat >= SPLICE_HIGH_HEAT_THRESHOLD) {
    damage *= mods.highHeatDamageMult;
  }
  return damage * battle.enemy.vulnMult;
}

function resolveOverload(
  battle: BattleState,
  baseDamage: number,
  feedbacks: BattleFeedback[],
): void {
  const enemy = battle.enemy;
  const damage = baseDamage * enemy.vulnMult;
  const shieldBefore = enemy.shield;
  const shieldDamage = Math.min(enemy.shield, damage);
  enemy.shield = Math.max(0, enemy.shield - shieldDamage);
  const remainingDamage = damage - shieldDamage;
  const hpDamage = Math.min(enemy.hp, remainingDamage);
  enemy.hp = Math.max(0, enemy.hp - remainingDamage);
  feedbacks.push({
    type: 'hit',
    actionType: 'overload',
    damage,
    hpDamage,
    isCrit: true,
    isRanged: true,
  });

  if (enemy.hp <= 0) {
    handleEnemyDefeated(battle, feedbacks);
    return;
  }

  startHealCycleIfBroken(battle, shieldBefore);

  if (enemy.phase === 'channel_heal') {
    feedbacks.push({ type: 'heal_interrupted', reason: 'overload' });
    enemy.healInterruptAccDmg = 0;
    battle.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS;
    enterStunned(battle, OVERLOAD_STUN_MS, 1.0);
    return;
  }

  if (
    enemy.phase === 'approaching' ||
    enemy.phase === 'idle_ready' ||
    enemy.phase === 'windup_melee'
  ) {
    enterStunned(battle, OVERLOAD_STUN_MS, 1.0);
  }
}

function resolveSeamArc(
  battle: BattleState,
  baseDamage: number,
  zombieX: number,
  feedbacks: BattleFeedback[],
): void {
  const enemy = battle.enemy;
  const damage = baseDamage * enemy.vulnMult;
  const shieldBefore = enemy.shield;
  const shieldDamage = Math.min(enemy.shield, damage);
  enemy.shield = Math.max(0, enemy.shield - shieldDamage);
  const remainingDamage = damage - shieldDamage;
  const hpDamage = Math.min(enemy.hp, remainingDamage);
  enemy.hp = Math.max(0, enemy.hp - remainingDamage);
  feedbacks.push({
    type: 'hit',
    actionType: 'seam_arc',
    damage,
    hpDamage,
    isCrit: false,
    isRanged: true,
  });

  if (enemy.hp <= 0) {
    handleEnemyDefeated(battle, feedbacks);
    return;
  }

  startHealCycleIfBroken(battle, shieldBefore);

  if (enemy.phase === 'channel_heal') {
    enemy.healInterruptAccDmg += hpDamage;
    if (enemy.healInterruptAccDmg >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG) {
      feedbacks.push({ type: 'heal_interrupted', reason: 'damage' });
      enemy.healInterruptAccDmg = 0;
      battle.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS;
      enterIdleReadyOrApproach(battle, zombieX);
    }
  }
}

export function applyPlayerActions(
  battle: BattleState,
  events: readonly ActionEvent[],
  zombie: ZombieCombatView,
  _nowMs: number,
): BattleFeedback[] {
  if (battle.outcome !== 'ongoing' || isDrafting(battle)) {
    return [];
  }

  enforcePushback(battle, zombie.x);
  if (events.length === 0) {
    return [];
  }

  const feedbacks: BattleFeedback[] = [];
  const mods = computeModifiers(battle.equipped);
  const heat = zombie.heat ?? 0;

  for (let i = 0; i < events.length; i++) {
    if (battle.outcome !== 'ongoing' || isDrafting(battle)) {
      break;
    }
    const enemy = battle.enemy;
    const ev = events[i];
    if (ev.type === 'burnout') {
      continue;
    }

    if (ev.type === 'seam_arc') {
      if (mods.seamArcEnabled) {
        resolveSeamArc(battle, ev.baseDamage, zombie.x, feedbacks);
      }
      continue;
    }

    if (ev.type === 'slash' || ev.type === 'saw' || ev.type === 'rip') {
      const dist = enemy.x - zombie.x;
      if (dist > enemy.attackRangePx) {
        feedbacks.push({ type: 'whiff', actionType: ev.type });
        continue;
      }

      if ((ev.type === 'slash' || ev.type === 'saw') && enemy.shield > 0) {
        enemy.hp = Math.max(0, enemy.hp - DEFLECT_DAMAGE);
        feedbacks.push({
          type: 'deflect',
          actionType: ev.type,
          damage: DEFLECT_DAMAGE,
        });
        if (enemy.hp <= 0) {
          handleEnemyDefeated(battle, feedbacks);
        }
        continue;
      }

      if (ev.type === 'rip' && enemy.shield > 0) {
        const shieldBefore = enemy.shield;
        const damage = strikeDamage(battle, mods, ev, heat);
        const hpDamage = Math.min(enemy.hp, damage);
        enemy.shield = 0;
        enemy.hp = Math.max(0, enemy.hp - damage);
        feedbacks.push({
          type: 'shatter',
          damage,
          hpDamage,
        });
        healZombie(battle, mods.ripHealHp);
        if (enemy.hp <= 0) {
          handleEnemyDefeated(battle, feedbacks);
          continue;
        }
        startHealCycleIfBroken(battle, shieldBefore);
        if (enemy.phase !== 'stunned') {
          enterStunned(battle, SHATTER_STUN_MS, 1.0);
        }
        continue;
      }

      const damage = strikeDamage(battle, mods, ev, heat);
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
      if (ev.type === 'rip') {
        healZombie(battle, mods.ripHealHp);
      }

      if (enemy.hp <= 0) {
        handleEnemyDefeated(battle, feedbacks);
        continue;
      }

      if (enemy.phase === 'channel_heal') {
        enemy.healInterruptAccDmg += hpDamage;
        if (enemy.healInterruptAccDmg >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG) {
          feedbacks.push({ type: 'heal_interrupted', reason: 'damage' });
          enemy.healInterruptAccDmg = 0;
          battle.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS;
          enterIdleReadyOrApproach(battle, zombie.x);
        }
      }
      continue;
    }

    if (ev.type === 'overload') {
      resolveOverload(battle, ev.baseDamage, feedbacks);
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
  if (battle.outcome !== 'ongoing' || isDrafting(battle)) {
    return [];
  }

  enforcePushback(battle, zombie.x);

  const feedbacks: BattleFeedback[] = [];
  let remMs = Math.max(0, dtMs);

  while (remMs > 0 && battle.outcome === 'ongoing' && !isDrafting(battle)) {
    const enemy = battle.enemy;
    const spec = getEnemySpec(enemy.id);
    const dist = enemy.x - zombie.x;

    if (enemy.phase === 'approaching') {
      if (
        enemy.id === 'executioner' &&
        enemy.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT
      ) {
        startWindupAoe(battle, zombie.x);
        continue;
      }
      if (dist <= battle.arena.engageDistPx + DIST_EPS) {
        battle.meleeCooldownMs = spec.attackIntervalMs;
        enterIdleReady(battle, zombie.x);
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
        advanceHealCooldown(battle, timeUsedMs);
        battle.meleeCooldownMs = spec.attackIntervalMs;
        enterIdleReady(battle, zombie.x);
      } else {
        enemy.x -= maxMovePx;
        advanceHealCooldown(battle, remMs);
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'idle_ready') {
      if (
        enemy.id === 'executioner' &&
        enemy.comboPatternIdx >= EXECUTIONER_MELEE_COMBO_COUNT
      ) {
        startWindupAoe(battle, zombie.x);
        continue;
      }
      const maxReadyDist =
        enemy.id === 'executioner'
          ? enemy.attackRangePx
          : battle.arena.engageDistPx;
      if (dist > maxReadyDist + DIST_EPS) {
        enterApproaching(battle);
        continue;
      }
      if (battle.meleeCooldownMs <= 0) {
        startWindupMelee(battle, zombie.x);
        continue;
      }
      if (battle.healCooldownMs !== null && battle.healCooldownMs <= 0) {
        startChannelHeal(battle);
        continue;
      }
      const nextDueMs =
        battle.healCooldownMs !== null
          ? Math.min(battle.meleeCooldownMs, battle.healCooldownMs)
          : battle.meleeCooldownMs;
      const stepMs = Math.min(remMs, nextDueMs);
      remMs -= stepMs;
      battle.meleeCooldownMs = Math.max(0, battle.meleeCooldownMs - stepMs);
      advanceHealCooldown(battle, stepMs);
      enemy.phaseElapsedMs = Math.max(
        0,
        spec.attackIntervalMs - battle.meleeCooldownMs,
      );
      if (battle.meleeCooldownMs <= 0) {
        startWindupMelee(battle, zombie.x);
      } else if (battle.healCooldownMs !== null && battle.healCooldownMs <= 0) {
        startChannelHeal(battle);
      }
      continue;
    }

    if (enemy.phase === 'windup_melee') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        advanceHealCooldown(battle, remaining);
        const hitDist = enemy.x - zombie.x;
        if (hitDist > enemy.attackRangePx) {
          if (enemy.windupStartedInRange) {
            registerDodge(battle, feedbacks);
          }
          if (enemy.id === 'executioner') {
            enemy.comboPatternIdx += 1;
            battle.meleeCooldownMs = spec.attackIntervalMs;
            enterIdleReadyOrApproach(battle, zombie.x);
          } else {
            battle.meleeCooldownMs = spec.attackIntervalMs;
            enemy.phase = 'idle_ready';
            enemy.phaseElapsedMs = 0;
            enemy.phaseDurationMs = spec.attackIntervalMs;
          }
        } else if (zombie.isParrying) {
          const freeDischarge = computeModifiers(battle.equipped)
            .parryAutoDischarge;
          if (freeDischarge && zombie.burnoutActive !== true) {
            feedbacks.push({
              type: 'perfect_parry',
              heatDelta: 0,
              setHeat: SPLICE_PARRY_SET_HEAT,
            });
          } else {
            feedbacks.push({
              type: 'perfect_parry',
              heatDelta: -PARRY_HEAT_REDUCE,
            });
          }
          if (enemy.id === 'executioner') {
            enemy.comboPatternIdx += 1;
          }
          enterStunned(battle, PARRY_STUN_MS, PARRY_VULN_MULT);
          if (freeDischarge) {
            resolveOverload(battle, OVERLOAD_BASE_DAMAGE, feedbacks);
          }
        } else {
          battle.zombie.hp = Math.max(0, battle.zombie.hp - spec.meleeDamage);
          feedbacks.push({
            type: 'zombie_hit',
            damage: spec.meleeDamage,
            source: 'melee',
          });
          if (battle.zombie.hp <= 0) {
            battle.outcome = 'defeat';
            feedbacks.push({ type: 'defeat' });
            break;
          }
          if (enemy.id === 'executioner') {
            enemy.comboPatternIdx += 1;
          }
          battle.meleeCooldownMs = spec.attackIntervalMs;
          if (enemy.id === 'executioner') {
            enterIdleReadyOrApproach(battle, zombie.x);
          } else if (hitDist <= battle.arena.engageDistPx) {
            enterIdleReady(battle, zombie.x);
          } else {
            enemy.phase = 'idle_ready';
            enemy.phaseElapsedMs = 0;
            enemy.phaseDurationMs = spec.attackIntervalMs;
          }
        }
      } else {
        enemy.phaseElapsedMs += remMs;
        advanceHealCooldown(battle, remMs);
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'windup_aoe') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        const zone = enemy.aoeZone;
        enemy.aoeZone = null;
        if (zone !== null && Math.abs(zombie.x - zone.centerX) > zone.halfWidth) {
          registerDodge(battle, feedbacks);
        }
        if (
          zone !== null &&
          Math.abs(zombie.x - zone.centerX) <= zone.halfWidth
        ) {
          battle.zombie.hp = Math.max(
            0,
            battle.zombie.hp - EXECUTIONER_AOE_DAMAGE,
          );
          feedbacks.push({
            type: 'zombie_hit',
            damage: EXECUTIONER_AOE_DAMAGE,
            source: 'aoe',
          });
          if (battle.zombie.hp <= 0) {
            battle.outcome = 'defeat';
            feedbacks.push({ type: 'defeat' });
            break;
          }
        }
        startVulnerable(battle);
      } else {
        enemy.phaseElapsedMs += remMs;
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'vulnerable') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        enemy.vulnMult = 1.0;
        enemy.comboPatternIdx = 0;
        battle.meleeCooldownMs = spec.attackIntervalMs;
        enterIdleReadyOrApproach(battle, zombie.x);
      } else {
        enemy.phaseElapsedMs += remMs;
        remMs = 0;
      }
      continue;
    }

    if (enemy.phase === 'channel_heal') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      const stepMs = Math.min(remMs, remaining);
      remMs -= stepMs;
      enemy.phaseElapsedMs += stepMs;
      enemy.hp = Math.min(
        enemy.maxHp,
        enemy.hp + (SHIELD_KNIGHT_HEAL_PER_S * stepMs) / 1000,
      );
      battle.meleeCooldownMs = Math.max(0, battle.meleeCooldownMs - stepMs);
      if (enemy.phaseElapsedMs >= enemy.phaseDurationMs) {
        enemy.healInterruptAccDmg = 0;
        battle.healCooldownMs = SHIELD_KNIGHT_HEAL_INTERVAL_MS;
        enterIdleReadyOrApproach(battle, zombie.x);
      }
      continue;
    }

    if (enemy.phase === 'stunned') {
      const remaining = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);
      if (remMs >= remaining) {
        remMs -= remaining;
        advanceHealCooldown(battle, remaining);
        enemy.vulnMult = 1.0;
        battle.meleeCooldownMs = spec.attackIntervalMs;
        enterIdleReadyOrApproach(battle, zombie.x);
      } else {
        enemy.phaseElapsedMs += remMs;
        advanceHealCooldown(battle, remMs);
        remMs = 0;
      }
      continue;
    }

    remMs = 0;
  }

  return feedbacks;
}
