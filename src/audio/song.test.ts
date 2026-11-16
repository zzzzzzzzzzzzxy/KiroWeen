import { describe, expect, it } from 'vitest';
import { findOnset, sha256Hex, sliceMono } from './song';

describe('song utilities', () => {
  it('sliceMono averages stereo channels, resamples 44100 -> 48000, and starts at startS', () => {
    const srcRate = 44100;
    const len = srcRate * 2;
    const left = new Float32Array(len).fill(1);
    const right = new Float32Array(len).fill(-1);
    const zeroed = sliceMono([left, right], srcRate, 0.25, 0.5, 48000);
    expect(zeroed.length).toBe(Math.round(0.5 * 48000));
    expect(zeroed[0]).toBe(0);
    expect(zeroed[zeroed.length - 1]).toBe(0);

    const ramp = new Float32Array(len);
    for (let i = 0; i < len; i++) ramp[i] = i / len;
    const startS = 0.5;
    const sliced = sliceMono([ramp], srcRate, startS, 0.5, 48000);
    expect(sliced.length).toBe(Math.round(0.5 * 48000));
    expect(sliced[0]).toBeCloseTo(ramp[Math.round(startS * srcRate)], 6);
  });

  it('findOnset locates a 5ms square pulse at 1.2345s within <= 0.003s', () => {
    const rate = 44100;
    const x = new Float32Array(rate * 2);
    const pulseStart = Math.round(1.2345 * rate);
    const pulseEnd = pulseStart + Math.round(0.005 * rate);
    for (let i = pulseStart; i < pulseEnd; i++) {
      x[i] = 1;
    }
    const onset = findOnset(x, rate, 1.2, 100);
    expect(Math.abs(onset - 1.2345)).toBeLessThanOrEqual(0.003);
  });

  it('sha256Hex matches SHA-256 of "abc"', async () => {
    const hex = await sha256Hex(new TextEncoder().encode('abc').buffer);
    expect(hex).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
