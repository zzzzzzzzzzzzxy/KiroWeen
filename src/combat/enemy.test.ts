import { describe, expect, it } from 'vitest';
import type { ActionEvent } from '../core/game-state';
import {
  OVERLOAD_STUN_MS,
  PARRY_HEAT_REDUCE,
  PARRY_STUN_MS,
  PARRY_VULN_MULT,
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_MAX_HP,
  PENITENT_MELEE_DAMAGE,
  PENITENT_WINDUP_MS,
  ZOMBIE_MAX_HP,
} from './combat-config';
import {
  applyPlayerActions,
  createBattle,
  resizeBattle,
  tickBattle,
  type BattleArena,
} from './enemy';

const ARENA: BattleArena = {
  attackRangePx: 80,
  enemySpawnX: 400,
  engageDistPx: 68,
  minSeparationPx: 44,
  moveSpeedPxPerS: 100,
};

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
    const winFb = applyPlayerActions(
      bWin,
      [makeAction('slash'), makeAction('rip')],
      { x: 350, isParrying: false },
      100,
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
      { type: 'wave_cleared', wave: 1 },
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
