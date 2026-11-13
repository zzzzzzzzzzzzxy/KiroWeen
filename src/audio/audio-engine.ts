import { FRAMES_PER_REV, LOOP_GAIN, SCRATCH_SECONDS } from '../config';
import { genChop, genLoop, genScratch, reversed } from './sample-gen';

function createMonoBuffer(ctx: AudioContext, data: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  return buf;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scratchLen = 0;

  private chopBuffer: AudioBuffer | null = null;
  private chopReversed: AudioBuffer | null = null;
  private loopBuffer: AudioBuffer | null = null;
  private loopGain: GainNode | null = null;

  private _loopMuted = false;
  private _driftFrames: number | null = null;

  /**
   * Synchronously initialize AudioContext on first user gesture, or resume if suspended.
   */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.scratchLen = Math.round(SCRATCH_SECONDS * ctx.sampleRate);

    const chopData = genChop(ctx.sampleRate);
    this.chopBuffer = createMonoBuffer(ctx, chopData);
    this.chopReversed = createMonoBuffer(ctx, reversed(chopData));
    this.loopBuffer = createMonoBuffer(ctx, genLoop(ctx.sampleRate));

    const loopGain = ctx.createGain();
    loopGain.gain.value = this._loopMuted ? 0 : LOOP_GAIN;
    loopGain.connect(ctx.destination);
    this.loopGain = loopGain;

    const loopSrc = ctx.createBufferSource();
    loopSrc.buffer = this.loopBuffer;
    loopSrc.loop = true;
    loopSrc.connect(loopGain);
    loopSrc.start();

    ctx.audioWorklet
      .addModule('/scratch-processor.js')
      .then(() => {
        if (this.ctx !== ctx) return;
        const node = new AudioWorkletNode(ctx, 'scratch-processor', {
          numberOfInputs: 0,
          outputChannelCount: [1],
        });
        node.connect(ctx.destination);
        node.port.onmessage = (e: MessageEvent) => {
          const msg = e.data;
          if (msg && msg.type === 'pos' && this.scratchLen > 0) {
            this._driftFrames =
              (Math.abs(msg.readPos - msg.targetPos) / this.scratchLen) * FRAMES_PER_REV;
          }
        };
        const data = genScratch(ctx.sampleRate);
        node.port.postMessage({ type: 'buffer', data }, [data.buffer]);
        this.workletNode = node;
      })
      .catch(() => {
        // Ignore module load errors if context is closed or unavailable
      });
  }

  /**
   * Send target sample position locked to timeline frame T. Drops if worklet is not ready.
   */
  setTarget(T: number): void {
    if (!this.ctx || !this.workletNode) return;
    const pos = (T / FRAMES_PER_REV) * this.scratchLen;
    this.workletNode.port.postMessage({ type: 'target', pos });
  }

  /**
   * Release scratch pointer so worklet fades out in place.
   */
  release(): void {
    if (!this.ctx || !this.workletNode) return;
    this.workletNode.port.postMessage({ type: 'release' });
  }

  /**
   * Play hit sound immediately (normal chop or reversed crit chop).
   */
  playHit(crit: boolean): void {
    if (!this.ctx) return;
    const buf = crit ? this.chopReversed : this.chopBuffer;
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = crit ? 1.0 : 0.7;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(this.ctx.currentTime);
  }

  /**
   * Toggle backing loop mute state. No-op when AudioContext is not created.
   */
  toggleLoopMute(): boolean {
    if (!this.ctx || !this.loopGain) return this._loopMuted;
    this._loopMuted = !this._loopMuted;
    this.loopGain.gain.value = this._loopMuted ? 0 : LOOP_GAIN;
    return this._loopMuted;
  }

  get loopMuted(): boolean {
    return this._loopMuted;
  }

  get driftFrames(): number | null {
    return this.ctx ? this._driftFrames : null;
  }

  get baseLatency(): number | null {
    if (!this.ctx) return null;
    return typeof this.ctx.baseLatency === 'number' ? this.ctx.baseLatency : null;
  }

  get outputLatency(): number | null {
    if (!this.ctx) return null;
    return typeof this.ctx.outputLatency === 'number' ? this.ctx.outputLatency : null;
  }
}
