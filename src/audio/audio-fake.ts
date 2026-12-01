export type ParamCall = [string, ...number[]];

export class FakeParam {
  value: number;
  calls: ParamCall[] = [];

  constructor(value = 0) {
    this.value = value;
  }

  setValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push(['set', v, t]);
    return this;
  }

  linearRampToValueAtTime(v: number, t: number): this {
    this.calls.push(['linear', v, t]);
    return this;
  }

  exponentialRampToValueAtTime(v: number, t: number): this {
    this.calls.push(['exp', v, t]);
    return this;
  }

  setTargetAtTime(v: number, t: number, k: number): this {
    this.calls.push(['target', v, t, k]);
    return this;
  }

  cancelScheduledValues(t: number): this {
    this.calls.push(['cancel', t]);
    return this;
  }
}

export class FakeNode {
  readonly kind: string;
  readonly targets: FakeNode[] = [];
  readonly params: Record<string, FakeParam> = {};
  props: Record<string, unknown> = {};
  started: number[] = [];
  stopped: number[] = [];

  constructor(kind: string, params: Record<string, number> = {}) {
    this.kind = kind;
    for (const [name, value] of Object.entries(params)) {
      this.params[name] = new FakeParam(value);
    }
  }

  connect(target: FakeNode): FakeNode {
    this.targets.push(target);
    return target;
  }

  disconnect(): void {
    this.targets.length = 0;
  }

  start(when = 0): void {
    this.started.push(when);
  }

  stop(when = 0): void {
    this.stopped.push(when);
  }

  get gain(): FakeParam {
    return this.params.gain;
  }

  get frequency(): FakeParam {
    return this.params.frequency;
  }

  get Q(): FakeParam {
    return this.params.Q;
  }

  get threshold(): FakeParam {
    return this.params.threshold;
  }

  get knee(): FakeParam {
    return this.params.knee;
  }

  get ratio(): FakeParam {
    return this.params.ratio;
  }

  get attack(): FakeParam {
    return this.params.attack;
  }

  get release(): FakeParam {
    return this.params.release;
  }

  set type(v: string) {
    this.props.type = v;
  }

  get type(): string {
    return String(this.props.type ?? '');
  }

  set buffer(v: unknown) {
    this.props.buffer = v;
  }

  get buffer(): unknown {
    return this.props.buffer;
  }

  set curve(v: Float32Array | null) {
    this.props.curve = v;
  }

  get curve(): Float32Array | null {
    return (this.props.curve as Float32Array | null | undefined) ?? null;
  }

  set oversample(v: string) {
    this.props.oversample = v;
  }

  get oversample(): string {
    return String(this.props.oversample ?? 'none');
  }

  fftSize = 2048;

  getFloatTimeDomainData(out: Float32Array): void {
    out.fill(0);
  }
}

export interface FakeBuffer {
  duration: number;
  length: number;
  sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

export class FakeAudioContext {
  readonly sampleRate = 48000;
  currentTime = 0;
  state = 'running';
  baseLatency = 0.01;
  outputLatency = 0.02;
  readonly destination = new FakeNode('destination');
  readonly nodes: FakeNode[] = [];
  readonly audioWorklet = {
    addModule: (): Promise<void> => Promise.reject(new Error('no worklet')),
  };

  private make(kind: string, params: Record<string, number> = {}): FakeNode {
    const node = new FakeNode(kind, params);
    this.nodes.push(node);
    return node;
  }

  nodesOf(kind: string): FakeNode[] {
    return this.nodes.filter((n) => n.kind === kind);
  }

  createGain(): FakeNode {
    return this.make('gain', { gain: 1 });
  }

  createDynamicsCompressor(): FakeNode {
    return this.make('compressor', {
      threshold: -24,
      knee: 30,
      ratio: 12,
      attack: 0.003,
      release: 0.25,
    });
  }

  createAnalyser(): FakeNode {
    return this.make('analyser');
  }

  createOscillator(): FakeNode {
    return this.make('oscillator', { frequency: 440 });
  }

  createBiquadFilter(): FakeNode {
    return this.make('filter', { frequency: 350, Q: 1 });
  }

  createBufferSource(): FakeNode {
    return this.make('bufferSource');
  }

  createWaveShaper(): FakeNode {
    return this.make('waveShaper');
  }

  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      duration: length / sampleRate,
      length,
      sampleRate,
      getChannelData: (c: number) => data[c],
    };
  }

  resume(): Promise<void> {
    return Promise.resolve();
  }
}
