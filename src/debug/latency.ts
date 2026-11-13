import { LATENCY_WINDOW } from '../config';

class RingBuffer {
  private readonly buf: Float64Array;
  private head = 0;
  private count = 0;

  constructor(size: number) {
    this.buf = new Float64Array(size);
  }

  push(value: number): void {
    this.buf[this.head] = value;
    this.head = (this.head + 1) % this.buf.length;
    if (this.count < this.buf.length) {
      this.count += 1;
    }
  }

  percentiles(): { p50: number; p95: number; max: number } {
    if (this.count === 0) {
      return { p50: 0, p95: 0, max: 0 };
    }
    const sorted = Array.from(this.buf.subarray(0, this.count)).sort(
      (a, b) => a - b,
    );
    const n = sorted.length;
    const p50 = sorted[Math.min(n - 1, Math.floor(0.5 * (n - 1)))];
    const p95 = sorted[Math.min(n - 1, Math.floor(0.95 * (n - 1)))];
    const max = sorted[n - 1];
    return { p50, p95, max };
  }
}

export interface LatencyStats {
  p50: number;
  p95: number;
  max: number;
  drawP95: number;
}

export class LatencyMeter {
  private pendingInputTs = Infinity;
  private readonly inputToRender = new RingBuffer(LATENCY_WINDOW);
  private readonly drawTimes = new RingBuffer(LATENCY_WINDOW);

  markInput(ts: number): void {
    if (ts < this.pendingInputTs) {
      this.pendingInputTs = ts;
    }
  }

  markFrameDrawn(drawMs: number): void {
    this.drawTimes.push(drawMs);
    if (this.pendingInputTs !== Infinity) {
      const sample = performance.now() - this.pendingInputTs;
      this.inputToRender.push(sample);
      this.pendingInputTs = Infinity;
    }
  }

  stats(): LatencyStats {
    const { p50, p95, max } = this.inputToRender.percentiles();
    const { p95: drawP95 } = this.drawTimes.percentiles();
    return { p50, p95, max, drawP95 };
  }
}
