import type { SpliceId } from '../combat/roguelike';
import type { GameState } from '../core/game-state';
import { sectorIdOfFrame, type SectorId } from '../record/sector';
import type { TutorialHintSnapshot } from '../tutorial';
import { MODEL_STYLE } from '../tuning';
import {
  drawBackdrop,
  drawWaveBanner,
  type WaveBannerView,
} from './backdrop';
import {
  drawChannelHealAura,
  drawEnemyOverheadHud,
  drawEnemySilhouette,
  drawGroundAoeCountdown,
  drawGroundAoeZone,
  drawTopBattleHud,
  fitBattleFont,
  updateBattleVisualPulse,
  type BattleRenderView,
  type Rect,
} from './battle-view';
import {
  computeSpliceBadgeRects,
  drawEndModal,
  drawSpliceBadges,
  type EndModalView,
} from './combat-hud';
import type { DamageNumbers } from './damage-numbers';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE } from './palette';
import type { EnemyPose, ZombiePose } from './poses';
import { drawSplicePicker } from './splice-picker';
import { drawTitleScreen, drawTutorialHint } from './title-view';
import {
  drawTurntable,
  needleTipPoint,
  type TurntableViewState,
} from './turntable-view';
import type { Vfx, VfxAnchors, VfxPoint } from './vfx';
import { drawZombie, zombieArmPoints } from './zombie-frames';

export { resetBattleVisualPulse } from './battle-view';
export type { BattleRenderView, EndModalView, Rect };

export interface Stage1RenderState {
  turntableView: TurntableViewState;
  shake: { x: number; y: number };
  stumpFlashing: boolean;
  songLoading: boolean;
  battle?: BattleRenderView;
  draftChoices?: readonly SpliceId[];
  vfx?: Vfx;
  endModal?: EndModalView;
  waveBanner?: WaveBannerView;
  enemyPose?: EnemyPose;
  zombiePose?: ZombiePose;
  titleVisible?: boolean;
  tutorialHint?: TutorialHintSnapshot;
}

export function vfxAnchors(
  layout: Layout,
  frameIndex: number,
  zombieX: number,
  enemyX: number,
  zombiePose?: ZombiePose,
): VfxAnchors {
  const { W, groundY, Hz, disc } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const arm = zombieArmPoints(frameIndex, zombieX, groundY, Hz, zombiePose);
  return {
    needle: needleTipPoint(layout),
    shield: { x: enemyX - 0.16 * u, y: groundY - 0.34 * u },
    hand: { x: arm.handX, y: arm.handY },
    discUnit: disc.R,
    fieldUnit: Hz,
  };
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
  return fitBattleFont(ctx, text, baseSize, maxWidth, bold);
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
  zombieFlags?: {
    isParrying: boolean;
    burnoutActive: boolean;
    nowMs: number;
    zombiePose?: ZombiePose;
  },
  battle?: BattleRenderView,
  enemyPose?: EnemyPose,
  showOverheadHud = true,
): VfxPoint {
  const { groundY, Hz, stump } = layout;

  drawBackdrop(ctx, layout, battle?.wave ?? 1);

  const pulse = updateBattleVisualPulse(battle, zombieFlags?.nowMs ?? 0);
  const enemy = battle?.enemy;
  const enemyCenterX = enemy ? enemy.x : stump.x + stump.w / 2;
  const flashing = battle ? battle.enemyFlashing : stumpFlashing;

  if (enemy) {
    drawGroundAoeZone(ctx, layout, enemy);
    drawChannelHealAura(ctx, layout, enemy, enemyCenterX);
  }

  const topY = drawEnemySilhouette(
    ctx,
    layout,
    enemy?.id,
    enemyCenterX,
    flashing,
    enemy,
    pulse,
    enemyPose,
  );

  drawZombie(ctx, state.frameIndex, state.x, groundY, Hz, {
    ...zombieFlags,
    zombieFlashing: pulse.zombieFlashing,
  });

  if (enemy) {
    drawGroundAoeCountdown(ctx, layout, enemy);
    if (showOverheadHud) {
      drawEnemyOverheadHud(ctx, layout, enemy, enemyCenterX, topY);
    }
  }

  return { x: enemyCenterX, y: topY };
}

export function draw(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  state: GameState,
  damageNumbers: DamageNumbers,
  audio: { readonly audioMuted: boolean },
  now: number,
  renderState: Stage1RenderState,
): void {
  const {
    shake,
    stumpFlashing,
    turntableView,
    songLoading,
    battle,
    draftChoices,
  } = renderState;
  const pickerChoices =
    draftChoices !== undefined && draftChoices.length > 0 ? draftChoices : null;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, layout.W, layout.bfH);
  ctx.clip();
  if (shake.x !== 0 || shake.y !== 0) {
    ctx.translate(shake.x, shake.y);
  }
  const enemyTop = drawBattlefield(
    ctx,
    layout,
    state,
    stumpFlashing,
    {
      isParrying: turntableView.isParrying,
      burnoutActive: turntableView.burnoutActive,
      nowMs: now,
      zombiePose: renderState.zombiePose,
    },
    battle,
    renderState.enemyPose,
    !renderState.titleVisible,
  );
  damageNumbers.draw(ctx, layout, now, battle?.enemy.x);
  ctx.restore();

  drawTurntable(ctx, layout, state.theta, turntableView);

  renderState.vfx?.draw(ctx, enemyTop);

  if (
    renderState.waveBanner &&
    !renderState.titleVisible &&
    !pickerChoices &&
    !renderState.endModal
  ) {
    drawWaveBanner(ctx, layout, renderState.waveBanner, now);
  }

  if (renderState.titleVisible) {
    drawTitleScreen(ctx, layout, songLoading);
  }

  if (pickerChoices) {
    drawSplicePicker(ctx, layout, pickerChoices);
  }

  const { muteBtn, hudWave, hudHp } = getTopHudRects(layout);
  ctx.fillStyle = PALETTE.hud.panelBg;
  ctx.fillRect(muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h);
  ctx.strokeStyle = PALETTE.hud.panelBorder;
  ctx.lineWidth = LINE_WIDTHS.hudBorder;
  ctx.strokeRect(muteBtn.x, muteBtn.y, muteBtn.w, muteBtn.h);

  ctx.fillStyle = PALETTE.hud.panelText;
  ctx.font = `bold 14px ${MODEL_STYLE.hudFontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    audio.audioMuted ? '声音：关' : '声音：开',
    muteBtn.x + muteBtn.w / 2,
    muteBtn.y + muteBtn.h / 2,
  );

  if (battle) {
    drawTopBattleHud(ctx, hudWave, hudHp, battle);
    drawSpliceBadges(
      ctx,
      computeSpliceBadgeRects(hudWave, battle.equipped),
      battle.equipped,
      battle.dodgeCritReady,
      now,
    );
  } else {
    const sectorId = sectorIdOfFrame(state.frameIndex);

    ctx.save();
    ctx.fillStyle = PALETTE.hud.fallbackBg;
    ctx.fillRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);
    ctx.strokeStyle = PALETTE.sectors[sectorId];
    ctx.lineWidth = LINE_WIDTHS.barOutline;
    ctx.strokeRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);

    const sectorLabel = `${SECTOR_CN[sectorId]} ${state.frameIndex}`;
    ctx.fillStyle = PALETTE.hud.fallbackText;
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
    ctx.fillStyle = PALETTE.hud.fallbackBg;
    ctx.fillRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);
    ctx.strokeStyle = turntableView.burnoutActive
      ? PALETTE.hud.burnoutStroke
      : turntableView.isParrying
        ? PALETTE.hud.parryAccent
        : PALETTE.hud.neutralBorder;
    ctx.lineWidth = LINE_WIDTHS.thin;
    ctx.strokeRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

    ctx.fillStyle = turntableView.burnoutActive
      ? PALETTE.hud.burnoutText
      : turntableView.isParrying
        ? PALETTE.hud.parryAccent
        : turntableView.heat >= 0.75
          ? PALETTE.hud.sweetText
          : PALETTE.hud.fallbackText;
    fitFont(ctx, statusTag, 13, hudHp.w - 10, true);
    ctx.fillText(statusTag, hudHp.x + hudHp.w / 2, hudHp.y + hudHp.h / 2);
    ctx.restore();
  }

  const hint = songLoading
    ? layout.W < 520
      ? '音频加载中… 搓盘：绿行进·蓝停招架·红斩/拔刀·75%+紫放紫电'
      : '音频加载中… 下半屏左右搓盘：绿行进 · 蓝停稳招架 · 红连斩/7.8→6.2拔刀 · 75%+滑入紫放紫电'
    : layout.W < 520
      ? '搓盘：绿(0-4)行进·蓝(5-6)招架·红(7-8)斩/7.8→6.2拔刀·75%+紫放紫电'
      : '按住下半屏左右搓盘：绿(0-4)行进 · 蓝(5-6)停稳招架 · 红(7-8)连斩/7.8→6.2拔刀 · 75%+滑入紫(9-11)放紫电';
  if (
    renderState.tutorialHint?.visible &&
    !renderState.titleVisible &&
    !pickerChoices &&
    !renderState.endModal
  ) {
    drawTutorialHint(ctx, layout, renderState.tutorialHint);
  } else if (!pickerChoices && !renderState.titleVisible) {
    ctx.fillStyle = PALETTE.battlefield.hintText;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    fitFont(ctx, hint, Math.min(13, fs(0.032, layout)), layout.W - 24, false);
    ctx.fillText(hint, 12, layout.bfH - 10, layout.W - 24);
  }

  if (renderState.endModal) {
    drawEndModal(ctx, layout, renderState.endModal);
  }
}
