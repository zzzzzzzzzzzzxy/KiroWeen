import { describe, expect, it } from 'vitest';
import type { BattleFeedback } from './combat/enemy';
import {
  advanceActive,
  createRunStats,
  formatElapsed,
  recordFeedback,
  type RunStats,
} from './run-stats';
import { STREAK_GAP_MS } from './tuning';

function hit(
  actionType: 'slash' | 'saw' | 'rip' | 'overload' | 'seam_arc',
): BattleFeedback {
  return {
    type: 'hit',
    actionType,
    damage: 10,
    hpDamage: 10,
    isCrit: false,
    isRanged: actionType === 'overload' || actionType === 'seam_arc',
  };
}

const deflect: BattleFeedback = { type: 'deflect', actionType: 'slash', damage: 1 };
const shatter: BattleFeedback = { type: 'shatter', damage: 30, hpDamage: 30 };
const whiff: BattleFeedback = { type: 'whiff', actionType: 'slash' };
const ripWhiff: BattleFeedback = { type: 'whiff', actionType: 'rip' };
const zombieHit: BattleFeedback = { type: 'zombie_hit', damage: 12, source: 'melee' };
const parry: BattleFeedback = { type: 'perfect_parry', heatDelta: -0.3 };
const freeParry: BattleFeedback = {
  type: 'perfect_parry',
  heatDelta: 0,
  setHeat: 0.85,
};

function feed(stats: RunStats, ...feedbacks: BattleFeedback[]): void {
  for (const fb of feedbacks) recordFeedback(stats, fb);
}

describe('elapsed time', () => {
  it('only counts time passed through advanceActive', () => {
    const s = createRunStats();
    advanceActive(s, 16);
    advanceActive(s, 16);
    expect(s.elapsedActiveMs).toBe(32);
  });

  it('ignores negative and zero steps', () => {
    const s = createRunStats();
    advanceActive(s, -50);
    advanceActive(s, 0);
    expect(s.elapsedActiveMs).toBe(0);
  });

  it('does not count a drafting pause when no time is advanced during it', () => {
    const s = createRunStats();
    advanceActive(s, 400);
    feed(s, hit('slash'));
    advanceActive(s, 600);
    feed(s, hit('slash'));
    expect(s.elapsedActiveMs).toBe(1000);
    expect(s.maxStreak).toBe(2);
  });

  it('formats m:ss.s truncating to tenths', () => {
    expect(formatElapsed(0)).toBe('0:00.0');
    expect(formatElapsed(99)).toBe('0:00.0');
    expect(formatElapsed(65_400)).toBe('1:05.4');
    expect(formatElapsed(65_499)).toBe('1:05.4');
    expect(formatElapsed(600_000)).toBe('10:00.0');
    expect(formatElapsed(-5)).toBe('0:00.0');
  });
});

describe('max streak', () => {
  it('counts hit, deflect and shatter of any action', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('saw'), hit('rip'), hit('overload'), hit('seam_arc'));
    feed(s, deflect, shatter);
    expect(s.maxStreak).toBe(7);
  });

  it('keeps the streak when the gap is exactly 1000 ms', () => {
    const s = createRunStats();
    feed(s, hit('slash'));
    advanceActive(s, STREAK_GAP_MS);
    feed(s, hit('slash'));
    expect(s.streak).toBe(2);
    expect(s.maxStreak).toBe(2);
  });

  it('breaks when the gap is longer than 1000 ms and restarts at 1', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('slash'), hit('slash'));
    advanceActive(s, STREAK_GAP_MS + 1);
    feed(s, hit('slash'));
    expect(s.streak).toBe(1);
    expect(s.maxStreak).toBe(3);
  });

  it('keeps counting across steps that add up under the gap', () => {
    const s = createRunStats();
    feed(s, hit('slash'));
    for (let i = 0; i < 5; i++) {
      advanceActive(s, 900);
      feed(s, hit('saw'));
    }
    expect(s.maxStreak).toBe(6);
  });

  it('breaks on zombie_hit even with no time passing', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('slash'), zombieHit, hit('slash'));
    expect(s.streak).toBe(1);
    expect(s.maxStreak).toBe(2);
  });

  it('a first hit after zombie_hit starts a new streak at 1 regardless of earlier time', () => {
    const s = createRunStats();
    feed(s, hit('slash'), zombieHit);
    advanceActive(s, 10);
    feed(s, hit('slash'), hit('slash'));
    expect(s.streak).toBe(2);
    expect(s.maxStreak).toBe(2);
  });

  it('does not break on whiff', () => {
    const s = createRunStats();
    feed(s, hit('slash'), whiff, ripWhiff, hit('slash'));
    expect(s.streak).toBe(2);
    expect(s.maxStreak).toBe(2);
  });

  it('a whiff does not refresh the gap timer', () => {
    const s = createRunStats();
    feed(s, hit('slash'));
    advanceActive(s, 600);
    feed(s, whiff);
    advanceActive(s, 600);
    feed(s, hit('slash'));
    expect(s.streak).toBe(1);
  });

  it('a perfect parry neither counts nor breaks', () => {
    const s = createRunStats();
    feed(s, hit('slash'), parry, hit('slash'));
    expect(s.streak).toBe(2);
  });

  it('keeps the best streak after later shorter ones', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('slash'), hit('slash'), zombieHit, hit('slash'));
    expect(s.maxStreak).toBe(3);
  });

  it('ignores feedback types that are not damage dealt', () => {
    const s = createRunStats();
    feed(
      s,
      { type: 'dodge' },
      { type: 'heal_interrupted', reason: 'damage' },
      { type: 'wave_cleared', wave: 1 },
      { type: 'victory' },
      { type: 'defeat' },
    );
    expect(s.maxStreak).toBe(0);
  });
});

describe('parries', () => {
  it('counts every perfect_parry including the free-overload kind', () => {
    const s = createRunStats();
    feed(s, parry, freeParry, parry);
    expect(s.parries).toBe(3);
  });

  it('does not count deflect or dodge', () => {
    const s = createRunStats();
    feed(s, deflect, { type: 'dodge' });
    expect(s.parries).toBe(0);
  });
});

describe('rips', () => {
  it('counts a hit by rip and a shatter', () => {
    const s = createRunStats();
    feed(s, hit('rip'), shatter);
    expect(s.rips).toBe(2);
  });

  it('does not count a rip whiff', () => {
    const s = createRunStats();
    feed(s, ripWhiff, ripWhiff);
    expect(s.rips).toBe(0);
  });

  it('does not count other actions', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('saw'), deflect, hit('overload'), hit('seam_arc'));
    expect(s.rips).toBe(0);
  });
});

describe('overloads', () => {
  it('counts hit by overload', () => {
    const s = createRunStats();
    feed(s, hit('overload'), hit('overload'));
    expect(s.overloads).toBe(2);
  });

  it('counts the free overload that follows an iron maiden parry', () => {
    const s = createRunStats();
    feed(s, freeParry, hit('overload'));
    expect(s.overloads).toBe(1);
    expect(s.parries).toBe(1);
  });

  it('does not count seam_arc', () => {
    const s = createRunStats();
    feed(s, hit('seam_arc'), hit('seam_arc'));
    expect(s.overloads).toBe(0);
    expect(s.maxStreak).toBe(2);
  });

  it('does not count slash, saw or rip', () => {
    const s = createRunStats();
    feed(s, hit('slash'), hit('saw'), hit('rip'), shatter);
    expect(s.overloads).toBe(0);
  });
});

describe('fresh stats', () => {
  it('start at zero', () => {
    const s = createRunStats();
    expect(s.elapsedActiveMs).toBe(0);
    expect(s.maxStreak).toBe(0);
    expect(s.parries).toBe(0);
    expect(s.rips).toBe(0);
    expect(s.overloads).toBe(0);
  });

  it('createRunStats returns independent objects', () => {
    const a = createRunStats();
    const b = createRunStats();
    feed(a, hit('overload'));
    expect(b.overloads).toBe(0);
  });
});
