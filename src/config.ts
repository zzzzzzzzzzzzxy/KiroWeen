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
