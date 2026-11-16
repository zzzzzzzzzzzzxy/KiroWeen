import { describe, expect, it } from 'vitest';
import { JUDGE_POINTS, sectionAt, sectionProgress } from './chart';
import { BAR_MS, BEAT_MS, ROUND_MS } from './slice-config';

describe('chart', () => {
  it('has 22 judge points with contiguous ids 0..21 and strictly increasing tMs', () => {
    expect(JUDGE_POINTS.length).toBe(22);
    for (let i = 0; i < JUDGE_POINTS.length; i++) {
      expect(JUDGE_POINTS[i].id).toBe(i);
      if (i > 0) {
        expect(JUDGE_POINTS[i].tMs).toBeGreaterThan(JUDGE_POINTS[i - 1].tMs);
      }
    }
  });

  it('has expected section counts: open=4, rewind=8, chain=0, finale=10', () => {
    const counts = { open: 0, rewind: 0, chain: 0, finale: 0 };
    for (const pt of JUDGE_POINTS) {
      counts[pt.section] += 1;
    }
    expect(counts).toEqual({ open: 4, rewind: 8, chain: 0, finale: 10 });
  });

  it('places first point at ~923.077ms and last point at ~29076.923ms', () => {
    expect(JUDGE_POINTS[0].tMs).toBeCloseTo(2 * BEAT_MS, 6);
    expect(JUDGE_POINTS[0].tMs).toBeCloseTo(923.076923, 5);
    expect(JUDGE_POINTS[21].tMs).toBeCloseTo(15 * BAR_MS + 3 * BEAT_MS, 6);
    expect(JUDGE_POINTS[21].tMs).toBeCloseTo(29076.923077, 5);
  });

  it('sectionAt resolves boundaries accurately', () => {
    expect(sectionAt(-1)).toBeNull();
    expect(sectionAt(0)).toBe('open');
    expect(sectionAt(4 * BAR_MS - 1e-6)).toBe('open');
    expect(sectionAt(4 * BAR_MS)).toBe('rewind');
    expect(sectionAt(8 * BAR_MS)).toBe('chain');
    expect(sectionAt(12 * BAR_MS)).toBe('finale');
    expect(sectionAt(29999.9)).toBe('finale');
    expect(sectionAt(30000)).toBeNull();
  });

  it('sectionProgress computes [0, 1] progress within each section', () => {
    expect(sectionProgress(2 * BAR_MS)).toBeCloseTo(0.5, 9);
    expect(sectionProgress(12 * BAR_MS)).toBeCloseTo(0, 9);
    const midFinale = (12 * BAR_MS + ROUND_MS) / 2;
    expect(sectionProgress(midFinale)).toBeCloseTo(0.5, 9);
  });
});
