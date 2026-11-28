import type { BattleFeedback } from '../combat/enemy';
import type { ActionEvent } from '../core/game-state';
import {
  SFX,
  SFX_LIGHT_GAIN_RATIO,
  SFX_NOISE_OFFSET_STEP_S,
  SFX_NOISE_SEED,
  SFX_NOISE_SECONDS,
  type SfxLayer,
  type SfxSpec,
} from '../tuning';
import { mulberry32 } from './sample-gen';

export type SfxId = keyof typeof SFX;

export interface SfxCue {
  id: SfxId;
  light: boolean;
}

export interface ResolvedSfx {
  id: SfxId;
  light: boolean;
  peakGain: number;
  layers: readonly SfxLayer[];
}

export type SfxCounts = Record<SfxId, number>;

export function createSfxCounts(): SfxCounts {
  return { parry: 0, deflect: 0, shatter: 0, overload: 0, burnout: 0 };
}

export function sfxCuesForFeedback(feedback: BattleFeedback): SfxCue[] {
  switch (feedback.type) {
    case 'perfect_parry':
      return [{ id: 'parry', light: false }];
    case 'deflect':
      return [{ id: 'deflect', light: false }];
    case 'shatter':
      return [{ id: 'shatter', light: false }];
    case 'hit':
      if (feedback.actionType === 'overload') {
        return [{ id: 'overload', light: false }];
      }
      if (feedback.actionType === 'seam_arc') {
        return [{ id: 'overload', light: true }];
      }
      return [];
    default:
      return [];
  }
}

export function sfxCuesForAction(event: Pick<ActionEvent, 'type'>): SfxCue[] {
  return event.type === 'burnout' ? [{ id: 'burnout', light: false }] : [];
}

export function tallySfx(counts: SfxCounts, cue: SfxCue): void {
  if (!cue.light) {
    counts[cue.id] += 1;
  }
}

export function resolveSfx(cue: SfxCue): ResolvedSfx {
  const spec: SfxSpec = SFX[cue.id];
  if (!cue.light) {
    return {
      id: cue.id,
      light: false,
      peakGain: spec.peakGain,
      layers: spec.layers,
    };
  }
  return {
    id: cue.id,
    light: true,
    peakGain: spec.peakGain * SFX_LIGHT_GAIN_RATIO,
    layers: spec.layers.filter((layer) => layer.lightOmit !== true),
  };
}

export function peakBound(sfx: ResolvedSfx): number {
  let sum = 0;
  for (const layer of sfx.layers) {
    sum += layer.level;
  }
  return sfx.peakGain * sum;
}

export function genSfxNoise(sampleRate: number): Float32Array {
  const len = Math.round(SFX_NOISE_SECONDS * sampleRate);
  const buf = new Float32Array(len);
  const rng = mulberry32(SFX_NOISE_SEED);
  for (let i = 0; i < len; i++) {
    buf[i] = rng() * 2 - 1;
  }
  return buf;
}

const ENVELOPE_FLOOR = 0.0001;
const STOP_TAIL_S = 0.05;

function applyEnvelope(
  param: AudioParam,
  when: number,
  layer: SfxLayer,
): void {
  param.setValueAtTime(0, when);
  param.linearRampToValueAtTime(layer.level, when + layer.attackS);
  param.exponentialRampToValueAtTime(
    ENVELOPE_FLOOR,
    when + layer.attackS + layer.decayS,
  );
}

export function scheduleSfx(
  ctx: BaseAudioContext,
  bus: AudioNode,
  noise: AudioBuffer,
  cue: SfxCue,
  when: number,
): void {
  const sfx = resolveSfx(cue);
  const out = ctx.createGain();
  out.gain.value = sfx.peakGain;
  out.connect(bus);

  let noiseIndex = 0;
  for (const layer of sfx.layers) {
    const end = when + layer.attackS + layer.decayS;
    const env = ctx.createGain();
    applyEnvelope(env.gain, when, layer);
    env.connect(out);

    if (layer.kind === 'tone') {
      const osc = ctx.createOscillator();
      osc.type = layer.wave;
      osc.frequency.setValueAtTime(layer.startHz, when);
      osc.frequency.exponentialRampToValueAtTime(layer.endHz, end);
      osc.connect(env);
      osc.start(when);
      osc.stop(end + STOP_TAIL_S);
    } else {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filter;
      filter.frequency.value = layer.hz;
      filter.Q.value = layer.q;
      src.connect(filter);
      filter.connect(env);
      const offset = (noiseIndex * SFX_NOISE_OFFSET_STEP_S) % (noise.duration / 2);
      noiseIndex += 1;
      src.start(when, offset);
      src.stop(end + STOP_TAIL_S);
    }
  }
}
