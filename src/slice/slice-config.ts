export const BPM = 130;
export const BEAT_MS = 60000 / BPM;
export const BAR_MS = 4 * BEAT_MS;
export const ROUND_MS = 30000;
export const START_LEAD_MS = 100;
export const EXCERPT_OFFSET_S = 73.860;
export const SONG_SHA256 =
  '0e39d5aea608dea7b3ca041c1999d33db98f0747b9062eac1757bb299b95b7e9';
export const SONG_URL = '/audio/in-a-heartbeat.mp3';
export const ATTRIBUTION =
  'Music: "In a Heartbeat" Kevin MacLeod (incompetech.com) · CC BY 4.0';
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
export const RESULT_LOCK_MS = 1000;
export const MUSIC_GAIN = 0.5,
  DUCK_RATIO = 0.5; // 抓盘时 −6dB
export const SCRATCH_SLICE_START_S = 0; // 搓盘音色取选段开头 2 秒
export const BANNER_MS = 900,
  POP_MS = 120,
  JUDGE_TEXT_MS = 500;
export const STAKE_FLASH_MS = 60,
  SHAKE_MS = 80,
  SHAKE_PX = 4;
export const CLOCK_WINDOW = 120;
