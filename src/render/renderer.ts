import type { GameState } from '../core/game-state';
import type { DamageNumbers } from './damage-numbers';
import type { Layout } from './layout';
import { drawTurntable } from './turntable-view';
import { drawZombie } from './zombie-frames';

export function getMuteButtonRect(layout: Layout): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const w = 120;
  const h = 36;
  return {
    x: layout.W - w - 12,
    y: 12,
    w,
    h,
  };
}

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

export function draw(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  state: GameState,
  damageNumbers: DamageNumbers,
  audio: { readonly musicMuted: boolean },
  now: number,
): void {
  // 1-3. 战场背景、地面、受击桩、僵尸
  drawBattlefield(ctx, layout, state);

  // 4. 伤害数字
  damageNumbers.draw(ctx, layout, now);

  // 5-8. 转盘区背景、唱片、中圈刻度、判定指针
  drawTurntable(ctx, layout, state.theta);

  // 9. 伴奏按钮（右上角，战场内，120 × 36 CSS px，距边 12px）
  const btn = getMuteButtonRect(layout);
  ctx.fillStyle = '#333';
  ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);

  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    audio.musicMuted ? '音乐：关' : '音乐：开',
    btn.x + btn.w / 2,
    btn.y + btn.h / 2,
  );

  // 10. 提示文字（战场左下角，14px #999）
  ctx.fillStyle = '#999';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    '按住中圈搓盘：顺时针=前进  逆时针=倒带暴击  判定线来回搓=连斩',
    12,
    layout.bfH - 10,
  );
}
