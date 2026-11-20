import type { AudioEngine } from '../audio/audio-engine';
import { hitsPerSecond, type GameState } from '../core/game-state';
import { sectorIdOfFrame, type SectorId } from '../record/sector';
import type { LatencyMeter } from './latency';

export interface HudDemoInfo {
  omega: number;
  sector: SectorId;
  heat: number;
  maxHeat: number;
  isParrying: boolean;
  burnoutActive: boolean;
  sawEmbedded: boolean;
  motorActive: boolean;
  measuredDownbeatS: number | null;
}

export class DebugHud {
  private lastFrameTs = 0;
  private fps = 0;

  draw(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    audio: AudioEngine,
    latency: LatencyMeter,
    now: number,
    layoutW: number,
    demoInfo?: HudDemoInfo,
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

    const sec = demoInfo?.sector ?? sectorIdOfFrame(state.frameIndex);
    const omega = demoInfo?.omega ?? state.omega;
    const heat = demoInfo?.heat ?? state.heatState.heat;
    const maxHeat = demoInfo?.maxHeat ?? state.heatState.maxHeat;
    const isParrying = demoInfo?.isParrying ?? state.isParrying;
    const burnoutActive = demoInfo?.burnoutActive ?? state.burnoutActive;
    const sawEmbedded = demoInfo?.sawEmbedded ?? state.sawEmbedded;
    const motorActive = demoInfo?.motorActive ?? !state.grabbing;
    const downbeatStr =
      demoInfo?.measuredDownbeatS !== null &&
      demoInfo?.measuredDownbeatS !== undefined
        ? `${demoInfo.measuredDownbeatS.toFixed(3)}s`
        : 'null';

    const lines = [
      `fps: ${this.fps.toFixed(1)} | motor: ${motorActive ? 'ON' : 'HOLD'} | w: ${omega.toFixed(2)} rad/s`,
      `theta: ${thetaDeg.toFixed(1)} deg | T: ${state.T.toFixed(2)} | f: ${state.frameIndex} (${sec})`,
      `x: ${state.x.toFixed(1)} [${state.xMin.toFixed(1)}, ${state.xMax.toFixed(1)}]`,
      `heat: ${(heat * 100).toFixed(1)}% / ${(maxHeat * 100).toFixed(0)}% | parry: ${isParrying} | ripArm: ${sawEmbedded} | burn: ${burnoutActive}`,
      `hits: ${state.hitsNormal} norm / ${state.hitsCrit} crit | rate: ${hps}/s`,
      `lat p50/p95/max: ${stats.p50.toFixed(1)}/${stats.p95.toFixed(1)}/${stats.max.toFixed(1)}ms | draw95: ${stats.drawP95.toFixed(2)}ms`,
      `audio drift: ${drift} | base: ${baseLat} | out: ${outLat} | syncs: ${audio.workletSyncCount}`,
      `peak: ${peak} | downbeat: ${downbeatStr}`,
    ];

    const lineH = 15;
    const padX = 8;
    const padY = 5;
    const boxW = Math.min(440, Math.max(200, layoutW - 16));
    const boxX = 8;
    const boxY = 54;
    const boxH = lines.length * lineH + padY * 2;

    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(boxX, boxY, boxW, boxH);

    ctx.font = '11px monospace';
    ctx.fillStyle = '#e0e0e0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], boxX + padX, boxY + padY + i * lineH, boxW - padX * 2);
    }
    ctx.restore();
  }
}
