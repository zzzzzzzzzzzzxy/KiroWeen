import { describe, expect, it } from 'vitest';
import {
  applyRotation,
  createGameState,
  hitsPerSecond,
  type HitEvent,
} from './game-state';

const TWO_PI = 2 * Math.PI;
const framesToRad = (frames: number) => (frames / 12) * TWO_PI;

describe('game-state & hit detection', () => {
  const defaultBounds = { xMin: 0, xMax: 1000, stridePx: 10 };

  it('1 & 2. forward 1 rev then reverse 0.5 rev', () => {
    const s = createGameState(defaultBounds);
    expect(s.x).toBe(940);

    const hitsFwd: HitEvent[] = [];
    let t = 0;
    const stepFwd = TWO_PI / 360;
    for (let i = 0; i < 360; i++) {
      t += 5;
      hitsFwd.push(...applyRotation(s, stepFwd, t));
    }
    expect(hitsFwd).toHaveLength(1);
    expect(hitsFwd[0].crit).toBe(false);
    expect(hitsFwd[0].damage).toBe(10);
    expect(s.T).toBeCloseTo(12, 9);
    expect(s.x).toBe(1000);

    const hitsRev: HitEvent[] = [];
    const stepRev = -TWO_PI / 360;
    for (let i = 0; i < 180; i++) {
      t += 5;
      hitsRev.push(...applyRotation(s, stepRev, t));
    }
    expect(hitsRev).toHaveLength(1);
    expect(hitsRev[0].crit).toBe(true);
    expect(hitsRev[0].damage).toBe(20);
    expect(s.T).toBeCloseTo(6, 9);
    expect(s.x).toBeCloseTo(1000, 9);
  });

  it('3. lockMs prevents hits within 50ms', () => {
    const s = createGameState(defaultBounds);
    expect(applyRotation(s, framesToRad(6.9), -1000)).toEqual([]);

    const h1 = applyRotation(s, framesToRad(0.2), 0);
    const h2 = applyRotation(s, framesToRad(-0.2), 30);
    const h3 = applyRotation(s, framesToRad(0.2), 60);

    const all = [...h1, ...h2, ...h3];
    expect(all).toHaveLength(2);
    expect(all.every((h) => h.crit === false)).toBe(true);
  });

  it('4. ratchet clutch clamps xMax and immediately reverses on walk segment', () => {
    const s = createGameState(defaultBounds);
    applyRotation(s, TWO_PI, 100);
    expect(s.x).toBe(1000);

    const hits2 = applyRotation(s, TWO_PI, 200);
    expect(s.x).toBe(1000);
    expect(s.T).toBeCloseTo(24, 9);
    expect(hits2).toHaveLength(1);

    applyRotation(s, framesToRad(-6), 300);
    expect(s.x).toBe(1000);

    applyRotation(s, framesToRad(-6), 400);
    expect(s.x).toBeCloseTo(940, 9);
  });

  it('5. left boundary clamps x to xMin', () => {
    const s = createGameState({ xMin: 900, xMax: 1000, stridePx: 10 });
    expect(s.x).toBe(940);
    applyRotation(s, -2 * TWO_PI, 100);
    expect(s.x).toBe(900);
  });

  it('6. hit rate cap <= 20 hits per 1000ms half-open window', () => {
    const s = createGameState(defaultBounds);
    applyRotation(s, framesToRad(6.9), -1000);

    const hitTimes: number[] = [];
    for (let i = 0; i < 200; i++) {
      const time = i * 10;
      const dFrames = i % 2 === 0 ? 0.2 : -0.2;
      const hits = applyRotation(s, framesToRad(dFrames), time);
      for (const h of hits) hitTimes.push(h.time);
    }

    expect(hitTimes).toHaveLength(40);
    for (const start of hitTimes) {
      const inWindow = hitTimes.filter((ht) => ht >= start && ht < start + 1000);
      expect(inWindow.length).toBeLessThanOrEqual(20);
    }
  });

  it('7. hitsPerSecond counts strictly t > now - 1000', () => {
    const s = createGameState(defaultBounds);
    applyRotation(s, framesToRad(6.9), -1000);
    applyRotation(s, framesToRad(0.2), 0);
    applyRotation(s, framesToRad(-0.2), 500);
    expect(hitsPerSecond(s, 1000)).toBe(1);
  });
});
