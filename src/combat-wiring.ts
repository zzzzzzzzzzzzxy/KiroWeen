import type { BattleFeedback, ZombieCombatView } from './combat/enemy';
import { reduceHeat, setHeat, type GameState } from './core/game-state';

export function zombieCombatView(
  state: GameState,
): ZombieCombatView & Required<Pick<ZombieCombatView, 'heat' | 'burnoutActive'>> {
  return {
    x: state.x,
    isParrying: state.isParrying,
    heat: state.heatState.heat,
    burnoutActive: state.burnoutActive,
  };
}

export function applyParryHeat(
  state: GameState,
  feedback: Extract<BattleFeedback, { type: 'perfect_parry' }>,
): void {
  if (feedback.setHeat !== undefined) {
    setHeat(state, feedback.setHeat);
  } else {
    reduceHeat(state, -feedback.heatDelta);
  }
}
