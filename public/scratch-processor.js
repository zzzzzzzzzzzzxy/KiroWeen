class ScratchProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = null;
    this.readPos = 0;
    this.targetPos = 0;
    this.gate = 0;
    this.hasTarget = false;
    this.samplesSinceReport = 0;

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg) return;
      if (msg.type === 'buffer') {
        this.buffer = msg.data;
      } else if (msg.type === 'target') {
        if (!this.hasTarget) {
          this.readPos = msg.pos;
          this.hasTarget = true;
        }
        this.targetPos = msg.pos;
      } else if (msg.type === 'release') {
        this.targetPos = this.readPos;
      } else if (msg.type === 'sync') {
        if (typeof msg.pos === 'number' && Number.isFinite(msg.pos)) {
          this.readPos = msg.pos;
          this.targetPos = msg.pos;
          this.hasTarget = true;
          this.gate = 0;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;

    const buf = this.buffer;
    const len = out.length;
    const kFollow = 1 - Math.exp(-1 / (0.010 * sampleRate));
    const kGate = 1 - Math.exp(-1 / (0.003 * sampleRate));

    if (!buf || buf.length === 0) {
      out.fill(0);
    } else {
      const L = buf.length;
      for (let i = 0; i < len; i++) {
        const prev = this.readPos;
        this.readPos += (this.targetPos - this.readPos) * kFollow;
        const speed = this.readPos - prev;
        const gateTarget = Math.min(1, Math.abs(speed) / 0.3);
        this.gate += (gateTarget - this.gate) * kGate;

        const wrapped = ((this.readPos % L) + L) % L;
        const idx0 = Math.floor(wrapped);
        const idx1 = idx0 + 1 < L ? idx0 + 1 : 0;
        const frac = wrapped - idx0;
        const sample = buf[idx0] * (1 - frac) + buf[idx1] * frac;

        out[i] = sample * this.gate * 0.8;
      }
    }

    const reportInterval = Math.round(0.05 * sampleRate);
    this.samplesSinceReport += len;
    if (this.samplesSinceReport >= reportInterval) {
      this.samplesSinceReport -= reportInterval;
      this.port.postMessage({
        type: 'pos',
        readPos: this.readPos,
        targetPos: this.targetPos,
      });
    }

    return true;
  }
}

registerProcessor('scratch-processor', ScratchProcessor);
