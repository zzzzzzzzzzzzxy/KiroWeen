const canvas = document.getElementById('game') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Canvas #game not found');
}

const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
if (!ctx) {
  throw new Error('2D context unavailable');
}

function render(): void {
  if (!canvas || !ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;

  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const bfH = Math.round(0.58 * h);
  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, w, bfH);

  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, bfH, w, h - bfH);
}

window.addEventListener('resize', render);
render();
