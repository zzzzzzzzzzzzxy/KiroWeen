import type {
  BattleOutcome,
  EnemyId,
  EnemyPhase,
  EnemyState,
} from '../combat/enemy';
import type { SpliceId } from '../combat/roguelike';
import type { Layout } from './layout';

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
  equipped: readonly SpliceId[];
  dodgeCritReady: boolean;
}

export interface BattleVisualPulse {
  zombieFlashing: boolean;
  shieldGlinting: boolean;
  parryRingAlpha: number;
  shatterRingAlpha: number;
}

interface Palette {
  bodyDark: string;
  bodyMid: string;
  bodyLight: string;
  metal: string;
  accent: string;
  visor: string;
}

interface TrackerState {
  initialized: boolean;
  lastNowMs: number;
  lastWave: number;
  lastZombieHp: number;
  lastEnemyHp: number;
  lastEnemyShield: number;
  lastEnemyPhase: EnemyPhase | null;
  zombieFlashUntilMs: number;
  shieldGlintUntilMs: number;
  parryRingUntilMs: number;
  shatterRingUntilMs: number;
}

const tracker: TrackerState = {
  initialized: false,
  lastNowMs: 0,
  lastWave: 0,
  lastZombieHp: 0,
  lastEnemyHp: 0,
  lastEnemyShield: 0,
  lastEnemyPhase: null,
  zombieFlashUntilMs: 0,
  shieldGlintUntilMs: 0,
  parryRingUntilMs: 0,
  shatterRingUntilMs: 0,
};

export function resetBattleVisualPulse(): void {
  tracker.initialized = false;
  tracker.lastNowMs = 0;
  tracker.lastWave = 0;
  tracker.lastZombieHp = 0;
  tracker.lastEnemyHp = 0;
  tracker.lastEnemyShield = 0;
  tracker.lastEnemyPhase = null;
  tracker.zombieFlashUntilMs = 0;
  tracker.shieldGlintUntilMs = 0;
  tracker.parryRingUntilMs = 0;
  tracker.shatterRingUntilMs = 0;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function fitBattleFont(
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

export function updateBattleVisualPulse(
  battle: BattleRenderView | undefined,
  nowMs: number,
): BattleVisualPulse {
  if (!battle) {
    tracker.initialized = false;
    return {
      zombieFlashing: false,
      shieldGlinting: false,
      parryRingAlpha: 0,
      shatterRingAlpha: 0,
    };
  }

  if (
    !tracker.initialized ||
    nowMs < tracker.lastNowMs ||
    battle.wave !== tracker.lastWave
  ) {
    tracker.initialized = true;
    tracker.lastNowMs = nowMs;
    tracker.lastWave = battle.wave;
    tracker.lastZombieHp = battle.zombieHp;
    tracker.lastEnemyHp = battle.enemy.hp;
    tracker.lastEnemyShield = battle.enemy.shield;
    tracker.lastEnemyPhase = battle.enemy.phase;
    tracker.zombieFlashUntilMs = 0;
    tracker.shieldGlintUntilMs = 0;
    tracker.parryRingUntilMs = 0;
    tracker.shatterRingUntilMs = 0;
  } else {
    if (battle.zombieHp < tracker.lastZombieHp) {
      tracker.zombieFlashUntilMs = nowMs + 120;
    }
    if (
      !battle.enemyFlashing &&
      battle.enemy.shield > 0 &&
      battle.enemy.hp < tracker.lastEnemyHp &&
      battle.enemy.shield === tracker.lastEnemyShield
    ) {
      tracker.shieldGlintUntilMs = nowMs + 90;
    }
    if (tracker.lastEnemyShield > 0 && battle.enemy.shield === 0) {
      tracker.shatterRingUntilMs = nowMs + 220;
    }
    if (
      tracker.lastEnemyPhase !== 'stunned' &&
      battle.enemy.phase === 'stunned' &&
      battle.enemy.vulnMult > 1
    ) {
      tracker.parryRingUntilMs = nowMs + 200;
    }
    tracker.lastNowMs = nowMs;
    tracker.lastZombieHp = battle.zombieHp;
    tracker.lastEnemyHp = battle.enemy.hp;
    tracker.lastEnemyShield = battle.enemy.shield;
    tracker.lastEnemyPhase = battle.enemy.phase;
  }

  const parryRem = tracker.parryRingUntilMs - nowMs;
  const shatterRem = tracker.shatterRingUntilMs - nowMs;

  return {
    zombieFlashing: nowMs < tracker.zombieFlashUntilMs,
    shieldGlinting: nowMs < tracker.shieldGlintUntilMs,
    parryRingAlpha: parryRem > 0 ? clamp(parryRem / 200, 0, 1) : 0,
    shatterRingAlpha: shatterRem > 0 ? clamp(shatterRem / 220, 0, 1) : 0,
  };
}

function getEnemyPalette(
  flashing: boolean,
  phase: EnemyPhase | undefined,
): Palette {
  if (flashing) {
    return {
      bodyDark: '#ffffff',
      bodyMid: '#ffffff',
      bodyLight: '#ffffff',
      metal: '#ffffff',
      accent: '#ffffff',
      visor: '#ffffff',
    };
  }
  if (phase === 'stunned') {
    return {
      bodyDark: '#1e3a8a',
      bodyMid: '#3b82f6',
      bodyLight: '#60a5fa',
      metal: '#93c5fd',
      accent: '#dbeafe',
      visor: '#0f172a',
    };
  }
  if (phase === 'vulnerable') {
    return {
      bodyDark: '#78350f',
      bodyMid: '#b45309',
      bodyLight: '#d97706',
      metal: '#fcd34d',
      accent: '#fef3c7',
      visor: '#451a03',
    };
  }
  return {
    bodyDark: '#3f3f46',
    bodyMid: '#52525b',
    bodyLight: '#71717a',
    metal: '#a1a1aa',
    accent: '#d4d4d8',
    visor: '#18181b',
  };
}

export function drawGroundAoeZone(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemy: EnemyState,
): void {
  if (!enemy.aoeZone) return;
  const { centerX, halfWidth } = enemy.aoeZone;
  const { W, groundY, Hz } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const progress =
    enemy.phaseDurationMs > 0
      ? clamp(enemy.phaseElapsedMs / enemy.phaseDurationMs, 0, 1)
      : 0;
  const remMs = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);

  ctx.save();

  const colH = 0.5 * u;
  const grad = ctx.createLinearGradient(0, groundY - colH, 0, groundY);
  grad.addColorStop(0, 'rgba(239, 68, 68, 0)');
  grad.addColorStop(1, `rgba(239, 68, 68, ${0.14 + 0.18 * progress})`);
  ctx.fillStyle = grad;
  ctx.fillRect(centerX - halfWidth, groundY - colH, halfWidth * 2, colH);

  const rx = halfWidth;
  const ry = 13;
  const cy = groundY + 2;

  ctx.fillStyle = 'rgba(220, 38, 38, 0.28)';
  ctx.beginPath();
  ctx.ellipse(centerX, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (progress > 0) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.5)';
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      cy,
      Math.max(2, rx * progress),
      Math.max(1.5, ry * progress),
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(centerX, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fca5a5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centerX - halfWidth, groundY - 16);
  ctx.lineTo(centerX - halfWidth, groundY + 12);
  ctx.moveTo(centerX + halfWidth, groundY - 16);
  ctx.lineTo(centerX + halfWidth, groundY + 12);
  ctx.stroke();

  ctx.restore();
}

export function drawGroundAoeCountdown(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemy: EnemyState,
): void {
  if (!enemy.aoeZone) return;
  const { centerX } = enemy.aoeZone;
  const { W, groundY } = layout;
  const remMs = Math.max(0, enemy.phaseDurationMs - enemy.phaseElapsedMs);

  ctx.save();
  const label = `圣火 ${(remMs / 1000).toFixed(1)}s`;
  ctx.font = 'bold 12px sans-serif';
  const pillW = Math.max(70, Math.ceil(ctx.measureText(label).width + 14));
  const pillH = 20;
  const pillCx = clamp(centerX, pillW / 2 + 6, W - pillW / 2 - 6);
  const pillX = pillCx - pillW / 2;
  const pillY = groundY - 34;

  ctx.fillStyle = 'rgba(24, 24, 27, 0.9)';
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = '#fecaca';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, pillCx, pillY + pillH / 2);

  ctx.restore();
}

export function drawChannelHealAura(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemy: EnemyState,
  centerX: number,
): void {
  if (enemy.phase !== 'channel_heal') return;
  const { W, groundY, Hz } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const progress =
    enemy.phaseDurationMs > 0
      ? clamp(enemy.phaseElapsedMs / enemy.phaseDurationMs, 0, 1)
      : 0;
  const auraCx = centerX;
  const auraCy = groundY - 0.39 * u;
  const auraR = 0.34 * u;

  ctx.save();

  ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
  ctx.beginPath();
  ctx.ellipse(auraCx, groundY + 1, 0.28 * u, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = 'rgba(34, 197, 94, 0.14)';
  ctx.beginPath();
  ctx.arc(auraCx, auraCy, auraR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(auraCx, auraCy, auraR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#86efac';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(
    auraCx,
    auraCy,
    auraR,
    -Math.PI / 2,
    -Math.PI / 2 + progress * Math.PI * 2,
  );
  ctx.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const tx = auraCx + Math.cos(a) * auraR;
    const ty = auraCy + Math.sin(a) * auraR;
    ctx.fillStyle = '#bbf7d0';
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPenitentSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  pal: Palette,
): number {
  ctx.fillStyle = pal.bodyDark;
  ctx.beginPath();
  ctx.moveTo(cx - 0.11 * u, groundY);
  ctx.lineTo(cx + 0.11 * u, groundY);
  ctx.lineTo(cx + 0.085 * u, groundY - 0.34 * u);
  ctx.lineTo(cx - 0.085 * u, groundY - 0.34 * u);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.bodyMid;
  ctx.fillRect(cx - 0.095 * u, groundY - 0.56 * u, 0.19 * u, 0.23 * u);

  ctx.fillStyle = pal.bodyLight;
  ctx.fillRect(cx - 0.11 * u, groundY - 0.56 * u, 0.22 * u, 0.045 * u);

  ctx.fillStyle = pal.bodyLight;
  ctx.fillRect(cx - 0.055 * u, groundY - 0.62 * u, 0.11 * u, 0.06 * u);
  ctx.fillStyle = pal.visor;
  ctx.fillRect(cx - 0.045 * u, groundY - 0.605 * u, 0.055 * u, 0.018 * u);

  ctx.fillStyle = pal.bodyMid;
  ctx.beginPath();
  ctx.moveTo(cx - 0.06 * u, groundY - 0.62 * u);
  ctx.lineTo(cx + 0.06 * u, groundY - 0.62 * u);
  ctx.lineTo(cx, groundY - 0.78 * u);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.bodyDark;
  ctx.lineWidth = Math.max(3, 0.025 * u);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 0.04 * u, groundY - 0.42 * u);
  ctx.lineTo(cx - 0.19 * u, groundY - 0.56 * u);
  ctx.stroke();

  ctx.save();
  ctx.translate(cx - 0.19 * u, groundY - 0.56 * u);
  ctx.rotate(-0.6);
  ctx.fillStyle = pal.metal;
  ctx.fillRect(-0.045 * u, -0.035 * u, 0.09 * u, 0.07 * u);
  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.moveTo(-0.045 * u, -0.02 * u);
  ctx.lineTo(-0.07 * u, 0);
  ctx.lineTo(-0.045 * u, 0.02 * u);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  return groundY - 0.78 * u;
}

function drawShieldKnightSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  pal: Palette,
  shield: number,
  flashing: boolean,
  shieldGlinting: boolean,
): number {
  ctx.fillStyle = pal.bodyDark;
  ctx.fillRect(cx - 0.11 * u, groundY - 0.28 * u, 0.08 * u, 0.28 * u);
  ctx.fillRect(cx + 0.03 * u, groundY - 0.28 * u, 0.08 * u, 0.28 * u);

  ctx.fillStyle = pal.bodyMid;
  ctx.fillRect(cx - 0.14 * u, groundY - 0.64 * u, 0.28 * u, 0.37 * u);

  ctx.fillStyle = pal.bodyLight;
  ctx.fillRect(cx - 0.17 * u, groundY - 0.65 * u, 0.1 * u, 0.085 * u);
  ctx.fillRect(cx + 0.07 * u, groundY - 0.65 * u, 0.1 * u, 0.085 * u);

  ctx.fillStyle = pal.metal;
  ctx.fillRect(cx - 0.075 * u, groundY - 0.8 * u, 0.15 * u, 0.16 * u);
  ctx.fillStyle = pal.visor;
  ctx.fillRect(cx - 0.06 * u, groundY - 0.75 * u, 0.09 * u, 0.022 * u);
  ctx.fillRect(cx - 0.025 * u, groundY - 0.75 * u, 0.02 * u, 0.075 * u);

  ctx.fillStyle = pal.accent;
  ctx.beginPath();
  ctx.moveTo(cx - 0.02 * u, groundY - 0.8 * u);
  ctx.lineTo(cx + 0.05 * u, groundY - 0.88 * u);
  ctx.lineTo(cx + 0.08 * u, groundY - 0.8 * u);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.bodyDark;
  ctx.lineWidth = Math.max(3, 0.025 * u);
  ctx.beginPath();
  ctx.moveTo(cx + 0.11 * u, groundY - 0.52 * u);
  ctx.lineTo(cx + 0.19 * u, groundY - 0.67 * u);
  ctx.stroke();
  ctx.fillStyle = pal.metal;
  ctx.fillRect(cx + 0.16 * u, groundY - 0.71 * u, 0.07 * u, 0.07 * u);

  const shX = cx - 0.23 * u;
  const shY = groundY - 0.63 * u;
  const shW = 0.125 * u;
  const shH = 0.55 * u;

  if (shield > 0) {
    ctx.fillStyle =
      flashing || shieldGlinting ? '#ffffff' : '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(shX, shY + 0.05 * u);
    ctx.lineTo(shX + shW / 2, shY);
    ctx.lineTo(shX + shW, shY + 0.05 * u);
    ctx.lineTo(shX + shW, shY + shH - 0.07 * u);
    ctx.lineTo(shX + shW / 2, shY + shH);
    ctx.lineTo(shX, shY + shH - 0.07 * u);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = shieldGlinting ? '#ffffff' : '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    if (!flashing && !shieldGlinting) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(
        shX + shW * 0.42,
        shY + 0.06 * u,
        shW * 0.16,
        shH - 0.13 * u,
      );
      ctx.fillRect(
        shX + 0.015 * u,
        shY + shH * 0.34,
        shW - 0.03 * u,
        0.03 * u,
      );
    }
  } else {
    ctx.save();
    ctx.fillStyle = flashing ? '#ffffff' : '#334155';
    ctx.fillRect(shX + 0.01 * u, shY + shH * 0.45, shW * 0.72, shH * 0.42);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(shX, shY, shW, shH);
    ctx.restore();
  }

  return groundY - 0.88 * u;
}

function drawExecutionerSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  pal: Palette,
  flashing: boolean,
): number {
  ctx.fillStyle = pal.bodyDark;
  ctx.fillRect(cx - 0.14 * u, groundY - 0.32 * u, 0.105 * u, 0.32 * u);
  ctx.fillRect(cx + 0.035 * u, groundY - 0.32 * u, 0.105 * u, 0.32 * u);

  ctx.fillStyle = pal.bodyMid;
  ctx.fillRect(cx - 0.18 * u, groundY - 0.76 * u, 0.36 * u, 0.45 * u);

  ctx.fillStyle = pal.bodyLight;
  ctx.fillRect(cx - 0.22 * u, groundY - 0.77 * u, 0.13 * u, 0.11 * u);
  ctx.fillRect(cx + 0.09 * u, groundY - 0.77 * u, 0.13 * u, 0.11 * u);

  ctx.fillStyle = pal.metal;
  ctx.beginPath();
  ctx.moveTo(cx - 0.2 * u, groundY - 0.77 * u);
  ctx.lineTo(cx - 0.24 * u, groundY - 0.85 * u);
  ctx.lineTo(cx - 0.14 * u, groundY - 0.77 * u);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 0.2 * u, groundY - 0.77 * u);
  ctx.lineTo(cx + 0.24 * u, groundY - 0.85 * u);
  ctx.lineTo(cx + 0.14 * u, groundY - 0.77 * u);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.bodyLight;
  ctx.fillRect(cx - 0.085 * u, groundY - 0.94 * u, 0.17 * u, 0.18 * u);

  ctx.fillStyle = pal.metal;
  ctx.beginPath();
  ctx.moveTo(cx - 0.08 * u, groundY - 0.94 * u);
  ctx.lineTo(cx - 0.13 * u, groundY - 1.02 * u);
  ctx.lineTo(cx - 0.04 * u, groundY - 0.94 * u);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + 0.08 * u, groundY - 0.94 * u);
  ctx.lineTo(cx + 0.13 * u, groundY - 1.02 * u);
  ctx.lineTo(cx + 0.04 * u, groundY - 0.94 * u);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = pal.visor;
  ctx.fillRect(cx - 0.07 * u, groundY - 0.88 * u, 0.11 * u, 0.03 * u);
  if (!flashing) {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(cx - 0.06 * u, groundY - 0.872 * u, 0.03 * u, 0.015 * u);
    ctx.fillRect(cx - 0.005 * u, groundY - 0.872 * u, 0.03 * u, 0.015 * u);
  }

  ctx.strokeStyle = pal.bodyDark;
  ctx.lineWidth = Math.max(4, 0.035 * u);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 0.12 * u, groundY - 0.08 * u);
  ctx.lineTo(cx - 0.21 * u, groundY - 0.9 * u);
  ctx.stroke();

  ctx.fillStyle = pal.metal;
  ctx.beginPath();
  ctx.moveTo(cx - 0.2 * u, groundY - 0.88 * u);
  ctx.lineTo(cx - 0.34 * u, groundY - 0.94 * u);
  ctx.lineTo(cx - 0.36 * u, groundY - 0.59 * u);
  ctx.lineTo(cx - 0.26 * u, groundY - 0.59 * u);
  ctx.lineTo(cx - 0.26 * u, groundY - 0.65 * u);
  ctx.lineTo(cx - 0.19 * u, groundY - 0.67 * u);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 0.34 * u, groundY - 0.94 * u);
  ctx.lineTo(cx - 0.36 * u, groundY - 0.59 * u);
  ctx.stroke();

  return groundY - 1.02 * u;
}

export function drawEnemySilhouette(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemyId: EnemyId | undefined,
  centerX: number,
  flashing: boolean,
  enemy: EnemyState | undefined,
  pulse: BattleVisualPulse,
): number {
  const { W, groundY, Hz, stump } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const pal = getEnemyPalette(flashing, enemy?.phase);

  ctx.save();

  let topY: number;
  if (enemyId === 'penitent') {
    topY = drawPenitentSilhouette(ctx, centerX, groundY, u, pal);
  } else if (enemyId === 'shield_knight') {
    topY = drawShieldKnightSilhouette(
      ctx,
      centerX,
      groundY,
      u,
      pal,
      enemy?.shield ?? 0,
      flashing,
      pulse.shieldGlinting,
    );
  } else if (enemyId === 'executioner') {
    topY = drawExecutionerSilhouette(ctx, centerX, groundY, u, pal, flashing);
  } else {
    ctx.fillStyle = flashing ? '#ffffff' : '#6b6b6b';
    ctx.fillRect(
      centerX - stump.w / 2,
      groundY - stump.h,
      stump.w,
      stump.h,
    );
    topY = groundY - stump.h;
  }

  if (pulse.parryRingAlpha > 0) {
    ctx.globalAlpha = pulse.parryRingAlpha * 0.85;
    ctx.strokeStyle = '#79c0ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(
      centerX,
      groundY - 0.35 * u,
      (0.28 + (1 - pulse.parryRingAlpha) * 0.16) * u,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  if (pulse.shatterRingAlpha > 0) {
    ctx.globalAlpha = pulse.shatterRingAlpha * 0.9;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(
      centerX - 0.16 * u,
      groundY - 0.34 * u,
      (0.16 + (1 - pulse.shatterRingAlpha) * 0.22) * u,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  ctx.restore();
  return topY;
}

const PHASE_LABEL_CN: Record<EnemyPhase, string> = {
  approaching: '逼近',
  idle_ready: '待命',
  windup_melee: '近战蓄力',
  windup_aoe: '红圈蓄力',
  channel_heal: '吟唱回血',
  stunned: '眩晕',
  vulnerable: '虚弱',
};

function getPhaseColor(phase: EnemyPhase): string {
  switch (phase) {
    case 'windup_melee':
      return '#facc15';
    case 'windup_aoe':
      return '#f87171';
    case 'channel_heal':
      return '#4ade80';
    case 'stunned':
      return '#60a5fa';
    case 'vulnerable':
      return '#fbbf24';
    default:
      return '#d4d4d8';
  }
}

export function drawEnemyOverheadHud(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemy: EnemyState,
  centerX: number,
  topY: number,
): void {
  const { W, Hz } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const barW = clamp(Math.round(0.46 * u), 84, 130);
  const barX = clamp(Math.round(centerX - barW / 2), 6, W - barW - 6);
  const textX = clamp(Math.round(centerX), 54, W - 54);

  const hasWindup =
    (enemy.phase === 'windup_melee' || enemy.phase === 'windup_aoe') &&
    enemy.phaseDurationMs > 0;
  const hasShield = enemy.maxShield > 0 || enemy.shield > 0;

  let stackH = 11 + 4 + 28;
  if (hasShield) stackH += 8 + 4;
  if (hasWindup) stackH += 9 + 5;

  const minTopY = 52;
  let cursorY = Math.max(minTopY + stackH, topY - 6);

  ctx.save();

  if (hasWindup) {
    const h = 9;
    const y = cursorY - h;
    const ratio = clamp(enemy.phaseElapsedMs / enemy.phaseDurationMs, 0, 1);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(barX, y, barW, h);
    ctx.fillStyle = enemy.phase === 'windup_aoe' ? '#ef4444' : '#facc15';
    ctx.fillRect(barX, y, barW * ratio, h);
    ctx.strokeStyle = enemy.phase === 'windup_aoe' ? '#fca5a5' : '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX, y, barW, h);
    cursorY = y - 5;
  }

  if (hasShield) {
    const h = 8;
    const y = cursorY - h;
    const maxS = Math.max(1, enemy.maxShield);
    const ratio = clamp(enemy.shield / maxS, 0, 1);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(barX, y, barW, h);
    if (ratio > 0) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(barX, y, barW * ratio, h);
    }
    ctx.strokeStyle = enemy.shield > 0 ? '#cbd5e1' : '#52525b';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, y, barW, h);
    cursorY = y - 4;
  }

  const hpH = 12;
  const hpY = cursorY - hpH;
  const hpRatio = clamp(enemy.hp / Math.max(1, enemy.maxHp), 0, 1);
  ctx.fillStyle = '#18181b';
  ctx.fillRect(barX, hpY, barW, hpH);
  if (hpRatio > 0) {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(barX, hpY, barW * hpRatio, hpH);
  }
  ctx.strokeStyle = '#71717a';
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, hpY, barW, hpH);

  const hpText =
    enemy.shield > 0
      ? `${Math.ceil(enemy.hp)} + 盾${Math.ceil(enemy.shield)}`
      : `${Math.ceil(enemy.hp)}/${enemy.maxHp}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitBattleFont(ctx, hpText, 10, barW - 4, true);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hpText, barX + barW / 2, hpY + hpH / 2);

  cursorY = hpY - 4;

  const phaseLabel =
    enemy.phase === 'channel_heal'
      ? `${PHASE_LABEL_CN[enemy.phase]} ${Math.round(enemy.healInterruptAccDmg)}/40`
      : enemy.vulnMult > 1
        ? `${PHASE_LABEL_CN[enemy.phase]} ×${enemy.vulnMult}`
        : PHASE_LABEL_CN[enemy.phase];

  fitBattleFont(ctx, enemy.name, 12, W - 16, true);
  const nameW = ctx.measureText(enemy.name).width;
  fitBattleFont(ctx, phaseLabel, 11, W - 16, true);
  const phaseW = ctx.measureText(phaseLabel).width;
  const pillW = Math.max(barW, Math.ceil(Math.max(nameW, phaseW) + 12));
  const pillX = clamp(Math.round(textX - pillW / 2), 4, W - pillW - 4);
  const pillY = cursorY - 30;

  ctx.fillStyle = 'rgba(18, 18, 22, 0.78)';
  ctx.fillRect(pillX, pillY, pillW, 29);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  fitBattleFont(ctx, enemy.name, 12, W - 16, true);
  ctx.fillStyle = '#f4f4f5';
  ctx.fillText(enemy.name, textX, cursorY - 1);

  fitBattleFont(ctx, phaseLabel, 11, W - 16, true);
  ctx.fillStyle = getPhaseColor(enemy.phase);
  ctx.fillText(phaseLabel, textX, cursorY - 15);

  ctx.restore();
}

export function drawTopBattleHud(
  ctx: CanvasRenderingContext2D,
  hudWave: Rect,
  hudHp: Rect,
  battle: BattleRenderView,
): void {
  ctx.save();

  const isBoss = battle.wave === 3;
  const waveText = isBoss ? 'BOSS' : `Wave ${battle.wave}/3`;
  ctx.fillStyle = 'rgba(20, 20, 20, 0.84)';
  ctx.fillRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);
  ctx.strokeStyle = isBoss ? '#ef4444' : '#eab308';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);

  ctx.fillStyle = isBoss ? '#fca5a5' : '#fef08a';
  fitBattleFont(ctx, waveText, 13, hudWave.w - 10, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    waveText,
    hudWave.x + hudWave.w / 2,
    hudWave.y + hudWave.h / 2,
  );

  const ratio = clamp(
    battle.zombieHp / Math.max(1, battle.zombieMaxHp),
    0,
    1,
  );
  ctx.fillStyle = 'rgba(20, 20, 20, 0.84)';
  ctx.fillRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

  const innerW = Math.max(0, hudHp.w - 4);
  const innerH = Math.max(0, hudHp.h - 4);
  if (ratio > 0) {
    ctx.fillStyle =
      ratio <= 0.25 ? '#ef4444' : ratio <= 0.5 ? '#f59e0b' : '#22c55e';
    ctx.fillRect(hudHp.x + 2, hudHp.y + 2, innerW * ratio, innerH);
  }

  ctx.strokeStyle = ratio <= 0.25 ? '#ef4444' : '#52525b';
  ctx.lineWidth = 1.25;
  ctx.strokeRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

  const hpText = `HP ${Math.ceil(battle.zombieHp)}/${battle.zombieMaxHp}`;
  fitBattleFont(ctx, hpText, 12, hudHp.w - 10, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#09090b';
  ctx.fillText(hpText, hudHp.x + hudHp.w / 2 + 1, hudHp.y + hudHp.h / 2 + 1);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(hpText, hudHp.x + hudHp.w / 2, hudHp.y + hudHp.h / 2);

  ctx.restore();
}
