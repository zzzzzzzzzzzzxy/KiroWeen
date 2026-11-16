import { CLOCK_WINDOW, JUDGE_OFFSET_MS } from './slice-config';

export interface RoundClock {
  /** 把 performance.now() 时间域的时刻 perfMs 换算成局内时间（毫秒） */
  toRoundMs(perfMs: number): number;
}

export class AudioRoundClock implements RoundClock {
  constructor(
    private readonly ctx: AudioContext,
    private readonly startCtx: number,
  ) {}

  toRoundMs(perfMs: number): number {
    const ts = this.ctx.getOutputTimestamp();
    let ctxAt: number;
    if (
      ts.performanceTime !== undefined &&
      ts.contextTime !== undefined &&
      ts.performanceTime > 0 &&
      ts.contextTime > 0
    ) {
      ctxAt = ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    } else {
      const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
      ctxAt =
        this.ctx.currentTime - latency + (perfMs - performance.now()) / 1000;
    }
    return (ctxAt - this.startCtx) * 1000 - JUDGE_OFFSET_MS;
  }
}

export class FakeRoundClock implements RoundClock {
  constructor(public readonly startPerf: number) {}

  toRoundMs(perfMs: number): number {
    return perfMs - this.startPerf;
  }
}

export class ClockJitterMeter {
  private readonly diffs: number[];
  private head = 0;
  private count = 0;
  private prevPerf: number | null = null;
  private prevRound: number | null = null;

  constructor(private readonly windowSize: number = CLOCK_WINDOW) {
    this.diffs = new Array<number>(windowSize).fill(0);
  }

  record(perfMs: number, roundMs: number): void {
    if (this.prevPerf !== null && this.prevRound !== null) {
      const err = Math.abs(roundMs - this.prevRound - (perfMs - this.prevPerf));
      this.diffs[this.head] = err;
      this.head = (this.head + 1) % this.windowSize;
      if (this.count < this.windowSize) {
        this.count += 1;
      }
    }
    this.prevPerf = perfMs;
    this.prevRound = roundMs;
  }

  p95(): number | null {
    if (this.count === 0) return null;
    const sample = this.diffs.slice(0, this.count).sort((a, b) => a - b);
    const idx = Math.min(
      sample.length - 1,
      Math.max(0, Math.ceil(sample.length * 0.95) - 1),
    );
    return sample[idx];
  }

  reset(): void {
    this.head = 0;
    this.count = 0;
    this.prevPerf = null;
    this.prevRound = null;
  }
}
