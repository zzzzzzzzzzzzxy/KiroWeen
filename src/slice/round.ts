import {
  advance,
  createScoreState,
  judgeHit,
  type HitJudgementResult,
  type ScoreState,
} from './scoring';
import { GOOD_MS, RESULT_LOCK_MS, ROUND_MS, STAKE_HP } from './slice-config';

export type RoundPhase = 'ready' | 'playing' | 'result';

export interface RoundState {
  phase: RoundPhase;
  startPerf: number;
  score: ScoreState;
  outcome: 'win' | 'lose' | null;
  endRoundMs: number;
  resultSincePerf: number;
}

export function createRound(): RoundState {
  return {
    phase: 'ready',
    startPerf: 0,
    score: createScoreState(),
    outcome: null,
    endRoundMs: 0,
    resultSincePerf: 0,
  };
}

export function startRound(r: RoundState, grabPerf: number): void {
  r.phase = 'playing';
  r.startPerf = grabPerf;
  r.score = createScoreState();
  r.outcome = null;
  r.endRoundMs = 0;
  r.resultSincePerf = 0;
}

export function canStartRound(r: RoundState, nowPerf: number): boolean {
  if (r.phase === 'ready') return true;
  if (r.phase === 'result') {
    return nowPerf - r.resultSincePerf >= RESULT_LOCK_MS;
  }
  return false;
}

export function onRoundHit(
  r: RoundState,
  roundMs: number,
  crit: boolean,
  damage: number,
  opts?: { earlyWin?: boolean; nowPerf?: number },
): HitJudgementResult | null {
  if (r.phase !== 'playing' || roundMs < 0 || roundMs >= ROUND_MS) {
    return null;
  }
  const res = judgeHit(r.score, roundMs, crit, damage);
  const earlyWin = opts?.earlyWin ?? true;
  if (earlyWin && r.score.score >= STAKE_HP) {
    r.phase = 'result';
    r.outcome = 'win';
    r.endRoundMs = roundMs;
    r.resultSincePerf = opts?.nowPerf ?? performance.now();
  }
  return res;
}

export function tickRound(
  r: RoundState,
  roundMs: number,
  nowPerf: number,
): number[] {
  if (r.phase !== 'playing') return [];
  const missed = advance(r.score, roundMs);
  if (roundMs >= ROUND_MS) {
    const tailMissed = advance(r.score, ROUND_MS + GOOD_MS + 1);
    for (let i = 0; i < tailMissed.length; i++) {
      missed.push(tailMissed[i]);
    }
    r.phase = 'result';
    r.outcome = r.score.score >= STAKE_HP ? 'win' : 'lose';
    r.endRoundMs = ROUND_MS;
    r.resultSincePerf = nowPerf;
  }
  return missed;
}

export function stakeHp(r: RoundState): number {
  return Math.max(0, Math.min(STAKE_HP, STAKE_HP - r.score.score));
}
