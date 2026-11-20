import type { GameState } from '../core/game-state';
import { getSectorSpec, sectorIdOfFrame, type SectorId } from '../record/sector';
import type { DamageNumbers } from './damage-numbers';
import type { Layout } from './layout';
import { drawTurntable, type TurntableViewState } from './turntable-view';
import { drawZombie } from './zombie-frames';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Stage1RenderState {
  turntableView: TurntableViewState;
  shake: { x: number; y: number };
  stumpFlashing: boolean;
  songLoading: boolean;
}

export function fs(k: number, layout: Layout): number {
  return Math.max(12, Math.round(k * Math.min(layout.W, layout.bfH)));
}

export function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseSize: number,
  maxWidth: number,
  bold = true,
): number {
  let size = baseSize;
  const prefix = bold ? 'bold ' : '';
  while (size > 9) {
    ctx.font = `${prefix}${size}px sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 1;
  }
  return size;
}

export function getMuteButtonRect(layout: Layout): Rect {
  const w = 120;
  const h = 36;
  return {
    x: layout.W - w - 12,
    y: 12,
    w,
    h,
  };
}

export function getTopHudRects(layout: Layout): {
  muteBtn: Rect;
  hudWave: Rect;
  hudHp: Rect;
} {
  const muteBtn = getMuteButtonRect(layout);
  const availW = Math.max(120, muteBtn.x - 24);
  const hudWaveW = Math.min(110, Math.round(availW * 0.42));
  const hudHpW = Math.min(160, Math.max(80, availW - hudWaveW - 8));
  return {
    muteBtn,
    hudWave: { x: 12, y: 12, w: hudWaveW, h: 28 },
    hudHp: { x: 12 + hudWaveW + 8, y: 12, w: hudHpW, h: 28 },
  };
}

const SECTOR_CN: Record<SectorId, string> = {
  move: '行进',
  parry: '招架',
  attack: '处刑',
  discharge: '散热',
};

export function drawBattlefield(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  state: { frameIndex: number; x: number },
  stumpFlashing = false,
  zombieFlags?: { isParrying: boolean; burnoutActive: boolean; nowMs: number },
): void {
  const { W, bfH, groundY, Hz, stump } = layout;

  // 1. 战场背景与地面
  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, W, groundY);

  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, groundY, W, bfH - groundY);

  // 2. 受击桩（Stage 1 靶桩）
  ctx.fillStyle = stumpFlashing ? '#ffffff' : '#6b6b6b';
  ctx.fillRect(stump.x, stump.y, stump.w, stump.h);

  // 3. 僵尸
  drawZombie(ctx, state.frameIndex, state.x, groundY, Hz, zombieFlags);
}

export function draw(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  state: GameState,
  damageNumbers: DamageNumbers,
  audio: { readonly musicMuted: boolean },
  now: number,
  renderState: Stage1RenderState,
): void {
  const { shake, stumpFlashing, turntableView, songLoading } = renderState;

  // 1. 战场层（受抖动影响，裁剪在战场区域内）+ 伤害数字
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();
  if (shake.x !== 0 || shake.y !== 0) {
    ctx.translate(shake.x, shake.y);
  }
  drawBattlefield(ctx, layout, state, stumpFlashing, {
    isParrying: turntableView.isParrying,
    burnoutActive: turntableView.burnoutActive,
    nowMs: now,
  });
  damageNumbers.draw(ctx, layout, now);
  ctx.restore();

  // 2. 转盘层（不受抖动影响）
  drawTurntable(ctx, layout, state.theta, turntableView);

  // 3. 音乐按钮（右上角，战场内，120 × 36 CSS px，距边 12px）
  const { muteBtn, hudWave, hudHp } = getTopHudRects(layout);
  ctx.fillStyle = '#333';
  ctx.fillRect(muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h);
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 1;
  ctx.strokeRect(muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h);

  ctx.fillStyle = '#ffffff';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    audio.musicMuted ? '音乐：关' : '音乐：开',
    muteBtn.x + muteBtn.w / 2,
    muteBtn.y + muteBtn.h / 2,
  );

  // 4. 顶部 Stage 1 紧凑遥测条（绝不与静音按钮重叠）
  const sectorId = sectorIdOfFrame(state.frameIndex);
  const sectorSpec = getSectorSpec(sectorId);

  ctx.save();
  ctx.fillStyle = 'rgba(20, 20, 20, 0.78)';
  ctx.fillRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);
  ctx.strokeStyle = sectorSpec.color;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);

  const sectorLabel = `${SECTOR_CN[sectorId]} ${state.frameIndex}`;
  ctx.fillStyle = '#ffffff';
  fitFont(ctx, sectorLabel, 13, hudWave.w - 10, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    sectorLabel,
    hudWave.x + hudWave.w / 2,
    hudWave.y + hudWave.h / 2,
  );

  const heatPct = Math.round(turntableView.heat * 100);
  const statusTag = turntableView.burnoutActive
    ? '烧断!'
    : turntableView.isParrying
      ? 'Parry!'
      : turntableView.sawEmbedded
        ? '拔刀就绪'
        : `Heat ${heatPct}%`;
  ctx.fillStyle = 'rgba(20, 20, 20, 0.78)';
  ctx.fillRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);
  ctx.strokeStyle = turntableView.burnoutActive
    ? '#ff4d4d'
    : turntableView.isParrying
      ? '#79c0ff'
      : '#555';
  ctx.lineWidth = 1;
  ctx.strokeRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

  ctx.fillStyle = turntableView.burnoutActive
    ? '#ff6b6b'
    : turntableView.isParrying
      ? '#79c0ff'
      : turntableView.heat >= 0.75
        ? '#e9d5ff'
        : '#f0f0f0';
  fitFont(ctx, statusTag, 13, hudHp.w - 10, true);
  ctx.fillText(statusTag, hudHp.x + hudHp.w / 2, hudHp.y + hudHp.h / 2);
  ctx.restore();

  // 5. 提示文字（战场左下角）
  const hint = songLoading
    ? '音频加载中… 下半屏左右搓盘：绿行进 · 蓝停稳招架 · 红连斩/7.8→6.2拔刀 · 75%+滑入紫放紫电'
    : '按住下半屏左右搓盘：绿(0-4)行进 · 蓝(5-6)停稳招架 · 红(7-8)连斩/7.8→6.2拔刀 · 75%+滑入紫(9-11)放紫电';
  ctx.fillStyle = '#a3a3a3';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  fitFont(ctx, hint, Math.min(13, fs(0.032, layout)), layout.W - 24, false);
  ctx.fillText(hint, 12, layout.bfH - 10);
}
