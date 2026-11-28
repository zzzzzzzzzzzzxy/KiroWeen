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
