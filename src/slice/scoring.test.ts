import { describe, expect, it } from 'vitest';
import { JUDGE_POINTS } from './chart';
import { advance, comboMult, createScoreState, judgeHit } from './scoring';
import { BAR_MS } from './slice-config';

const P0 = JUDGE_POINTS[0].tMs;
const R0 = JUDGE_POINTS.find((p) => p.section === 'rewind')!.tMs;

describe('scoring', () => {
  it('judges timing windows symmetrically around P0', () => {
    const s1 = createScoreState();
    expect(judgeHit(s1, P0 + 40, false, 10)?.judgement).toBe('perfect');

    const s2 = createScoreState();
    expect(judgeHit(s2, P0 + 41, false, 10)?.judgement).toBe('good');

    const s3 = createScoreState();
    expect(judgeHit(s3, P0 + 90, false, 10)?.judgement).toBe('good');

    const s4 = createScoreState();
    const r4 = judgeHit(s4, P0 + 91, false, 10);
    expect(r4?.judgement).toBe('early');
    expect(s4.score).toBe(-5);

    const s5 = createScoreState();
    expect(judgeHit(s5, P0 - 40, false, 10)?.judgement).toBe('perfect');

    const s6 = createScoreState();
    expect(judgeHit(s6, P0 - 91, false, 10)?.judgement).toBe('early');
  });

  it('claims a judge point only once; second hit at P0 is early', () => {
    const s = createScoreState();
    expect(judgeHit(s, P0, false, 10)?.judgement).toBe('perfect');
    expect(judgeHit(s, P0, false, 10)?.judgement).toBe('early');
  });

  it('computes perfect score for normal (45) and crit (90)', () => {
    const sNorm = createScoreState();
    const rNorm = judgeHit(sNorm, P0, false, 10);
    expect(rNorm?.points).toBe(45);

    const sCrit = createScoreState();
    const rCrit = judgeHit(sCrit, P0, true, 20);
    expect(rCrit?.points).toBe(90);
  });

  it('computes comboMult correctly with cap at 2.0', () => {
    expect(comboMult(9)).toBeCloseTo(1, 9);
    expect(comboMult(10)).toBeCloseTo(1.1, 9);
    expect(comboMult(100)).toBeCloseTo(2, 9);
    expect(comboMult(500)).toBeCloseTo(2, 9);
  });

  it('blocks normal hits at R0 without claiming R0, then crit hits perfect', () => {
    const s = createScoreState();
    for (const pt of JUDGE_POINTS) {
      if (pt.tMs < R0) s.claimed[pt.id] = true;
    }
    s.score = 100;
    s.combo = 5;
    const b = judgeHit(s, R0, false, 10);
    expect(b?.judgement).toBe('block');
    expect(s.score).toBe(100);
    expect(s.combo).toBe(5);
    expect(s.counts.block).toBe(1);

    const p = judgeHit(s, R0 + 30, true, 20);
    expect(p?.judgement).toBe('perfect');
    expect(s.combo).toBe(6);
  });

  it('blocks normal hits far from points in rewind, but marks crit far from points as early', () => {
    const s = createScoreState();
    const farRewind = R0 + 250;
    expect(judgeHit(s, farRewind, false, 10)?.judgement).toBe('block');
    expect(judgeHit(s, farRewind, true, 20)?.judgement).toBe('early');
  });

  it('chains in chain section: keeps combo within 120ms, resets to 1 at 121ms', () => {
    const s = createScoreState();
    const t0 = 8 * BAR_MS + 100;
    for (const pt of JUDGE_POINTS) {
      if (pt.tMs < t0) s.claimed[pt.id] = true;
    }
    s.combo = 4;
    const r1 = judgeHit(s, t0, false, 10);
    expect(r1?.judgement).toBe('chain');
    expect(r1?.combo).toBe(5);
    expect(r1?.points).toBeCloseTo(10 * 0.25 * comboMult(5), 9);

    const r2 = judgeHit(s, t0 + 120, false, 10);
    expect(r2?.combo).toBe(6);

    const r3 = judgeHit(s, t0 + 120 + 121, false, 10);
    expect(r3?.combo).toBe(1);
    expect(r3?.points).toBeCloseTo(10 * 0.25 * comboMult(1), 9);
  });

  it('advance marks P0 missed at P0 + 91 and resets combo, but not at P0 + 90', () => {
    const s = createScoreState();
    s.combo = 3;
    expect(advance(s, P0 + 90)).toEqual([]);
    expect(s.combo).toBe(3);

    expect(advance(s, P0 + 91)).toEqual([0]);
    expect(s.missed[0]).toBe(true);
    expect(s.counts.miss).toBe(1);
    expect(s.combo).toBe(0);
  });

  it('judgeHit calls advance first, resetting combo before judging P1 when P0 was missed', () => {
    const s = createScoreState();
    s.combo = 5;
    const r = judgeHit(s, JUDGE_POINTS[1].tMs, false, 10);
    expect(r?.judgement).toBe('perfect');
    expect(r?.combo).toBe(1);
    expect(s.counts.miss).toBe(1);
  });
});
