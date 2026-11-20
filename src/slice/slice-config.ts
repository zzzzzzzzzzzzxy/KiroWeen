export {
  ATTRIBUTION,
  BAR_MS,
  BEAT_MS,
  BPM,
  DUCK_RATIO,
  EXCERPT_OFFSET_S,
  MUSIC_GAIN,
  POP_MS,
  RESULT_LOCK_MS,
  SCRATCH_SLICE_START_S,
  SHAKE_PX,
  SONG_SHA256,
  SONG_URL,
  START_LEAD_MS,
} from '../config';

export const ROUND_MS = 30000;
export const JUDGE_OFFSET_MS = 0;
export const PERFECT_MS = 40,
  GOOD_MS = 90;
export const PERFECT_MULT = 1.5,
  GOOD_MULT = 1.0;
export const SECTION_MULT = {
  open: 3,
  rewind: 3,
  chain: 0.25,
  finale: 3,
} as const;
export const EARLY_PENALTY = 5;
export const CHAIN_GAP_MS = 120;
export const COMBO_STEP = 0.1,
  COMBO_MULT_MAX = 2.0;
export const STAKE_HP = 1200;
export const BANNER_MS = 900,
  JUDGE_TEXT_MS = 500;
export const STAKE_FLASH_MS = 60,
  SHAKE_MS = 80;
export const CLOCK_WINDOW = 120;
