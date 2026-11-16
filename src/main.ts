import { AudioEngine } from './audio/audio-engine';
import { loadSong } from './audio/song';
import {
  applyRotation,
  beginGrab,
  createGameState,
  hitsPerSecond,
  setBounds,
} from './core/game-state';
import {
  startAutoScratch,
  type AutoScratchMode,
} from './debug/autoscratch';
import { DebugHud } from './debug/hud';
import { LatencyMeter } from './debug/latency';
import { attachTurntableInput } from './input/turntable-input';
import { DamageNumbers } from './render/damage-numbers';
import { computeLayout, type Layout } from './render/layout';
import { draw, getMuteButtonRect } from './render/renderer';

declare global {
  interface Window {
    __nj?: {
      snapshot(): {
        theta: number;
        T: number;
        frameIndex: number;
        x: number;
        xMin: number;
        xMax: number;
        hitsNormal: number;
        hitsCrit: number;
        hitsPerSec: number;
        latencyP50: number;
        latencyP95: number;
        latencyMax: number;
        drawP95: number;
        audioDriftFrames: number | null;
        grabbing: boolean;
      };
    };
  }
}

const canvasEl = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvasEl) {
  throw new Error('Canvas #game not found');
}

const ctxEl = canvasEl.getContext('2d', { alpha: false, desynchronized: true });
if (!ctxEl) {
  throw new Error('2D context unavailable');
}

const canvas = canvasEl;
const ctx = ctxEl;

let layout: Layout = computeLayout(window.innerWidth, window.innerHeight);
const state = createGameState(layout);
const audio = new AudioEngine();
const damageNumbers = new DamageNumbers();

const params = new URLSearchParams(window.location.search);
const isDebug = params.get('debug') === '1';
void loadSong(isDebug).then((loaded) => {
  if (loaded) {
    audio.setSong(loaded.buffer);
  }
});
const latency = isDebug ? new LatencyMeter() : null;
const hud = isDebug ? new DebugHud() : null;

if (isDebug && latency) {
  window.__nj = {
    snapshot() {
      const stats = latency.stats();
      return {
        theta: state.theta,
        T: state.T,
        frameIndex: state.frameIndex,
        x: state.x,
        xMin: state.xMin,
        xMax: state.xMax,
        hitsNormal: state.hitsNormal,
        hitsCrit: state.hitsCrit,
        hitsPerSec: hitsPerSecond(state, performance.now()),
        latencyP50: stats.p50,
        latencyP95: stats.p95,
        latencyMax: stats.max,
        drawP95: stats.drawP95,
        audioDriftFrames: audio.driftFrames,
        grabbing: state.grabbing,
      };
    },
  };
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  layout = computeLayout(w, h);
  setBounds(state, layout);
}

window.addEventListener('resize', resize);
resize();

attachTurntableInput(canvas, () => layout, {
  onGrab(e: PointerEvent): void {
    state.grabbing = true;
    beginGrab(state, e.timeStamp);
    audio.start();
    audio.duck(true);
  },
  onSample(dTheta: number, time: number): void {
    const hits = applyRotation(state, dTheta, time);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      damageNumbers.spawn(hit.crit, hit.damage, performance.now());
      audio.playHit(hit.crit);
    }
  },
  onSampleBatchEnd(time: number): void {
    audio.setTarget(state.T);
    latency?.markInput(time);
  },
  onRelease(): void {
    state.grabbing = false;
    audio.release();
    audio.duck(false);
  },
  onPointerDownElsewhere(x: number, y: number): void {
    const btn = getMuteButtonRect(layout);
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      audio.toggleMusicMute();
    }
  },
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'm' || e.key === 'M') {
    audio.toggleMusicMute();
  } else if (isDebug && (e.key === 'p' || e.key === 'P')) {
    audio.start();
    if (audio.ctx) {
      audio.playExcerpt(audio.ctx.currentTime + 0.1);
    }
  }
});

if (isDebug) {
  const autoParam = params.get('auto');
  if (
    autoParam === 'forward' ||
    autoParam === 'reverse' ||
    autoParam === 'baby'
  ) {
    startAutoScratch(canvas, () => layout, autoParam as AutoScratchMode);
  }
}

function frame(now: number): void {
  audio.samplePeak(now);
  if (latency && hud) {
    const t0 = performance.now();
    draw(ctx, layout, state, damageNumbers, audio, now);
    hud.draw(ctx, state, audio, latency, now);
    const drawMs = performance.now() - t0;
    latency.markFrameDrawn(drawMs);
  } else {
    draw(ctx, layout, state, damageNumbers, audio, now);
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
