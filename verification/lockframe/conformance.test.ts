import { describe, expect, it } from 'vitest';
import {
  BURNOUT_MS,
  DEMO_MOVE_FRAMES,
  DISCHARGE_BOUNDARY,
  FRAMES_PER_REV,
  HIT_BOUNDARY,
  INTERP_MAX_GAP_MS,
  LOCK_EPS_MS,
  LOCK_MS,
  OVERLOAD_HEAT_THRESHOLD,
  RIP_ARM_T,
  RIP_TRIGGER_T,
  SEAM_ARC_COOLDOWN_MS,
  SECOND_SAW_BOUNDARY,
} from '../../src/config';
import {
  applyDemoRotation,
  beginGrab,
  clearForDrafting,
  createGameState,
  endGrab,
  setBounds,
  type ActionEvent,
  type DemoModifiers,
} from '../../src/core/game-state';
import { crossingLines, walkOverlap } from '../../src/core/timeline';

const TWO_PI = 2 * Math.PI;
const framesToRad = (frames: number) => (frames / FRAMES_PER_REV) * TWO_PI;

function past(t: number, line: number): number {
  return t >= line ? 1 : 0;
}

function makeRng(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 0x100000000;
  };
}

function runConformingSession(seed: number, allowBackward: boolean): void {
  const rng = makeRng(seed);
  const bounds = { xMin: 0, xMax: 1000, stridePx: 10 };
  const s = createGameState(bounds);

  const modifiers: DemoModifiers = {
    hasSecondSawLine: (seed & 1) === 1,
    seamArcEnabled: (seed & 2) === 2,
    backstepMult: (seed & 4) === 4 ? 1.8 : 1.0,
    maxHeat: (seed & 8) === 8 ? 1.2 : 1.0,
  };

  let now = 0;
  s.grabbing = true;
  beginGrab(s, now);

  const net7 = new Map<number, number>();
  const net75 = new Map<number, number>();
  const net9 = new Map<number, number>();
  let last7Tc = -Infinity;
  let last75Tc = -Infinity;
  let last9ArcTc = -Infinity;
  const line7Times: number[] = [];
  const line75Times: number[] = [];
  const seamArcTimes: number[] = [];

  for (let step = 0; step < 120; step++) {
    const roll = rng();
    if (roll < 0.04) {
      if (s.grabbing) {
        endGrab(s);
      } else {
        now += Math.floor(rng() * 60);
        s.grabbing = true;
        beginGrab(s, now);
      }
      continue;
    }
    if (roll < 0.07) {
      const lo = Math.floor(rng() * 200);
      const hi = lo + 100 + Math.floor(rng() * 900);
      setBounds(s, { xMin: lo, xMax: hi, stridePx: 5 + Math.floor(rng() * 15) });
      expect(s.x).toBeGreaterThanOrEqual(s.xMin - 1e-9);
      expect(s.x).toBeLessThanOrEqual(s.xMax + 1e-9);
      continue;
    }
    if (!s.grabbing) {
      now += Math.floor(rng() * 60);
      s.grabbing = true;
      beginGrab(s, now);
    }

    const rDt = rng();
    const dt =
      allowBackward && rDt < 0.04
        ? -1
        : rDt < 0.14
          ? 0
          : rDt < 0.78
            ? 5 + rng() * 95
            : 105 + rng() * 1100;
    now += dt;

    const rMove = rng();
    let dFrames: number;
    if (rMove < 0.25) {
      const candidates = [6.9, 7, 7.2, 7.5, 7.8, 8.2, 9, 9.5, 6.2];
      const targetMod = candidates[Math.floor(rng() * candidates.length)];
      const curMod = ((s.T % FRAMES_PER_REV) + FRAMES_PER_REV) % FRAMES_PER_REV;
      dFrames = targetMod - curMod;
      if (dFrames > 5) dFrames -= FRAMES_PER_REV;
      if (dFrames < -5) dFrames += FRAMES_PER_REV;
    } else if (rMove < 0.7) {
      dFrames = (rng() - 0.5) * 4;
    } else {
      dFrames = (rng() - 0.5) * 11.5;
    }

    const prevSample = s.lastDemoSampleTime;
    const prevT = s.T;
    const prevX = s.x;
    const wasEmbedded = s.sawEmbedded;
    const maxHeat = modifiers.maxHeat ?? 1.0;
    const burnoutWasExpired = s.burnoutActive && now >= s.heatState.burnoutUntilMs;

    const events = applyDemoRotation(s, framesToRad(dFrames), now, modifiers);
    const b = s.T;
    const dT = b - prevT;
    const gap = now - prevSample;
    const canInterp =
      Number.isFinite(prevSample) && gap > 0 && gap <= INTERP_MAX_GAP_MS && b !== prevT;

    expect(s.frameIndex).toBeGreaterThanOrEqual(0);
    expect(s.frameIndex).toBeLessThan(FRAMES_PER_REV);
    expect(Number.isInteger(s.frameIndex)).toBe(true);

    expect(s.x).toBeGreaterThanOrEqual(s.xMin - 1e-9);
    expect(s.x).toBeLessThanOrEqual(s.xMax + 1e-9);

    const overlap = walkOverlap(prevT, b, DEMO_MOVE_FRAMES, FRAMES_PER_REV);
    if (overlap === 0) {
      expect(s.x).toBe(prevX);
    }

    for (let i = 1; i < events.length; i++) {
      expect(events[i].time).toBeGreaterThanOrEqual(events[i - 1].time - 1e-9);
    }

    for (const h of s.hitTimes) {
      expect(h).toBeGreaterThan(now - 1000 - 1e-9);
    }

    if (!allowBackward) {
      for (let i = 1; i < s.hitTimes.length; i++) {
        expect(s.hitTimes[i]).toBeGreaterThanOrEqual(s.hitTimes[i - 1] - 1e-9);
      }
    }

    for (const { dir, line } of crossingLines(prevT, b, HIT_BOUNDARY, FRAMES_PER_REV)) {
      net7.set(line, (net7.get(line) ?? 0) + dir);
    }
    for (const { dir, line } of crossingLines(prevT, b, SECOND_SAW_BOUNDARY, FRAMES_PER_REV)) {
      net75.set(line, (net75.get(line) ?? 0) + dir);
    }
    for (const { dir, line } of crossingLines(prevT, b, DISCHARGE_BOUNDARY, FRAMES_PER_REV)) {
      net9.set(line, (net9.get(line) ?? 0) + dir);
    }

    for (const [line, net] of net7) {
      if (Math.abs(b - line) > 1e-9) {
        expect(net).toBe(past(b, line) - past(0, line));
      }
    }
    for (const [line, net] of net75) {
      if (Math.abs(b - line) > 1e-9) {
        expect(net).toBe(past(b, line) - past(0, line));
      }
    }
    for (const [line, net] of net9) {
      if (Math.abs(b - line) > 1e-9) {
        expect(net).toBe(past(b, line) - past(0, line));
      }
    }

    const burnEvents = events.filter((e) => e.type === 'burnout');
    if (burnEvents.length > 0) {
      expect(s.burnoutActive).toBe(true);
    }

    if (s.burnoutActive) {
      const redEvents = events.filter(
        (e) => e.type === 'slash' || e.type === 'saw' || e.type === 'rip',
      );
      expect(redEvents).toEqual([]);
    }

    if (!s.burnoutActive) {
      const cs7 = crossingLines(prevT, b, HIT_BOUNDARY, FRAMES_PER_REV);
      const suppressedRev = wasEmbedded || events.some((e) => e.type === 'rip');
      for (const { dir, line } of cs7) {
        const tc = canInterp ? prevSample + ((line - prevT) / dT) * gap : now;
        const locked = tc - last7Tc < LOCK_MS - LOCK_EPS_MS;
        const suppressed = dir === -1 && suppressedRev;
        if (!locked && !suppressed) {
          if (line7Times.length > 0) {
            expect(tc - line7Times[line7Times.length - 1]).toBeGreaterThanOrEqual(
              LOCK_MS - 1e-4,
            );
          }
          line7Times.push(tc);
          last7Tc = tc;
        }
      }

      if (modifiers.hasSecondSawLine) {
        const cs75 = crossingLines(prevT, b, SECOND_SAW_BOUNDARY, FRAMES_PER_REV);
        for (const { line } of cs75) {
          const tc = canInterp ? prevSample + ((line - prevT) / dT) * gap : now;
          const locked = tc - last75Tc < LOCK_MS - LOCK_EPS_MS;
          if (!locked) {
            if (line75Times.length > 0) {
              expect(tc - line75Times[line75Times.length - 1]).toBeGreaterThanOrEqual(
                LOCK_MS - 1e-4,
              );
            }
            line75Times.push(tc);
            last75Tc = tc;
          }
        }
      }
    }

    const cs9 = crossingLines(prevT, b, DISCHARGE_BOUNDARY, FRAMES_PER_REV);
    const overloadEvents = events.filter((e) => e.type === 'overload');
    const seamArcEvents = events.filter((e) => e.type === 'seam_arc');
    if (cs9.length === 1) {
      expect(overloadEvents.length + seamArcEvents.length).toBeLessThanOrEqual(1);
    }
    for (const ev of seamArcEvents) {
      if (seamArcTimes.length > 0) {
        expect(ev.time - seamArcTimes[seamArcTimes.length - 1]).toBeGreaterThanOrEqual(
          SEAM_ARC_COOLDOWN_MS - 1e-4,
        );
      }
      seamArcTimes.push(ev.time);
    }

    if (modifiers.seamArcEnabled) {
      for (const { line } of cs9) {
        const tc = canInterp ? prevSample + ((line - prevT) / dT) * gap : now;
        const hitOverload = overloadEvents.some((e) => Math.abs(e.time - tc) <= 1e-6);
        const hitArc = seamArcEvents.some((e) => Math.abs(e.time - tc) <= 1e-6);
        expect(hitOverload && hitArc).toBe(false);
        if (!hitOverload && canInterp && tc - last9ArcTc >= SEAM_ARC_COOLDOWN_MS - LOCK_EPS_MS) {
          expect(hitArc).toBe(true);
        }
        if (hitArc) {
          last9ArcTc = tc;
        }
      }
    }

    if (burnoutWasExpired && burnEvents.length === 0) {
      expect(s.heatState.heat).toBeLessThanOrEqual(maxHeat);
    }
  }
}

describe('LockFrame conformance against applyDemoRotation & stepDemoRotation', () => {
  it('fuzzes 200 non-backward sessions preserving all formal invariants including HitTimesNonDecreasing', () => {
    for (let seed = 1; seed <= 200; seed++) {
      runConformingSession(seed * 97 + 13, false);
    }
  });

  it('fuzzes 200 sessions allowing -1ms backward samples preserving locks, cooldowns, and sliding window', () => {
    for (let seed = 201; seed <= 400; seed++) {
      runConformingSession(seed * 131 + 7, true);
    }
  });

  it('exact boundary landing yields OneHitPerCrossing across 7.0, 7.5, and 9.0', () => {
    const s = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    s.grabbing = true;
    beginGrab(s, 0);
    const e1 = applyDemoRotation(s, framesToRad(7), 100, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(e1.filter((e) => e.type === 'slash' || e.type === 'saw')).toHaveLength(1);

    const e2 = applyDemoRotation(s, framesToRad(0.5), 200, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(e2.filter((e) => e.type === 'saw')).toHaveLength(1);

    const e3 = applyDemoRotation(s, framesToRad(1.5), 350, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(e3.filter((e) => e.type === 'seam_arc')).toHaveLength(1);

    const e4 = applyDemoRotation(s, framesToRad(1), 500, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(e4).toEqual([]);
  });

  it('NoLostHit on 7.0, 7.5, and 9.0 seam_arc after skipped crossings and overload', () => {
    const s7 = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    s7.grabbing = true;
    beginGrab(s7, 0);
    applyDemoRotation(s7, framesToRad(6.8), 10);
    expect(applyDemoRotation(s7, framesToRad(0.4), 20)).toHaveLength(1);
    expect(applyDemoRotation(s7, framesToRad(-0.4), 40)).toEqual([]);
    const recover7 = applyDemoRotation(s7, framesToRad(0.4), 100);
    expect(recover7.filter((e) => e.type === 'slash' || e.type === 'saw')).toHaveLength(1);

    const s75 = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    s75.grabbing = true;
    beginGrab(s75, 0);
    applyDemoRotation(s75, framesToRad(7.3), 10, { hasSecondSawLine: true });
    expect(applyDemoRotation(s75, framesToRad(0.4), 20, { hasSecondSawLine: true })).toHaveLength(
      1,
    );
    expect(applyDemoRotation(s75, framesToRad(-0.4), 40, { hasSecondSawLine: true })).toEqual([]);
    const recover75 = applyDemoRotation(s75, framesToRad(0.4), 100, { hasSecondSawLine: true });
    expect(recover75.filter((e) => e.type === 'saw')).toHaveLength(1);

    const s9 = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    s9.grabbing = true;
    beginGrab(s9, 0);
    s9.heatState.heat = OVERLOAD_HEAT_THRESHOLD;
    applyDemoRotation(s9, framesToRad(8.8), 10, { seamArcEnabled: true });
    const overloadStep = applyDemoRotation(s9, framesToRad(0.4), 20, { seamArcEnabled: true });
    expect(overloadStep.map((e) => e.type)).toEqual(['overload']);
    expect(s9.lastSeamArcMs).toBe(-Infinity);
    const arcAfterOverload = applyDemoRotation(s9, framesToRad(-0.4), 60, { seamArcEnabled: true });
    expect(arcAfterOverload.map((e) => e.type)).toEqual(['seam_arc']);
    const cooledArc = applyDemoRotation(s9, framesToRad(0.4), 100, { seamArcEnabled: true });
    expect(cooledArc).toEqual([]);
    const stillCooled = applyDemoRotation(s9, framesToRad(-0.4), 150, { seamArcEnabled: true });
    expect(stillCooled).toEqual([]);
    const uncooledArc = applyDemoRotation(s9, framesToRad(0.4), 200, { seamArcEnabled: true });
    expect(uncooledArc.map((e) => e.type)).toEqual(['seam_arc']);
    expect(Math.abs(SEAM_ARC_COOLDOWN_MS)).toBe(120);
  });

  it('locks, cooldowns, bounds, window prune, sorting, Burnout isolation, and Option A counterexamples', () => {
    const sLock = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sLock.grabbing = true;
    beginGrab(sLock, 0);
    applyDemoRotation(sLock, framesToRad(6.8), 0, { hasSecondSawLine: true });
    const h7a = applyDemoRotation(sLock, framesToRad(0.4), 20, { hasSecondSawLine: true });
    const h7b = applyDemoRotation(sLock, framesToRad(-0.4), 30, { hasSecondSawLine: true });
    expect(h7a).toHaveLength(1);
    expect(h7b).toEqual([]);
    const h75a = applyDemoRotation(sLock, framesToRad(0.8), 40, { hasSecondSawLine: true });
    const h75b = applyDemoRotation(sLock, framesToRad(-0.4), 50, { hasSecondSawLine: true });
    expect(h75a.filter((e) => e.type === 'saw')).toHaveLength(1);
    expect(h75b).toEqual([]);

    const sMove = createGameState({ xMin: 10, xMax: 20, stridePx: 10 });
    sMove.x = 15;
    sMove.grabbing = true;
    beginGrab(sMove, 0);
    applyDemoRotation(sMove, framesToRad(5), 20);
    expect(sMove.x).toBe(20);
    applyDemoRotation(sMove, framesToRad(4), 40);
    expect(sMove.x).toBe(20);
    applyDemoRotation(sMove, framesToRad(-12), 60);
    expect(sMove.x).toBe(10);

    const sBurn = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sBurn.grabbing = true;
    beginGrab(sBurn, 0);
    sBurn.burnoutActive = true;
    sBurn.heatState.burnoutUntilMs = BURNOUT_MS;
    sBurn.heatState.heat = sBurn.heatState.maxHeat;
    sBurn.sawEmbedded = true;
    applyDemoRotation(sBurn, framesToRad(6.8), 10, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    const duringBurn = applyDemoRotation(sBurn, framesToRad(2.5), 30, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(duringBurn.map((e) => e.type)).toEqual(['seam_arc']);

    const sOrder = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sOrder.grabbing = true;
    beginGrab(sOrder, 0);
    applyDemoRotation(sOrder, framesToRad(9.5), 0, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    beginGrab(sOrder, 200);
    const revEvents: ActionEvent[] = applyDemoRotation(sOrder, framesToRad(-3), 240, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(revEvents.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < revEvents.length; i++) {
      expect(revEvents[i].time).toBeGreaterThanOrEqual(revEvents[i - 1].time - 1e-9);
    }

    applyDemoRotation(sOrder, framesToRad(1), 1500, {
      hasSecondSawLine: true,
      seamArcEnabled: true,
    });
    expect(sOrder.hitTimes.every((t) => t > 500)).toBe(true);

    const sEq = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sEq.grabbing = true;
    beginGrab(sEq, 0);
    sEq.heatState.heat = 0.7;
    applyDemoRotation(sEq, framesToRad(9.2), 200);
    expect(sEq.hitTimes).toEqual([200, 200]);

    const sBack = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sBack.grabbing = true;
    beginGrab(sBack, 0);
    expect(RIP_ARM_T).toBeLessThan(DISCHARGE_BOUNDARY);
    expect(RIP_TRIGGER_T).toBeLessThan(HIT_BOUNDARY);
    applyDemoRotation(sBack, framesToRad(7.9), 200);
    applyDemoRotation(sBack, framesToRad(-1.8), 199);
    expect(sBack.hitTimes).toEqual([200, 199]);

    const sReset = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sReset.grabbing = true;
    beginGrab(sReset, 0);
    clearForDrafting(sReset);
    expect(sReset.burnoutActive).toBe(false);
    expect(sReset.sawEmbedded).toBe(false);
  });
});
