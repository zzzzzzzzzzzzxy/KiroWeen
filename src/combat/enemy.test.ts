import { describe, expect, it } from 'vitest';
import type { ActionEvent } from '../core/game-state';
import {
  DEFLECT_DAMAGE,
  EXECUTIONER_AOE_DAMAGE,
  EXECUTIONER_AOE_HALF_WIDTH_PX,
  EXECUTIONER_AOE_WINDUP_MS,
  EXECUTIONER_ATTACK_INTERVAL_MS,
  EXECUTIONER_MAX_HP,
  EXECUTIONER_MELEE_DAMAGE,
  EXECUTIONER_MELEE_WINDUP_MS,
  EXECUTIONER_SHIELD,
  EXECUTIONER_VULNERABLE_MS,
  EXECUTIONER_VULN_MULT,
  OVERLOAD_STUN_MS,
  PARRY_HEAT_REDUCE,
  PARRY_STUN_MS,
  PARRY_VULN_MULT,
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_MAX_HP,
  PENITENT_MELEE_DAMAGE,
  PENITENT_WINDUP_MS,
  SHATTER_STUN_MS,
  SHIELD_KNIGHT_ATTACK_INTERVAL_MS,
  SHIELD_KNIGHT_HEAL_DURATION_MS,
  SHIELD_KNIGHT_HEAL_INTERVAL_MS,
  SHIELD_KNIGHT_MAX_HP,
  SHIELD_KNIGHT_MELEE_DAMAGE,
  SHIELD_KNIGHT_SHIELD,
  SHIELD_KNIGHT_WINDUP_MS,
  ZOMBIE_MAX_HP,
} from './combat-config';
import {
  applyPlayerActions,
  chooseSplice,
  createBattle,
  isDrafting,
  resizeBattle,
  tickBattle,
  type BattleArena,
  type BattleState,
} from './enemy';
import { SPLICE_IDS, type SpliceId } from './roguelike';

const ARENA: BattleArena = {
  attackRangePx: 80,
  enemySpawnX: 400,
  engageDistPx: 68,
  minSeparationPx: 44,
  moveSpeedPxPerS: 100,
};

function pickFirstChoice(b: BattleState): SpliceId {
  const id = b.draftChoices[0];
  chooseSplice(b, id);
  return id;
}

function makeAction(
  type: ActionEvent['type'],
  time = 100,
): ActionEvent {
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

describe('combat base & Wave 1 penitent', () => {
  it('1. createBattle initializes Wave 1 penitent and zombie HP 100', () => {
    const b = createBattle(ARENA);
    expect(b.wave).toBe(1);
    expect(b.outcome).toBe('ongoing');
    expect(b.zombie).toEqual({ hp: ZOMBIE_MAX_HP, maxHp: ZOMBIE_MAX_HP });
    expect(b.enemy).toMatchObject({
      id: 'penitent',
      name: '教廷苦修者',
      hp: PENITENT_MAX_HP,
      maxHp: PENITENT_MAX_HP,
      shield: 0,
      maxShield: 0,
      x: 400,
      attackRangePx: 80,
      phase: 'approaching',
      vulnMult: 1.0,
      aoeZone: null,
    });
  });

  it('2. melee actions whiff outside attackRangePx and hit at <= attackRangePx', () => {
    const b = createBattle(ARENA);
    const outZombie = { x: 319, isParrying: false };
    const whiffs = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('saw'), makeAction('rip')],
      outZombie,
      100,
    );
    expect(whiffs).toEqual([
      { type: 'whiff', actionType: 'slash' },
      { type: 'whiff', actionType: 'saw' },
      { type: 'whiff', actionType: 'rip' },
    ]);
    expect(b.enemy.hp).toBe(PENITENT_MAX_HP);

    const exactZombie = { x: 320, isParrying: false };
    const hits = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('saw'), makeAction('rip')],
      exactZombie,
      200,
    );
    expect(hits).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 12,
        isCrit: false,
        isRanged: false,
      },
      {
        type: 'hit',
        actionType: 'saw',
        damage: 6,
        hpDamage: 6,
        isCrit: false,
        isRanged: false,
      },
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 30,
        isCrit: true,
        isRanged: false,
      },
    ]);
    expect(b.enemy.hp).toBe(PENITENT_MAX_HP - 48);
  });

  it('3. overload hits at any range, paralyzes 1000ms (cancelling windup), and does not stack on stunned', () => {
    const b = createBattle(ARENA);
    const farZombie = { x: 50, isParrying: false };
    const fb = applyPlayerActions(b, [makeAction('overload')], farZombie, 100);
    expect(fb).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 45,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.hp).toBe(155);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);
    expect(b.enemy.vulnMult).toBe(1.0);

    const b2 = createBattle(ARENA);
    b2.enemy.x = 200;
    const z2 = { x: 140, isParrying: false };
    tickBattle(b2, PENITENT_ATTACK_INTERVAL_MS + 100, z2, 3600);
    expect(b2.enemy.phase).toBe('windup_melee');

    applyPlayerActions(b2, [makeAction('overload')], { x: 10, isParrying: false }, 3650);
    expect(b2.enemy.phase).toBe('stunned');
    expect(b2.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);

    const afterCancel = tickBattle(b2, 900, z2, 4550);
    expect(afterCancel).toEqual([]);
    expect(b2.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b2.enemy.phase).toBe('stunned');

    tickBattle(b2, 100, z2, 4650);
    expect(b2.enemy.phase).toBe('idle_ready');
  });

  it('4. penitent approaches to engageDistPx, winds up 800ms every 3.5s, and deals 15 unparried damage', () => {
    const b = createBattle(ARENA);
    const z = { x: 100, isParrying: false };

    tickBattle(b, 1000, z, 1000);
    expect(b.enemy.phase).toBe('approaching');
    expect(b.enemy.x).toBeCloseTo(300, 6);

    tickBattle(b, 1320, z, 2320);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.x).toBeCloseTo(168, 6);

    const beforeHit = tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, z, 5820);
    expect(beforeHit).toEqual([]);
    expect(b.enemy.phase).toBe('windup_melee');

    const atHit = tickBattle(b, PENITENT_WINDUP_MS, z, 6620);
    expect(atHit).toEqual([
      { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - PENITENT_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('idle_ready');
  });

  it('5. perfect parry negates damage, stuns 1500ms at 1.5x vulnMult, and overload during parry stun does not overwrite it', () => {
    const b = createBattle(ARENA);
    b.enemy.x = 160;
    const z = { x: 100, isParrying: true };

    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, z, 3500);
    expect(b.enemy.phase).toBe('windup_melee');

    const parryFb = tickBattle(b, PENITENT_WINDUP_MS, z, 4300);
    expect(parryFb).toEqual([
      { type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, 500, z, 4800);
    const boosted = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('overload')],
      z,
      4850,
    );
    expect(boosted[0]).toMatchObject({ type: 'hit', damage: 18, hpDamage: 18 });
    expect(boosted[1]).toMatchObject({ type: 'hit', damage: 67.5, hpDamage: 67.5 });
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseElapsedMs).toBe(500);
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, 1000, z, 5850);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.vulnMult).toBe(1.0);
  });

  it('6. walking out of attackRangePx before windup ends dodges cleanly even if parrying', () => {
    const b = createBattle(ARENA);
    b.enemy.x = 160;
    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, { x: 100, isParrying: false }, 3500);
    expect(b.enemy.phase).toBe('windup_melee');

    tickBattle(b, 400, { x: 100, isParrying: false }, 3900);
    expect(b.enemy.x).toBe(160);

    const dodgeFb = tickBattle(b, 400, { x: 70, isParrying: true }, 4300);
    expect(dodgeFb).toEqual([]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b.enemy.phase).toBe('idle_ready');

    tickBattle(b, 10, { x: 70, isParrying: false }, 4310);
    expect(b.enemy.phase).toBe('approaching');
  });

  it('7. G-12 pushback keeps enemy right of zombie without interrupting windup', () => {
    const b = createBattle(ARENA);
    b.enemy.x = 160;
    tickBattle(b, PENITENT_ATTACK_INTERVAL_MS, { x: 100, isParrying: false }, 3500);
    expect(b.enemy.phase).toBe('windup_melee');

    tickBattle(b, 400, { x: 140, isParrying: false }, 3900);
    expect(b.enemy.x).toBe(184);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseElapsedMs).toBe(400);

    const fb = tickBattle(b, 400, { x: 140, isParrying: false }, 4300);
    expect(fb).toEqual([
      { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
    ]);

    const bCap = createBattle(ARENA);
    bCap.enemy.x = 390;
    tickBattle(bCap, 16, { x: 370, isParrying: false }, 16);
    expect(bCap.enemy.x).toBe(400);
    expect(bCap.enemy.x).toBeGreaterThan(370);
  });

  it('8. victory and defeat freeze BattleState against further actions and ticks', () => {
    const bWin = createBattle(ARENA);
    bWin.enemy.hp = 10;
    const wave1ClearFb = applyPlayerActions(
      bWin,
      [makeAction('slash')],
      { x: 350, isParrying: false },
      100,
    );
    expect(wave1ClearFb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 10,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 1 },
    ]);
    expect(bWin.outcome).toBe('ongoing');
    expect(bWin.wave).toBe(1);
    expect(isDrafting(bWin)).toBe(true);
    pickFirstChoice(bWin);
    expect(bWin.wave).toBe(2);

    bWin.enemy.shield = 0;
    bWin.enemy.hp = 10;
    const wave2ClearFb = applyPlayerActions(
      bWin,
      [makeAction('slash')],
      { x: 350, isParrying: false },
      200,
    );
    expect(wave2ClearFb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 10,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 2 },
    ]);
    expect(bWin.outcome).toBe('ongoing');
    expect(bWin.wave).toBe(2);
    expect(isDrafting(bWin)).toBe(true);
    pickFirstChoice(bWin);
    expect(bWin.wave).toBe(3);

    bWin.enemy.hp = 10;
    const winFb = applyPlayerActions(
      bWin,
      [makeAction('slash'), makeAction('rip')],
      { x: 350, isParrying: false },
      300,
    );
    expect(winFb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 10,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 3 },
      { type: 'victory' },
    ]);
    expect(bWin.outcome).toBe('victory');
    expect(bWin.enemy.hp).toBe(0);
    expect(tickBattle(bWin, 1000, { x: 350, isParrying: false }, 1100)).toEqual([]);
    expect(
      applyPlayerActions(bWin, [makeAction('overload')], { x: 350, isParrying: false }, 1200),
    ).toEqual([]);

    const bLose = createBattle(ARENA);
    bLose.enemy.x = 160;
    const z = { x: 100, isParrying: false };
    let t = 0;
    for (let i = 0; i < 6; i++) {
      tickBattle(bLose, PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS, z, (t += 4300));
    }
    expect(bLose.zombie.hp).toBe(10);
    expect(bLose.outcome).toBe('ongoing');

    const finalFb = tickBattle(
      bLose,
      PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
      z,
      t + 4300,
    );
    expect(finalFb).toEqual([
      { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
      { type: 'defeat' },
    ]);
    expect(bLose.zombie.hp).toBe(0);
    expect(bLose.outcome).toBe('defeat');
    expect(tickBattle(bLose, 5000, z, t + 9300)).toEqual([]);
    expect(applyPlayerActions(bLose, [makeAction('overload')], z, t + 9400)).toEqual([]);
  });

  it('9. resizeBattle remaps enemy.x and aoeZone.centerX proportionally', () => {
    const b = createBattle({ attackRangePx: 80, enemySpawnX: 500 });
    b.enemy.x = 300;
    b.enemy.aoeZone = { centerX: 200, halfWidth: 70 };
    resizeBattle(
      b,
      { xMin: 100, enemySpawnX: 500 },
      { xMin: 50, enemySpawnX: 250, attackRangePx: 60 },
      100,
    );
    expect(b.enemy.x).toBeCloseTo(150, 6);
    expect(b.enemy.aoeZone.centerX).toBeCloseTo(100, 6);
    expect(b.enemy.attackRangePx).toBe(60);
    expect(b.enemy.x).toBeGreaterThan(100);
  });

  it('10. seam_arc and burnout events produce no combat damage in M2', () => {
    const b = createBattle(ARENA);
    const fb = applyPlayerActions(
      b,
      [makeAction('seam_arc'), makeAction('burnout')],
      { x: 350, isParrying: false },
      100,
    );
    expect(fb).toEqual([]);
    expect(b.enemy.hp).toBe(PENITENT_MAX_HP);
  });
});

function spawnWave2Battle(): BattleState {
  const b = createBattle(ARENA);
  b.enemy.hp = 10;
  applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 100);
  pickFirstChoice(b);
  return b;
}

describe('Wave 2 shield_knight', () => {
  it('11. G-18 defeating penitent enters drafting; chooseSplice spawns shield_knight approaching and heals zombie 30 HP', () => {
    const b = createBattle(ARENA);
    b.zombie.hp = 55;
    b.enemy.hp = 12;
    const fb = applyPlayerActions(
      b,
      [makeAction('slash')],
      { x: 350, isParrying: false },
      100,
    );
    expect(fb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 12,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 1 },
    ]);
    expect(b.outcome).toBe('ongoing');
    expect(b.wave).toBe(1);
    expect(b.enemy.hp).toBe(0);
    expect(isDrafting(b)).toBe(true);
    expect(b.zombie.hp).toBe(55);
    pickFirstChoice(b);
    expect(b.wave).toBe(2);
    expect(b.zombie.hp).toBe(85);
    expect(b.enemy).toMatchObject({
      id: 'shield_knight',
      name: '圣银重盾卫',
      hp: SHIELD_KNIGHT_MAX_HP,
      maxHp: SHIELD_KNIGHT_MAX_HP,
      shield: SHIELD_KNIGHT_SHIELD,
      maxShield: SHIELD_KNIGHT_SHIELD,
      x: ARENA.enemySpawnX,
      phase: 'approaching',
      vulnMult: 1.0,
      healInterruptAccDmg: 0,
    });
  });

  it('12. R-S2.3 / G-1 shield_knight approaches, winds up 800ms every 3.5s, deals 18 damage, and can be parried', () => {
    const b = spawnWave2Battle();
    const z = { x: 100, isParrying: false };

    tickBattle(b, 2320, z, 2320);
    expect(b.enemy.phase).toBe('idle_ready');
    expect(b.enemy.x).toBeCloseTo(168, 6);

    tickBattle(b, SHIELD_KNIGHT_ATTACK_INTERVAL_MS, z, 5820);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseDurationMs).toBe(SHIELD_KNIGHT_WINDUP_MS);

    const hitFb = tickBattle(b, SHIELD_KNIGHT_WINDUP_MS, z, 6620);
    expect(hitFb).toEqual([
      { type: 'zombie_hit', damage: SHIELD_KNIGHT_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - SHIELD_KNIGHT_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('idle_ready');

    tickBattle(b, SHIELD_KNIGHT_ATTACK_INTERVAL_MS, { x: 100, isParrying: true }, 10120);
    expect(b.enemy.phase).toBe('windup_melee');
    const parryFb = tickBattle(
      b,
      SHIELD_KNIGHT_WINDUP_MS,
      { x: 100, isParrying: true },
      10920,
    );
    expect(parryFb).toEqual([
      { type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - SHIELD_KNIGHT_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);
  });

  it('13. G-8 slash and saw deflect for fixed 1 HP without damaging shield or applying vulnMult', () => {
    const b = spawnWave2Battle();
    b.enemy.x = 160;
    const z = { x: 100, isParrying: true };
    tickBattle(
      b,
      SHIELD_KNIGHT_ATTACK_INTERVAL_MS + SHIELD_KNIGHT_WINDUP_MS,
      z,
      4300,
    );
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    const fb = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('saw')],
      { x: 100, isParrying: false },
      4400,
    );
    expect(fb).toEqual([
      { type: 'deflect', actionType: 'slash', damage: DEFLECT_DAMAGE },
      { type: 'deflect', actionType: 'saw', damage: DEFLECT_DAMAGE },
    ]);
    expect(b.enemy.shield).toBe(SHIELD_KNIGHT_SHIELD);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 2 * DEFLECT_DAMAGE);

    const whiffFb = applyPlayerActions(
      b,
      [makeAction('slash')],
      { x: 70, isParrying: false },
      4500,
    );
    expect(whiffFb).toEqual([{ type: 'whiff', actionType: 'slash' }]);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 2 * DEFLECT_DAMAGE);
  });

  it('14. G-16 / G-17 rip shatters shield, deals 30 * pre-shatter vulnMult HP, stuns 800ms if not stunned, and never stacks stunned', () => {
    const b = spawnWave2Battle();
    b.enemy.x = 160;
    const fb = applyPlayerActions(
      b,
      [makeAction('rip')],
      { x: 100, isParrying: false },
      100,
    );
    expect(fb).toEqual([{ type: 'shatter', damage: 30, hpDamage: 30 }]);
    expect(b.enemy.shield).toBe(0);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 30);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(SHATTER_STUN_MS);
    expect(b.enemy.vulnMult).toBe(1.0);

    tickBattle(b, SHATTER_STUN_MS, { x: 100, isParrying: false }, 900);
    expect(b.enemy.phase).toBe('idle_ready');
    const postBreakRip = applyPlayerActions(
      b,
      [makeAction('rip')],
      { x: 100, isParrying: false },
      950,
    );
    expect(postBreakRip).toEqual([
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 30,
        isCrit: true,
        isRanged: false,
      },
    ]);
    expect(b.enemy.phase).toBe('idle_ready');

    const bParried = spawnWave2Battle();
    bParried.enemy.x = 160;
    tickBattle(
      bParried,
      SHIELD_KNIGHT_ATTACK_INTERVAL_MS + SHIELD_KNIGHT_WINDUP_MS,
      { x: 100, isParrying: true },
      4300,
    );
    tickBattle(bParried, 300, { x: 100, isParrying: false }, 4600);
    expect(bParried.enemy.phase).toBe('stunned');
    expect(bParried.enemy.phaseElapsedMs).toBe(300);
    expect(bParried.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(bParried.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    const shatterParriedFb = applyPlayerActions(
      bParried,
      [makeAction('rip')],
      { x: 100, isParrying: false },
      4600,
    );
    expect(shatterParriedFb).toEqual([
      { type: 'shatter', damage: 45, hpDamage: 45 },
    ]);
    expect(bParried.enemy.shield).toBe(0);
    expect(bParried.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 45);
    expect(bParried.enemy.phase).toBe('stunned');
    expect(bParried.enemy.phaseElapsedMs).toBe(300);
    expect(bParried.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(bParried.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    const bOverloaded = spawnWave2Battle();
    bOverloaded.enemy.x = 160;
    applyPlayerActions(
      bOverloaded,
      [makeAction('overload')],
      { x: 50, isParrying: false },
      100,
    );
    tickBattle(bOverloaded, 200, { x: 100, isParrying: false }, 300);
    const shatterOverloadFb = applyPlayerActions(
      bOverloaded,
      [makeAction('rip')],
      { x: 100, isParrying: false },
      300,
    );
    expect(shatterOverloadFb).toEqual([
      { type: 'shatter', damage: 30, hpDamage: 30 },
    ]);
    expect(bOverloaded.enemy.shield).toBe(0);
    expect(bOverloaded.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 30);
    expect(bOverloaded.enemy.phase).toBe('stunned');
    expect(bOverloaded.enemy.phaseElapsedMs).toBe(200);
    expect(bOverloaded.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);
    expect(bOverloaded.enemy.vulnMult).toBe(1.0);
  });

  it('15. G-8 overload strips shield first, overflows to HP, breaks shield without 800ms shatter stun, and starts heal cycle', () => {
    const b = spawnWave2Battle();
    b.enemy.x = 160;
    const z = { x: 50, isParrying: false };

    const fb1 = applyPlayerActions(b, [makeAction('overload')], z, 100);
    expect(fb1).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 0,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.shield).toBe(55);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);

    tickBattle(b, OVERLOAD_STUN_MS, { x: 100, isParrying: false }, 1100);
    const fb2 = applyPlayerActions(b, [makeAction('overload')], z, 1200);
    expect(fb2[0]).toMatchObject({ damage: 45, hpDamage: 0 });
    expect(b.enemy.shield).toBe(10);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP);

    tickBattle(b, OVERLOAD_STUN_MS, { x: 100, isParrying: false }, 2200);
    const fb3 = applyPlayerActions(b, [makeAction('overload')], z, 2300);
    expect(fb3).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 35,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.shield).toBe(0);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 35);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);

    const bSingleBreak = spawnWave2Battle();
    bSingleBreak.enemy.x = 160;
    bSingleBreak.enemy.shield = 25;
    applyPlayerActions(
      bSingleBreak,
      [makeAction('overload')],
      { x: 100, isParrying: false },
      100,
    );
    expect(bSingleBreak.enemy.shield).toBe(0);
    expect(bSingleBreak.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP - 20);
    expect(bSingleBreak.enemy.phase).toBe('stunned');
    expect(bSingleBreak.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);

    tickBattle(
      bSingleBreak,
      SHIELD_KNIGHT_HEAL_INTERVAL_MS,
      { x: 100, isParrying: false },
      5100,
    );
    expect(bSingleBreak.enemy.phase).toBe('windup_melee');

    tickBattle(bSingleBreak, 300, { x: 100, isParrying: false }, 5400);
    expect(bSingleBreak.enemy.phase).toBe('channel_heal');
  });

  it('16. G-7 channel_heal restores 20 HP/s clamped to maxHp, resets counter per cast, and interrupts on >=40 HP dmg or overload', () => {
    const b = spawnWave2Battle();
    b.enemy.x = 160;
    b.enemy.shield = 0;
    b.healCooldownMs = 0;
    b.enemy.hp = 300;

    tickBattle(b, 1, { x: 100, isParrying: false }, 1);
    expect(b.enemy.phase).toBe('channel_heal');

    tickBattle(b, SHIELD_KNIGHT_HEAL_DURATION_MS - 1, { x: 100, isParrying: false }, 2500);
    expect(b.enemy.hp).toBeCloseTo(350, 6);
    expect(b.enemy.phase).toBe('idle_ready');

    tickBattle(b, SHIELD_KNIGHT_HEAL_INTERVAL_MS, { x: 100, isParrying: true }, 7500);
    expect(b.enemy.phase).toBe('channel_heal');
    tickBattle(b, SHIELD_KNIGHT_HEAL_DURATION_MS, { x: 100, isParrying: true }, 10000);
    expect(b.enemy.hp).toBe(SHIELD_KNIGHT_MAX_HP);
    expect(b.enemy.phase).toBe('windup_melee');

    const bIntDmg = spawnWave2Battle();
    bIntDmg.enemy.x = 160;
    bIntDmg.enemy.shield = 0;
    bIntDmg.healCooldownMs = 0;
    bIntDmg.enemy.hp = 250;
    tickBattle(bIntDmg, 1, { x: 100, isParrying: false }, 1);
    expect(bIntDmg.enemy.phase).toBe('channel_heal');

    const subInt = applyPlayerActions(
      bIntDmg,
      [makeAction('rip'), makeAction('saw')],
      { x: 100, isParrying: false },
      50,
    );
    expect(subInt).toHaveLength(2);
    expect(subInt.every((f) => f.type === 'hit')).toBe(true);
    expect(bIntDmg.enemy.phase).toBe('channel_heal');
    expect(bIntDmg.enemy.healInterruptAccDmg).toBe(36);

    const doInt = applyPlayerActions(
      bIntDmg,
      [makeAction('saw')],
      { x: 100, isParrying: false },
      100,
    );
    expect(doInt).toEqual([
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
    expect(bIntDmg.enemy.phase).toBe('idle_ready');
    expect(bIntDmg.enemy.healInterruptAccDmg).toBe(0);

    tickBattle(bIntDmg, SHIELD_KNIGHT_HEAL_INTERVAL_MS - 100, { x: 100, isParrying: false }, 4900);
    expect(bIntDmg.enemy.phase).not.toBe('channel_heal');
    tickBattle(bIntDmg, 100, { x: 100, isParrying: false }, 5000);
    expect(bIntDmg.enemy.phase).toBe('channel_heal');

    const stillSub = applyPlayerActions(
      bIntDmg,
      [makeAction('rip')],
      { x: 100, isParrying: false },
      5050,
    );
    expect(stillSub).toHaveLength(1);
    expect(bIntDmg.enemy.phase).toBe('channel_heal');

    const intOverload = applyPlayerActions(
      bIntDmg,
      [makeAction('overload')],
      { x: 10, isParrying: false },
      5100,
    );
    expect(intOverload).toEqual([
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
    expect(bIntDmg.enemy.phase).toBe('stunned');
    expect(bIntDmg.enemy.phaseDurationMs).toBe(OVERLOAD_STUN_MS);
    expect(bIntDmg.enemy.vulnMult).toBe(1.0);

    tickBattle(bIntDmg, SHIELD_KNIGHT_HEAL_INTERVAL_MS - 1, { x: 100, isParrying: false }, 10099);
    expect(bIntDmg.enemy.phase).not.toBe('channel_heal');
    tickBattle(bIntDmg, 1, { x: 100, isParrying: false }, 10100);
    expect(bIntDmg.enemy.phase).toBe('windup_melee');
    tickBattle(bIntDmg, 300, { x: 100, isParrying: false }, 10400);
    expect(bIntDmg.enemy.phase).toBe('channel_heal');
  });

  it('17. G-7 channel_heal and windup_melee never overlap and deferred one starts immediately upon returning to idle_ready', () => {
    const bHealAfterMelee = spawnWave2Battle();
    bHealAfterMelee.enemy.x = 160;
    bHealAfterMelee.enemy.shield = 0;
    bHealAfterMelee.meleeCooldownMs = 200;
    bHealAfterMelee.healCooldownMs = 500;
    bHealAfterMelee.enemy.phase = 'idle_ready';

    tickBattle(bHealAfterMelee, 200, { x: 100, isParrying: false }, 200);
    expect(bHealAfterMelee.enemy.phase).toBe('windup_melee');

    tickBattle(bHealAfterMelee, 400, { x: 100, isParrying: false }, 600);
    expect(bHealAfterMelee.enemy.phase).toBe('windup_melee');
    expect(bHealAfterMelee.healCooldownMs).toBe(0);

    const meleeDoneFb = tickBattle(
      bHealAfterMelee,
      SHIELD_KNIGHT_WINDUP_MS - 400,
      { x: 100, isParrying: false },
      1000,
    );
    expect(meleeDoneFb).toEqual([
      { type: 'zombie_hit', damage: SHIELD_KNIGHT_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(bHealAfterMelee.enemy.phase).toBe('channel_heal');

    const bMeleeAfterHeal = spawnWave2Battle();
    bMeleeAfterHeal.enemy.x = 160;
    bMeleeAfterHeal.enemy.shield = 0;
    bMeleeAfterHeal.meleeCooldownMs = 1500;
    bMeleeAfterHeal.healCooldownMs = 500;
    bMeleeAfterHeal.enemy.phase = 'idle_ready';

    tickBattle(bMeleeAfterHeal, 500, { x: 100, isParrying: false }, 500);
    expect(bMeleeAfterHeal.enemy.phase).toBe('channel_heal');

    tickBattle(bMeleeAfterHeal, 1500, { x: 100, isParrying: false }, 2000);
    expect(bMeleeAfterHeal.enemy.phase).toBe('channel_heal');
    expect(bMeleeAfterHeal.meleeCooldownMs).toBe(0);

    tickBattle(
      bMeleeAfterHeal,
      SHIELD_KNIGHT_HEAL_DURATION_MS - 1500,
      { x: 100, isParrying: false },
      3000,
    );
    expect(bMeleeAfterHeal.enemy.phase).toBe('windup_melee');
  });
});

function spawnWave3Battle(): BattleState {
  const b = spawnWave2Battle();
  b.enemy.shield = 0;
  b.enemy.hp = 10;
  applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 200);
  pickFirstChoice(b);
  return b;
}

describe('Wave 3 executioner', () => {
  it('18. G-18 defeating shield_knight enters drafting; chooseSplice spawns executioner approaching and heals zombie 30 HP', () => {
    const b = spawnWave2Battle();
    b.zombie.hp = 64;
    b.enemy.shield = 0;
    b.enemy.hp = 12;
    const fb = applyPlayerActions(
      b,
      [makeAction('slash')],
      { x: 350, isParrying: false },
      200,
    );
    expect(fb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 12,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 2 },
    ]);
    expect(b.outcome).toBe('ongoing');
    expect(b.wave).toBe(2);
    expect(b.enemy.hp).toBe(0);
    expect(isDrafting(b)).toBe(true);
    expect(b.zombie.hp).toBe(64);
    pickFirstChoice(b);
    expect(b.wave).toBe(3);
    expect(b.zombie.hp).toBe(94);
    expect(b.enemy).toMatchObject({
      id: 'executioner',
      name: '断头台处刑官',
      hp: EXECUTIONER_MAX_HP,
      maxHp: EXECUTIONER_MAX_HP,
      shield: EXECUTIONER_SHIELD,
      maxShield: EXECUTIONER_SHIELD,
      x: ARENA.enemySpawnX,
      phase: 'approaching',
      vulnMult: 1.0,
      aoeZone: null,
      comboPatternIdx: 0,
    });
  });

  it('19. R-S2.4 / G-9 executioner runs double 700ms windup_melee -> 1000ms windup_aoe -> 2500ms vulnerable -> next round', () => {
    const b = spawnWave3Battle();
    const z = { x: 100, isParrying: false };

    tickBattle(b, 2320, z, 2320);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_MELEE_WINDUP_MS);
    expect(b.enemy.x).toBeCloseTo(168, 6);

    const hit1 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS, z, 3020);
    expect(hit1).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - EXECUTIONER_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_MELEE_WINDUP_MS);

    const hit2 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS, z, 3720);
    expect(hit2).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_MELEE_DAMAGE, source: 'melee' },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP - 2 * EXECUTIONER_MELEE_DAMAGE);
    expect(b.enemy.phase).toBe('windup_aoe');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_AOE_WINDUP_MS);
    expect(b.enemy.aoeZone).toEqual({
      centerX: 100,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });

    const aoeHit = tickBattle(b, EXECUTIONER_AOE_WINDUP_MS, z, 4720);
    expect(aoeHit).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(b.zombie.hp).toBe(
      ZOMBIE_MAX_HP - 2 * EXECUTIONER_MELEE_DAMAGE - EXECUTIONER_AOE_DAMAGE,
    );
    expect(b.enemy.aoeZone).toBeNull();
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_VULNERABLE_MS);
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);

    const midVuln = tickBattle(b, 1000, z, 5720);
    expect(midVuln).toEqual([]);
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);

    const endVuln = tickBattle(b, EXECUTIONER_VULNERABLE_MS - 1000, z, 7220);
    expect(endVuln).toEqual([]);
    expect(b.enemy.vulnMult).toBe(1.0);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_MELEE_WINDUP_MS);

    const outOfRangeB = spawnWave3Battle();
    outOfRangeB.enemy.x = 200;
    outOfRangeB.enemy.phase = 'vulnerable';
    outOfRangeB.enemy.phaseDurationMs = EXECUTIONER_VULNERABLE_MS;
    outOfRangeB.enemy.vulnMult = EXECUTIONER_VULN_MULT;
    tickBattle(outOfRangeB, EXECUTIONER_VULNERABLE_MS, { x: 100, isParrying: false }, 2500);
    expect(outOfRangeB.enemy.phase).toBe('approaching');
    expect(outOfRangeB.enemy.vulnMult).toBe(1.0);
  });

  it('20. G-9 parrying either hammer stuns 1500ms and resumes at the next step without restarting', () => {
    const b = spawnWave3Battle();
    b.enemy.x = 160;
    const zParry = { x: 100, isParrying: true };

    tickBattle(b, 1, zParry, 1);
    expect(b.enemy.phase).toBe('windup_melee');

    const parry1 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS - 1, zParry, 700);
    expect(parry1).toEqual([
      { type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, PARRY_STUN_MS, { x: 100, isParrying: false }, 2200);
    expect(b.enemy.phase).toBe('windup_melee');
    expect(b.enemy.phaseDurationMs).toBe(EXECUTIONER_MELEE_WINDUP_MS);
    expect(b.enemy.vulnMult).toBe(1.0);

    const parry2 = tickBattle(b, EXECUTIONER_MELEE_WINDUP_MS, zParry, 2900);
    expect(parry2).toEqual([
      { type: 'perfect_parry', heatDelta: -PARRY_HEAT_REDUCE },
    ]);
    expect(b.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(b.enemy.phase).toBe('stunned');
    expect(b.enemy.phaseDurationMs).toBe(PARRY_STUN_MS);
    expect(b.enemy.vulnMult).toBe(PARRY_VULN_MULT);

    tickBattle(b, PARRY_STUN_MS, { x: 10, isParrying: false }, 4400);
    expect(b.enemy.phase).toBe('windup_aoe');
    expect(b.enemy.aoeZone).toEqual({
      centerX: 10,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });
  });

  it('21. G-10 red circle ignores parry, locks centerX, hits exact boundary <= halfWidth, and misses outside', () => {
    const bInsideParry = spawnWave3Battle();
    bInsideParry.enemy.x = 160;
    tickBattle(bInsideParry, 1, { x: 100, isParrying: true }, 1);
    tickBattle(bInsideParry, EXECUTIONER_MELEE_WINDUP_MS - 1, { x: 100, isParrying: true }, 700);
    tickBattle(bInsideParry, PARRY_STUN_MS, { x: 100, isParrying: true }, 2200);
    tickBattle(bInsideParry, EXECUTIONER_MELEE_WINDUP_MS, { x: 100, isParrying: true }, 2900);
    tickBattle(bInsideParry, PARRY_STUN_MS, { x: 100, isParrying: true }, 4400);
    expect(bInsideParry.enemy.phase).toBe('windup_aoe');

    const parryAoeFb = tickBattle(
      bInsideParry,
      EXECUTIONER_AOE_WINDUP_MS,
      { x: 100, isParrying: true },
      5400,
    );
    expect(parryAoeFb).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(bInsideParry.zombie.hp).toBe(ZOMBIE_MAX_HP - EXECUTIONER_AOE_DAMAGE);
    expect(bInsideParry.enemy.phase).toBe('vulnerable');

    const bBackOut = spawnWave3Battle();
    bBackOut.enemy.x = 200;
    bBackOut.enemy.phase = 'idle_ready';
    bBackOut.enemy.comboPatternIdx = 2;
    tickBattle(bBackOut, 1, { x: 120, isParrying: false }, 1);
    expect(bBackOut.enemy.phase).toBe('windup_aoe');
    expect(bBackOut.enemy.aoeZone).toEqual({
      centerX: 120,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });

    const dodgeFb = tickBattle(
      bBackOut,
      EXECUTIONER_AOE_WINDUP_MS - 1,
      { x: 120 - EXECUTIONER_AOE_HALF_WIDTH_PX - 1, isParrying: false },
      1000,
    );
    expect(dodgeFb).toEqual([]);
    expect(bBackOut.zombie.hp).toBe(ZOMBIE_MAX_HP);
    expect(bBackOut.enemy.aoeZone).toBeNull();
    expect(bBackOut.enemy.phase).toBe('vulnerable');

    const bLeftEdge = spawnWave3Battle();
    bLeftEdge.enemy.x = 200;
    bLeftEdge.enemy.phase = 'idle_ready';
    bLeftEdge.enemy.comboPatternIdx = 2;
    tickBattle(bLeftEdge, 1, { x: 120, isParrying: false }, 1);
    const leftEdgeFb = tickBattle(
      bLeftEdge,
      EXECUTIONER_AOE_WINDUP_MS - 1,
      { x: 120 - EXECUTIONER_AOE_HALF_WIDTH_PX, isParrying: false },
      1000,
    );
    expect(leftEdgeFb).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(bLeftEdge.zombie.hp).toBe(ZOMBIE_MAX_HP - EXECUTIONER_AOE_DAMAGE);

    const bRightEdge = spawnWave3Battle();
    bRightEdge.enemy.x = 250;
    bRightEdge.enemy.phase = 'idle_ready';
    bRightEdge.enemy.comboPatternIdx = 2;
    tickBattle(bRightEdge, 1, { x: 120, isParrying: false }, 1);
    const rightEdgeFb = tickBattle(
      bRightEdge,
      EXECUTIONER_AOE_WINDUP_MS - 1,
      { x: 120 + EXECUTIONER_AOE_HALF_WIDTH_PX, isParrying: false },
      1000,
    );
    expect(rightEdgeFb).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(bRightEdge.zombie.hp).toBe(ZOMBIE_MAX_HP - EXECUTIONER_AOE_DAMAGE);
  });

  it('22. G-6 overload during windup_aoe or vulnerable deals damage without changing phase, and vulnerable uses 1.25x vulnMult', () => {
    const b = spawnWave3Battle();
    b.enemy.x = 200;
    b.enemy.phase = 'idle_ready';
    b.enemy.comboPatternIdx = 2;
    tickBattle(b, 1, { x: 120, isParrying: false }, 1);
    expect(b.enemy.phase).toBe('windup_aoe');

    const aoeOverloadFb = applyPlayerActions(
      b,
      [makeAction('overload')],
      { x: 20, isParrying: false },
      200,
    );
    expect(aoeOverloadFb).toEqual([
      {
        type: 'hit',
        actionType: 'overload',
        damage: 45,
        hpDamage: 45,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.hp).toBe(EXECUTIONER_MAX_HP - 45);
    expect(b.enemy.phase).toBe('windup_aoe');
    expect(b.enemy.aoeZone).toEqual({
      centerX: 120,
      halfWidth: EXECUTIONER_AOE_HALF_WIDTH_PX,
    });

    const aoeDetonateFb = tickBattle(
      b,
      EXECUTIONER_AOE_WINDUP_MS - 1,
      { x: 120, isParrying: false },
      1000,
    );
    expect(aoeDetonateFb).toEqual([
      { type: 'zombie_hit', damage: EXECUTIONER_AOE_DAMAGE, source: 'aoe' },
    ]);
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);

    tickBattle(b, 500, { x: 140, isParrying: false }, 1500);
    const vulnHitsFb = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('saw'), makeAction('rip'), makeAction('overload')],
      { x: 140, isParrying: false },
      1500,
    );
    expect(vulnHitsFb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 15,
        hpDamage: 15,
        isCrit: false,
        isRanged: false,
      },
      {
        type: 'hit',
        actionType: 'saw',
        damage: 7.5,
        hpDamage: 7.5,
        isCrit: false,
        isRanged: false,
      },
      {
        type: 'hit',
        actionType: 'rip',
        damage: 37.5,
        hpDamage: 37.5,
        isCrit: true,
        isRanged: false,
      },
      {
        type: 'hit',
        actionType: 'overload',
        damage: 56.25,
        hpDamage: 56.25,
        isCrit: true,
        isRanged: true,
      },
    ]);
    expect(b.enemy.phase).toBe('vulnerable');
    expect(b.enemy.phaseElapsedMs).toBe(500);
    expect(b.enemy.vulnMult).toBe(EXECUTIONER_VULN_MULT);
    expect(b.enemy.hp).toBeCloseTo(EXECUTIONER_MAX_HP - 45 - 116.25, 6);
  });

  it('23. G-11 defeating executioner emits wave_cleared(3) and victory and freezes BattleState', () => {
    const b = spawnWave3Battle();
    b.enemy.x = 200;
    b.enemy.phase = 'idle_ready';
    b.enemy.comboPatternIdx = 2;
    tickBattle(b, 1, { x: 130, isParrying: false }, 1);
    expect(b.enemy.aoeZone).not.toBeNull();

    b.enemy.hp = 20;
    const winFb = applyPlayerActions(
      b,
      [makeAction('rip')],
      { x: 130, isParrying: false },
      50,
    );
    expect(winFb).toEqual([
      {
        type: 'hit',
        actionType: 'rip',
        damage: 30,
        hpDamage: 20,
        isCrit: true,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 3 },
      { type: 'victory' },
    ]);
    expect(b.outcome).toBe('victory');
    expect(b.enemy.hp).toBe(0);
    expect(b.enemy.aoeZone).toBeNull();
    expect(tickBattle(b, 2000, { x: 130, isParrying: false }, 2050)).toEqual([]);
    expect(applyPlayerActions(b, [makeAction('overload')], { x: 130, isParrying: false }, 2100)).toEqual([]);
  });

  it('24. full 3-wave run from Wave 1 through Wave 3 to victory and another full run to defeat', () => {
    const bWin = createBattle(ARENA);
    let now = 0;

    tickBattle(bWin, 3000, { x: 200, isParrying: false }, (now += 3000));
    expect(bWin.wave).toBe(1);
    expect(bWin.enemy.x).toBeLessThanOrEqual(200 + ARENA.attackRangePx);

    while (!isDrafting(bWin) && bWin.outcome === 'ongoing') {
      applyPlayerActions(
        bWin,
        [makeAction('rip', now), makeAction('overload', now)],
        { x: bWin.enemy.x - 50, isParrying: false },
        now,
      );
      tickBattle(bWin, 100, { x: bWin.enemy.x - 50, isParrying: false }, (now += 100));
    }
    expect(bWin.wave).toBe(1);
    expect(bWin.draftChoices).toHaveLength(3);
    pickFirstChoice(bWin);
    expect(bWin.equipped).toHaveLength(1);
    expect(bWin.wave).toBe(2);
    expect(bWin.enemy.id).toBe('shield_knight');
    expect(bWin.zombie.hp).toBe(ZOMBIE_MAX_HP);

    tickBattle(bWin, 3000, { x: 200, isParrying: false }, (now += 3000));
    const shatterFb = applyPlayerActions(
      bWin,
      [makeAction('rip', now)],
      { x: bWin.enemy.x - 50, isParrying: false },
      now,
    );
    expect(shatterFb[0]).toMatchObject({ type: 'shatter' });
    expect(bWin.enemy.shield).toBe(0);

    while (!isDrafting(bWin) && bWin.outcome === 'ongoing') {
      applyPlayerActions(
        bWin,
        [makeAction('rip', now), makeAction('slash', now)],
        { x: bWin.enemy.x - 50, isParrying: false },
        now,
      );
      if (!isDrafting(bWin)) {
        tickBattle(bWin, 100, { x: bWin.enemy.x - 50, isParrying: false }, (now += 100));
      }
    }
    expect(bWin.wave).toBe(2);
    expect(bWin.draftChoices).toHaveLength(3);
    pickFirstChoice(bWin);
    expect(bWin.equipped).toHaveLength(2);
    expect(bWin.wave).toBe(3);
    expect(bWin.enemy.id).toBe('executioner');
    expect(bWin.enemy.phase).toBe('approaching');

    tickBattle(bWin, 2320, { x: 100, isParrying: false }, (now += 2320));
    expect(bWin.enemy.phase).toBe('windup_melee');

    tickBattle(bWin, EXECUTIONER_MELEE_WINDUP_MS, { x: 100, isParrying: true }, (now += 700));
    expect(bWin.enemy.phase).toBe('stunned');
    tickBattle(bWin, PARRY_STUN_MS, { x: 100, isParrying: false }, (now += 1500));
    expect(bWin.enemy.phase).toBe('windup_melee');
    tickBattle(bWin, EXECUTIONER_MELEE_WINDUP_MS, { x: 100, isParrying: true }, (now += 700));
    expect(bWin.enemy.phase).toBe('stunned');
    tickBattle(bWin, PARRY_STUN_MS, { x: 100, isParrying: false }, (now += 1500));
    expect(bWin.enemy.phase).toBe('windup_aoe');
    tickBattle(bWin, EXECUTIONER_AOE_WINDUP_MS, { x: 20, isParrying: false }, (now += 1000));
    expect(bWin.enemy.phase).toBe('vulnerable');
    expect(bWin.zombie.hp).toBe(ZOMBIE_MAX_HP);

    let lastFb: ReturnType<typeof applyPlayerActions> = [];
    while (bWin.outcome === 'ongoing') {
      lastFb = applyPlayerActions(
        bWin,
        [makeAction('rip', now), makeAction('overload', now)],
        { x: bWin.enemy.x - 50, isParrying: false },
        now,
      );
      if (bWin.outcome === 'ongoing') {
        tickBattle(bWin, 50, { x: bWin.enemy.x - 50, isParrying: false }, (now += 50));
      }
    }
    expect(bWin.outcome).toBe('victory');
    expect(lastFb).toContainEqual({ type: 'wave_cleared', wave: 3 });
    expect(lastFb).toContainEqual({ type: 'victory' });

    const bLose = createBattle(ARENA);
    let loseNow = 0;
    tickBattle(bLose, 3000, { x: 200, isParrying: false }, (loseNow += 3000));
    while (!isDrafting(bLose)) {
      applyPlayerActions(
        bLose,
        [makeAction('overload', loseNow)],
        { x: 200, isParrying: false },
        loseNow,
      );
    }
    pickFirstChoice(bLose);
    expect(bLose.wave).toBe(2);
    tickBattle(bLose, 3000, { x: 200, isParrying: false }, (loseNow += 3000));
    while (!isDrafting(bLose)) {
      applyPlayerActions(
        bLose,
        [makeAction('overload', loseNow)],
        { x: 200, isParrying: false },
        loseNow,
      );
    }
    pickFirstChoice(bLose);
    expect(bLose.wave).toBe(3);

    tickBattle(bLose, 2320, { x: 100, isParrying: false }, (loseNow += 2320));
    let guard = 0;
    while (bLose.outcome === 'ongoing' && guard < 20) {
      tickBattle(bLose, 1000, { x: 100, isParrying: false }, (loseNow += 1000));
      guard += 1;
    }
    expect(bLose.outcome).toBe('defeat');
    expect(bLose.zombie.hp).toBe(0);
  });
});

function fixedRng(values: readonly number[]): () => number {
  let i = 0;
  return () => {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

function killWave1(b: BattleState): void {
  b.enemy.hp = 10;
  applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 100);
}

function killWave2(b: BattleState): void {
  b.enemy.shield = 0;
  b.enemy.hp = 10;
  applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 200);
}

describe('M3 drafting pause and chooseSplice', () => {
  it('25. createBattle starts with no equipped splices, no draft choices, and no dodgeCritReady', () => {
    const b = createBattle(ARENA);
    expect(b.equipped).toEqual([]);
    expect(b.draftChoices).toEqual([]);
    expect(b.dodgeCritReady).toBe(false);
    expect(isDrafting(b)).toBe(false);
  });

  it('26. G-18 Wave 1 HP 0 emits wave_cleared, keeps the defeated enemy, and offers 3 distinct choices', () => {
    const b = createBattle(ARENA, fixedRng([0]));
    b.enemy.hp = 12;
    const fb = applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 100);
    expect(fb).toEqual([
      {
        type: 'hit',
        actionType: 'slash',
        damage: 12,
        hpDamage: 12,
        isCrit: false,
        isRanged: false,
      },
      { type: 'wave_cleared', wave: 1 },
    ]);
    expect(b.outcome).toBe('ongoing');
    expect(b.wave).toBe(1);
    expect(b.enemy).toMatchObject({ id: 'penitent', hp: 0 });
    expect(isDrafting(b)).toBe(true);
    expect(b.draftChoices).toEqual(['double_edge_saw', 'barbed_soul_hook', 'seam_arc_splice']);
    expect(new Set(b.draftChoices).size).toBe(3);
  });

  it('27. G-18 Wave 2 HP 0 by deflect enters drafting with choices that exclude the equipped splice', () => {
    const b = createBattle(ARENA, fixedRng([0]));
    killWave1(b);
    chooseSplice(b, 'barbed_soul_hook');
    expect(b.wave).toBe(2);
    b.enemy.hp = 1;
    const fb = applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 200);
    expect(fb).toEqual([
      { type: 'deflect', actionType: 'slash', damage: DEFLECT_DAMAGE },
      { type: 'wave_cleared', wave: 2 },
    ]);
    expect(b.wave).toBe(2);
    expect(b.enemy).toMatchObject({ id: 'shield_knight', hp: 0 });
    expect(b.draftChoices).toEqual(['double_edge_saw', 'seam_arc_splice', 'recoil_spring_boots']);
    expect(b.draftChoices).not.toContain('barbed_soul_hook');
  });

  it('28. G-18 events after the killing hit in the same applyPlayerActions hit nothing', () => {
    const b = createBattle(ARENA);
    b.enemy.hp = 12;
    const fb = applyPlayerActions(
      b,
      [makeAction('slash'), makeAction('slash'), makeAction('rip'), makeAction('overload')],
      { x: 350, isParrying: false },
      100,
    );
    expect(fb.map((f) => f.type)).toEqual(['hit', 'wave_cleared']);
    expect(b.enemy.hp).toBe(0);
    expect(b.enemy.phase).toBe('approaching');
    expect(b.draftChoices).toHaveLength(3);
  });

  it('29. G-18 Wave 3 HP 0 still ends in victory without drafting', () => {
    const b = spawnWave3Battle();
    b.enemy.hp = 10;
    const fb = applyPlayerActions(b, [makeAction('slash')], { x: 350, isParrying: false }, 300);
    expect(fb.map((f) => f.type)).toEqual(['hit', 'wave_cleared', 'victory']);
    expect(b.outcome).toBe('victory');
    expect(b.draftChoices).toEqual([]);
    expect(isDrafting(b)).toBe(false);
  });

  it('30. G-18 applyPlayerActions and tickBattle leave BattleState unchanged while drafting', () => {
    const b = createBattle(ARENA);
    killWave1(b);
    const before = structuredClone(b);

    const nearZombie = { x: 390, isParrying: true };
    expect(applyPlayerActions(b, [makeAction('slash'), makeAction('overload')], nearZombie, 500)).toEqual([]);
    expect(b).toEqual(before);
    expect(applyPlayerActions(b, [], nearZombie, 500)).toEqual([]);
    expect(b).toEqual(before);
    expect(tickBattle(b, 5000, nearZombie, 5500)).toEqual([]);
    expect(b).toEqual(before);
    expect(tickBattle(b, 5000, { x: 100, isParrying: false }, 10500)).toEqual([]);
    expect(b).toEqual(before);
  });

  it('31. G-18 time left in the tick after a drafting kill is not consumed by the next enemy', () => {
    const b = createBattle(ARENA);
    killWave1(b);
    const before = structuredClone(b);
    tickBattle(b, 16, { x: 100, isParrying: false }, 116);
    expect(b).toEqual(before);
    expect(b.enemy.x).toBe(before.enemy.x);
    expect(b.meleeCooldownMs).toBe(before.meleeCooldownMs);
  });

  it('32. chooseSplice equips the choice, clears candidates, heals min(100, hp + 30), and spawns the next enemy approaching', () => {
    const b = createBattle(ARENA, fixedRng([0]));
    b.zombie.hp = 55;
    killWave1(b);
    const picked = b.draftChoices[1];
    expect(chooseSplice(b, picked)).toEqual([]);
    expect(b.equipped).toEqual([picked]);
    expect(b.draftChoices).toEqual([]);
    expect(isDrafting(b)).toBe(false);
    expect(b.zombie.hp).toBe(85);
    expect(b.wave).toBe(2);
    expect(b.enemy).toMatchObject({
      id: 'shield_knight',
      hp: SHIELD_KNIGHT_MAX_HP,
      shield: SHIELD_KNIGHT_SHIELD,
      x: ARENA.enemySpawnX,
      phase: 'approaching',
    });
    expect(b.meleeCooldownMs).toBe(SHIELD_KNIGHT_ATTACK_INTERVAL_MS);
    expect(b.healCooldownMs).toBeNull();

    const full = createBattle(ARENA);
    full.zombie.hp = 90;
    killWave1(full);
    chooseSplice(full, full.draftChoices[0]);
    expect(full.zombie.hp).toBe(ZOMBIE_MAX_HP);
  });

  it('33. chooseSplice after Wave 2 equips a second distinct splice and spawns the executioner', () => {
    const b = createBattle(ARENA, fixedRng([0]));
    killWave1(b);
    const first = b.draftChoices[0];
    chooseSplice(b, first);
    killWave2(b);
    expect(b.draftChoices).toHaveLength(3);
    expect(b.draftChoices).not.toContain(first);
    const second = b.draftChoices[2];
    chooseSplice(b, second);
    expect(b.equipped).toEqual([first, second]);
    expect(b.wave).toBe(3);
    expect(b.enemy).toMatchObject({
      id: 'executioner',
      x: ARENA.enemySpawnX,
      phase: 'approaching',
    });
    expect(b.meleeCooldownMs).toBe(EXECUTIONER_ATTACK_INTERVAL_MS);
  });

  it('34. chooseSplice ignores calls while not drafting, ids outside the choices, repeats, and finished battles', () => {
    const idle = createBattle(ARENA);
    const idleBefore = structuredClone(idle);
    expect(chooseSplice(idle, 'double_edge_saw')).toEqual([]);
    expect(idle).toEqual(idleBefore);

    const b = createBattle(ARENA, fixedRng([0]));
    killWave1(b);
    const outside = SPLICE_IDS.find((id) => !b.draftChoices.includes(id)) as SpliceId;
    const before = structuredClone(b);
    expect(chooseSplice(b, outside)).toEqual([]);
    expect(b).toEqual(before);

    chooseSplice(b, b.draftChoices[0]);
    const afterPick = structuredClone(b);
    expect(chooseSplice(b, 'double_edge_saw')).toEqual([]);
    expect(b).toEqual(afterPick);

    const won = spawnWave3Battle();
    won.enemy.hp = 10;
    applyPlayerActions(won, [makeAction('slash')], { x: 350, isParrying: false }, 300);
    const wonBefore = structuredClone(won);
    expect(chooseSplice(won, 'double_edge_saw')).toEqual([]);
    expect(won).toEqual(wonBefore);
  });

  it('35. dodgeCritReady is cleared when drafting starts', () => {
    const b = createBattle(ARENA);
    b.dodgeCritReady = true;
    killWave1(b);
    expect(b.dodgeCritReady).toBe(false);
  });

  it('36. a fixed rng sequence reproduces the same draft choices and a different sequence gives different ones', () => {
    const a = createBattle(ARENA, fixedRng([0.99]));
    const c = createBattle(ARENA, fixedRng([0.99]));
    const d = createBattle(ARENA, fixedRng([0]));
    killWave1(a);
    killWave1(c);
    killWave1(d);
    expect(a.draftChoices).toEqual(['superconduct_oil', 'double_edge_saw', 'barbed_soul_hook']);
    expect(c.draftChoices).toEqual(a.draftChoices);
    expect(d.draftChoices).not.toEqual(a.draftChoices);
  });
});
