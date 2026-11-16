import { describe, expect, it } from 'vitest';
import { ClockJitterMeter, FakeRoundClock } from './clock';
import { START_LEAD_MS } from './slice-config';

describe('FakeRoundClock', () => {
  it('converts performance timestamps relative to startPerf', () => {
    const clock = new FakeRoundClock(1000 + START_LEAD_MS);
    expect(clock.toRoundMs(1100)).toBe(0);
    expect(clock.toRoundMs(2100)).toBe(1000);
  });
});

describe('ClockJitterMeter', () => {
  it('returns p95 = 0 when perf and round advance identically', () => {
    const meter = new ClockJitterMeter(20);
    for (let i = 0; i < 20; i++) {
      meter.record(i * 16.7, i * 16.7);
    }
    expect(meter.p95()).toBeCloseTo(0, 9);
  });

  it('reports p95 >= 8 when one frame jumps by +8ms within <= 20 frames', () => {
    const meter = new ClockJitterMeter(20);
    let perf = 0;
    let round = 0;
    for (let i = 0; i < 20; i++) {
      perf += 16.7;
      round += i === 10 ? 16.7 + 8 : 16.7;
      meter.record(perf, round);
    }
    expect(meter.p95()).toBeGreaterThanOrEqual(8);
  });
});
