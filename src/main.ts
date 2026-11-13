import { computeLayout } from './render/layout';
import { drawBattlefield } from './render/renderer';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Canvas #game not found');
}

const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
if (!ctx) {
  throw new Error('2D context unavailable');
}

const params = new URLSearchParams(window.location.search);
const frameParam = params.get('frame');
const debugFrame = frameParam !== null ? Number(frameParam) : 0;

function render(): void {
  if (!canvas || !ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const layout = computeLayout(w, h);
  drawBattlefield(ctx, layout, {
    frameIndex: Number.isFinite(debugFrame) ? debugFrame : 0,
    x: layout.xMax,
  });

  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, layout.bfH, w, layout.ttH);
}

window.addEventListener('resize', render);
render();
