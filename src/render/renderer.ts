import type { GameState } from '../core/game-state';
import type { RoundState } from '../slice/round';
import type { DamageNumbers } from './damage-numbers';
import type { Layout } from './layout';
import { fitFont, fs, type SliceHud } from './slice-hud';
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
  stumpFlashing = false,
): void {
  const { W, bfH, groundY, Hz, stump } = layout;

  // 1. 战场背景与地面
  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, W, groundY);

  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, groundY, W, bfH - groundY);

  // 2. 受击桩
  ctx.fillStyle = stumpFlashing ? '#ffffff' : '#6b6b6b';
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
  sliceHud?: SliceHud,
  round?: RoundState,
  roundMs = 0,
): void {
  const shake = sliceHud ? sliceHud.getShakeOffset(now) : { x: 0, y: 0 };
  const flashing = sliceHud ? sliceHud.isStumpFlashing(now) : false;

  // 1. 战场层（受抖动影响，裁剪在战场区域内）+ 伤害数字
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();
  if (shake.x !== 0 || shake.y !== 0) {
    ctx.translate(shake.x, shake.y);
  }
  drawBattlefield(ctx, layout, state, flashing);
  damageNumbers.draw(ctx, layout, now);
  ctx.restore();

  // 2. 转盘层（不受抖动影响）
  drawTurntable(ctx, layout, state.theta);

  // 3. 音乐按钮（右上角，战场内，120 × 36 CSS px，距边 12px）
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

  // 4. 切片 HUD
  if (sliceHud && round) {
    sliceHud.draw(ctx, layout, round, roundMs, now);
  }

  // 5. 提示文字（战场左下角）
  if (!round || round.phase !== 'result') {
    const hint =
      sliceHud && round
        ? sliceHud.getHintText(round, roundMs)
        : '按住中圈搓盘：顺时针=前进  逆时针=倒带暴击  判定线来回搓=连斩';
    if (hint) {
      ctx.fillStyle = '#999';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      fitFont(ctx, hint, Math.min(14, fs(0.035, layout)), layout.W - 24, false);
      ctx.fillText(hint, 12, layout.bfH - 10);
    }
  }

  // 6. 结算浮层
  if (sliceHud && round && round.phase === 'result') {
    sliceHud.drawResult(ctx, layout, round, now);
  }
}
