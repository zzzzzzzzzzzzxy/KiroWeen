import type { Layout } from './layout';
import { drawZombie } from './zombie-frames';

export function drawBattlefield(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  state: { frameIndex: number; x: number },
): void {
  const { W, bfH, groundY, Hz, stump } = layout;

  // 1. 战场背景与地面
  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, W, groundY);

  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, groundY, W, bfH - groundY);

  // 2. 受击桩
  ctx.fillStyle = '#6b6b6b';
  ctx.fillRect(stump.x, stump.y, stump.w, stump.h);

  // 3. 僵尸
  drawZombie(ctx, state.frameIndex, state.x, groundY, Hz);
}
