/// <reference types="vite/client" />
import {
  DUCK_RATIO,
  EXCERPT_OFFSET_S,
  FRAMES_PER_REV,
  MUSIC_GAIN,
  SCRATCH_SECONDS,
  SCRATCH_SLICE_START_S,
} from '../config';
import { SFX_BUS_GAIN } from '../tuning';
import { genSfxNoise, scheduleSfx, type SfxCue } from './combat-sfx';
import { genChop, genScratch, reversed } from './sample-gen';
import { loopCrossfade, normalizePeak, sliceMono } from './song';

const LIMITER_THRESHOLD_DB = -1;
const LIMITER_KNEE_DB = 0;
const LIMITER_RATIO = 20;
const LIMITER_ATTACK_S = 0.001;
const LIMITER_RELEASE_S = 0.05;
const CLIP_THRESHOLD = 0.97;
const CLIP_CURVE_SAMPLES = 4097;
const MUTE_RAMP_S = 0.01;

function f32Floor(limit: number): number {
  const f = Math.fround(limit);
  if (f <= limit) return f;
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, f);
  view.setUint32(0, view.getUint32(0) - 1);
  return view.getFloat32(0);
}

function createHardClipCurve(
  threshold: number,
  samples: number,
): Float32Array<ArrayBuffer> {
  const bound = f32Floor(threshold);
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.max(-bound, Math.min(bound, x));
  }
  return curve;
}

function createMonoBuffer(ctx: AudioContext, data: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  return buf;
}

function buildScratchData(
  songBuffer: AudioBuffer | null,
  dstRate: number,
): Float32Array {
  if (!songBuffer) {
    return genScratch(dstRate);
  }
  const channels: Float32Array[] = [];
  for (let c = 0; c < songBuffer.numberOfChannels; c++) {
    channels.push(songBuffer.getChannelData(c));
  }
  const sliced = sliceMono(
    channels,
    songBuffer.sampleRate,
    EXCERPT_OFFSET_S + SCRATCH_SLICE_START_S,
    SCRATCH_SECONDS,
    dstRate,
  );
  const faded = loopCrossfade(sliced, dstRate, 10);
  return normalizePeak(faded, 0.9);
}

export class AudioEngine {
  private _ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scratchLen = 0;

  private chopBuffer: AudioBuffer | null = null;
  private chopReversed: AudioBuffer | null = null;
  private master: DynamicsCompressorNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private clipper: WaveShaperNode | null = null;
  private muteGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private sfxNoise: AudioBuffer | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> | null = null;
  private musicGain: GainNode | null = null;
  private excerptSrc: AudioBufferSourceNode | null = null;
  private songBuffer: AudioBuffer | null = null;

  private _audioMuted = false;
  private _ducked = false;
  private _driftFrames: number | null = null;
  private _workletSyncCount = 0;
  private peakSamples: Array<{ t: number; db: number }> = [];
  private _peakDbfs: number | null = null;

  start(): void {
    if (this._ctx) {
      if (this._ctx.state === 'suspended') {
        void this._ctx.resume();
      }
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this._ctx = ctx;
    this.scratchLen = Math.round(SCRATCH_SECONDS * ctx.sampleRate);

    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -6;
    master.knee.value = 0;
    master.ratio.value = 12;
    master.attack.value = 0.003;
    master.release.value = 0.1;

    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = LIMITER_THRESHOLD_DB;
    limiter.knee.value = LIMITER_KNEE_DB;
    limiter.ratio.value = LIMITER_RATIO;
    limiter.attack.value = LIMITER_ATTACK_S;
    limiter.release.value = LIMITER_RELEASE_S;

    const clipper = ctx.createWaveShaper();
    clipper.curve = createHardClipCurve(CLIP_THRESHOLD, CLIP_CURVE_SAMPLES);
    clipper.oversample = 'none';

    const muteGain = ctx.createGain();
    muteGain.gain.value = this._audioMuted ? 0 : 1;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    master.connect(limiter);
    limiter.connect(clipper);
    clipper.connect(muteGain);
    muteGain.connect(analyser);
    analyser.connect(ctx.destination);
    this.master = master;
    this.limiter = limiter;
    this.clipper = clipper;
    this.muteGain = muteGain;
    this.analyser = analyser;
    this.analyserBuf = new Float32Array(analyser.fftSize);

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_BUS_GAIN;
    sfxBus.connect(master);
    this.sfxBus = sfxBus;
    const noiseData = genSfxNoise(ctx.sampleRate);
    this.sfxNoise = createMonoBuffer(ctx, noiseData);

    const chopData = genChop(ctx.sampleRate);
    this.chopBuffer = createMonoBuffer(ctx, chopData);
    this.chopReversed = createMonoBuffer(ctx, reversed(chopData));

    const musicGain = ctx.createGain();
    musicGain.gain.value = this.targetMusicGain();
    musicGain.connect(master);
    this.musicGain = musicGain;

    const baseUrl = import.meta.env.BASE_URL;
    const workletUrl = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}scratch-processor.js`;
    ctx.audioWorklet
      .addModule(workletUrl)
      .then(() => {
        if (this._ctx !== ctx) return;
        const node = new AudioWorkletNode(ctx, 'scratch-processor', {
          numberOfInputs: 0,
          outputChannelCount: [1],
        });
        node.connect(master);
        node.port.onmessage = (e: MessageEvent) => {
          const msg = e.data;
          if (msg && msg.type === 'pos' && this.scratchLen > 0) {
            this._driftFrames =
              (Math.abs(msg.readPos - msg.targetPos) / this.scratchLen) *
              FRAMES_PER_REV;
          }
        };
        const data = buildScratchData(this.songBuffer, ctx.sampleRate);
        node.port.postMessage({ type: 'buffer', data }, [data.buffer]);
        this.workletNode = node;
      })
      .catch(() => {
      });
  }

  private targetMusicGain(): number {
    return this._ducked ? MUSIC_GAIN * DUCK_RATIO : MUSIC_GAIN;
  }

  setSong(buffer: AudioBuffer): void {
    this.songBuffer = buffer;
    if (this._ctx && this.workletNode) {
      const data = buildScratchData(buffer, this._ctx.sampleRate);
      this.workletNode.port.postMessage({ type: 'buffer', data }, [data.buffer]);
    }
  }

  playMusic(when = this._ctx?.currentTime ?? 0): AudioBufferSourceNode | null {
    if (!this._ctx || !this.songBuffer || !this.musicGain) return null;
    this.stopMusic();
    const src = this._ctx.createBufferSource();
    src.buffer = this.songBuffer;
    const offset =
      this.songBuffer.duration > EXCERPT_OFFSET_S ? EXCERPT_OFFSET_S : 0;
    src.loop = true;
    src.loopStart = offset;
    src.loopEnd = this.songBuffer.duration;
    src.connect(this.musicGain);
    src.start(when, offset);
    this.excerptSrc = src;
    return src;
  }

  stopMusic(): void {
    if (!this.excerptSrc) return;
    try {
      this.excerptSrc.stop();
    } catch {
    }
    this.excerptSrc.disconnect();
    this.excerptSrc = null;
  }

  get isMusicPlaying(): boolean {
    return this.excerptSrc !== null;
  }

  playExcerpt(when: number): AudioBufferSourceNode | null {
    return this.playMusic(when);
  }

  stopExcerpt(): void {
    this.stopMusic();
  }

  duck(on: boolean): void {
    this._ducked = on;
    if (!this._ctx || !this.musicGain) return;
    this.musicGain.gain.setTargetAtTime(
      this.targetMusicGain(),
      this._ctx.currentTime,
      0.02,
    );
  }

  samplePeak(nowMs: number): void {
    if (!this._ctx || !this.analyser || !this.analyserBuf) return;
    this.analyser.getFloatTimeDomainData(this.analyserBuf);
    let maxAbs = 0;
    for (let i = 0; i < this.analyserBuf.length; i++) {
      const a = Math.abs(this.analyserBuf[i]);
      if (a > maxAbs) maxAbs = a;
    }
    const db = maxAbs > 0 ? 20 * Math.log10(maxAbs) : -Infinity;
    this.peakSamples.push({ t: nowMs, db });
    while (
      this.peakSamples.length > 0 &&
      nowMs - this.peakSamples[0].t > 1000
    ) {
      this.peakSamples.shift();
    }
    let maxDb = -Infinity;
    for (let i = 0; i < this.peakSamples.length; i++) {
      if (this.peakSamples[i].db > maxDb) maxDb = this.peakSamples[i].db;
    }
    this._peakDbfs = Number.isFinite(maxDb) ? maxDb : -Infinity;
  }

  syncTarget(T: number): void {
    if (!this._ctx || !this.workletNode) return;
    const pos = (T / FRAMES_PER_REV) * this.scratchLen;
    this.workletNode.port.postMessage({ type: 'sync', pos });
    this._workletSyncCount += 1;
  }

  setTarget(T: number): void {
    if (!this._ctx || !this.workletNode) return;
    const pos = (T / FRAMES_PER_REV) * this.scratchLen;
    this.workletNode.port.postMessage({ type: 'target', pos });
  }

  release(): void {
    if (!this._ctx || !this.workletNode) return;
    this.workletNode.port.postMessage({ type: 'release' });
  }

  playHit(crit: boolean): void {
    if (!this._ctx || !this.sfxBus) return;
    const buf = crit ? this.chopReversed : this.chopBuffer;
    if (!buf) return;

    const src = this._ctx.createBufferSource();
    src.buffer = buf;
    const gain = this._ctx.createGain();
    gain.gain.value = crit ? 1.0 : 0.7;
    src.connect(gain);
    gain.connect(this.sfxBus);
    src.start(this._ctx.currentTime);
  }

  playSfx(cue: SfxCue): void {
    if (!this._ctx || !this.sfxBus || !this.sfxNoise) return;
    scheduleSfx(this._ctx, this.sfxBus, this.sfxNoise, cue, this._ctx.currentTime);
  }

  toggleAudioMute(): boolean {
    this._audioMuted = !this._audioMuted;
    if (this._ctx && this.muteGain) {
      const now = this._ctx.currentTime;
      const gain = this.muteGain.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(this._audioMuted ? 0 : 1, now + MUTE_RAMP_S);
    }
    this.peakSamples.length = 0;
    this._peakDbfs = this._audioMuted ? -Infinity : this._peakDbfs;
    return this._audioMuted;
  }

  get audioMuted(): boolean {
    return this._audioMuted;
  }

  get peakDbfs(): number | null {
    return this._ctx ? this._peakDbfs : null;
  }

  get masterNode(): DynamicsCompressorNode | null {
    return this.master;
  }

  get ctx(): AudioContext | null {
    return this._ctx;
  }

  get hasSong(): boolean {
    return this.songBuffer !== null;
  }

  get driftFrames(): number | null {
    return this._ctx ? this._driftFrames : null;
  }

  get workletSyncCount(): number {
    return this._workletSyncCount;
  }

  get baseLatency(): number | null {
    if (!this._ctx) return null;
    return typeof this._ctx.baseLatency === 'number'
      ? this._ctx.baseLatency
      : null;
  }

  get outputLatency(): number | null {
    if (!this._ctx) return null;
    return typeof this._ctx.outputLatency === 'number'
      ? this._ctx.outputLatency
      : null;
  }
}
