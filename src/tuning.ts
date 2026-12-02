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
  borderWidthPx: 2,
  readyBorderWidthPx: 2.5,
  glowPulseMs: 140,
  readyPulseAlphaMin: 0.16,
  readyPulseAlphaMax: 0.36,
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
  panelBorderWidthPx: 3,
  innerFrameInsetPx: 5,
  buttonBorderWidthPx: 2,
} as const;

export const WAVE_BANNER = {
  durationMs: 2600,
  fadeInMs: 160,
  fadeOutMs: 420,
  topGapPx: 4,
  sideMarginPx: 16,
  maxWidthPx: 340,
  heightPx: 36,
  borderWidthPx: 2.5,
  innerInsetPx: 3,
  waveChipWidthPx: 82,
  waveFontPx: 13,
  nameFontPx: 16,
} as const;

export const PICKER_STYLE = {
  cardGapPx: 12,
  sideMarginPx: 16,
  titleBlockHeightPx: 64,
  rowMinWidthPx: 720,
  rowCardMaxWidthPx: 340,
  rowCardMaxHeightPx: 240,
  columnCardMaxHeightPx: 190,
  cardPadPx: 14,
  cardBorderWidthPx: 2.5,
  cardInnerInsetPx: 4,
  accentBarHeightPx: 5,
  tagHeightPx: 22,
  tagFontPx: 13,
  titleFontPx: 23,
  bodyFontMaxPx: 17,
  bodyFontMinPx: 11,
  headerTitleFontPx: 25,
  headerSubtitleFontPx: 14,
} as const;

export const TURNTABLE_STYLE = {
  hatchStepPx: 9,
  hatchLineWidthPx: 1,
  sectorAlpha: 0.88,
  sectorBurnoutAlpha: 0.36,
  sectorReadyAlpha: 0.96,
  sectorHatchStepPx: 9,
  grooveCount: 4,
  frameFontMinPx: 10,
  frameFontRatio: 0.085,
  hitLineWidthPx: 3,
  boundaryLineWidthPx: 2.5,
  spliceMarkBorderWidthPx: 2,
  needleWidthPx: 4,
  hubFontRatio: 0.1,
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
  nameplateHeightPx: 20,
  phaseBadgeHeightPx: 16,
  overheadGapPx: 4,
  overheadStackGapPx: 3,
  nameplatePadXPx: 16,
  nameplateFontPx: 12,
  phaseFontPx: 10,
} as const;

export const POSE_STYLE = {
  enemyIdleCycleMs: 1200,
  enemyHitMs: 180,
  enemyStrikeMs: 220,
  enemyDeadMs: 500,
  enemyStunFallbackMs: 1500,
  enemyStunWobbleCycles: 3,
  zombieHitMs: 240,
  zombieEndMs: 480,
} as const;

export const TITLE_STYLE = {
  maxWidthPx: 520,
  sideMarginPx: 16,
  topSafePx: 74,
  bottomPadPx: 12,
  maxPanelHeightPx: 256,
  minPanelHeightPx: 168,
  padXPx: 22,
  padYPx: 16,
  borderWidthPx: 3,
  innerInsetPx: 5,
  accentBarHeightPx: 6,
  titleFontPx: 30,
  subtitleFontPx: 17,
  taglineFontPx: 14,
  taglineMinFontPx: 11,
  buttonWidthPx: 180,
  buttonHeightPx: 42,
  buttonFontPx: 18,
  promptFontPx: 12,
} as const;

export const TUTORIAL_STYLE = {
  sideMarginPx: 12,
  topGapPx: 6,
  bottomGapPx: 6,
  maxWidthPx: 760,
  minHeightPx: 42,
  maxHeightPx: 58,
  borderWidthPx: 2.5,
  innerInsetPx: 3,
  chipWidthDesktopPx: 98,
  chipWidthMobilePx: 76,
  skipWidthDesktopPx: 92,
  skipWidthMobilePx: 78,
  skipPadXPx: 8,
  skipHeightPx: 30,
  chipFontPx: 12,
  bodyFontPx: 13,
  bodyMinFontPx: 10,
  skipFontPx: 12,
  scratchMinRad: 0.25,
} as const;

export const INPUT_CURVE = {
  pointerFineGain: 1.0,
  pointerSweepGain: 2.35,
  pointerMaxOmegaRadPerS: 48,
  wheelBaseGain: 1.0,
  wheelFineGain: 0.82,
  wheelSweepGain: 1.55,
  wheelMaxOmegaRadPerS: 20,
  fineSpeedRadPerS: 3.5,
  boostSpeedStartRadPerS: 6.0,
  boostSpeedFullRadPerS: 16.0,
  boostStreakStartRad: 0.85,
  boostStreakFullRad: 1.75,
  streakResetGapMs: 120,
  curveMinDtMs: 8,
  curveMaxDtMs: 80,
  curveDefaultDtMs: 16,
  wheelStreakResetMs: 90,
  wheelInertiaPeakMinPx: 18,
  wheelInertiaDecayCount: 3,
  wheelInertiaRatio: 0.45,
  wheelInertiaCutoffPx: 6,
  wheelInertiaDamp: 0.25,
} as const;
