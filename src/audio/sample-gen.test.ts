import { describe, it, expect } from 'vitest';
import { genChop, genLoop, genScratch, mulberry32, reversed } from './sample-gen';

describe('sample-gen', () => {
  it('generates expected buffer lengths at 48000 Hz', () => {
    expect(genScratch(48000).length).toBe(96000);
    expect(genChop(48000).length).toBe(5760);
    expect(genLoop(48000).length).toBe(230400);
  });

  it('keeps all samples within [-1, 1] and free of NaN', () => {
    for (const buf of [genScratch(48000), genChop(48000), genLoop(48000)]) {
      for (let i = 0; i < buf.length; i++) {
        const v = buf[i];
        expect(Number.isNaN(v)).toBe(false);
        expect(Math.abs(v)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('fades in and out at the head and tail of genScratch', () => {
    const buf = genScratch(48000);
    expect(Math.abs(buf[0])).toBeLessThan(0.01);
    expect(Math.abs(buf[buf.length - 1])).toBeLessThan(0.01);
  });

  it('reversed returns a new reversed Float32Array without mutating the source', () => {
    const src = new Float32Array([1, 2, 3]);
    const rev = reversed(src);
    expect(Array.from(rev)).toEqual([3, 2, 1]);
    expect(Array.from(src)).toEqual([1, 2, 3]);
  });

  it('mulberry32(1) produces identical sequences across instances', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    for (let i = 0; i < 16; i++) {
      expect(a()).toBe(b());
    }
  });
});
