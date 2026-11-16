// Conformance test: the real lock-frame code obeys the properties that
// LockFrame.tla checks, on real floats, plus the interpolation assumption the
// model makes about tc. Oracles below are written independently of
// crossingLines / walkOverlap; they only share the spec formulas.
// Run alone: npx vitest run verification/lockframe/conformance.test.ts
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/audio/sample-gen';
import { INTERP_MAX_GAP_MS, LOCK_EPS_MS, WALK_FRAMES } from '../../src/config';
import {
  applyRotation,
  beginGrab,
  createGameState,
  setBounds,
  type GameState,
  type HitEvent,
} from '../../src/core/game-state';
import { crossingLines } from '../../src/core/timeline';
import { BONE_SAW_SECTOR } from '../../src/record/sector';

const TWO_PI = 2 * Math.PI;
const FPR = BONE_SAW_SECTOR.framesPerRevolution;
const { boundary: BOUNDARY, lockMs: LOCK_MS } = BONE_SAW_SECTOR.keyframeHitboxes[0];
const WINDOW_MS = 1000;
const framesToRad = (f: number) => (f / FPR) * TWO_PI;

// ---- independent oracles -------------------------------------------------

/** Which hit-line interval position t is in, with the float rounding the code uses:
 *  floor((t - BOUNDARY) / FPR). One ULP below a line rounds onto the line, so the
 *  float "side" can differ from exact t >= L within ~1e-15 frames of a line. */
const side = (t: number) => Math.floor((t - BOUNDARY) / FPR);

/** Crossings by side change: lines BOUNDARY + FPR*k for k in (side(a), side(b)] (dir +1)
 *  or (side(b), side(a)] (dir -1), in time order. */
function sideCrossings(a: number, b: number): Array<{ dir: 1 | -1; line: number }> {
  const out: Array<{ dir: 1 | -1; line: number }> = [];
  const sa = side(a);
  const sb = side(b);
  if (sb > sa) for (let k = sa + 1; k <= sb; k++) out.push({ dir: 1, line: BOUNDARY + FPR * k });
  if (sb < sa) for (let k = sa; k > sb; k--) out.push({ dir: -1, line: BOUNDARY + FPR * k });
  return out;
}

/** Exact-arithmetic crossings: a < L <= b (dir +1) or b < L <= a (dir -1), in time order. */
function oracleCrossings(a: number, b: number): Array<{ dir: 1 | -1; line: number }> {
  const out: Array<{ dir: 1 | -1; line: number }> = [];
  if (a === b) return out;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (let k = Math.floor((lo - BOUNDARY) / FPR) - 1; BOUNDARY + FPR * k <= hi + FPR; k++) {
    const L = BOUNDARY + FPR * k;
    if (b > a && a < L && L <= b) out.push({ dir: 1, line: L });
    if (b < a && b < L && L <= a) out.push({ dir: -1, line: L });
  }
  if (b < a) out.reverse();
  return out;
}

/** Length of [lo, hi] inside the walk segments [FPR*k, FPR*k + WALK_FRAMES), by direct summation. */
function oracleWalkLength(a: number, b: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let sum = 0;
  for (let k = Math.floor(lo / FPR) - 1; FPR * k <= hi; k++) {
    const s = FPR * k;
    const e = s + WALK_FRAMES;
    sum += Math.max(0, Math.min(hi, e) - Math.max(lo, s));
  }
  return sum;
}

// ---- random sessions -----------------------------------------------------

type Op =
  | { kind: 'grab'; time: number }
  | { kind: 'release' }
  | { kind: 'resize'; xMin: number; xMax: number; stridePx: number }
  | { kind: 'sample'; dTheta: number; time: number };

/** One seeded session of pointer input, shaped like turntable-input.ts output:
 *  timestamps never go back, one sample turns at most pi (normalizeDelta). */
function session(seed: number, length: number): Op[] {
  const rnd = mulberry32(seed);
  const ops: Op[] = [];
  let time = 1000 + rnd() * 100;
  let T = 0;
  let grabbing = false;
  for (let i = 0; i < length; i++) {
    const r = rnd();
    if (!grabbing) {
      time += rnd() < 0.5 ? rnd() * 20 : 100 + rnd() * 400;
      ops.push({ kind: 'grab', time });
      grabbing = true;
      continue;
    }
    if (r < 0.02) {
      ops.push({ kind: 'release' });
      grabbing = false;
      continue;
    }
    if (r < 0.04) {
      const xMin = rnd() * 300;
      const xMax = xMin + (rnd() < 0.2 ? 0 : rnd() * 600); // layout.ts guarantees xMin <= xMax
      ops.push({ kind: 'resize', xMin, xMax, stridePx: 1 + rnd() * 30 });
      continue;
    }
    // time step: coalesced (0), 4 ms, 120 Hz, 60 Hz, jitter, or a pause past INTERP_MAX_GAP_MS
    const m = rnd();
    const dt =
      m < 0.05 ? 0 :
      m < 0.25 ? 4 :
      m < 0.5 ? 1000 / 120 :
      m < 0.7 ? 1000 / 60 :
      m < 0.93 ? rnd() * 30 :
      INTERP_MAX_GAP_MS + rnd() * 200;
    time += dt;
    // angle step, in frames
    const n = rnd();
    let dFrames: number;
    if (n < 0.3) {
      // baby scratch: shuttle across the hit line around the current position
      const k = Math.round((T - BOUNDARY) / FPR);
      const L = BOUNDARY + FPR * k;
      dFrames = L + (rnd() < 0.5 ? -1 : 1) * rnd() * 0.6 - T;
    } else if (n < 0.45) {
      // land exactly on a hit line, or on a walk boundary
      const k = Math.round((T - BOUNDARY) / FPR) + (rnd() < 0.5 ? 0 : rnd() < 0.5 ? 1 : -1);
      const target = rnd() < 0.7 ? BOUNDARY + FPR * k : FPR * k + (rnd() < 0.5 ? 0 : WALK_FRAMES);
      dFrames = target - T;
    } else if (n < 0.8) {
      dFrames = (rnd() - 0.4) * 0.8;
    } else {
      dFrames = (rnd() * 2 - 1) * 6;
    }
    dFrames = Math.max(-6, Math.min(6, dFrames)); // normalizeDelta: |dTheta| <= pi
    ops.push({ kind: 'sample', dTheta: framesToRad(dFrames), time });
    T += dFrames;
  }
  return ops;
}

// ---- the check -----------------------------------------------------------

interface Violation {
  property: string;
  op: number;
  detail: string;
}

const floatDiffs = { count: 0, maxDist: 0, tcOutside: 0, maxTcOutside: 0 };

/** Float scope: near a line, (line - a) / dT can round just outside [0, 1], so the
 *  interpolated tc lands a few ULPs outside [lastSampleTime, time]. Allowed up to
 *  LOCK_EPS_MS and counted for REPORT.md; anything larger is a violation. */
function outside(tc: number, lo: number, hi: number): boolean {
  const d = tc < lo ? lo - tc : tc > hi ? tc - hi : 0;
  if (d === 0) return false;
  floatDiffs.tcOutside++;
  floatDiffs.maxTcOutside = Math.max(floatDiffs.maxTcOutside, d);
  return d > LOCK_EPS_MS;
}

function runSession(ops: Op[]): Violation[] {
  const v: Violation[] = [];
  const s: GameState = createGameState({ xMin: 100, xMax: 700, stridePx: 12 });
  const T0 = s.T;
  const net = new Map<number, number>();
  let oracleLastHit = -Infinity;
  let lastHit: HitEvent | null = null;

  ops.forEach((op, idx) => {
    const fail = (property: string, detail: string) => v.push({ property, op: idx, detail });
    if (op.kind === 'grab') {
      s.grabbing = true;
      beginGrab(s, op.time);
    } else if (op.kind === 'release') {
      s.grabbing = false;
    } else if (op.kind === 'resize') {
      setBounds(s, op);
    } else {
      const a = s.T;
      const xBefore = s.x;
      const prevSample = s.lastSampleTime;
      const hits = applyRotation(s, op.dTheta, op.time);
      const b = s.T;

      // P1: crossingLines reports exactly the side changes; per-line net matches the side.
      const reported = crossingLines(a, b, BOUNDARY, FPR);
      const expected = sideCrossings(a, b);
      if (JSON.stringify(reported) !== JSON.stringify(expected)) {
        fail('P1 OneHitPerCrossing', `crossingLines(${a}, ${b}) = ${JSON.stringify(reported)}, side changes ${JSON.stringify(expected)}`);
      }
      for (const c of reported) net.set(c.line, (net.get(c.line) ?? 0) + c.dir);
      for (const [L, n] of net) {
        const k = (L - BOUNDARY) / FPR;
        const want = (side(b) >= k ? 1 : 0) - (side(T0) >= k ? 1 : 0);
        if (n !== want) fail('P1 OneHitPerCrossing', `line ${L}: net ${n}, position says ${want}`);
      }
      // Float scope: where exact arithmetic disagrees, the position is within 1e-9 frames of a line.
      const exact = oracleCrossings(a, b);
      if (JSON.stringify(exact) !== JSON.stringify(expected)) {
        floatDiffs.count++;
        const d = Math.min(...[...exact, ...expected].map((c) => Math.min(Math.abs(a - c.line), Math.abs(b - c.line))));
        floatDiffs.maxDist = Math.max(floatDiffs.maxDist, d);
        if (!(d < 1e-9)) fail('float scope', `exact ${JSON.stringify(exact)} vs code ${JSON.stringify(expected)} at ${d} frames from a line`);
      }
      if (hits.length > expected.length) fail('P1 OneHitPerCrossing', `${hits.length} hits for ${expected.length} crossings`);

      // Interpolation assumption of the model, and P2 / P6 via an oracle replay of the lock rule.
      const dt = op.time - prevSample;
      const canInterp = Number.isFinite(prevSample) && dt > 0 && dt <= INTERP_MAX_GAP_MS && b !== a;
      const want: Array<{ tc: number; crit: boolean }> = [];
      for (const c of expected) {
        const tc = canInterp ? prevSample + ((c.line - a) / (b - a)) * dt : op.time;
        if (canInterp && outside(tc, prevSample, op.time)) {
          fail('model assumption: tc in [lastSampleTime, time]', `tc ${tc} outside [${prevSample}, ${op.time}]`);
        }
        if (tc - oracleLastHit >= LOCK_MS - LOCK_EPS_MS) {
          want.push({ tc, crit: c.dir === -1 });
          oracleLastHit = tc;
        }
      }
      for (let i = 1; i < hits.length; i++) {
        if (hits[i].time < hits[i - 1].time) fail('model assumption: tc non-decreasing in one sample', `${hits[i - 1].time} then ${hits[i].time}`);
      }
      if (want.length !== hits.length || want.some((w, i) => Math.abs(w.tc - hits[i].time) > 1e-6)) {
        fail('P2 NoLostHit', `oracle hits ${JSON.stringify(want.map((w) => w.tc))}, code hits ${JSON.stringify(hits.map((h) => h.time))}`);
      } else if (want.some((w, i) => w.crit !== hits[i].crit)) {
        fail('crit iff reverse crossing', `oracle ${JSON.stringify(want)}, code ${JSON.stringify(hits)}`);
      }
      hits.forEach((h) => {
        if (lastHit && h.time - lastHit.time < LOCK_MS - LOCK_EPS_MS) {
          fail('P6 MinHitGap', `hits ${lastHit.time} and ${h.time} are ${h.time - lastHit.time} ms apart`);
        }
        lastHit = h;
      });

      // P3
      if (!(Number.isInteger(s.frameIndex) && s.frameIndex >= 0 && s.frameIndex < FPR)) {
        fail('P3 FrameInRange', `frameIndex ${s.frameIndex} at T ${b}`);
      }
      if (Math.abs(s.x - xBefore) > 1e-9 && oracleWalkLength(a, b) < 1e-12) {
        fail('P3 WalkOnlyMovesX', `x ${xBefore} -> ${s.x} while T ${a} -> ${b} stays in the chop segment`);
      }

      // P5
      for (let i = 1; i < s.hitTimes.length; i++) {
        if (!(s.hitTimes[i - 1] < s.hitTimes[i])) fail('P5 HitTimesOrdered', JSON.stringify(s.hitTimes));
      }
      for (const h of s.hitTimes) {
        if (!(h > op.time - WINDOW_MS) || (h > op.time && h - op.time > LOCK_EPS_MS)) fail('P5 HitTimesWindowed', `entry ${h} at time ${op.time}`);
      }
    }
    // P4, after every operation
    if (!(s.xMin <= s.x && s.x <= s.xMax)) fail('P4 XInBounds', `x ${s.x} outside [${s.xMin}, ${s.xMax}]`);
  });
  return v;
}

describe('lock-frame conformance (verification/lockframe)', () => {
  const SEEDS = 400;
  const LENGTH = 400;

  it(`real code satisfies P1-P6 on ${SEEDS} seeded sessions of ${LENGTH} operations`, () => {
    const first: Array<Violation & { seed: number }> = [];
    for (let seed = 1; seed <= SEEDS && first.length < 5; seed++) {
      for (const viol of runSession(session(seed, LENGTH))) {
        if (first.length < 5) first.push({ seed, ...viol });
      }
    }
    expect(first).toEqual([]);
    // Reported in REPORT.md: how often float rounding moved a crossing, and how far from the line.
    console.log(
      `float rounding moved ${floatDiffs.count} crossing(s), max ${floatDiffs.maxDist} frames from a line; ` +
        `tc outside [lastSampleTime, time] ${floatDiffs.tcOutside} time(s), max ${floatDiffs.maxTcOutside} ms`,
    );
  });

  it('crossingLines matches the oracle on exact grid positions, including multi-revolution jumps', () => {
    const bad: string[] = [];
    for (let a = -40; a <= 40; a += 0.5) {
      for (let b = -40; b <= 40; b += 0.5) {
        const got = JSON.stringify(crossingLines(a, b, BOUNDARY, FPR));
        const want = JSON.stringify(oracleCrossings(a, b)); // exact on this grid: k/2 is exact in binary
        if (got !== want && bad.length < 5) bad.push(`(${a}, ${b}): ${got} vs ${want}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('the generator reaches the cases the model covers', () => {
    let exactOnLine = 0;
    let pauses = 0;
    let lockedCrossings = 0;
    let sessionsPastWindow = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const ops = session(seed, LENGTH);
      const s = createGameState({ xMin: 100, xMax: 700, stridePx: 12 });
      let start = NaN;
      let end = NaN;
      for (const op of ops) {
        if (op.kind === 'grab') { beginGrab(s, op.time); if (Number.isNaN(start)) start = op.time; }
        if (op.kind !== 'sample') continue;
        const a = s.T;
        const prev = s.lastSampleTime;
        const hits = applyRotation(s, op.dTheta, op.time);
        if (Number.isInteger(s.T) && (s.T - BOUNDARY) % FPR === 0) exactOnLine++;
        if (op.time - prev > INTERP_MAX_GAP_MS) pauses++;
        lockedCrossings += sideCrossings(a, s.T).length - hits.length;
        end = op.time;
      }
      if (end - start > 2 * WINDOW_MS) sessionsPastWindow++;
    }
    expect(exactOnLine).toBeGreaterThan(100);
    expect(pauses).toBeGreaterThan(100);
    expect(lockedCrossings).toBeGreaterThan(100);
    expect(sessionsPastWindow).toBeGreaterThan(SEEDS / 2);
  });
});
