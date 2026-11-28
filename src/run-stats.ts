import type { BattleFeedback } from './combat/enemy';
import { STREAK_GAP_MS } from './tuning';

export interface RunStats {
  elapsedActiveMs: number;
  maxStreak: number;
  parries: number;
  rips: number;
  overloads: number;
  streak: number;
  lastDamageAtMs: number;
}

export function createRunStats(): RunStats {
  return {
    elapsedActiveMs: 0,
    maxStreak: 0,
    parries: 0,
    rips: 0,
    overloads: 0,
    streak: 0,
    lastDamageAtMs: -Infinity,
  };
}

export function advanceActive(stats: RunStats, dtMs: number): void {
  if (dtMs > 0) {
    stats.elapsedActiveMs += dtMs;
  }
}

function recordDamage(stats: RunStats, gapMs: number): void {
  const gap = stats.elapsedActiveMs - stats.lastDamageAtMs;
  stats.streak = gap > gapMs ? 1 : stats.streak + 1;
  stats.lastDamageAtMs = stats.elapsedActiveMs;
  if (stats.streak > stats.maxStreak) {
    stats.maxStreak = stats.streak;
  }
}

export function recordFeedback(
  stats: RunStats,
  feedback: BattleFeedback,
  gapMs: number = STREAK_GAP_MS,
): void {
  switch (feedback.type) {
    case 'hit': {
      recordDamage(stats, gapMs);
      if (feedback.actionType === 'rip') {
        stats.rips += 1;
      } else if (feedback.actionType === 'overload') {
        stats.overloads += 1;
      }
      break;
    }
    case 'deflect': {
      recordDamage(stats, gapMs);
      break;
    }
    case 'shatter': {
      recordDamage(stats, gapMs);
      stats.rips += 1;
      break;
    }
    case 'perfect_parry': {
      stats.parries += 1;
      break;
    }
    case 'zombie_hit': {
      stats.streak = 0;
      stats.lastDamageAtMs = -Infinity;
      break;
    }
    default:
      break;
  }
}

export function formatElapsed(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  const seconds = Math.floor(rest / 10);
  const frac = rest % 10;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${frac}`;
}
