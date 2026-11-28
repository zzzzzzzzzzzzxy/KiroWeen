import { describe, expect, it } from 'vitest';
import { applyParryHeat, zombieCombatView } from './combat-wiring';
import {
  PARRY_HEAT_REDUCE,
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_WINDUP_MS,
  SPLICE_PARRY_SET_HEAT,
} from './combat/combat-config';
import {
  createBattle,
  tickBattle,
  type BattleArena,
  type BattleFeedback,
  type BattleState,
} from './combat/enemy';
import type { SpliceId } from './combat/roguelike';
import { createGameState, type GameState } from './core/game-state';

const ARENA: BattleArena = {
  attackRangePx: 80,
  enemySpawnX: 400,
  engageDistPx: 68,
  minSeparationPx: 44,
  moveSpeedPxPerS: 100,
};

type ParryFeedback = Extract<BattleFeedback, { type: 'perfect_parry' }>;

function makeState(): GameState {
  const state = createGameState({ xMin: 0, xMax: 300, stridePx: 4 });
  state.x = 100;
  state.isParrying = true;
  return state;
}

function windupBattle(...equipped: SpliceId[]): BattleState {
  const battle = createBattle(ARENA, () => 0);
  battle.equipped = equipped;
  battle.enemy.x = 160;
  tickBattle(
    battle,
    PENITENT_ATTACK_INTERVAL_MS,
    { x: 100, isParrying: false },
    0,
  );
  expect(battle.enemy.phase).toBe('windup_melee');
  return battle;
}

function realParry(state: GameState, ...equipped: SpliceId[]): ParryFeedback {
  const battle = windupBattle(...equipped);
  const feedbacks = tickBattle(
    battle,
    PENITENT_WINDUP_MS,
    zombieCombatView(state),
    PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
  );
  const parry = feedbacks.find(
    (fb): fb is ParryFeedback => fb.type === 'perfect_parry',
  );
  if (parry === undefined) {
    throw new Error(`no perfect_parry in ${feedbacks.map((f) => f.type).join(',')}`);
  }
  return parry;
}

describe('M4-T1 zombieCombatView', () => {
  it('copies x, isParrying, heat and burnoutActive from GameState', () => {
    const state = makeState();
    state.x = 123.5;
    state.heatState.heat = 0.62;
    state.burnoutActive = true;
    expect(zombieCombatView(state)).toEqual({
      x: 123.5,
      isParrying: true,
      heat: 0.62,
      burnoutActive: true,
    });
  });

  it('follows GameState after it changes', () => {
    const state = makeState();
    const before = zombieCombatView(state);
    state.x = 40;
    state.isParrying = false;
    state.heatState.heat = 0.1;
    state.burnoutActive = false;
    const after = zombieCombatView(state);
    expect(before).toMatchObject({ x: 100, isParrying: true, heat: 0, burnoutActive: false });
    expect(after).toEqual({ x: 40, isParrying: false, heat: 0.1, burnoutActive: false });
  });

  it('always carries heat and burnoutActive as defined values', () => {
    const view = zombieCombatView(makeState());
    expect(view.heat).toBeTypeOf('number');
    expect(view.burnoutActive).toBeTypeOf('boolean');
  });
});

describe('M4-T1 applyParryHeat with real perfect_parry feedback', () => {
  it('charged_iron_maiden outside burnout sets heat to 0.85', () => {
    const state = makeState();
    state.heatState.heat = 0.3;
    const fb = realParry(state, 'charged_iron_maiden');
    expect(fb.setHeat).toBe(SPLICE_PARRY_SET_HEAT);
    applyParryHeat(state, fb);
    expect(state.heatState.heat).toBe(0.85);
  });

  it('charged_iron_maiden during burnout leaves heat unchanged', () => {
    const state = makeState();
    state.heatState.heat = 0.5;
    state.burnoutActive = true;
    const fb = realParry(state, 'charged_iron_maiden');
    expect(fb.setHeat).toBeUndefined();
    applyParryHeat(state, fb);
    expect(state.heatState.heat).toBe(0.5);
  });

  it('a plain parry lowers heat by 0.30', () => {
    const state = makeState();
    state.heatState.heat = 0.5;
    const fb = realParry(state);
    expect(fb.heatDelta).toBe(-PARRY_HEAT_REDUCE);
    applyParryHeat(state, fb);
    expect(state.heatState.heat).toBeCloseTo(0.2, 10);
  });

  it('a plain parry never takes heat below 0', () => {
    const state = makeState();
    state.heatState.heat = 0.1;
    applyParryHeat(state, realParry(state));
    expect(state.heatState.heat).toBe(0);
  });
});

describe('M4-T1 applyParryHeat with handwritten feedback', () => {
  it('prefers setHeat over heatDelta when both are present', () => {
    const state = makeState();
    state.heatState.heat = 0.2;
    applyParryHeat(state, { type: 'perfect_parry', heatDelta: -0.3, setHeat: 0.85 });
    expect(state.heatState.heat).toBe(0.85);
  });

  it('ignores a non-negative heatDelta without setHeat', () => {
    const state = makeState();
    state.heatState.heat = 0.4;
    applyParryHeat(state, { type: 'perfect_parry', heatDelta: 0 });
    expect(state.heatState.heat).toBe(0.4);
  });
});
