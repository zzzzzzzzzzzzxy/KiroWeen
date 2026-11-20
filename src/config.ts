export const BATTLEFIELD_RATIO = 0.58;
export const FRAMES_PER_REV = 12;
export const ANIM_FPS = 6;               // 1 圈 = 2s，半圈 = 1s
export const WALK_FRAMES = 6;            // 行走段 [0, 6)
export const HIT_BOUNDARY = 7;
export const LOCK_MS = 50;
export const GRAB_R_MIN = 0.45, GRAB_R_MAX = 0.83, DEADZONE_R = 0.12;
export const DISC_RADIUS_RATIO = 0.46;
export const STRIDE_RATIO = 0.025;
export const LATENCY_WINDOW = 120;
export const SCRATCH_SECONDS = 2.0;
export const FOLLOW_TAU_S = 0.010, GATE_TAU_S = 0.003, GATE_SPEED_FULL = 0.3;
export const DAMAGE_NUMBER_MS = 600, DAMAGE_POOL = 32;
export const LOOP_GAIN = 0.2;
export const INTERP_MAX_GAP_MS = 100;    // 相邻输入样本间隔超过此值视为停顿，不做越线时刻插值
export const LOCK_EPS_MS = 1e-6;         // 锁帧比较的浮点容差（Q1 裁定）

// ---- Demo (Stage 1+): 130 BPM Motor, 4-Sector Disc & Heat/Burnout ----
export const BPM = 130;
export const BEAT_MS = 60000 / BPM;                   // ~461.5385 ms
export const BAR_MS = 4 * BEAT_MS;                    // ~1846.1538 ms (1 full rev = 4 beats)
export const OMEGA_0 = (BPM / 240) * 2 * Math.PI;     // ~3.403392 rad/s
export const MOTOR_RAD_PER_S = OMEGA_0;
export const MOTOR_MAX_DT_S = 0.05;                   // cap dt against background-tab jumps

// Hybrid & wheel turntable input (R-S1.2)
export const HYBRID_X_SCALE = 0.45;
export const HYBRID_Y_SCALE = 0.90;
export const HYBRID_EDGE_START = 0.35;
export const HYBRID_EDGE_SPAN = 0.45;
export const WHEEL_SENSITIVITY_PX = 220;
export const WHEEL_RELEASE_MS = 140;

// 4-Sector 12-frame layout (R-S1.3)
export const DEMO_MOVE_FRAMES = 5;                    // Frames 0..4 ([0, 5))
export const MOVE_FORWARD_MULT = 1.0;
export const MOVE_BACK_MULT = 0.7;

export const PARRY_FRAME_START = 5;                   // Frames 5..6 ([5, 7))
export const PARRY_FRAME_END = 7;
export const PARRY_OMEGA_MAX = 0.5;                   // |ω| < 0.5 rad/s
export const PARRY_GRACE_MS = 150;                    // <= 150ms after entering 5..6

export const ATTACK_FRAME_START = 7;                  // Frames 7..8 ([7, 9))
export const ATTACK_FRAME_END = 9;
export const SECOND_SAW_BOUNDARY = 7.5;               // Patch #1 secondary saw line
export const RIP_ARM_T = 7.8;                         // T_mod >= 7.8 arms Reverse Draw-Slash
export const RIP_TRIGGER_T = 6.2;                     // pull <= 6.2 triggers Reverse Draw-Slash
export const SLASH_COOLDOWN_MS = 250;                 // gap above which forward 7.0 is Cleave vs Chainsaw

export const DISCHARGE_FRAME_START = 9;               // Frames 9..11 ([9, 12))
export const DISCHARGE_FRAME_END = 12;
export const DISCHARGE_BOUNDARY = 9;                  // 8 -> 9 Overload Burst seam
export const SEAM_ARC_COOLDOWN_MS = 120;              // Patch #3 9.0 seam mini-lightning cooldown

// Base damages & status (R-S1.3)
export const SLASH_BASE_DAMAGE = 12;
export const SAW_BASE_DAMAGE = 6;
export const RIP_BASE_DAMAGE = 30;
export const OVERLOAD_BASE_DAMAGE = 45;
export const OVERLOAD_PARALYZE_MS = 1000;
export const SEAM_ARC_BASE_DAMAGE = 15;

// Friction heat & Tendon Burnout (R-S1.4)
export const HEAT_MAX_DEFAULT = 1.0;
export const HEAT_MAX_SUPERCONDUCT = 1.2;             // Patch #6
export const HEAT_GAIN_PER_RAD = 0.16;                // in red frames 7..8
export const HEAT_COOL_NORMAL = 0.25;                 // per second in frames 0..6
export const HEAT_COOL_RED_IDLE = 0.05;               // per second in frames 7..8
export const HEAT_COOL_DISCHARGE = 0.75;              // per second in frames 9..11 (3x normal)
export const OVERLOAD_HEAT_THRESHOLD = 0.75;          // [0.75, maxHeat)
export const BURNOUT_MS = 1500;

// Song, Audio Mix & Shared UI Timing
export const START_LEAD_MS = 100;
export const EXCERPT_OFFSET_S = 73.860;
export const SONG_SHA256 =
  '0e39d5aea608dea7b3ca041c1999d33db98f0747b9062eac1757bb299b95b7e9';
export const SONG_URL = '/audio/in-a-heartbeat.mp3';
export const ATTRIBUTION =
  'Music: "In a Heartbeat" Kevin MacLeod (incompetech.com) · CC BY 4.0';
export const MUSIC_GAIN = 0.5;
export const DUCK_RATIO = 0.5;
export const SCRATCH_SLICE_START_S = 0;
export const RESULT_LOCK_MS = 1000;
export const POP_MS = 120;
export const SHAKE_PX = 4;
