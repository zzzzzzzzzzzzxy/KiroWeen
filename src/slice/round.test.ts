import { describe, expect, it } from 'vitest';
import { FRAMES_PER_REV } from '../config';
import { applyRotation, beginGrab, createGameState } from '../core/game-state';
import { computeLayout } from '../render/layout';
import {
  roundGoodT,
  roundIdleT,
  roundLazyT,
  roundSpamT,
} from './auto-paths';
import { FakeRoundClock } from './clock';
import {
  canStartRound,
  createRound,
  onRoundHit,
  startRound,
  tickRound,
} from './round';
import { ROUND_MS, START_LEAD_MS } from './slice-config';

function simulateRound(
  tFn: (u: number) => number,
  dtMs: number,
  earlyWin: boolean,
) {
  const layout = computeLayout(1280, 720);
  const state = createGameState(layout);
  const round = createRound();

  const grabPerf = 1000;
  state.grabbing = true;
  beginGrab(state, grabPerf);
  startRound(round, grabPerf);
  const clock = new FakeRoundClock(grabPerf + START_LEAD_MS);

  let prevT = 0;
  const endU = 30.2;
  const totalMs = (START_LEAD_MS / 1000 + endU) * 1000;

  for (let elapsed = dtMs; elapsed <= totalMs; elapsed += dtMs) {
    const perf = grabPerf + elapsed;
    const roundMs = clock.toRoundMs(perf);
    const u = roundMs / 1000;
    const curT = tFn(u);
    const dTheta = ((curT - prevT) / FRAMES_PER_REV) * 2 * Math.PI;
    prevT = curT;

    const hits = applyRotation(state, dTheta, perf);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      onRoundHit(round, clock.toRoundMs(hit.time), hit.crit, hit.damage, {
        earlyWin,
        nowPerf: perf,
      });
    }
    tickRound(round, roundMs, perf);
  }

  return round;
}

describe('round state machine', () => {
  it.each([4, 8.333, 16.667])(
    'roundGoodT (earlyWin=false, dt=%fms) achieves 22 perfect, 8 block, expected score/chain/maxCombo',
    (dt) => {
      const r = simulateRound(roundGoodT, dt, false);
      expect(r.outcome).toBe('win');
      expect(r.score.counts.perfect).toBe(22);
      expect(r.score.counts.block).toBe(8);
      expect(r.score.counts.miss).toBe(0);
      expect(r.score.counts.early).toBe(0);
      expect(r.score.score).toBeGreaterThanOrEqual(3097);
      expect(r.score.score).toBeLessThanOrEqual(3117);
      expect(r.score.counts.chain).toBeGreaterThanOrEqual(125);
      expect(r.score.counts.chain).toBeLessThanOrEqual(140);
      expect(r.score.maxCombo).toBeGreaterThanOrEqual(145);
      expect(r.score.maxCombo).toBeLessThanOrEqual(160);
    },
  );

  it('roundGoodT with earlyWin=true wins before ROUND_MS', () => {
    const r = simulateRound(roundGoodT, 4, true);
    expect(r.phase).toBe('result');
    expect(r.outcome).toBe('win');
    expect(r.endRoundMs).toBeLessThan(ROUND_MS);
  });

  it('roundSpamT loses with score in 600..720', () => {
    const r = simulateRound(roundSpamT, 4, false);
    expect(r.outcome).toBe('lose');
    expect(r.score.score).toBeGreaterThanOrEqual(600);
    expect(r.score.score).toBeLessThanOrEqual(720);
  });

  it('roundLazyT loses with score in 0..100', () => {
    const r = simulateRound(roundLazyT, 4, true);
    expect(r.outcome).toBe('lose');
    expect(r.score.score).toBeGreaterThanOrEqual(0);
    expect(r.score.score).toBeLessThanOrEqual(100);
  });

  it('roundIdleT loses with score 0 and 22 misses', () => {
    const r = simulateRound(roundIdleT, 4, true);
    expect(r.outcome).toBe('lose');
    expect(r.score.score).toBe(0);
    expect(r.score.counts.miss).toBe(22);
  });

  it('enforces roundMs boundaries [0, 30000)', () => {
    const r = createRound();
    startRound(r, 1000);
    expect(onRoundHit(r, -1, false, 10)).toBeNull();
    expect(onRoundHit(r, 30000, false, 10)).toBeNull();
    expect(onRoundHit(r, 29999.9, false, 10)).not.toBeNull();
  });

  it('locks restart for 1000ms after result and resets all score fields', () => {
    const r = createRound();
    startRound(r, 1000);
    onRoundHit(r, 923, false, 10);
    tickRound(r, ROUND_MS, 31100);
    expect(r.phase).toBe('result');
    expect(canStartRound(r, 31100 + 999)).toBe(false);
    expect(canStartRound(r, 31100 + 1000)).toBe(true);

    startRound(r, 32100);
    expect(r.phase).toBe('playing');
    expect(r.score.score).toBe(0);
    expect(r.score.combo).toBe(0);
    expect(r.score.claimed.every((v) => !v)).toBe(true);
    expect(r.score.missed.every((v) => !v)).toBe(true);
  });

  it('is deterministic across 10 consecutive runs', () => {
    const first = simulateRound(roundGoodT, 4, false);
    for (let i = 0; i < 9; i++) {
      const next = simulateRound(roundGoodT, 4, false);
      expect(next.score.score).toBe(first.score.score);
      expect(next.score.counts).toEqual(first.score.counts);
    }
  });
});
