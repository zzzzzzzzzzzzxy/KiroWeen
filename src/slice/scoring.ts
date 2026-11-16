import { JUDGE_POINTS, sectionAt, type JudgePoint } from './chart';
import {
  CHAIN_GAP_MS,
  COMBO_MULT_MAX,
  COMBO_STEP,
  EARLY_PENALTY,
  GOOD_MS,
  GOOD_MULT,
  PERFECT_MS,
  PERFECT_MULT,
  ROUND_MS,
  SECTION_MULT,
} from './slice-config';

export type Judgement = 'perfect' | 'good' | 'early' | 'block' | 'chain' | 'miss';

export interface ScoreState {
  score: number;
  combo: number;
  maxCombo: number;
  claimed: boolean[];
  missed: boolean[];
  lastHitMs: number;
  chainStarted: boolean;
  counts: Record<Judgement, number>;
}

export interface HitJudgementResult {
  judgement: Judgement;
  points: number;
  combo: number;
}

export function createScoreState(): ScoreState {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    claimed: new Array<boolean>(JUDGE_POINTS.length).fill(false),
    missed: new Array<boolean>(JUDGE_POINTS.length).fill(false),
    lastHitMs: -Infinity,
    chainStarted: false,
    counts: {
      perfect: 0,
      good: 0,
      early: 0,
      block: 0,
      chain: 0,
      miss: 0,
    },
  };
}

export function comboMult(combo: number): number {
  return Math.min(COMBO_MULT_MAX, 1 + COMBO_STEP * Math.floor(combo / 10));
}

export function advance(s: ScoreState, roundMs: number): number[] {
  const newlyMissed: number[] = [];
  for (let i = 0; i < JUDGE_POINTS.length; i++) {
    const pt = JUDGE_POINTS[i];
    if (!s.claimed[i] && !s.missed[i] && pt.tMs + GOOD_MS < roundMs) {
      s.missed[i] = true;
      s.counts.miss += 1;
      s.combo = 0;
      newlyMissed.push(pt.id);
    }
  }
  return newlyMissed;
}

export function judgeHit(
  s: ScoreState,
  roundMs: number,
  crit: boolean,
  damage: number,
): HitJudgementResult | null {
  if (roundMs < 0 || roundMs >= ROUND_MS) {
    return null;
  }

  advance(s, roundMs);

  let best: JudgePoint | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < JUDGE_POINTS.length; i++) {
    if (s.claimed[i] || s.missed[i]) continue;
    const pt = JUDGE_POINTS[i];
    const dist = Math.abs(roundMs - pt.tMs);
    if (dist <= GOOD_MS && dist < bestDist) {
      bestDist = dist;
      best = pt;
    }
  }

  if (best !== null && best.section === 'rewind' && !crit) {
    s.counts.block += 1;
    return { judgement: 'block', points: 0, combo: s.combo };
  }

  let judgement: Judgement;
  let points: number;

  if (best !== null) {
    s.claimed[best.id] = true;
    s.combo += 1;
    judgement = bestDist <= PERFECT_MS ? 'perfect' : 'good';
    const mult = judgement === 'perfect' ? PERFECT_MULT : GOOD_MULT;
    points = damage * mult * SECTION_MULT[best.section] * comboMult(s.combo);
  } else {
    const sec = sectionAt(roundMs);
    if (sec === 'chain') {
      judgement = 'chain';
      if (!s.chainStarted || roundMs - s.lastHitMs <= CHAIN_GAP_MS) {
        s.combo += 1;
      } else {
        s.combo = 1;
      }
      s.chainStarted = true;
      points = damage * SECTION_MULT.chain * comboMult(s.combo);
    } else if (sec === 'rewind' && !crit) {
      s.counts.block += 1;
      return { judgement: 'block', points: 0, combo: s.combo };
    } else {
      judgement = 'early';
      s.combo = 0;
      points = -EARLY_PENALTY;
    }
  }

  s.score += points;
  s.lastHitMs = roundMs;
  s.maxCombo = Math.max(s.maxCombo, s.combo);
  s.counts[judgement] += 1;

  return { judgement, points, combo: s.combo };
}
