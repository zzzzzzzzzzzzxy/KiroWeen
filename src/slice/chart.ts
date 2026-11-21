import { BAR_MS, BEAT_MS, ROUND_MS } from './slice-config';

export type SectionId = 'open' | 'rewind' | 'chain' | 'finale';

export interface JudgePoint {
  id: number;
  section: SectionId;
  tMs: number;
}

function buildJudgePoints(): JudgePoint[] {
  const pts: JudgePoint[] = [];
  let id = 0;

  for (let k = 0; k < 4; k++) {
    pts.push({ id: id++, section: 'open', tMs: 2 * BEAT_MS + k * BAR_MS });
  }

  for (let k = 0; k < 8; k++) {
    pts.push({
      id: id++,
      section: 'rewind',
      tMs: 4 * BAR_MS + k * 2 * BEAT_MS,
    });
  }


  for (let k = 0; k < 6; k++) {
    pts.push({
      id: id++,
      section: 'finale',
      tMs: 12 * BAR_MS + k * 2 * BEAT_MS,
    });
  }
  for (let k = 0; k < 4; k++) {
    pts.push({
      id: id++,
      section: 'finale',
      tMs: 15 * BAR_MS + k * BEAT_MS,
    });
  }

  return pts;
}

export const JUDGE_POINTS: readonly JudgePoint[] = buildJudgePoints();

export function sectionAt(roundMs: number): SectionId | null {
  if (roundMs < 0 || roundMs >= ROUND_MS) return null;
  if (roundMs < 4 * BAR_MS) return 'open';
  if (roundMs < 8 * BAR_MS) return 'rewind';
  if (roundMs < 12 * BAR_MS) return 'chain';
  return 'finale';
}

export function sectionProgress(roundMs: number): number {
  const sec = sectionAt(roundMs);
  if (sec === null) return 0;
  let start = 0;
  let end = 4 * BAR_MS;
  if (sec === 'rewind') {
    start = 4 * BAR_MS;
    end = 8 * BAR_MS;
  } else if (sec === 'chain') {
    start = 8 * BAR_MS;
    end = 12 * BAR_MS;
  } else if (sec === 'finale') {
    start = 12 * BAR_MS;
    end = ROUND_MS;
  }
  return Math.max(0, Math.min(1, (roundMs - start) / (end - start)));
}
