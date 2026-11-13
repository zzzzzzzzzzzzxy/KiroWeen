import { AudioEngine } from './audio/audio-engine';
import { applyRotation, createGameState, setBounds } from './core/game-state';
import { attachTurntableInput } from './input/turntable-input';
import { DamageNumbers } from './render/damage-numbers';
import { computeLayout, type Layout } from './render/layout';
import { draw, getMuteButtonRect } from './render/renderer';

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
  onGrab(): void {
    state.grabbing = true;
    audio.start();
  },
  onSample(dTheta: number, time: number): void {
    const hits = applyRotation(state, dTheta, time);
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i];
      damageNumbers.spawn(hit.crit, hit.damage, performance.now());
      audio.playHit(hit.crit);
    }
  },
  onSampleBatchEnd(): void {
    audio.setTarget(state.T);
  },
  onRelease(): void {
    state.grabbing = false;
    audio.release();
  },
  onPointerDownElsewhere(x: number, y: number): void {
    const btn = getMuteButtonRect(layout);
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
      audio.toggleLoopMute();
    }
  },
});

window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'm' || e.key === 'M') {
    audio.toggleLoopMute();
  }
});

function frame(now: number): void {
  draw(ctx, layout, state, damageNumbers, audio, now);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
