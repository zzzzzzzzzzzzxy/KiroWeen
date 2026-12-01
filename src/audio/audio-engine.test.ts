import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SFX_BUS_GAIN } from '../tuning';
import { AudioEngine } from './audio-engine';
import { FakeAudioContext, type FakeNode } from './audio-fake';

let fake: FakeAudioContext;

beforeEach(() => {
  fake = new FakeAudioContext();
  (globalThis as unknown as { AudioContext: unknown }).AudioContext = function () {
    return fake;
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  delete (globalThis as unknown as { AudioContext?: unknown }).AudioContext;
});

function started(): AudioEngine {
  const engine = new AudioEngine();
  engine.start();
  return engine;
}

function chain(from: FakeNode): FakeNode[] {
  const path = [from];
  let cur = from;
  while (cur.targets.length > 0 && cur.kind !== 'destination') {
    cur = cur.targets[0];
    path.push(cur);
  }
  return path;
}

describe('M4-T4 AudioEngine graph', () => {
  it('wires sfxBus into master, then a hard limiter, the mute gain, the analyser and the destination', () => {
    started();
    const [sfxBus] = fake
      .nodesOf('gain')
      .filter((n) => n.gain.value === SFX_BUS_GAIN);
    expect(sfxBus).toBeDefined();
    expect(chain(sfxBus).map((n) => n.kind)).toEqual([
      'gain',
      'compressor',
      'compressor',
      'waveShaper',
      'gain',
      'analyser',
      'destination',
    ]);
  });

  it('configures the second compressor as the G-31 hard limiter', () => {
    started();
    const [master, limiter] = fake.nodesOf('compressor');
    const [clipper] = fake.nodesOf('waveShaper');
    expect(master.threshold.value).toBe(-6);
    expect(limiter.threshold.value).toBe(-1);
    expect(limiter.ratio.value).toBe(20);
    expect(limiter.attack.value).toBe(0.001);
    expect(master.targets).toEqual([limiter]);
    expect(limiter.targets).toEqual([clipper]);
  });

  it('wires limiter -> clipper -> muteGain with a hard-clipping curve bounded at +-0.97', () => {
    started();
    const [, limiter] = fake.nodesOf('compressor');
    const [clipper] = fake.nodesOf('waveShaper');
    const analyser = fake.nodesOf('analyser')[0];
    const muteGain = fake.nodesOf('gain').find((n) => n.targets.includes(analyser));
    expect(clipper).toBeDefined();
    expect(muteGain).toBeDefined();
    expect(limiter.targets).toEqual([clipper]);
    expect(clipper.targets).toEqual([muteGain!]);
    expect(clipper.oversample).toBe('none');

    const curve = clipper.curve as Float32Array;
    expect(curve).toBeInstanceOf(Float32Array);
    expect(curve.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(curve[0])).toBeLessThanOrEqual(0.97);
    expect(Math.abs(curve[curve.length - 1])).toBeLessThanOrEqual(0.97);
    expect(curve[0]).toBeCloseTo(-0.97, 5);
    expect(curve[curve.length - 1]).toBeCloseTo(0.97, 5);
    expect(curve[(curve.length - 1) >> 1]).toBe(0);
    expect(curve[(curve.length - 1) >> 2]).toBeCloseTo(-0.5, 4);
    for (let i = 0; i < curve.length; i++) {
      expect(Math.abs(curve[i])).toBeLessThanOrEqual(0.97);
    }
  });

  it('sends the music gain through the same limiter and mute point', () => {
    started();
    const musicGain = fake.nodesOf('gain').find((n) => n.gain.value === 0.5);
    expect(musicGain).toBeDefined();
    expect(chain(musicGain!).map((n) => n.kind)).toEqual([
      'gain',
      'compressor',
      'compressor',
      'waveShaper',
      'gain',
      'analyser',
      'destination',
    ]);
  });

  it('routes the slice hit sound through sfxBus, not straight into master', () => {
    const engine = started();
    const [master] = fake.nodesOf('compressor');
    const before = fake.nodes.length;
    engine.playHit(true);
    const added = fake.nodes.slice(before);
    const hitGain = added.find((n) => n.kind === 'gain');
    expect(hitGain).toBeDefined();
    expect(hitGain!.targets.some((t) => t.gain.value === SFX_BUS_GAIN)).toBe(true);
    expect(master.targets.includes(hitGain!)).toBe(false);
  });

  it('routes a combat sfx through sfxBus', () => {
    const engine = started();
    const bus = fake.nodesOf('gain').find((n) => n.gain.value === SFX_BUS_GAIN)!;
    engine.playSfx({ id: 'parry', light: false });
    const outs = fake.nodesOf('gain').filter((n) => n.targets.includes(bus));
    expect(outs).toHaveLength(1);
    expect(outs[0].gain.value).toBeLessThanOrEqual(0.5);
  });

  it('does nothing before start', () => {
    const engine = new AudioEngine();
    expect(() => engine.playSfx({ id: 'parry', light: false })).not.toThrow();
    expect(() => engine.playHit(false)).not.toThrow();
    expect(fake.nodes).toHaveLength(0);
  });

  it('prefixes the worklet addModule path with import.meta.env.BASE_URL', () => {
    const spy = vi.spyOn(fake.audioWorklet, 'addModule');
    started();
    const expectedDefault = `${import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`}scratch-processor.js`;
    expect(spy).toHaveBeenCalledWith(expectedDefault);

    vi.stubEnv('BASE_URL', '/KiroWeen/');
    const fakeSub = new FakeAudioContext();
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = function () {
      return fakeSub;
    };
    const spySub = vi.spyOn(fakeSub.audioWorklet, 'addModule');
    started();
    expect(spySub).toHaveBeenCalledWith('/KiroWeen/scratch-processor.js');

    vi.stubEnv('BASE_URL', '/KiroWeen');
    const fakeNoSlash = new FakeAudioContext();
    (globalThis as unknown as { AudioContext: unknown }).AudioContext = function () {
      return fakeNoSlash;
    };
    const spyNoSlash = vi.spyOn(fakeNoSlash.audioWorklet, 'addModule');
    started();
    expect(spyNoSlash).toHaveBeenCalledWith('/KiroWeen/scratch-processor.js');
  });

  it('prefixes SONG_URL with import.meta.env.BASE_URL', async () => {
    vi.stubEnv('BASE_URL', '/KiroWeen/');
    vi.resetModules();
    const cfg = await import('../config');
    expect(cfg.SONG_URL).toBe('/KiroWeen/audio/in-a-heartbeat.mp3');
  });
});

describe('M4-T4 all-audio mute', () => {
  function muteGainOf(): FakeNode {
    const analyser = fake.nodesOf('analyser')[0];
    return fake.nodesOf('gain').find((n) => n.targets.includes(analyser))!;
  }

  it('starts unmuted with the mute point right before the analyser', () => {
    const engine = started();
    expect(engine.audioMuted).toBe(false);
    expect(muteGainOf().gain.value).toBe(1);
  });

  it('ramps the mute gain to 0 and back to 1', () => {
    const engine = started();
    const mute = muteGainOf();
    expect(engine.toggleAudioMute()).toBe(true);
    expect(engine.audioMuted).toBe(true);
    expect(mute.gain.calls.at(-1)).toEqual(['linear', 0, expect.any(Number)]);
    expect(engine.toggleAudioMute()).toBe(false);
    expect(mute.gain.calls.at(-1)).toEqual(['linear', 1, expect.any(Number)]);
  });

  it('leaves the music gain alone so unmuting restores everything at once', () => {
    const engine = started();
    const musicGain = fake.nodesOf('gain').find((n) => n.gain.value === 0.5)!;
    const callsBefore = musicGain.gain.calls.length;
    engine.toggleAudioMute();
    expect(musicGain.gain.calls.length).toBe(callsBefore);
    expect(musicGain.gain.value).toBe(0.5);
  });

  it('reads silence right after muting', () => {
    const engine = started();
    engine.samplePeak(0);
    engine.toggleAudioMute();
    expect(engine.peakDbfs).toBe(-Infinity);
  });

  it('remembers a mute pressed before the context exists', () => {
    const engine = new AudioEngine();
    engine.toggleAudioMute();
    expect(engine.audioMuted).toBe(true);
    engine.start();
    expect(muteGainOf().gain.value).toBe(0);
  });
});
