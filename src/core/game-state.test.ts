import { describe, expect, it } from 'vitest';
import {
  BAR_MS,
  BURNOUT_MS,
  HEAT_GAIN_PER_RAD,
  HEAT_MAX_SUPERCONDUCT,
  MOTOR_MAX_DT_S,
  OMEGA_0,
} from '../config';
import {
  applyDemoRotation,
  applyRotation,
  beginGrab,
  createGameState,
  endGrab,
  hitsPerSecond,
  tickMotor,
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

  it('3. lockMs prevents hits within 50ms (using interpolated crossing time)', () => {
    const s = createGameState(defaultBounds);
    expect(applyRotation(s, framesToRad(6.9), -1000)).toEqual([]);

    const h1 = applyRotation(s, framesToRad(0.2), 0);
    const h2 = applyRotation(s, framesToRad(-0.2), 30);
    const h3 = applyRotation(s, framesToRad(0.2), 80);

    const all = [...h1, ...h2, ...h3];
    expect(all).toHaveLength(2);
    expect(all.every((h) => h.crit === false)).toBe(true);
    expect(h1[0].time).toBe(0);
    expect(h3[0].time).toBeCloseTo(55, 9);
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

  it('8. interpolates exact crossing timestamp within INTERP_MAX_GAP_MS', () => {
    const s = createGameState(defaultBounds);
    beginGrab(s, 0);
    expect(applyRotation(s, framesToRad(6.5), 0)).toEqual([]);
    const hits = applyRotation(s, framesToRad(1), 100);
    expect(hits).toHaveLength(1);
    expect(hits[0].time).toBeCloseTo(50, 6);
  });

  it('9. baby scratch hit rate is independent of input sampling rate (R5.7)', () => {
    const dts = [4, 8.333, 16.667];
    for (const dt of dts) {
      const s = createGameState(defaultBounds);
      applyRotation(s, framesToRad(7), -1000);
      beginGrab(s, 0);

      const hitTimes: number[] = [];
      for (let tMs = dt; tMs <= 3000; tMs += dt) {
        const tSec = tMs / 1000;
        const targetT = 7 + 0.4 * Math.sin(2 * Math.PI * 9.25 * tSec);
        const hits = applyRotation(s, framesToRad(targetT - s.T), tMs);
        for (const h of hits) {
          hitTimes.push(h.time);
        }
      }

      for (let now = 1500; now <= 2500; now += 50) {
        const count = hitTimes.filter((ht) => ht > now - 1000 && ht <= now).length;
        expect(count).toBeGreaterThanOrEqual(18);
        expect(count).toBeLessThanOrEqual(20);
      }
    }
  });
});

describe('demo 4-sector, motor, heat & parry state', () => {
  const bounds = { xMin: 0, xMax: 1000, stridePx: 10 };

  it('1. tickMotor advances at 130 BPM (OMEGA_0) when !grabbing and brakes when grabbing or paused', () => {
    const s = createGameState(bounds);
    const stepMs = 20;
    const steps = Math.floor(BAR_MS / stepMs);
    for (let i = 1; i <= steps; i++) {
      tickMotor(s, stepMs / 1000, i * stepMs, false);
    }
    const remainderSec = (BAR_MS - steps * stepMs) / 1000;
    if (remainderSec > 0) {
      tickMotor(s, remainderSec, BAR_MS, false);
    }
    expect(s.T).toBeCloseTo(12, 4);
    expect(s.theta).toBeCloseTo(TWO_PI, 4);
    expect(s.omega).toBeCloseTo(OMEGA_0, 6);

    // Large dt is clamped to MOTOR_MAX_DT_S (0.05s)
    const s2 = createGameState(bounds);
    tickMotor(s2, 0.5, 500, false);
    expect(s2.theta).toBeCloseTo(OMEGA_0 * MOTOR_MAX_DT_S, 9);

    // Clutch brake when grabbing
    const thetaBeforeGrab = s2.theta;
    s2.grabbing = true;
    tickMotor(s2, 0.04, 540, false);
    expect(s2.theta).toBe(thetaBeforeGrab);
    expect(s2.omega).toBe(0);

    // Paused freezes theta & heat
    const s3 = createGameState(bounds);
    s3.heatState.heat = 0.5;
    tickMotor(s3, 0.04, 100, true);
    expect(s3.theta).toBe(0);
    expect(s3.heatState.heat).toBe(0.5);
    expect(s3.omega).toBe(0);
  });

  it('2. green sector (0..4) forward/reverse movement & Patch #4 backstepMult', () => {
    const s = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    s.x = 500;
    s.grabbing = true;
    beginGrab(s, 0);

    applyDemoRotation(s, framesToRad(5), 50);
    expect(s.x).toBeCloseTo(550, 6);

    applyDemoRotation(s, framesToRad(7), 100);
    expect(s.x).toBeCloseTo(550, 6); // 5..12 moves 0

    // Reverse 5 -> 0 in green: -5 * 0.7 * 10 = -35
    const sRev = createGameState({ xMin: 0, xMax: 1000, stridePx: 10 });
    sRev.x = 500;
    sRev.grabbing = true;
    beginGrab(sRev, 0);
    applyDemoRotation(sRev, framesToRad(5), 20);
    expect(sRev.x).toBeCloseTo(550, 6);
    applyDemoRotation(sRev, framesToRad(-5), 40);
    expect(sRev.x).toBeCloseTo(515, 6);

    // With backstepMult = 1.8: -5 * 0.7 * 1.8 * 10 = -63
    applyDemoRotation(sRev, framesToRad(5), 60);
    expect(sRev.x).toBeCloseTo(565, 6);
    applyDemoRotation(sRev, framesToRad(-5), 80, { backstepMult: 1.8 });
    expect(sRev.x).toBeCloseTo(502, 6);

    // Clamp to [xMin, xMax]
    const sClamp = createGameState({ xMin: 100, xMax: 120, stridePx: 10 });
    sClamp.grabbing = true;
    beginGrab(sClamp, 0);
    applyDemoRotation(sClamp, framesToRad(5), 20);
    expect(sClamp.x).toBe(120);
    applyDemoRotation(sClamp, framesToRad(-5), 40);
    expect(sClamp.x).toBe(100);
  });

  it('3. blue sector (5..6) Parry Stance: |ω| < 0.5 vs <= 150ms grace', () => {
    // Auto-spin through 5..6 never triggers Parry
    const auto = createGameState(bounds);
    for (let t = 20; t <= 1200; t += 20) {
      tickMotor(auto, 0.02, t, false);
      expect(auto.isParrying).toBe(false);
    }

    // Fast swipe into frame 5: grace <= 150ms, then false while still fast
    const s = createGameState(bounds);
    s.grabbing = true;
    beginGrab(s, 0);
    applyDemoRotation(s, framesToRad(4.8), 10);
    expect(s.isParrying).toBe(false);

    applyDemoRotation(s, framesToRad(0.5), 20); // enter frame 5 at t=20
    expect(s.frameIndex).toBe(5);
    expect(s.isParrying).toBe(true);

    // Still swiping fast inside frame 5 at t=120 (100ms elapsed <= 150ms)
    applyDemoRotation(s, framesToRad(0.2), 120);
    expect(s.isParrying).toBe(true);

    // Fast swipe at t=180 (160ms elapsed > 150ms, |ω| > 0.5) -> false
    applyDemoRotation(s, framesToRad(0.3), 180);
    expect(Math.abs(s.omega)).toBeGreaterThanOrEqual(0.5);
    expect(s.isParrying).toBe(false);

    // Holding still -> tickMotor decays omega to 0 after >30ms -> isParrying stays true
    tickMotor(s, 0.04, 220, false);
    expect(s.omega).toBe(0);
    expect(s.isParrying).toBe(true);
    tickMotor(s, 0.05, 520, false);
    expect(s.isParrying).toBe(true);

    // Leaving into frame 7 clears isParrying
    applyDemoRotation(s, framesToRad(1.5), 540);
    expect(s.frameIndex).toBe(7);
    expect(s.isParrying).toBe(false);

    // Releasing clears isParrying even in frame 5
    applyDemoRotation(s, framesToRad(-1.5), 560);
    expect(s.frameIndex).toBe(5);
    expect(s.isParrying).toBe(true);
    endGrab(s);
    expect(s.isParrying).toBe(false);
  });

  it('4. red sector (7..8) Cleave (12), Chainsaw (6) with 50ms lock, and Patch #1 dual line (7.5)', () => {
    const s = createGameState(bounds);
    s.grabbing = true;
    beginGrab(s, 0);
    applyDemoRotation(s, framesToRad(6.8), 10);
    const first = applyDemoRotation(s, framesToRad(0.4), 20);
    expect(first).toHaveLength(1);
    expect(first[0].type).toBe('slash');
    expect(first[0].baseDamage).toBe(12);
    expect(first[0].isCrit).toBe(false);
    expect(first[0].isRanged).toBe(false);

    // Oscillating 6.9 <-> 7.1 every 10ms emits 'saw' capped at <= 20 Hits/s without burning out
    const sOsc = createGameState(bounds);
    sOsc.grabbing = true;
    beginGrab(sOsc, -1000);
    applyDemoRotation(sOsc, framesToRad(6.9), -500);
    let oscHits = 0;
    for (let i = 0; i < 100; i++) {
      const t = i * 10;
      const target = i % 2 === 0 ? 7.1 : 6.9;
      const evs = applyDemoRotation(sOsc, framesToRad(target - sOsc.T), t);
      for (const ev of evs) {
        if (ev.type === 'slash' || ev.type === 'saw') oscHits += 1;
      }
    }
    expect(oscHits).toBeLessThanOrEqual(20);
    expect(oscHits).toBeGreaterThanOrEqual(15);

    // Patch #1 dual line (7.5) reaches 30+ Hits/s across 6.95 <-> 7.55 (28ms half-cycle = ~56ms period)
    const sDualBurst = createGameState(bounds);
    sDualBurst.grabbing = true;
    beginGrab(sDualBurst, -1000);
    applyDemoRotation(sDualBurst, framesToRad(6.95), -500);
    let burstHits = 0;
    for (let i = 0; i < 18; i++) {
      const t = i * 28; // 0..476ms (< 500ms, before burnout)
      const target = i % 2 === 0 ? 7.55 : 6.95;
      const evs = applyDemoRotation(
        sDualBurst,
        framesToRad(target - sDualBurst.T),
        t,
        { hasSecondSawLine: true },
      );
      for (const ev of evs) {
        if (ev.type === 'slash' || ev.type === 'saw') burstHits += 1;
      }
    }
    expect(burstHits).toBeGreaterThanOrEqual(16); // >= 32 Hits/s burst rate

    const sDual = createGameState(bounds);
    sDual.grabbing = true;
    beginGrab(sDual, -1000);
    applyDemoRotation(sDual, framesToRad(6.95), -500);
    let dualHits = 0;
    for (let i = 0; i < 36; i++) {
      const t = i * 28; // 0..980ms
      const target = i % 2 === 0 ? 7.55 : 6.95;
      const evs = applyDemoRotation(sDual, framesToRad(target - sDual.T), t, {
        hasSecondSawLine: true,
        maxHeat: 3.0,
      });
      for (const ev of evs) {
        if (ev.type === 'slash' || ev.type === 'saw') dualHits += 1;
      }
    }
    expect(dualHits).toBeGreaterThanOrEqual(30);
  });

  it('5. reverse Draw-Slash (T >= 7.8 -> T <= 6.2) sawEmbedded edge cases & wrap-around', () => {
    // 6.5 -> 7.7 -> 6.0 does NOT emit 'rip'
    const s1 = createGameState(bounds);
    s1.grabbing = true;
    beginGrab(s1, 0);
    applyDemoRotation(s1, framesToRad(6.5), 10);
    applyDemoRotation(s1, framesToRad(1.2), 20); // 7.7
    expect(s1.sawEmbedded).toBe(false);
    const ev1 = applyDemoRotation(s1, framesToRad(-1.7), 30); // 6.0
    expect(ev1.some((e) => e.type === 'rip')).toBe(false);

    // 6.5 -> 7.8 -> 6.2 (exact boundary!) emits 'rip' and clears sawEmbedded
    const s2 = createGameState(bounds);
    s2.grabbing = true;
    beginGrab(s2, 0);
    applyDemoRotation(s2, framesToRad(6.5), 10);
    applyDemoRotation(s2, framesToRad(1.3), 20); // 7.8
    expect(s2.sawEmbedded).toBe(true);
    const ev2 = applyDemoRotation(s2, framesToRad(-1.6), 30); // 6.2
    const rips2 = ev2.filter((e) => e.type === 'rip');
    expect(rips2).toHaveLength(1);
    expect(rips2[0]).toMatchObject({
      type: 'rip',
      baseDamage: 30,
      isCrit: true,
      shattersShield: true,
    });
    expect(s2.sawEmbedded).toBe(false);
    // No stray 'saw' emitted at 7.0 during armed pullback
    expect(ev2.some((e) => e.type === 'saw')).toBe(false);
    // Pulling further 6.2 -> 6.1 does not double trigger
    const ev2b = applyDemoRotation(s2, framesToRad(-0.1), 40);
    expect(ev2b.some((e) => e.type === 'rip')).toBe(false);

    // Wrap-around: T = 12 -> 19.9 -> 18.1 emits 'rip'
    const s3 = createGameState(bounds);
    s3.grabbing = true;
    beginGrab(s3, 0);
    applyDemoRotation(s3, framesToRad(12), 10);
    applyDemoRotation(s3, framesToRad(7.9), 20);
    expect(s3.sawEmbedded).toBe(true);
    const ev3 = applyDemoRotation(s3, framesToRad(-1.8), 30);
    expect(ev3.filter((e) => e.type === 'rip')).toHaveLength(1);

    // Disarm on purple entry: 7.0 -> 8.2 -> 9.1 -> 6.0 does NOT emit 'rip'
    const s4 = createGameState(bounds);
    s4.grabbing = true;
    beginGrab(s4, 0);
    applyDemoRotation(s4, framesToRad(7.0), 10);
    applyDemoRotation(s4, framesToRad(1.2), 20); // 8.2
    expect(s4.sawEmbedded).toBe(true);
    applyDemoRotation(s4, framesToRad(0.9), 30); // 9.1
    expect(s4.sawEmbedded).toBe(false);
    const ev4 = applyDemoRotation(s4, framesToRad(-3.1), 40); // 6.0
    expect(ev4.some((e) => e.type === 'rip')).toBe(false);

    // Continuous reverse from purple 10.0 -> 8.0 -> 6.0 does NOT emit 'rip'
    const s5 = createGameState(bounds);
    s5.grabbing = true;
    beginGrab(s5, 0);
    applyDemoRotation(s5, framesToRad(10.0), 10);
    applyDemoRotation(s5, framesToRad(-2.0), 20); // 8.0
    expect(s5.sawEmbedded).toBe(false);
    const ev5 = applyDemoRotation(s5, framesToRad(-2.0), 30); // 6.0
    expect(ev5.some((e) => e.type === 'rip')).toBe(false);
  });

  it('6. purple sector (9..11) 3x cooling, 8 -> 9 Overload Burst [0.75, maxHeat), & Patch #3 seam_arc', () => {
    // Heating in red vs zero gain in 0..6 and 9..11
    const s = createGameState(bounds);
    s.grabbing = true;
    beginGrab(s, 0);
    applyDemoRotation(s, framesToRad(6.0), 10);
    expect(s.heatState.heat).toBe(0);

    applyDemoRotation(s, framesToRad(1.0), 20); // 6 -> 7 (zero red overlap)
    expect(s.heatState.heat).toBe(0);

    const redRad = framesToRad(1.5); // 7.0 -> 8.5
    applyDemoRotation(s, redRad, 30);
    expect(s.heatState.heat).toBeCloseTo(redRad * HEAT_GAIN_PER_RAD, 9);

    applyDemoRotation(s, framesToRad(0.5), 40); // 8.5 -> 9.0
    const heatAt9 = s.heatState.heat;
    applyDemoRotation(s, framesToRad(1.0), 50); // 9.0 -> 10.0 (zero gain)
    expect(s.heatState.heat).toBeCloseTo(heatAt9, 9);

    // Cooling via tickMotor stepped in 0.04s frames over 0.4s total
    const sCool = createGameState(bounds);
    sCool.grabbing = true;
    sCool.heatState.heat = 0.8;
    sCool.frameIndex = 2; // 0..6: 0.25 * 0.4 = 0.10
    for (let i = 1; i <= 10; i++) tickMotor(sCool, 0.04, i * 40, false);
    expect(sCool.heatState.heat).toBeCloseTo(0.7, 9);

    sCool.frameIndex = 7; // 7..8: 0.05 * 0.4 = 0.02
    for (let i = 1; i <= 10; i++) tickMotor(sCool, 0.04, 400 + i * 40, false);
    expect(sCool.heatState.heat).toBeCloseTo(0.68, 9);

    sCool.frameIndex = 10; // 9..11: 0.75 * 0.4 = 0.30
    for (let i = 1; i <= 10; i++) tickMotor(sCool, 0.04, 800 + i * 40, false);
    expect(sCool.heatState.heat).toBeCloseTo(0.38, 9);

    // Crossing 8 -> 9 with heat = 0.80 emits 'discharge' and resets heat = 0
    const sBurst = createGameState(bounds);
    sBurst.grabbing = true;
    beginGrab(sBurst, 0);
    applyDemoRotation(sBurst, framesToRad(8.5), 10);
    sBurst.heatState.heat = 0.80;
    const evBurst = applyDemoRotation(sBurst, framesToRad(0.6), 20); // 8.5 -> 9.1
    expect(evBurst).toHaveLength(1);
    expect(evBurst[0]).toMatchObject({
      type: 'discharge',
      baseDamage: 45,
      isCrit: true,
      isRanged: true,
    });
    expect(sBurst.heatState.heat).toBe(0);

    // Crossing 8 -> 9 with heat = 0.74 emits nothing
    const sLow = createGameState(bounds);
    sLow.grabbing = true;
    beginGrab(sLow, 0);
    applyDemoRotation(sLow, framesToRad(8.8), 10);
    sLow.heatState.heat = 0.70; // + 0.2*2π/12*0.16 ≈ 0.7168 < 0.75
    const evLow = applyDemoRotation(sLow, framesToRad(0.3), 20);
    expect(evLow).toEqual([]);

    // Patch #3 seamArcEnabled: crossing 9.0 in either direction at low heat with 120ms cooldown
    const sSeam = createGameState(bounds);
    sSeam.grabbing = true;
    beginGrab(sSeam, 0);
    applyDemoRotation(sSeam, framesToRad(8.8), 10);
    sSeam.heatState.heat = 0.1;
    const seam1 = applyDemoRotation(sSeam, framesToRad(0.4), 100, {
      seamArcEnabled: true,
    });
    expect(seam1).toHaveLength(1);
    expect(seam1[0]).toMatchObject({
      type: 'seam_arc',
      baseDamage: 15,
      isRanged: true,
    });
    // Within 120ms cooldown -> blocked
    const seamBlocked = applyDemoRotation(sSeam, framesToRad(-0.4), 150, {
      seamArcEnabled: true,
    });
    expect(seamBlocked).toEqual([]);
    // After 120ms cooldown -> fires
    const seam2 = applyDemoRotation(sSeam, framesToRad(0.4), 250, {
      seamArcEnabled: true,
    });
    expect(seam2).toHaveLength(1);
    expect(seam2[0].type).toBe('seam_arc');
  });

  it('7. 1500ms Burnout lockout & Patch #6 maxHeat = 1.2', () => {
    const s = createGameState(bounds);
    s.grabbing = true;
    beginGrab(s, 0);
    applyDemoRotation(s, framesToRad(7.2), 10);
    s.heatState.heat = 0.98;
    s.sawEmbedded = true;

    const burnEvents = applyDemoRotation(s, framesToRad(1.0), 100); // triggers burnout
    expect(burnEvents.some((e) => e.type === 'burnout')).toBe(true);
    expect(s.heatState.heat).toBe(1.0);
    expect(s.burnoutActive).toBe(true);
    expect(s.sawEmbedded).toBe(false);
    expect(s.heatState.burnoutUntilMs).toBe(100 + BURNOUT_MS);

    // During lockout [100, 1599]: slash/saw/rip/discharge suppressed & heat stays 1.0
    tickMotor(s, 0.05, 500, false);
    expect(s.heatState.heat).toBe(1.0);
    expect(s.burnoutActive).toBe(true);
    const lockedEvs = applyDemoRotation(s, framesToRad(-1.5), 600); // across 7.0
    expect(lockedEvs).toEqual([]);
    const lockedSlash = applyDemoRotation(s, framesToRad(2.5), 700); // 6.7 -> 9.2
    expect(lockedSlash).toEqual([]);

    // At 100 + 1500 = 1600ms: burnout clears and heat resets to 0
    tickMotor(s, 0.02, 100 + BURNOUT_MS, false);
    expect(s.burnoutActive).toBe(false);
    expect(s.heatState.heat).toBe(0);

    // Red attacks work again
    applyDemoRotation(s, framesToRad(-2.5), 1700); // back below 7
    const afterBurnout = applyDemoRotation(s, framesToRad(0.5), 2000);
    expect(afterBurnout.some((e) => e.type === 'slash')).toBe(true);

    // Patch #6 maxHeat = 1.2: heat = 1.10 does NOT burn out and triggers discharge on 8 -> 9
    const sSuper = createGameState(bounds);
    sSuper.grabbing = true;
    beginGrab(sSuper, 0);
    applyDemoRotation(sSuper, framesToRad(8.5), 10);
    sSuper.heatState.heat = 1.08;
    const evSuper = applyDemoRotation(sSuper, framesToRad(0.6), 20, {
      maxHeat: HEAT_MAX_SUPERCONDUCT,
    });
    expect(sSuper.burnoutActive).toBe(false);
    expect(evSuper.some((e) => e.type === 'discharge')).toBe(true);
    expect(sSuper.heatState.heat).toBe(0);

    // Reaching >= 1.2 triggers burnout
    applyDemoRotation(sSuper, framesToRad(-1.8), 30, {
      maxHeat: HEAT_MAX_SUPERCONDUCT,
    });
    sSuper.heatState.heat = 1.18;
    const evSuperBurn = applyDemoRotation(sSuper, framesToRad(1.0), 40, {
      maxHeat: HEAT_MAX_SUPERCONDUCT,
    });
    expect(evSuperBurn.some((e) => e.type === 'burnout')).toBe(true);
    expect(sSuper.heatState.heat).toBe(HEAT_MAX_SUPERCONDUCT);
  });
});
