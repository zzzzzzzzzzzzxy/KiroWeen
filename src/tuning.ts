export type SfxWave = 'sine' | 'triangle' | 'square' | 'sawtooth';
export type SfxFilter = 'lowpass' | 'highpass' | 'bandpass';

export interface SfxToneLayer {
  kind: 'tone';
  wave: SfxWave;
  startHz: number;
  endHz: number;
  level: number;
  attackS: number;
  decayS: number;
  lightOmit?: boolean;
}

export interface SfxNoiseLayer {
  kind: 'noise';
  filter: SfxFilter;
  hz: number;
  q: number;
  level: number;
  attackS: number;
  decayS: number;
  lightOmit?: boolean;
}

export type SfxLayer = SfxToneLayer | SfxNoiseLayer;

export interface SfxSpec {
  peakGain: number;
  layers: readonly SfxLayer[];
}

export const SFX_PEAK_GAIN_MAX = 0.5;
export const SFX_BUS_GAIN = 0.65;
export const SFX_LIGHT_GAIN_RATIO = 0.5;
export const SFX_NOISE_SECONDS = 1.5;
export const SFX_NOISE_SEED = 7;
export const SFX_NOISE_OFFSET_STEP_S = 0.137;

export const SFX = {
  parry: {
    peakGain: 0.45,
    layers: [
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 880,
        endHz: 840,
        level: 0.3,
        attackS: 0.002,
        decayS: 0.5,
      },
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 1320,
        endHz: 1290,
        level: 0.2,
        attackS: 0.002,
        decayS: 0.35,
      },
      {
        kind: 'tone',
        wave: 'square',
        startHz: 2150,
        endHz: 2100,
        level: 0.1,
        attackS: 0.001,
        decayS: 0.12,
      },
      {
        kind: 'noise',
        filter: 'bandpass',
        hz: 3200,
        q: 1.2,
        level: 0.3,
        attackS: 0.001,
        decayS: 0.06,
      },
    ],
  },
  deflect: {
    peakGain: 0.35,
    layers: [
      {
        kind: 'tone',
        wave: 'triangle',
        startHz: 1500,
        endHz: 1250,
        level: 0.4,
        attackS: 0.001,
        decayS: 0.1,
      },
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 220,
        endHz: 150,
        level: 0.3,
        attackS: 0.001,
        decayS: 0.09,
      },
      {
        kind: 'noise',
        filter: 'bandpass',
        hz: 1800,
        q: 2,
        level: 0.3,
        attackS: 0.001,
        decayS: 0.05,
      },
    ],
  },
  shatter: {
    peakGain: 0.5,
    layers: [
      {
        kind: 'noise',
        filter: 'highpass',
        hz: 5000,
        q: 0.7,
        level: 0.4,
        attackS: 0.001,
        decayS: 0.4,
      },
      {
        kind: 'noise',
        filter: 'bandpass',
        hz: 900,
        q: 0.9,
        level: 0.25,
        attackS: 0.001,
        decayS: 0.2,
      },
      {
        kind: 'tone',
        wave: 'triangle',
        startHz: 3400,
        endHz: 1300,
        level: 0.2,
        attackS: 0.001,
        decayS: 0.28,
      },
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 130,
        endHz: 55,
        level: 0.15,
        attackS: 0.002,
        decayS: 0.2,
      },
    ],
  },
  overload: {
    peakGain: 0.5,
    layers: [
      {
        kind: 'noise',
        filter: 'highpass',
        hz: 3000,
        q: 0.8,
        level: 0.3,
        attackS: 0.003,
        decayS: 0.5,
      },
      {
        kind: 'tone',
        wave: 'sawtooth',
        startHz: 1400,
        endHz: 320,
        level: 0.2,
        attackS: 0.002,
        decayS: 0.35,
      },
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 75,
        endHz: 32,
        level: 0.35,
        attackS: 0.002,
        decayS: 0.5,
        lightOmit: true,
      },
      {
        kind: 'noise',
        filter: 'lowpass',
        hz: 240,
        q: 0.7,
        level: 0.15,
        attackS: 0.002,
        decayS: 0.3,
        lightOmit: true,
      },
    ],
  },
  burnout: {
    peakGain: 0.4,
    layers: [
      {
        kind: 'noise',
        filter: 'highpass',
        hz: 6000,
        q: 0.7,
        level: 0.5,
        attackS: 0.04,
        decayS: 0.9,
      },
      {
        kind: 'noise',
        filter: 'bandpass',
        hz: 3500,
        q: 0.8,
        level: 0.3,
        attackS: 0.08,
        decayS: 1.0,
      },
      {
        kind: 'tone',
        wave: 'sine',
        startHz: 520,
        endHz: 180,
        level: 0.15,
        attackS: 0.01,
        decayS: 0.6,
      },
    ],
  },
} as const satisfies Record<string, SfxSpec>;

export const STUMP_FLASH_MS = {
  slash: 60,
  saw: 50,
  rip: 100,
  overload: 120,
  shatter: 100,
} as const;

export const SHAKE_MS = {
  rip: 80,
  overload: 100,
  shatter: 90,
  parry: 60,
  zombieHit: 100,
  burnout: 120,
} as const;

export const VFX_SEED = 20261129;
export const VFX_POOL_MAX = 160;
export const VFX_BOLT_POINTS_MAX = 12;

export const VFX = {
  sparks: {
    count: 12,
    speedMin: 1.6,
    speedMax: 4.2,
    coneRad: 1.25,
    gravity: 5.5,
    drag: 1.8,
    lifeMinMs: 160,
    lifeMaxMs: 380,
    sizePx: 3,
    streak: 0.045,
    colors: ['#fff3c4', '#ffd166', '#ff9f43', '#ff6b35'],
  },
  bolt: {
    points: 8,
    lifeMs: 190,
    widthPx: 4,
    offset: 0.06,
    reach: 1,
    glowRatio: 3.2,
    coreColor: '#f5ecff',
    glowColor: '#a855f7',
  },
  lightBolt: {
    points: 5,
    lifeMs: 120,
    widthPx: 2,
    offset: 0.045,
    reach: 0.55,
    glowRatio: 3,
    coreColor: '#f5ecff',
    glowColor: '#a855f7',
  },
  shatter: {
    count: 14,
    speedMin: 0.5,
    speedMax: 1.7,
    coneRad: 2.4,
    gravity: 3.6,
    spin: 14,
    lifeMinMs: 380,
    lifeMaxMs: 720,
    sizeMin: 0.014,
    sizeMax: 0.034,
    colors: ['#ffffff', '#e2e8f0', '#7dd3fc', '#38bdf8'],
  },
  smoke: {
    ratePerSec: 56,
    riseMin: 0.35,
    riseMax: 0.9,
    driftMax: 0.12,
    lifeMinMs: 650,
    lifeMaxMs: 1100,
    sizeStart: 0.042,
    sizeGrowth: 2.6,
    alpha: 0.85,
    colors: ['#050505', '#101010', '#1c1c1c', '#3b0f0f'],
  },
} as const;

export const STREAK_GAP_MS = 1000;

export const HUD_BADGE = {
  rowGapPx: 6,
  heightPx: 22,
  gapPx: 6,
  padXPx: 9,
  minWidthPx: 48,
  fontPx: 12,
  glowBlurPx: 10,
  glowPulseMs: 140,
  readyBorderColor: '#fde047',
} as const;

export const END_MODAL = {
  maxWidthPx: 400,
  sideMarginPx: 16,
  padPx: 18,
  titleBlockPx: 46,
  titleFontPx: 30,
  rowPx: 26,
  rowFontPx: 15,
  blockGapPx: 12,
  creditLines: 2,
  creditLineHeightPx: 16,
  creditFontPx: 11,
  buttonWidthPx: 160,
  buttonHeightPx: 44,
  buttonFontPx: 18,
  backdropAlpha: 0.55,
  panelColor: 'rgba(18, 18, 22, 0.96)',
  victoryColor: '#4ade80',
  defeatColor: '#f87171',
} as const;

export const MODEL_STYLE = {
  outlineWidthPx: 3,
  detailLineWidthPx: 1.5,
  hatchLineWidthPx: 1.1,
  hatchStepPx: 4.5,
  hatchLitFraction: 0.52,
  bladeHighlightWidthPx: 2,
  shadowOffsetPx: { x: 3, y: 2 },
  groundShadowHeightRatio: 0.028,
  groundShadowWidthScale: 0.85,
  stunStarsCount: 3,
  stunOrbitRxRatio: 0.14,
  stunOrbitRyRatio: 0.036,
  stunOrbitYOffsetRatio: 0.055,
  stunOrbitSpeedRadPerS: 3.2,
  stunStarSizeRatio: 0.032,
  weakCrackWidthPx: 2.6,
  weakCrackShadowWidthPx: 4.8,
  hudBoxBorderWidthPx: 2,
  hudFontFamily: '"Songti SC", "STSong", serif',
  barOutlineWidthPx: 1.5,
  aoeBorderWidthPx: 2.5,
  aoeTicksWidthPx: 2,
  auraOutlineWidthPx: 2.5,
  auraProgressWidthPx: 4,
  parryRingWidthPx: 3,
  shatterRingWidthPx: 3.5,
  parryArcWidthRatio: 0.035,
  parryArcOuterRatio: 0.065,
  zombieScaleRatio: 0.65,
  zombieFlashAlpha: 0.35,
  zombieStrobePulseMs: 120,
} as const;
