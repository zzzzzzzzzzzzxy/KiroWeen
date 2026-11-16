import type { AudioEngine } from '../audio/audio-engine';
import { hitsPerSecond, type GameState } from '../core/game-state';
import type { LatencyMeter } from './latency';

export class DebugHud {
  private lastFrameTs = 0;
  private fps = 0;

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    audio: AudioEngine,
    latency: LatencyMeter,
    now: number,
  ): void {
    if (this.lastFrameTs > 0) {
      const dt = now - this.lastFrameTs;
      if (dt > 0) {
        const instFps = 1000 / dt;
        this.fps = this.fps === 0 ? instFps : this.fps * 0.9 + instFps * 0.1;
      }
    }
    this.lastFrameTs = now;

    const stats = latency.stats();
    const hps = hitsPerSecond(state, now);
    const thetaDeg = (state.theta * 180) / Math.PI;
    const drift =
      audio.driftFrames !== null ? `${audio.driftFrames.toFixed(3)} f` : 'null';
    const baseLat =
      audio.baseLatency !== null
        ? `${(audio.baseLatency * 1000).toFixed(1)}ms`
        : 'null';
    const outLat =
      audio.outputLatency !== null
        ? `${(audio.outputLatency * 1000).toFixed(1)}ms`
        : 'null';
    const peak =
      audio.peakDbfs !== null && Number.isFinite(audio.peakDbfs)
        ? `${audio.peakDbfs.toFixed(1)} dBFS`
        : 'null';

    const lines = [
      `fps: ${this.fps.toFixed(1)}`,
      `theta: ${thetaDeg.toFixed(1)} deg | T: ${state.T.toFixed(2)} | frame: ${state.frameIndex}`,
      `x: ${state.x.toFixed(1)} [${state.xMin.toFixed(1)}, ${state.xMax.toFixed(1)}]`,
      `hits: ${state.hitsNormal} norm / ${state.hitsCrit} crit | rate: ${hps}/s`,
      `lat p50/p95/max: ${stats.p50.toFixed(1)} / ${stats.p95.toFixed(1)} / ${stats.max.toFixed(1)} ms`,
      `draw p95: ${stats.drawP95.toFixed(2)} ms`,
      `audio drift: ${drift} | base: ${baseLat} | out: ${outLat}`,
      `peak: ${peak}`,
    ];

    const lineH = 16;
    const padX = 8;
    const padY = 6;
    const boxW = 410;
    const boxH = lines.length * lineH + padY * 2;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(8, 8, boxW, boxH);

    ctx.font = '12px monospace';
    ctx.fillStyle = '#e0e0e0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], 8 + padX, 8 + padY + i * lineH);
    }
    ctx.restore();
  }
}
