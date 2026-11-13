import { SCRATCH_SECONDS } from '../config';

/**
 * Deterministic PRNG (mulberry32). Returns values in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function peakNormalize(buf: Float32Array): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs > 0.95) {
    const scale = 0.95 / maxAbs;
    for (let i = 0; i < buf.length; i++) {
      buf[i] *= scale;
    }
  }
  return buf;
}

/**
 * Generate 2.0s vocal-like "ahhh" scratch sample with 5ms head/tail linear fade.
 */
export function genScratch(sampleRate: number): Float32Array {
  const len = Math.round(SCRATCH_SECONDS * sampleRate);
  const buf = new Float32Array(len);
  const rng = mulberry32(1);
  const fadeSamples = Math.min(Math.round(0.005 * sampleRate), Math.floor(len / 2));

  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const f0 = 220 * (1 + 0.25 * Math.sin(2 * Math.PI * 0.5 * t));
    phase += f0 / sampleRate;
    const frac = phase - Math.floor(phase);
    const saw = 2 * frac - 1;
    const sin3 = Math.sin(2 * Math.PI * 3 * t);
    const amp = 0.6 + 0.4 * sin3 * sin3;
    const noise = (rng() * 2 - 1) * 0.05;
    let sample = (saw * amp + noise) * 0.8;

    if (fadeSamples > 0) {
      if (i < fadeSamples) {
        sample *= i / fadeSamples;
      } else if (i >= len - fadeSamples) {
        sample *= (len - 1 - i) / fadeSamples;
      }
    }

    buf[i] = sample;
  }

  return peakNormalize(buf);
}

/**
 * Generate 0.12s chop hit sample: decayed noise + 90Hz sine thump.
 */
export function genChop(sampleRate: number): Float32Array {
  const len = Math.round(0.12 * sampleRate);
  const buf = new Float32Array(len);
  const rng = mulberry32(1);

  let phase = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    phase += 90 / sampleRate;
    const noise = rng() * 2 - 1;
    const tone = Math.sin(2 * Math.PI * phase);
    buf[i] = noise * Math.exp(-t / 0.025) * 0.6 + tone * Math.exp(-t / 0.04) * 0.8;
  }

  return peakNormalize(buf);
}

/**
 * Generate 4.8s (100 BPM, 2 bars of 4/4) backing loop: kick on beats 1 & 3, hi-hat on 8th notes.
 */
export function genLoop(sampleRate: number): Float32Array {
  const durationSec = 4.8;
  const len = Math.round(durationSec * sampleRate);
  const buf = new Float32Array(len);
  const rng = mulberry32(1);

  const kickPeriodSamples = Math.round(1.2 * sampleRate); // beats 1 and 3 (every 2 beats at 100 BPM)
  const hatPeriodSamples = Math.round(0.3 * sampleRate); // 8th notes (0.5 beat at 100 BPM)

  let kickPhase = 0;
  for (let i = 0; i < len; i++) {
    const kickIdx = i % kickPeriodSamples;
    if (kickIdx === 0) {
      kickPhase = 0;
    }
    const localKickT = kickIdx / sampleRate;
    const kickFreq = 50 + 70 * Math.exp(-localKickT / 0.05);
    kickPhase += kickFreq / sampleRate;
    const kick = Math.sin(2 * Math.PI * kickPhase) * Math.exp(-localKickT / 0.12) * 1.0;

    const hatIdx = i % hatPeriodSamples;
    const localHatT = hatIdx / sampleRate;
    const hat = (rng() * 2 - 1) * Math.exp(-localHatT / 0.015) * 0.3;

    buf[i] = kick + hat;
  }

  return peakNormalize(buf);
}

/**
 * Return a new Float32Array with elements in reverse order, without mutating src.
 */
export function reversed(src: Float32Array): Float32Array {
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i++) {
    out[i] = src[src.length - 1 - i];
  }
  return out;
}
