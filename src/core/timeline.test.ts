import { describe, expect, it } from 'vitest';
import {
  crossingLines,
  crossings,
  frameIndexOf,
  normalizeDelta,
  thetaToT,
  walkOverlap,
} from './timeline';

describe('timeline pure functions', () => {
  it('1. normalizeDelta maps angles to (-π, π]', () => {
    expect(normalizeDelta((3 * Math.PI) / 2)).toBeCloseTo(-Math.PI / 2, 12);
    expect(normalizeDelta((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(normalizeDelta(Math.PI)).toBe(Math.PI);
  });

  it('2. thetaToT converts radians to timeline frames', () => {
    expect(thetaToT(2 * Math.PI, 12)).toBe(12);
    expect(thetaToT(Math.PI, 12)).toBe(6);
  });

  it('3. frameIndexOf returns positive modulo floor(T) mod fpr', () => {
    expect(frameIndexOf(0, 12)).toBe(0);
    expect(frameIndexOf(11.99, 12)).toBe(11);
    expect(frameIndexOf(12, 12)).toBe(0);
    expect(frameIndexOf(-0.5, 12)).toBe(11);
    expect(frameIndexOf(-12, 12)).toBe(0);
  });

  it('4. crossings detects directional boundary crossings', () => {
    expect(crossings(6.5, 7.5, 7, 12)).toEqual([1]);
    expect(crossings(7.5, 6.5, 7, 12)).toEqual([-1]);
    expect(crossings(6.5, 6.9, 7, 12)).toEqual([]);
    expect(crossings(6, 7, 7, 12)).toEqual([1]);
    expect(crossings(7, 7.5, 7, 12)).toEqual([]);
    expect(crossings(7, 6.5, 7, 12)).toEqual([-1]);
    expect(crossings(0, 24, 7, 12)).toEqual([1, 1]);
    expect(crossings(-5.5, -4.5, 7, 12)).toEqual([1]);
  });

  it('5. walkOverlap computes signed overlap with walk segments', () => {
    expect(walkOverlap(0, 12, 6, 12)).toBe(6);
    expect(walkOverlap(12, 0, 6, 12)).toBe(-6);
    expect(walkOverlap(5, 8, 6, 12)).toBe(1);
    expect(walkOverlap(7, 11, 6, 12)).toBe(0);
    expect(walkOverlap(-1, 1, 6, 12)).toBe(1);
  });

  it('6. crossingLines returns directional crossings with exact line positions', () => {
    expect(crossingLines(6.5, 19.5, 7, 12)).toEqual([
      { dir: 1, line: 7 },
      { dir: 1, line: 19 },
    ]);
    expect(crossingLines(19.5, 6.5, 7, 12)).toEqual([
      { dir: -1, line: 19 },
      { dir: -1, line: 7 },
    ]);
  });
});
