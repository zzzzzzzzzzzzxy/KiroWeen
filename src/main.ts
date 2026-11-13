import { computeLayout } from './render/layout';
import { drawBattlefield } from './render/renderer';
import { drawTurntable } from './render/turntable-view';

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
const thetaParam = params.get('theta');
const debugFrame = frameParam !== null ? Number(frameParam) : 0;
const debugThetaDeg = thetaParam !== null ? Number(thetaParam) : 0;
const debugTheta = (Number.isFinite(debugThetaDeg) ? debugThetaDeg : 0) * (Math.PI / 180);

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
  drawTurntable(ctx, layout, debugTheta);
}

window.addEventListener('resize', render);
render();
