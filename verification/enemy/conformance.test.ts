import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/audio/sample-gen';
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
import { type SpliceId } from '../../src/combat/roguelike';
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

    for (let i = 0; i < 6; i++) {
      const fb = tickBattle(
        b,
        PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
        z,
        2320 + (i + 1) * 4300,
      );
      expect(fb).toEqual([
        { type: 'zombie_hit', damage: PENITENT_MELEE_DAMAGE, source: 'melee' },
      ]);
      expect(b.enemy.phase).toBe('idle_ready');
    }
    expect(b.zombie.hp).toBe(10);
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
    expect(b.healCooldownMs).toBe(0);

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

    tickBattle(b, 1600, { x: 140, isParrying: false }, 7901);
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
          chooseSplice(b, b.draftChoices[Math.floor(rnd() * b.draftChoices.length)]);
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
          } else {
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
        if (roll >= 0.3 && b.outcome === 'ongoing' && !(b.enemy.x > zx)) {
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
