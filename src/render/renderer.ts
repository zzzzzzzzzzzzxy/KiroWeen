import type { BattleOutcome, EnemyState } from '../combat/enemy';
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

export interface BattleRenderView {
  wave: 1 | 2 | 3;
  zombieHp: number;
  zombieMaxHp: number;
  enemy: EnemyState;
  enemyFlashing: boolean;
  outcome: BattleOutcome;
}

export interface Stage1RenderState {
  turntableView: TurntableViewState;
  shake: { x: number; y: number };
  stumpFlashing: boolean;
  songLoading: boolean;
  battle?: BattleRenderView;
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
  battle?: BattleRenderView,
): void {
  const { W, bfH, groundY, Hz, stump } = layout;

  ctx.fillStyle = '#262626';
  ctx.fillRect(0, 0, W, groundY);

  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(0, groundY, W, bfH - groundY);

  const enemy = battle?.enemy;
  if (enemy?.aoeZone) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.45)';
    ctx.fillRect(
      enemy.aoeZone.centerX - enemy.aoeZone.halfWidth,
      groundY - 6,
      enemy.aoeZone.halfWidth * 2,
      12,
    );
  }

  const enemyCenterX = enemy ? enemy.x : stump.x + stump.w / 2;
  const enemyRectX = enemyCenterX - stump.w / 2;
  const enemyRectY = groundY - stump.h;
  const flashing = battle ? battle.enemyFlashing : stumpFlashing;
  ctx.fillStyle = flashing
    ? '#ffffff'
    : enemy?.phase === 'stunned'
      ? '#60a5fa'
      : '#6b6b6b';
  ctx.fillRect(enemyRectX, enemyRectY, stump.w, stump.h);

  if (enemy) {
    if (
      (enemy.phase === 'windup_melee' || enemy.phase === 'windup_aoe') &&
      enemy.phaseDurationMs > 0
    ) {
      const barW = Math.max(48, 0.4 * Hz);
      const barH = 8;
      const barX = Math.max(4, Math.min(W - barW - 4, enemyCenterX - barW / 2));
      const barY = Math.max(44, enemyRectY - 14);
      const ratio = Math.max(
        0,
        Math.min(1, enemy.phaseElapsedMs / enemy.phaseDurationMs),
      );
      ctx.fillStyle = '#1f1f1f';
      ctx.fillRect(barX, barY, barW, barH);
      ctx.fillStyle = enemy.phase === 'windup_aoe' ? '#ef4444' : '#facc15';
      ctx.fillRect(barX, barY, barW * ratio, barH);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, barY, barW, barH);
    }

    const hpLabel =
      enemy.maxShield > 0 || enemy.shield > 0
        ? `HP ${Math.ceil(enemy.hp)}/${enemy.maxHp} 盾 ${Math.ceil(enemy.shield)}/${enemy.maxShield}`
        : `HP ${Math.ceil(enemy.hp)}/${enemy.maxHp}`;
    const phaseLabel = `${enemy.name} [${enemy.phase}]`;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const labelX = Math.max(60, Math.min(W - 60, enemyCenterX));
    const baseLabelY =
      enemy.phase === 'windup_melee' || enemy.phase === 'windup_aoe'
        ? Math.max(40, enemyRectY - 20)
        : Math.max(40, enemyRectY - 6);
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(hpLabel, labelX, baseLabelY);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#d4d4d8';
    ctx.fillText(phaseLabel, labelX, Math.max(24, baseLabelY - 14));
    ctx.restore();
  }

  drawZombie(ctx, state.frameIndex, state.x, groundY, Hz, zombieFlags);

  if (battle) {
    ctx.save();
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#86efac';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const zLabelX = Math.max(48, Math.min(W - 48, state.x));
    const zLabelY = Math.max(54, groundY - Hz * 1.05);
    ctx.fillText(
      `HP ${Math.ceil(battle.zombieHp)}/${battle.zombieMaxHp}`,
      zLabelX,
      zLabelY,
    );
    ctx.restore();
  }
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
  const { shake, stumpFlashing, turntableView, songLoading, battle } =
    renderState;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();
  if (shake.x !== 0 || shake.y !== 0) {
    ctx.translate(shake.x, shake.y);
  }
  drawBattlefield(
    ctx,
    layout,
    state,
    stumpFlashing,
    {
      isParrying: turntableView.isParrying,
      burnoutActive: turntableView.burnoutActive,
      nowMs: now,
    },
    battle,
  );
  damageNumbers.draw(ctx, layout, now, battle?.enemy.x);
  ctx.restore();

  drawTurntable(ctx, layout, state.theta, turntableView);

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

  const hint = songLoading
    ? '音频加载中… 下半屏左右搓盘：绿行进 · 蓝停稳招架 · 红连斩/7.8→6.2拔刀 · 75%+滑入紫放紫电'
    : '按住下半屏左右搓盘：绿(0-4)行进 · 蓝(5-6)停稳招架 · 红(7-8)连斩/7.8→6.2拔刀 · 75%+滑入紫(9-11)放紫电';
  ctx.fillStyle = '#a3a3a3';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  fitFont(ctx, hint, Math.min(13, fs(0.032, layout)), layout.W - 24, false);
  ctx.fillText(hint, 12, layout.bfH - 10);

  if (battle && (battle.outcome === 'victory' || battle.outcome === 'defeat')) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    const bannerH = 56;
    const bannerY = Math.round(layout.H / 2 - bannerH / 2);
    ctx.fillRect(0, bannerY, layout.W, bannerH);
    ctx.fillStyle = battle.outcome === 'victory' ? '#4ade80' : '#f87171';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      battle.outcome === 'victory' ? '胜利' : '战败',
      layout.W / 2,
      layout.H / 2,
    );
    ctx.restore();
  }
}
