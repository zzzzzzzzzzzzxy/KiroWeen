import {
  DUCK_RATIO,
  EXCERPT_OFFSET_S,
  FRAMES_PER_REV,
  MUSIC_GAIN,
  SCRATCH_SECONDS,
  SCRATCH_SLICE_START_S,
} from '../config';
import { genChop, genScratch, reversed } from './sample-gen';
import { loopCrossfade, normalizePeak, sliceMono } from './song';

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
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> | null = null;
  private musicGain: GainNode | null = null;
  private excerptSrc: AudioBufferSourceNode | null = null;
  private songBuffer: AudioBuffer | null = null;

  private _musicMuted = false;
  private _ducked = false;
  private _driftFrames: number | null = null;
  private _workletSyncCount = 0;
  private peakSamples: Array<{ t: number; db: number }> = [];
  private _peakDbfs: number | null = null;

  /**
   * Synchronously initialize AudioContext on first user gesture, or resume if suspended.
   */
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

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    master.connect(analyser);
    analyser.connect(ctx.destination);
    this.master = master;
    this.analyser = analyser;
    this.analyserBuf = new Float32Array(analyser.fftSize);

    const chopData = genChop(ctx.sampleRate);
    this.chopBuffer = createMonoBuffer(ctx, chopData);
    this.chopReversed = createMonoBuffer(ctx, reversed(chopData));

    const musicGain = ctx.createGain();
    musicGain.gain.value = this.targetMusicGain();
    musicGain.connect(master);
    this.musicGain = musicGain;

    ctx.audioWorklet
      .addModule('/scratch-processor.js')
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
        // Ignore module load errors if context is closed or unavailable
      });
  }

  private targetMusicGain(): number {
    if (this._musicMuted) return 0;
    return this._ducked ? MUSIC_GAIN * DUCK_RATIO : MUSIC_GAIN;
  }

  setSong(buffer: AudioBuffer): void {
    this.songBuffer = buffer;
    if (this._ctx && this.workletNode) {
      const data = buildScratchData(buffer, this._ctx.sampleRate);
      this.workletNode.port.postMessage({ type: 'buffer', data }, [data.buffer]);
    }
  }

  /**
   * Play looping background track starting at Bar 41 (EXCERPT_OFFSET_S).
   */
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
      // Ignore if already stopped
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
    if (!this._ctx || !this.musicGain || this._musicMuted) return;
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

  /**
   * Silently align worklet readPos and targetPos to timeline frame T without opening the gate.
   */
  syncTarget(T: number): void {
    if (!this._ctx || !this.workletNode) return;
    const pos = (T / FRAMES_PER_REV) * this.scratchLen;
    this.workletNode.port.postMessage({ type: 'sync', pos });
    this._workletSyncCount += 1;
  }

  /**
   * Send target sample position locked to timeline frame T. Drops if worklet is not ready.
   */
  setTarget(T: number): void {
    if (!this._ctx || !this.workletNode) return;
    const pos = (T / FRAMES_PER_REV) * this.scratchLen;
    this.workletNode.port.postMessage({ type: 'target', pos });
  }

  /**
   * Release scratch pointer so worklet fades out in place.
   */
  release(): void {
    if (!this._ctx || !this.workletNode) return;
    this.workletNode.port.postMessage({ type: 'release' });
  }

  /**
   * Play hit sound immediately (normal chop or reversed crit chop).
   */
  playHit(crit: boolean): void {
    if (!this._ctx || !this.master) return;
    const buf = crit ? this.chopReversed : this.chopBuffer;
    if (!buf) return;

    const src = this._ctx.createBufferSource();
    src.buffer = buf;
    const gain = this._ctx.createGain();
    gain.gain.value = crit ? 1.0 : 0.7;
    src.connect(gain);
    gain.connect(this.master);
    src.start(this._ctx.currentTime);
  }

  /**
   * Toggle music mute state. No-op when AudioContext is not created.
   */
  toggleMusicMute(): boolean {
    if (!this._ctx || !this.musicGain) return this._musicMuted;
    this._musicMuted = !this._musicMuted;
    const now = this._ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(this.targetMusicGain(), now);
    return this._musicMuted;
  }

  get musicMuted(): boolean {
    return this._musicMuted;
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
