import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/audio/sample-gen';
import { OVERLOAD_BASE_DAMAGE } from '../../src/config';
import {
  DEFLECT_DAMAGE,
  EXECUTIONER_AOE_DAMAGE,
  EXECUTIONER_AOE_HALF_WIDTH_PX,
  EXECUTIONER_AOE_WINDUP_MS,
  EXECUTIONER_ATTACK_INTERVAL_MS,
  EXECUTIONER_MAX_HP,
  EXECUTIONER_MELEE_DAMAGE,
  EXECUTIONER_MELEE_WINDUP_MS,
  EXECUTIONER_VULNERABLE_MS,
  EXECUTIONER_VULN_MULT,
  OVERLOAD_STUN_MS,
  PARRY_HEAT_REDUCE,
  PARRY_STUN_MS,
  PARRY_VULN_MULT,
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_MELEE_DAMAGE,
  PENITENT_WINDUP_MS,
  SHATTER_STUN_MS,
  SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_DURATION_MS,
  SHIELD_KNIGHT_HEAL_INTERRUPT_DMG,
  SHIELD_KNIGHT_HEAL_INTERVAL_MS,
  SHIELD_KNIGHT_MAX_HP,
  SHIELD_KNIGHT_MELEE_DAMAGE,
  SHIELD_KNIGHT_SHIELD,
  SHIELD_KNIGHT_WINDUP_MS,
  SPLICE_DODGE_CRIT_MULT,
  SPLICE_HEAL_HP,
  SPLICE_PARRY_SET_HEAT,
  ZOMBIE_MAX_HP,
} from '../../src/combat/combat-config';
import {
  applyPlayerActions,
  chooseSplice,
  createBattle,
  isDrafting,
  tickBattle,
  type BattleArena,
  type BattleState,
} from '../../src/combat/enemy';
import { SPLICE_IDS, type SpliceId } from '../../src/combat/roguelike';
import type { ActionEvent } from '../../src/core/game-state';
import { computeLayout } from '../../src/render/layout';

function makeAction(type: ActionEvent['type'], time: number): ActionEvent {
  const baseDamageMap: Record<ActionEvent['type'], number> = {
    slash: 12,
    saw: 6,
    rip: 30,
    overload: 45,
    seam_arc: 15,
    burnout: 0,
  };
  return {
    type,
    time,
    baseDamage: baseDamageMap[type],
    isCrit: type === 'rip' || type === 'overload',
    isRanged: type === 'overload' || type === 'seam_arc',
    shattersShield: type === 'rip',
  };
}

function clearDraft(b: BattleState): void {
  expect(isDrafting(b)).toBe(true);
  expect(b.draftChoices).toHaveLength(3);
  const neutral = b.draftChoices.find(
    (c) => c === 'double_edge_saw' || c === 'seam_arc_splice',
  );
  expect(neutral).toBeDefined();
  chooseSplice(b, neutral as SpliceId);
}

function cloneBattle(b: BattleState): BattleState {
  return {
    wave: b.wave,
    zombie: { ...b.zombie },
    enemy: {
      ...b.enemy,
      aoeZone: b.enemy.aoeZone ? { ...b.enemy.aoeZone } : null,
    },
    outcome: b.outcome,
    arena: { ...b.arena },
    meleeCooldownMs: b.meleeCooldownMs,
    healCooldownMs: b.healCooldownMs,
    equipped: [...b.equipped],
    draftChoices: [...b.draftChoices],
    dodgeCritReady: b.dodgeCritReady,
  };
}

function pickAndCheck(
  b: BattleState,
  id: SpliceId,
  violations: string[],
  tag: string,
): void {
  const prev = cloneBattle(b);
  const fb = chooseSplice(b, id);
  const expectedHp = Math.min(prev.zombie.maxHp, prev.zombie.hp + SPLICE_HEAL_HP);
  if (fb.length !== 0) violations.push(`${tag}: chooseSplice returned feedback`);
  if (JSON.stringify(b.equipped) !== JSON.stringify([...prev.equipped, id])) {
    violations.push(`${tag}: equipped is ${JSON.stringify(b.equipped)} after choosing ${id}`);
  }
  if (b.draftChoices.length !== 0) violations.push(`${tag}: draftChoices not cleared`);
  if (b.zombie.hp !== expectedHp) {
    violations.push(`${tag}: zombie.hp ${b.zombie.hp}, wanted ${expectedHp}`);
  }
  if (b.wave !== prev.wave + 1) violations.push(`${tag}: wave ${b.wave}`);
  if (b.enemy.phase !== 'approaching' || b.enemy.x !== b.arena.enemySpawnX) {
    violations.push(`${tag}: next enemy ${b.enemy.phase} at ${b.enemy.x}`);
  }
  if (b.enemy.hp !== b.enemy.maxHp) violations.push(`${tag}: next enemy not at full hp`);
  if (new Set(b.equipped).size !== b.equipped.length || b.equipped.length !== b.wave - 1) {
    violations.push(`${tag}: equipped ${JSON.stringify(b.equipped)} at wave ${b.wave}`);
  }
}

function checkDraftState(b: BattleState, violations: string[], tag: string): void {
  if (b.equipped.length > 2 || new Set(b.equipped).size !== b.equipped.length) {
    violations.push(`${tag}: equipped ${JSON.stringify(b.equipped)}`);
  }
  if (b.dodgeCritReady && !b.equipped.includes('recoil_spring_boots')) {
    violations.push(`${tag}: dodgeCritReady without recoil_spring_boots`);
  }
  if (isDrafting(b)) {
    if (b.wave === 3 || b.outcome !== 'ongoing' || b.enemy.hp !== 0) {
      violations.push(`${tag}: drafting at wave ${b.wave}, outcome ${b.outcome}, enemy.hp ${b.enemy.hp}`);
    }
    if (
      b.draftChoices.length !== 3 ||
      new Set(b.draftChoices).size !== 3 ||
      b.draftChoices.some((c) => b.equipped.includes(c))
    ) {
      violations.push(`${tag}: draftChoices ${JSON.stringify(b.draftChoices)} with equipped ${JSON.stringify(b.equipped)}`);
    }
    if (b.dodgeCritReady) violations.push(`${tag}: dodgeCritReady kept while drafting`);
  } else if (b.draftChoices.length !== 0) {
    violations.push(`${tag}: stale draftChoices`);
  }
}

describe('enemy FSM conformance: model-trace replay', () => {
  const arena: BattleArena = {
    attackRangePx: 80,
    enemySpawnX: 400,
    engageDistPx: 68,
    minSeparationPx: 44,
    moveSpeedPxPerS: 100,
  };

  it('replays TLA+ trace: Wave 1 approaching -> windup_melee -> defeat -> frozen', () => {
    const b = createBattle(arena, () => 0);
    const z = { x: 100, isParrying: false };

    tickBattle(b, 2320, z, 2320);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.x).toBeCloseTo(168, 6);

    const survivalHits = Math.ceil(ZOMBIE_MAX_HP / PENITENT_MELEE_DAMAGE) - 1;
    for (let i = 0; i < survivalHits; i++) {
      const fb = tickBattle(
        b,
        PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
        z,
        2320 + (i + 1) * (PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS),
      );
      expect(fb).toEqual([
        { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
      ]);
      expect(b.enemy.phase).toBe('idle_ready');
    }
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - survivalHits * PENITENT_MELEE_DAMAGE);
    expect(b.outcome).toBe('ongoing');

    const defeatFb = tickBattle(
      b,
      PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
      z,
      33000,
    );
    expect(defeatFb).toEqual([
      { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
      { type: 'defeat' },
    ]);
    expect(b.zombie.hp).toBe(0);
    expect(b.outcome).toBe('defeat');

    const snapshot = cloneBattle(b);
    expect(applyPlayerActions(b, [makeAction('overload', 33100)], z, 33100)).toEqual([]);
    expect(tickBattle(b, 1000, z, 34100)).toEqual([]);
    expect(b).toEqual(snapshot);
  });

  it('replays TLA+ trace: Wave 1 parry -> overload non-stack -> Wave 2 -> Wave 3 victory -> frozen', () => {
    const b = createBattle(arena, () => 0);
    const z = { x: 332, isParrying: true };

    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, z, 3500);
    expect(b.enemy.phase).toBe('windup_melee');

    const parryFb = tickBattle(b, PENITENT_WINDUP_MS, z, 4300);
    expect(parryFb).toEqual([{ type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE }]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, 500, z, 4800);
    const olFb = applyPlayerActions(b, [makeAction('overload', 4850)], z, 4850);
    expect(olFb).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 67.5,
        hpDamage: 67.5,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseElapsedMs).toBe(500);
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, 1000, z, 5850);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.vulnMult).toBe(1.0);

    b.enemy.hp = 20;
    const w1ClearFb = applyPlayerActions(b, [makeAction('rip', 5900)], z, 5900);
    expect(w1ClearFb).toEqual([
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 20,
        isCrit: true,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 1 },
    ]);
    clearDraft(b);
    expect(b.wave).toBe(2);
    expect(b.outcome).toBe('ongoing');
    expect(b.enemy.id).toBe('shield_knight');
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP);
    expect(b.enemy.shield).toBe(SHIELD_KNIGHT_SHIELD);

    b.enemy.hp = 10;
    b.enemy.shield = 0;
    const w2ClearFb = applyPlayerActions(b, [makeAction('rip', 6000)], z, 6000);
    expect(w2ClearFb).toEqual([
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 10,
        isCrit: true,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 2 },
    ]);
    clearDraft(b);
    expect(b.wave).toBe(3);
    expect(b.outcome).toBe('ongoing');
    expect(b.enemy.id).toBe('executioner');
    expect(b.enemy.hp).toBe(EXECUTIONER_MAX_HP);
    expect(b.enemy.shield).toBe(0);
    expect(b.enemy.phase).toBe('approaching');

    b.enemy.hp = 10;
    const winFb = applyPlayerActions(
      b,
      [makeAction('rip', 6100), makeAction('overload', 6100)],
      z,
      6100,
    );
    expect(winFb).toEqual([
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 10,
        isCrit: true,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 3 },
      { type: 'victory' },
    ]);
    expect(b.enemy.hp).toBe(0);
    expect(b.outcome).toBe('victory');

    const snapshot = cloneBattle(b);
    expect(applyPlayerActions(b, [makeAction('slash', 6200)], z, 6200)).toEqual([]);
    expect(tickBattle(b, 1000, z, 7200)).toEqual([]);
    expect(b).toEqual(snapshot);
  });

  it('replays TLA+ trace: Wave 2 deflect, shatter, G-17 non-stack, channel_heal interrupt & non-overlap', () => {
    const b = createBattle(arena, () => 0);
    b.enemy.hp = 10;
    applyPlayerActions(b, [makeAction('overload', 100)], { x: 332, isParrying: false }, 100);
    clearDraft(b);
    expect(b.wave).toBe(2);
    expect(b.enemy.id).toBe('shield_knight');

    const z = { x: 332, isParrying: true };
    const deflectFb = applyPlayerActions(b, [makeAction('slash', 200), makeAction('saw', 200)], z, 200);
    expect(deflectFb).toEqual([
      { type: 'deflect', actionType: 'slash', damage: DEFLECT_DAMAGE },
      { type: 'deflect', actionType: 'saw', damage: DEFLECT_DAMAGE },
    ]);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 2);
    expect(b.enemy.shield).toBe(SHIELD_KNIGHT_SHIELD);

    tickBattle(b, SHIELD_KNIGHT_ATTACK_INTERVAL_MS, z, 3700);
    expect(b.enemy.phase).toBe('windup_melee');
    const parryFb = tickBattle(b, SHIELD_KNIGHT_WINDUP_MS, z, 4500);
    expect(parryFb).toEqual([{ type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE }]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    const shatterWhileParried = applyPlayerActions(b, [makeAction('rip', 4600)], z, 4600);
    expect(shatterWhileParried).toEqual([
      { type: 'shatter', damage: 45, hpDamage: 45 },
    ]);
    expect(b.enemy.shield).toBe(0);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);
    expect(b.healCooldownMs).toBe(SHIELD_KNIGHT_HEAL_INTERVAL_MS);

    tickBattle(b, PARRY_STUN_MS, z, 6100);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.vulnMult).toBe(1.0);

    tickBattle(b, SHIELD_KNIGHT_ATTACK_INTERVAL_MS, { x: 332, isParrying: false }, 9600);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.healCooldownMs).toBe(
      Math.max(0, SHIELD_KNIGHT_HEAL_INTERVAL_MS - PARRY_STUN_MS - SHIELD_KNIGHT_ATTACK_INTERVAL_MS),
    );

    tickBattle(b, SHIELD_KNIGHT_WINDUP_MS, { x: 332, isParrying: false }, 10400);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - SHIELD_KNIGHT_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('channel_heal');

    tickBattle(b, 2000, { x: 332, isParrying: false }, 12400);
    expect(b.enemy.phase).toBe('channel_heal');
    const hpBeforeAcc = b.enemy.hp;

    const belowThreshold = applyPlayerActions(
      b,
      [makeAction('rip', 12450), makeAction('saw', 12450)],
      { x: 332, isParrying: false },
      12450,
    );
    expect(belowThreshold).toHaveLength(2);
    expect(b.enemy.phase).toBe('channel_heal');
    expect(b.enemy.healInterruptAccDmg).toBe(36);

    const interruptFb = applyPlayerActions(
      b,
      [makeAction('saw', 12500)],
      { x: 332, isParrying: false },
      12500,
    );
    expect(interruptFb).toEqual([
      {
        type: 'hit',
        actionType: 'saw',
        damage: 6,
        hpDamage: 6,
        isCrit: false,
        isRanged: false,
      },
      { type: 'heal_interrupted', reason: 'damage' },
    ]);
    expect(b.enemy.hp).toBe(hpBeforeAcc - 42);
    expect(b.enemy.healInterruptAccDmg).toBe(0);
    expect(b.enemy.phase).not.toBe('channel_heal');
    expect(b.healCooldownMs).toBe(SHIELD_KNIGHT_HEAL_INTERVAL_MS);

    b.enemy.shield = 50;
    b.enemy.phase = 'idle_ready';
    b.healCooldownMs = null;
    const ripShatter = applyPlayerActions(b, [makeAction('rip', 13000)], { x: 332, isParrying: false }, 13000);
    expect(ripShatter).toEqual([{ type: 'shatter', damage: 30, hpDamage: 30 }]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(SHATTER_STUN_MS);
    expect(b.enemy.vulnMult).toBe(1.0);
  });

  it('replays TLA+ trace: Wave 3 executioner 2-hit combo parry -> AoE unparryable & overload-proof -> vulnerable 1.25x', () => {
    const b = createBattle(arena, () => 0);
    b.enemy.hp = 10;
    applyPlayerActions(b, [makeAction('overload', 100)], { x: 332, isParrying: false }, 100);
    clearDraft(b);
    b.enemy.hp = 10;
    b.enemy.shield = 0;
    applyPlayerActions(b, [makeAction('overload', 200)], { x: 332, isParrying: false }, 200);
    clearDraft(b);
    expect(b.wave).toBe(3);
    expect(b.enemy.id).toBe('executioner');

    const zParry = { x: 332, isParrying: true };
    tickBattle(b, 1, zParry, 201);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.comboPatternIdx).toBe(0);

    const parry1 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS, zParry, 901);
    expect(parry1).toEqual([{ type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE }]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.comboPatternIdx).toBe(1);

    tickBattle(b, PARRY_STUN_MS, { x: 332, isParrying: false }, 2401);
    expect(b.enemy.phase).toBe('windup_melee');

    const hit2 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS, { x: 332, isParrying: false }, 3101);
    expect(hit2).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - EXECUTIONER_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('windup_aoe');
    expect(b.enemy.aoeZone).toEqual({
      centerX: 332,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });

    const olOnAoe = applyPlayerActions(
      b,
      [makeAction('overload', 3200)],
      { x: 100, isParrying: false },
      3200,
    );
    expect(olOnAoe).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 45,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.phase).toBe('windup_aoe');
    expect(b.enemy.aoeZone).toEqual({
      centerX: 332,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });

    const edgeZx = 332 - EXECUTIONER_AOE_HALF_WIDTH_PX;
    const aoeHit = tickBattle(
      b,
      EXECUTIONER_AOE_WINDUP_MS,
      { x: edgeZx, isParrying: true },
      4200,
    );
    expect(aoeHit).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(b.zombie.hp).toBe(
      ZOMBIE_MAX_HP - EXECUTIONER_MELEE_DAMAGE - EXECUTIONER_AOE_DAMAGE,
    );
    expect(b.enemy.aoeZone).toBeNull();
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);

    const olOnVuln = applyPlayerActions(
      b,
      [makeAction('overload', 4300)],
      { x: 100, isParrying: false },
      4300,
    );
    expect(olOnVuln).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45 * EXECUTIONER_VULN_MULT,
        hpDamage: 45 * EXECUTIONER_VULN_MULT,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);

    tickBattle(b, EXECUTIONER_VULNERABLE_MS, { x: 100, isParrying: false }, 6800);
    expect(b.enemy.vulnMult).toBe(1.0);
    expect(b.enemy.phase).toBe('approaching');
  });

  it('replays TLA+ trace: windup_melee dodge out of range & overload cancel on channel_heal', () => {
    const b = createBattle(arena, () => 0);
    b.enemy.x = 200;

    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, { x: 140, isParrying: false }, 3500);
    expect(b.enemy.phase).toBe('windup_melee');

    const dodgeFb = tickBattle(b, PENITENT_WINDUP_MS, { x: 110, isParrying: true }, 4300);
    expect(dodgeFb).toEqual([{ type: 'dodge' }]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b.enemy.phase).toBe('idle_ready');

    tickBattle(b, 1, { x: 110, isParrying: false }, 4301);
    expect(b.enemy.phase).toBe('approaching');

    tickBattle(b, 2000, { x: 140, isParrying: false }, 6301);
    expect(b.enemy.phase).toBe('idle_ready');

    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS - 2000, { x: 140, isParrying: false }, 7101);
    expect(b.enemy.phase).toBe('windup_melee');

    applyPlayerActions(b, [makeAction('overload', 8000)], { x: 20, isParrying: false }, 8000);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);
    expect(b.enemy.vulnMult).toBe(1.0);

    b.enemy.hp = 10;
    applyPlayerActions(b, [makeAction('overload', 8100)], { x: 20, isParrying: false }, 8100);
    clearDraft(b);
    expect(b.wave).toBe(2);
    applyPlayerActions(
      b,
      [makeAction('overload', 8200), makeAction('overload', 8200), makeAction('overload', 8200)],
      { x: 20, isParrying: false },
      8200,
    );
    expect(b.enemy.shield).toBe(0);
    expect(b.healCooldownMs).toBe(SHIELD_KNIGHT_HEAL_INTERVAL_MS);

    tickBattle(b, 1000, { x: 350, isParrying: false }, 9200);
    tickBattle(b, SHIELD_KNIGHT_HEAL_INTERVAL_MS, { x: 350, isParrying: false }, 14200);
    expect(b.enemy.phase).toBe('channel_heal');

    const olInt = applyPlayerActions(b, [makeAction('overload', 14300)], { x: 20, isParrying: false }, 14300);
    expect(olInt).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 45,
        isCrit: true,
        isRanged: true,
      },
      { type: 'heal_interrupted', reason: 'overload' },
    ]);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);
    expect(b.enemy.healInterruptAccDmg).toBe(0);
  });

  it('replays TLA+ trace: drafting freezes the battle, chooseSplice heals and spawns, bad ids change nothing', () => {
    const b = createBattle(arena, () => 0);
    const z = { x: 332, isParrying: false };
    b.zombie.hp = 70;
    b.enemy.hp = 12;
    const fb = applyPlayerActions(b, [makeAction('overload', 100), makeAction('overload', 100)], z, 100);
    expect(fb.map((f) => f.type)).toEqual(['hit', 'wave_cleared']);
    expect(isDrafting(b)).toBe(true);
    expect(b.wave).toBe(1);
    expect(b.outcome).toBe('ongoing');
    expect(b.enemy.hp).toBe(0);
    expect(b.draftChoices).toEqual(['double_edge_saw', 'barbed_soul_hook', 'seam_arc_splice']);
    expect(b.equipped).toEqual([]);

    const frozen = cloneBattle(b);
    expect(applyPlayerActions(b, [makeAction('slash', 200), makeAction('overload', 200)], z, 200)).toEqual([]);
    expect(tickBattle(b, 5000, { x: 100, isParrying: true }, 5200)).toEqual([]);
    expect(b).toEqual(frozen);

    expect(chooseSplice(b, 'superconduct_oil')).toEqual([]);
    expect(b).toEqual(frozen);

    expect(chooseSplice(b, 'seam_arc_splice')).toEqual([]);
    expect(b.equipped).toEqual(['seam_arc_splice']);
    expect(b.draftChoices).toEqual([]);
    expect(b.zombie.hp).toBe(Math.min(ZOMBIE_MAX_HP, 70 + SPLICE_HEAL_HP));
    expect(b.wave).toBe(2);
    expect(b.enemy.id).toBe('shield_knight');
    expect(b.enemy.phase).toBe('approaching');
    expect(b.enemy.x).toBe(arena.enemySpawnX);

    const afterPick = cloneBattle(b);
    expect(chooseSplice(b, 'barbed_soul_hook')).toEqual([]);
    expect(b).toEqual(afterPick);

    b.zombie.hp = 10;
    b.enemy.hp = 5;
    b.enemy.shield = 0;
    applyPlayerActions(b, [makeAction('overload', 300)], z, 300);
    expect(isDrafting(b)).toBe(true);
    expect(b.draftChoices).toHaveLength(3);
    expect(b.draftChoices).not.toContain('seam_arc_splice');
    expect(chooseSplice(b, b.draftChoices[1])).toEqual([]);
    expect(b.equipped).toHaveLength(2);
    expect(b.zombie.hp).toBe(10 + SPLICE_HEAL_HP);
    expect(b.wave).toBe(3);
    expect(b.enemy.id).toBe('executioner');

    b.enemy.hp = 1;
    const win = applyPlayerActions(b, [makeAction('overload', 400)], z, 400);
    expect(win.map((f) => f.type)).toEqual(['hit', 'wave_cleared', 'victory']);
    expect(b.outcome).toBe('victory');
    expect(isDrafting(b)).toBe(false);
    expect(b.draftChoices).toEqual([]);
  });

  it('replays TLA+ trace: dodge feedback, dodgeCritReady rules and the drafting clear', () => {
    const plain = createBattle(arena, () => 0);
    plain.enemy.x = 200;
    tickBattle(plain, PENITENT_ATTACK_INTERVAL_MS, { x: 140, isParrying: false }, 3500);
    expect(plain.enemy.phase).toBe('windup_melee');
    expect(plain.enemy.windupStartedInRange).toBe(true);
    expect(tickBattle(plain, PENITENT_WINDUP_MS, { x: 110, isParrying: false }, 4300)).toEqual([{ type: 'dodge' }]);
    expect(plain.dodgeCritReady).toBe(false);

    const b = createBattle(arena, () => 0);
    b.equipped = ['recoil_spring_boots'];
    b.enemy.x = 200;
    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, { x: 140, isParrying: false }, 3500);
    expect(tickBattle(b, PENITENT_WINDUP_MS, { x: 110, isParrying: true }, 4300)).toEqual([{ type: 'dodge' }]);
    expect(b.dodgeCritReady).toBe(true);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);

    const near = { x: 150, isParrying: false };
    b.enemy.x = 200;
    const sawFb = applyPlayerActions(b, [makeAction('saw', 4400)], near, 4400);
    expect(sawFb).toEqual([
      { type: 'hit', actionType: 'saw', damage: 6, hpDamage: 6, isCrit: false, isRanged: false },
    ]);
    expect(b.dodgeCritReady).toBe(true);
    const far = { x: 20, isParrying: false };
    expect(applyPlayerActions(b, [makeAction('slash', 4450)], far, 4450)).toEqual([
      { type: 'whiff', actionType: 'slash' },
    ]);
    expect(b.dodgeCritReady).toBe(true);
    expect(applyPlayerActions(b, [makeAction('seam_arc', 4460)], near, 4460)).toEqual([]);
    expect(b.dodgeCritReady).toBe(true);
    const slashFb = applyPlayerActions(b, [makeAction('slash', 4500), makeAction('slash', 4500)], near, 4500);
    expect(slashFb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12 * SPLICE_DODGE_CRIT_MULT,
        hpDamage: 12 * SPLICE_DODGE_CRIT_MULT,
        isCrit: false,
        isRanged: false,
      },
      { type: 'hit', actionType: 'slash', damage: 12, hpDamage: 12, isCrit: false, isRanged: false },
    ]);
    expect(b.dodgeCritReady).toBe(false);

    b.dodgeCritReady = true;
    b.enemy.hp = 5;
    b.enemy.phase = 'idle_ready';
    const killFb = applyPlayerActions(b, [makeAction('overload', 4600)], near, 4600);
    expect(killFb.map((f) => f.type)).toEqual(['hit', 'wave_cleared']);
    expect(isDrafting(b)).toBe(true);
    expect(b.dodgeCritReady).toBe(false);

    const aoe = createBattle(arena, () => 0);
    aoe.equipped = ['recoil_spring_boots'];
    aoe.wave = 3;
    aoe.enemy.id = 'executioner';
    aoe.enemy.phase = 'windup_aoe';
    aoe.enemy.phaseDurationMs = EXECUTIONER_AOE_WINDUP_MS;
    aoe.enemy.aoeZone = { centerX: 332, halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX };
    expect(
      tickBattle(aoe, EXECUTIONER_AOE_WINDUP_MS, { x: 100, isParrying: false }, 1000),
    ).toEqual([{ type: 'dodge' }]);
    expect(aoe.dodgeCritReady).toBe(true);
    expect(aoe.enemy.phase).toBe('vulnerable');
  });

  it('replays TLA+ trace: seam_arc never stuns, heal accumulation only; free discharge on a parry stun neither stacks nor refreshes', () => {
    const b = createBattle(arena, () => 0);
    b.equipped = ['seam_arc_splice'];
    b.enemy.hp = 12;
    b.enemy.phase = 'idle_ready';
    const far = { x: 20, isParrying: false };
    expect(applyPlayerActions(b, [makeAction('seam_arc', 100)], far, 100)).toEqual([
      { type: 'hit', actionType: 'seam_arc', damage: 15, hpDamage: 12, isCrit: false, isRanged: true },
      { type: 'wave_cleared', wave: 1 },
    ]);

    const k = createBattle(arena, () => 0);
    k.equipped = ['seam_arc_splice'];
    k.wave = 2;
    k.enemy.id = 'shield_knight';
    k.enemy.shield = SHIELD_KNIGHT_SHIELD;
    k.enemy.hp = SHIELD_KNIGHT_MAX_HP;
    k.enemy.phase = 'windup_melee';
    k.enemy.phaseDurationMs = SHIELD_KNIGHT_WINDUP_MS;
    const phaseBefore = k.enemy.phase;
    applyPlayerActions(k, [makeAction('seam_arc', 200)], far, 200);
    expect(k.enemy.phase).toBe(phaseBefore);
    expect(k.enemy.shield).toBe(SHIELD_KNIGHT_SHIELD - 15);
    expect(k.healCooldownMs).toBeNull();
    applyPlayerActions(
      k,
      Array.from({ length: Math.ceil((SHIELD_KNIGHT_SHIELD - 15) / 15) }, () =>
        makeAction('seam_arc', 300),
      ),
      far,
      300,
    );
    expect(k.enemy.shield).toBe(0);
    expect(k.enemy.phase).toBe('windup_melee');
    expect(k.healCooldownMs).toBe(SHIELD_KNIGHT_HEAL_INTERVAL_MS);

    k.enemy.phase = 'channel_heal';
    k.enemy.phaseElapsedMs = 0;
    k.enemy.phaseDurationMs = SHIELD_KNIGHT_HEAL_DURATION_MS;
    k.enemy.healInterruptAccDmg = 0;
    const hp0 = k.enemy.hp;
    expect(applyPlayerActions(k, [makeAction('seam_arc', 400), makeAction('seam_arc', 400)], far, 400)).toHaveLength(2);
    expect(k.enemy.phase).toBe('channel_heal');
    expect(k.enemy.healInterruptAccDmg).toBe(30);
    const last = applyPlayerActions(k, [makeAction('seam_arc', 500)], far, 500);
    expect(last).toEqual([
      { type: 'hit', actionType: 'seam_arc', damage: 15, hpDamage: 15, isCrit: false, isRanged: true },
      { type: 'heal_interrupted', reason: 'damage' },
    ]);
    expect(k.enemy.hp).toBe(hp0 - 45);
    expect(k.enemy.phase).not.toBe('stunned');
    expect(k.enemy.phase).not.toBe('channel_heal');

    const m = createBattle(arena, () => 0);
    m.equipped = ['charged_iron_maiden'];
    const z = { x: 332, isParrying: true };
    tickBattle(m, PENITENT_ATTACK_INTERVAL_MS, z, 3500);
    expect(m.enemy.phase).toBe('windup_melee');
    const parryFb = tickBattle(m, PENITENT_WINDUP_MS, z, 4300);
    expect(parryFb).toEqual([
      { type: 'perfect_parry', heatDelta: 0, setHeat: SPLICE_PARRY_SET_HEAT },
      {
        type: 'hit',
        actionType: 'overload',
        damage: OVERLOAD_BASE_DAMAGE * PARRY_VULN_MULT,
        hpDamage: OVERLOAD_BASE_DAMAGE * PARRY_VULN_MULT,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(m.enemy.phase).toBe('stunned');
    expect(m.enemy.phaseElapsedMs).toBe(0);
    expect(m.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(m.enemy.vulnMult).toBe(PARRY_VULN_MULT);
    tickBattle(m, 500, z, 4800);
    expect(m.enemy.phaseElapsedMs).toBe(500);
    tickBattle(m, PARRY_STUN_MS - 500, z, 6300);
    expect(m.enemy.phase).toBe('idle_ready');
    expect(m.enemy.vulnMult).toBe(1.0);
  });
});

describe('enemy FSM conformance: randomized sessions', () => {
  const SEEDS = 400;
  const OPS = 200;

  it(`real code satisfies §4 invariants on ${SEEDS} seeded sessions of ${OPS} operations`, () => {
    const violations: string[] = [];

    for (let seed = 1; seed <= SEEDS && violations.length < 5; seed++) {
      const rnd = mulberry32(seed);
      const battleRnd = mulberry32(seed + 100000);
      const b = createBattle(
        {
          attackRangePx: 80,
          enemySpawnX: 400,
          engageDistPx: 68,
          minSeparationPx: 44,
          moveSpeedPxPerS: 100,
        },
        battleRnd,
      );

      let zx = 100;
      const xMin = 40;
      const xMax = 340;
      let isParrying = false;
      let nowMs = 0;

      for (let op = 0; op < OPS && violations.length < 5; op++) {
        if (isDrafting(b)) {
          const pickRoll = rnd();
          if (pickRoll < 0.5) {
            pickAndCheck(
              b,
              b.draftChoices[Math.floor(rnd() * b.draftChoices.length)],
              violations,
              `seed ${seed} op ${op}`,
            );
          } else if (pickRoll < 0.75) {
            const outside = SPLICE_IDS.filter((id) => !b.draftChoices.includes(id));
            const before = JSON.stringify(b);
            const bad = outside[Math.floor(rnd() * outside.length)];
            if (chooseSplice(b, bad).length !== 0 || JSON.stringify(b) !== before) {
              violations.push(`seed ${seed} op ${op}: chooseSplice accepted ${bad} outside the candidates`);
            }
          }
        } else if (rnd() < 0.05) {
          const before = JSON.stringify(b);
          const any = SPLICE_IDS[Math.floor(rnd() * SPLICE_IDS.length)];
          if (chooseSplice(b, any).length !== 0 || JSON.stringify(b) !== before) {
            violations.push(`seed ${seed} op ${op}: chooseSplice changed the battle outside drafting`);
          }
        }
        const roll = rnd();

        if (roll < 0.3) {
          const target = Math.floor(xMin + rnd() * (xMax - xMin));
          zx = Math.max(xMin, Math.min(xMax, target));
          isParrying = rnd() < 0.4;
        } else if (roll < 0.6) {
          const batchLen = rnd() < 0.8 ? 1 : 2;
          const types: ActionEvent['type'][] = [
            'slash',
            'saw',
            'rip',
            'overload',
            'seam_arc',
            'burnout',
          ];
          const events: ActionEvent[] = [];
          for (let j = 0; j < batchLen; j++) {
            const t = types[Math.floor(rnd() * types.length)];
            events.push(makeAction(t, nowMs));
          }
          const prev = cloneBattle(b);
          const fb = applyPlayerActions(b, events, { x: zx, isParrying }, nowMs);

          if (prev.outcome !== 'ongoing') {
            if (fb.length > 0 || JSON.stringify(b) !== JSON.stringify(prev)) {
              violations.push(`seed ${seed} op ${op}: mutated after ${prev.outcome}`);
            }
          } else if (isDrafting(prev)) {
            if (fb.length > 0 || JSON.stringify(b) !== JSON.stringify(prev)) {
              violations.push(`seed ${seed} op ${op}: mutated while drafting`);
            }
          } else {
            const onlySeam = events.every((e) => e.type === 'seam_arc' || e.type === 'burnout');
            if (onlySeam && !isDrafting(b) && b.outcome === 'ongoing') {
              const interrupted = fb.some((f) => f.type === 'heal_interrupted');
              if (b.enemy.phase === 'stunned' && prev.enemy.phase !== 'stunned') {
                violations.push(`seed ${seed} op ${op}: seam_arc stunned the enemy`);
              }
              if (
                b.enemy.phase !== prev.enemy.phase &&
                !(prev.enemy.phase === 'channel_heal' && interrupted)
              ) {
                violations.push(`seed ${seed} op ${op}: seam_arc changed phase ${prev.enemy.phase} -> ${b.enemy.phase}`);
              }
            }
            const noConsumer = events.every(
              (e) =>
                e.type === 'saw' ||
                e.type === 'seam_arc' ||
                e.type === 'overload' ||
                e.type === 'burnout',
            );
            if (prev.dodgeCritReady && noConsumer && !isDrafting(b) && !b.dodgeCritReady) {
              violations.push(`seed ${seed} op ${op}: dodgeCritReady consumed by a non slash/rip action`);
            }
            if (!prev.dodgeCritReady && b.dodgeCritReady) {
              violations.push(`seed ${seed} op ${op}: dodgeCritReady set by player actions`);
            }
            if (
              prev.enemy.phase === 'stunned' &&
              b.outcome === 'ongoing' &&
              b.wave === prev.wave &&
              !isDrafting(b) &&
              (b.enemy.phase !== prev.enemy.phase ||
                b.enemy.phaseElapsedMs !== prev.enemy.phaseElapsedMs ||
                b.enemy.phaseDurationMs !== prev.enemy.phaseDurationMs ||
                b.enemy.vulnMult !== prev.enemy.vulnMult)
            ) {
              violations.push(`seed ${seed} op ${op}: stun stacked or refreshed`);
            }
            if (
              prev.enemy.phase === 'channel_heal' &&
              b.outcome === 'ongoing' &&
              b.wave === prev.wave &&
              !isDrafting(b) &&
              events.length === 1 &&
              events[0].type === 'overload' &&
              b.enemy.phase === 'channel_heal'
            ) {
              violations.push(`seed ${seed} op ${op}: overload failed to interrupt channel_heal`);
            }
            if (
              prev.enemy.phase === 'windup_aoe' &&
              b.outcome === 'ongoing' &&
              b.wave === prev.wave &&
              !isDrafting(b) &&
              (b.enemy.phase !== 'windup_aoe' || b.enemy.aoeZone === null)
            ) {
              violations.push(`seed ${seed} op ${op}: windup_aoe cancelled by player action`);
            }
          }
        } else {
          const dtChoices = [0, 16, 100, 400, 700, 800, 1000, 1500, 2500, 3500, 5000];
          const dtMs = dtChoices[Math.floor(rnd() * dtChoices.length)];
          nowMs += dtMs;
          const prev = cloneBattle(b);
          const fb = tickBattle(b, dtMs, { x: zx, isParrying }, nowMs);

          if (prev.outcome !== 'ongoing') {
            if (fb.length > 0 || JSON.stringify(b) !== JSON.stringify(prev)) {
              violations.push(`seed ${seed} op ${op}: tick mutated after ${prev.outcome}`);
            }
          } else if (isDrafting(prev)) {
            if (fb.length > 0 || JSON.stringify(b) !== JSON.stringify(prev)) {
              violations.push(`seed ${seed} op ${op}: tick mutated while drafting`);
            }
          } else {
            const meleeOutcomes = fb.filter(
              (f) => f.type === 'perfect_parry' || (f.type === 'zombie_hit' && f.source === 'melee'),
            );
            const expectedDistAfterPush = Math.max(
              b.enemy.x,
              Math.min(b.arena.enemySpawnX, zx + b.arena.minSeparationPx),
            );
            const hitDist =
              prev.enemy.phase === 'windup_melee'
                ? Math.max(
                    prev.enemy.x,
                    Math.min(b.arena.enemySpawnX, zx + prev.arena.minSeparationPx),
                  ) - zx
                : expectedDistAfterPush - zx;

            const intervalMs =
              prev.enemy.id === 'executioner'
                ? EXECUTIONER_ATTACK_INTERVAL_MS
                : prev.enemy.id === 'shield_knight'
                  ? SHIELD_KNIGHT_ATTACK_INTERVAL_MS
                  : PENITENT_ATTACK_INTERVAL_MS;
            const windupMs =
              prev.enemy.id === 'executioner'
                ? EXECUTIONER_MELEE_WINDUP_MS
                : prev.enemy.id === 'shield_knight'
                  ? SHIELD_KNIGHT_WINDUP_MS
                  : PENITENT_WINDUP_MS;

            if (prev.enemy.phase === 'windup_melee') {
              const rem = Math.max(0, prev.enemy.phaseDurationMs - prev.enemy.phaseElapsedMs);
              const cycleMs = intervalMs + windupMs;
              const maxExpectedResolutions =
                dtMs >= rem ? 1 + Math.floor((dtMs - rem) / cycleMs) : 0;
              if (meleeOutcomes.length > maxExpectedResolutions) {
                violations.push(
                  `seed ${seed} op ${op}: too many melee resolutions (${meleeOutcomes.length} > ${maxExpectedResolutions})`,
                );
              }
              if (hitDist > b.enemy.attackRangePx && meleeOutcomes.length > 0 && dtMs < rem + cycleMs) {
                violations.push(
                  `seed ${seed} op ${op}: melee resolved out of range (dist=${hitDist})`,
                );
              }
            }
            if (prev.enemy.phase === 'windup_aoe') {
              const remAoe = Math.max(0, prev.enemy.phaseDurationMs - prev.enemy.phaseElapsedMs);
              if (dtMs >= remAoe && prev.enemy.aoeZone !== null) {
                const inside =
                  Math.abs(zx - prev.enemy.aoeZone.centerX) <= prev.enemy.aoeZone.halfWidth;
                const aoeHits = fb.filter((f) => f.type === 'zombie_hit' && f.source === 'aoe');
                if (inside && aoeHits.length === 0) {
                  violations.push(`seed ${seed} op ${op}: AoE inside zone missed damage`);
                }
                if (!inside && aoeHits.length > 0 && dtMs < remAoe + EXECUTIONER_VULNERABLE_MS + 2 * EXECUTIONER_MELEE_WINDUP_MS + EXECUTIONER_AOE_WINDUP_MS) {
                  violations.push(`seed ${seed} op ${op}: AoE outside zone dealt damage`);
                }
              }
            }
            if (prev.enemy.phase === 'channel_heal') {
              const remHeal = Math.max(0, prev.enemy.phaseDurationMs - prev.enemy.phaseElapsedMs);
              if (dtMs < remHeal && b.enemy.phase !== 'channel_heal') {
                violations.push(
                  `seed ${seed} op ${op}: channel_heal preempted before completion (phase=${b.enemy.phase})`,
                );
              }
            }
            for (const m of meleeOutcomes) {
              if (m.type === 'perfect_parry' && !isParrying) {
                violations.push(`seed ${seed} op ${op}: perfect_parry while not parrying`);
              }
              if (m.type === 'zombie_hit' && isParrying && prev.enemy.id !== 'executioner') {
                violations.push(`seed ${seed} op ${op}: zombie_hit while parrying`);
              }
            }
          }
        }

        if (b.zombie.hp < 0 || b.zombie.hp > b.zombie.maxHp) {
          violations.push(`seed ${seed} op ${op}: zombie.hp out of bounds (${b.zombie.hp})`);
        }
        if (b.enemy.hp < 0 || b.enemy.hp > b.enemy.maxHp) {
          violations.push(`seed ${seed} op ${op}: enemy.hp out of bounds (${b.enemy.hp})`);
        }
        if (b.enemy.shield < 0 || b.enemy.shield > b.enemy.maxShield) {
          violations.push(`seed ${seed} op ${op}: enemy.shield out of bounds (${b.enemy.shield})`);
        }
        checkDraftState(b, violations, `seed ${seed} op ${op}`);
        if (roll >= 0.3 && b.outcome === 'ongoing' && !isDrafting(b) && !(b.enemy.x > zx)) {
          violations.push(`seed ${seed} op ${op}: enemy.x (${b.enemy.x}) <= zombie.x (${zx})`);
        }
        if (b.outcome === 'ongoing') {
          if ((b.enemy.phase === 'windup_aoe') !== (b.enemy.aoeZone !== null)) {
            violations.push(
              `seed ${seed} op ${op}: aoeZone sync mismatch (phase=${b.enemy.phase}, aoeZone=${JSON.stringify(b.enemy.aoeZone)})`,
            );
          }
        } else if (b.enemy.aoeZone !== null) {
          violations.push(`seed ${seed} op ${op}: non-null aoeZone after ${b.outcome}`);
        }
        if (b.enemy.phase === 'channel_heal') {
          if (b.enemy.healInterruptAccDmg >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG) {
            violations.push(
              `seed ${seed} op ${op}: healInterruptAccDmg=${b.enemy.healInterruptAccDmg} failed to interrupt`,
            );
          }
          if (b.enemy.phaseDurationMs !== SHIELD_KNIGHT_HEAL_DURATION_MS) {
            violations.push(`seed ${seed} op ${op}: bad channel_heal duration`);
          }
        } else if (b.enemy.healInterruptAccDmg !== 0) {
          violations.push(
            `seed ${seed} op ${op}: stale healInterruptAccDmg=${b.enemy.healInterruptAccDmg} in ${b.enemy.phase}`,
          );
        }
        if (b.enemy.phase === 'stunned') {
          if (b.enemy.vulnMult !== 1.0 && b.enemy.vulnMult !== PARRY_VULN_MULT) {
            violations.push(`seed ${seed} op ${op}: bad vulnMult in stunned (${b.enemy.vulnMult})`);
          }
        } else if (b.enemy.phase === 'vulnerable') {
          if (b.enemy.vulnMult !== EXECUTIONER_VULN_MULT) {
            violations.push(`seed ${seed} op ${op}: bad vulnMult in vulnerable (${b.enemy.vulnMult})`);
          }
        } else if (b.enemy.vulnMult !== 1.0) {
          violations.push(`seed ${seed} op ${op}: bad vulnMult in ${b.enemy.phase} (${b.enemy.vulnMult})`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

describe('enemy FSM conformance: real layout float termination', () => {
  it('tickBattle terminates within bounded iterations under computeLayout(1280, 720) and (390, 844)', () => {
    for (const [W, H] of [
      [1280, 720],
      [390, 844],
    ] as const) {
      const layout = computeLayout(W, H);
      const b = createBattle({
        attackRangePx: layout.attackRangePx,
        enemySpawnX: layout.enemySpawnX,
      });

      let reads = 0;
      const rawEnemy = b.enemy;
      b.enemy = new Proxy(rawEnemy, {
        get(target, prop, receiver) {
          reads += 1;
          if (reads > 5000) {
            throw new Error(
              `tickBattle livelock at ${W}x${H}: >5000 reads in phase=${target.phase}, enemy.x=${target.x}, engageDistPx=${b.arena.engageDistPx}`,
            );
          }
          return Reflect.get(target, prop, receiver);
        },
      });

      const zx = layout.xMin + (17 / 99) * (layout.xMax - layout.xMin);
      rawEnemy.x = zx + b.arena.engageDistPx + 0.5;
      reads = 0;
      tickBattle(b, 16, { x: zx, isParrying: false }, 16);
    }
  });
});
