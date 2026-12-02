import type {
  BattleOutcome,
  EnemyId,
  EnemyPhase,
  EnemyState,
} from '../combat/enemy';
import type { SpliceId } from '../combat/roguelike';
import { MODEL_STYLE, POSE_STYLE } from '../tuning';
import type { Layout } from './layout';
import { LINE_WIDTHS, PALETTE, rgbaWithAlpha } from './palette';
import type { EnemyPose } from './poses';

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

export interface WoodcutDrawOptions {
  fill: string;
  flashing?: boolean;
  strokeWidth?: number;
  hatchBox?: readonly [number, number, number, number];
  hatchLit?: number;
  hatchSide?: 'right' | 'left' | 'full';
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
    ctx.font = `${prefix}${size}px ${MODEL_STYLE.hudFontFamily}`;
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
      tracker.zombieFlashUntilMs = nowMs + MODEL_STYLE.zombieStrobePulseMs;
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

export function applyWoodcutPath(
  ctx: CanvasRenderingContext2D,
  buildPath: () => void,
  opts: WoodcutDrawOptions,
): void {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  buildPath();
  ctx.fillStyle = opts.flashing ? PALETTE.status.flashFill : opts.fill;
  ctx.fill();

  if (!opts.flashing && opts.hatchBox) {
    const [x0, y0, x1, y1] = opts.hatchBox;
    const h = y1 - y0;
    const w = x1 - x0;
    if (h > 1 && w > 1) {
      ctx.save();
      buildPath();
      ctx.clip();
      const lit = opts.hatchLit ?? MODEL_STYLE.hatchLitFraction;
      const side = opts.hatchSide ?? 'right';
      if (side === 'right') {
        const sx = x0 + w * lit;
        ctx.beginPath();
        ctx.rect(sx, y0 - 2, x1 - sx + 2, h + 4);
        ctx.clip();
      } else if (side === 'left') {
        const ex = x0 + w * (1 - lit);
        ctx.beginPath();
        ctx.rect(x0 - 2, y0 - 2, ex - x0 + 2, h + 4);
        ctx.clip();
      }
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = LINE_WIDTHS.hatch;
      ctx.beginPath();
      for (let x = x0 - h; x < x1 + h; x += MODEL_STYLE.hatchStepPx) {
        ctx.moveTo(x, y1);
        ctx.lineTo(x + h, y0);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  buildPath();
  ctx.strokeStyle = PALETTE.ink;
  ctx.lineWidth = opts.strokeWidth ?? LINE_WIDTHS.outline;
  ctx.stroke();
  ctx.restore();
}

export function drawWoodcutPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly (readonly [number, number])[],
  opts: WoodcutDrawOptions,
): void {
  if (pts.length < 3) return;
  applyWoodcutPath(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.closePath();
    },
    opts,
  );
}

export function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  halfW: number,
  u: number,
): void {
  ctx.save();
  ctx.fillStyle = PALETTE.battlefield.groundShadow;
  ctx.beginPath();
  ctx.ellipse(
    cx + MODEL_STYLE.shadowOffsetPx.x,
    groundY + MODEL_STYLE.shadowOffsetPx.y * 0.5,
    halfW * MODEL_STYLE.groundShadowWidthScale,
    Math.max(3, MODEL_STYLE.groundShadowHeightRatio * u),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();
}

function drawRotatedWoodcutShaft(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  thickness: number,
  fill: string,
  flashing: boolean,
): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const nx = (-dy / len) * (thickness / 2);
  const ny = (dx / len) * (thickness / 2);
  drawWoodcutPoly(
    ctx,
    [
      [x0 + nx, y0 + ny],
      [x1 + nx, y1 + ny],
      [x1 - nx, y1 - ny],
      [x0 - nx, y0 - ny],
    ],
    { fill, flashing },
  );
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

  ctx.save();

  const colH = 0.5 * u;
  const grad = ctx.createLinearGradient(0, groundY - colH, 0, groundY);
  grad.addColorStop(0, PALETTE.aoe.columnTop);
  grad.addColorStop(
    1,
    rgbaWithAlpha(PALETTE.aoe.columnBottomRgb, 0.14 + 0.18 * progress),
  );
  ctx.fillStyle = grad;
  ctx.fillRect(centerX - halfWidth, groundY - colH, halfWidth * 2, colH);

  const rx = halfWidth;
  const ry = 13;
  const cy = groundY + 2;

  ctx.fillStyle = PALETTE.aoe.zoneFill;
  ctx.beginPath();
  ctx.ellipse(centerX, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (progress > 0) {
    ctx.fillStyle = PALETTE.aoe.progressFill;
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

  ctx.strokeStyle = PALETTE.aoe.border;
  ctx.lineWidth = LINE_WIDTHS.aoeBorder;
  ctx.beginPath();
  ctx.ellipse(centerX, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.aoe.ticks;
  ctx.lineWidth = LINE_WIDTHS.aoeTicks;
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
  ctx.font = `bold 12px ${MODEL_STYLE.hudFontFamily}`;
  const pillW = Math.max(70, Math.ceil(ctx.measureText(label).width + 14));
  const pillH = 20;
  const pillCx = clamp(centerX, pillW / 2 + 6, W - pillW / 2 - 6);
  const pillX = pillCx - pillW / 2;
  const pillY = groundY - 34;

  ctx.fillStyle = PALETTE.aoe.pillBg;
  ctx.fillRect(pillX, pillY, pillW, pillH);
  ctx.strokeStyle = PALETTE.aoe.border;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(pillX, pillY, pillW, pillH);

  ctx.fillStyle = PALETTE.aoe.pillText;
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
  const auraCy = groundY - 0.4 * u;
  const auraR = 0.34 * u;

  ctx.save();

  ctx.fillStyle = PALETTE.heal.groundFill;
  ctx.beginPath();
  ctx.ellipse(auraCx, groundY + 1, 0.28 * u, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.heal.groundStroke;
  ctx.lineWidth = LINE_WIDTHS.auraOutline;
  ctx.stroke();

  ctx.fillStyle = PALETTE.heal.auraFill;
  ctx.beginPath();
  ctx.arc(auraCx, auraCy, auraR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = PALETTE.heal.auraStroke;
  ctx.lineWidth = LINE_WIDTHS.auraOutline;
  ctx.beginPath();
  ctx.arc(auraCx, auraCy, auraR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.heal.progressStroke;
  ctx.lineWidth = LINE_WIDTHS.auraProgress;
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
    ctx.fillStyle = PALETTE.heal.nodeFill;
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.thin;
    ctx.stroke();
  }

  ctx.restore();
}

function drawVulnerableCracks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  halfW: number,
  topY: number,
  botY: number,
  u: number,
): void {
  const spanY = botY - topY;
  const midY = topY + spanY * 0.45;
  const cracks: readonly (readonly [number, number])[][] = [
    [
      [cx - halfW * 0.82, topY + spanY * 0.12],
      [cx - halfW * 0.22, midY - spanY * 0.1],
      [cx + halfW * 0.28, midY + spanY * 0.05],
      [cx + halfW * 0.82, botY - spanY * 0.14],
    ],
    [
      [cx + halfW * 0.68, topY + spanY * 0.14],
      [cx + halfW * 0.1, midY - spanY * 0.04],
      [cx - halfW * 0.36, midY + spanY * 0.18],
      [cx - halfW * 0.72, botY - spanY * 0.1],
    ],
    [
      [cx - halfW * 0.22, midY - spanY * 0.1],
      [cx - halfW * 0.04, topY + spanY * 0.05],
      [cx + halfW * 0.18, topY + spanY * 0.24],
    ],
    [
      [cx - halfW * 0.56, topY + spanY * 0.28],
      [cx - halfW * 0.32, topY + spanY * 0.36],
    ],
    [
      [cx + halfW * 0.38, topY + spanY * 0.3],
      [cx + halfW * 0.64, topY + spanY * 0.38],
    ],
    [
      [cx - halfW * 0.08, midY + spanY * 0.08],
      [cx + halfW * 0.06, botY - spanY * 0.24],
    ],
    [
      [cx - halfW * 0.45, botY - spanY * 0.28],
      [cx - halfW * 0.16, botY - spanY * 0.22],
    ],
    [
      [cx + halfW * 0.24, botY - spanY * 0.26],
      [cx + halfW * 0.58, botY - spanY * 0.32],
    ],
    [
      [cx - halfW * 0.92, groundY - 0.012 * u],
      [cx - halfW * 0.35, groundY + 0.022 * u],
      [cx + halfW * 0.3, groundY - 0.016 * u],
      [cx + halfW * 0.92, groundY + 0.022 * u],
    ],
  ];

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const strokeCracks = (color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < cracks.length; i++) {
      const poly = cracks[i];
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let j = 1; j < poly.length; j++) {
        ctx.lineTo(poly[j][0], poly[j][1]);
      }
    }
    ctx.stroke();
  };
  strokeCracks(PALETTE.status.vulnerableCrackShadow, LINE_WIDTHS.weakCrackShadow);
  strokeCracks(PALETTE.status.vulnerableCrack, LINE_WIDTHS.weakCrack);
  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  r: number,
): void {
  const ir = r * 0.36;
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : ir;
    pts.push([sx + Math.cos(a) * rad, sy + Math.sin(a) * rad]);
  }
  drawWoodcutPoly(ctx, pts, {
    fill: PALETTE.status.stunStarFill,
    strokeWidth: LINE_WIDTHS.detail,
  });
}

function drawStunnedStarRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  u: number,
  elapsedMs: number,
): number {
  const orbitY = topY - MODEL_STYLE.stunOrbitYOffsetRatio * u;
  const rx = MODEL_STYLE.stunOrbitRxRatio * u;
  const ry = MODEL_STYLE.stunOrbitRyRatio * u;
  const starR = Math.max(4.5, MODEL_STYLE.stunStarSizeRatio * u);
  const phaseRad =
    (elapsedMs / 1000) * MODEL_STYLE.stunOrbitSpeedRadPerS + 0.45;

  ctx.save();
  ctx.strokeStyle = PALETTE.status.stunOrbitStroke;
  ctx.lineWidth = LINE_WIDTHS.detail;
  ctx.beginPath();
  ctx.ellipse(cx, orbitY, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < MODEL_STYLE.stunStarsCount; i++) {
    const a = phaseRad + (i * Math.PI * 2) / MODEL_STYLE.stunStarsCount;
    const sx = cx + Math.cos(a) * rx;
    const sy = orbitY + Math.sin(a) * ry;
    drawFourPointStar(ctx, sx, sy, starR);
  }

  return orbitY - ry - starR;
}

interface EnemyArticulation {
  dx: number;
  dy: number;
  bodyLean: number;
  weaponAngle: number;
  knightWeaponAngle: number;
  execWeaponAngle: number;
  execWeaponDropY: number;
  shieldShiftX: number;
  shieldShiftY: number;
  shieldTilt: number;
  fallAngle: number;
  alpha: number;
  slashArc: number;
}

function resolveEnemyArticulation(
  pose: EnemyPose,
  phase: EnemyPhase | undefined,
): EnemyArticulation {
  const p = Math.max(0, Math.min(1, pose.progress));
  const base: EnemyArticulation = {
    dx: 0,
    dy: 0,
    bodyLean: 0,
    weaponAngle: 0,
    knightWeaponAngle: 0,
    execWeaponAngle: 0,
    execWeaponDropY: 0,
    shieldShiftX: 0,
    shieldShiftY: 0,
    shieldTilt: 0,
    fallAngle: 0,
    alpha: 1,
    slashArc: 0,
  };

  switch (pose.id) {
    case 'idle': {
      const wave = Math.sin(p * Math.PI * 2);
      return {
        ...base,
        dy: -Math.abs(wave) * 0.012,
        bodyLean: wave * 0.018,
        weaponAngle: wave * 0.05,
        knightWeaponAngle: wave * 0.05,
        execWeaponAngle: wave * 0.04,
      };
    }
    case 'windup': {
      if (phase === 'channel_heal') {
        const chant = Math.sin(p * Math.PI * 4);
        return {
          ...base,
          dy: 0.018,
          bodyLean: -0.07,
          weaponAngle: -0.35 + chant * 0.08,
          knightWeaponAngle: -0.45 + chant * 0.08,
          execWeaponAngle: 0.15,
          shieldShiftX: -0.02,
          shieldShiftY: -0.025,
          shieldTilt: -0.08,
        };
      }
      const coil = 1 - (1 - p) * (1 - p);
      return {
        ...base,
        dx: 0.028 * coil,
        dy: -0.014 * coil,
        bodyLean: 0.12 * coil,
        weaponAngle: 0.85 * coil,
        knightWeaponAngle: -0.42 * coil,
        execWeaponAngle: 0.36 * coil,
        shieldShiftX: 0.03 * coil,
        shieldShiftY: 0.018 * coil,
        shieldTilt: 0.14 * coil,
      };
    }
    case 'strike': {
      const snap = 1 - p;
      return {
        ...base,
        dx: -0.055 * snap,
        dy: 0.012 * snap,
        bodyLean: -0.19 * snap,
        weaponAngle: -0.92 * snap,
        knightWeaponAngle: -1.35 * snap,
        execWeaponAngle: -1.15 * snap,
        shieldShiftX: -0.025 * snap,
        slashArc: snap > 0.18 ? snap : 0,
      };
    }
    case 'hit': {
      const recoil = 1 - p;
      return {
        ...base,
        dx: 0.042 * recoil,
        bodyLean: 0.17 * recoil,
        weaponAngle: 0.24 * recoil,
        knightWeaponAngle: 0.28 * recoil,
        execWeaponAngle: 0.22 * recoil,
        shieldShiftX: 0.02 * recoil,
        shieldTilt: 0.12 * recoil,
      };
    }
    case 'stunned': {
      if (phase === 'vulnerable') {
        return {
          ...base,
          dx: -0.025,
          dy: 0.072,
          bodyLean: -0.17,
          weaponAngle: -0.68,
          knightWeaponAngle: 1.05,
          execWeaponAngle: 1.18,
          execWeaponDropY: 0.18,
        };
      }
      const wobble = Math.sin(p * Math.PI * 2 * POSE_STYLE.enemyStunWobbleCycles);
      return {
        ...base,
        dy: 0.048,
        bodyLean: wobble * 0.095,
        weaponAngle: -0.58 + wobble * 0.12,
        knightWeaponAngle: 1.15 + wobble * 0.12,
        execWeaponAngle: 1.02 + wobble * 0.08,
        execWeaponDropY: 0.14,
        shieldShiftX: -0.022,
        shieldShiftY: 0.082,
        shieldTilt: -0.25 + wobble * 0.06,
      };
    }
    case 'dead': {
      const ease = 1 - (1 - p) * (1 - p);
      return {
        ...base,
        dy: 0.055 * ease,
        fallAngle: 1.32 * ease,
        alpha: 1 - 0.35 * ease,
      };
    }
  }
}

function drawStrikeSlashArc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  strength: number,
): void {
  if (strength <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, strength * 0.9);
  ctx.strokeStyle = PALETTE.boneBright;
  ctx.lineWidth = LINE_WIDTHS.outline + 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - 0.08 * u, groundY - 0.44 * u, 0.34 * u, Math.PI * 0.86, Math.PI * 1.44);
  ctx.stroke();

  ctx.strokeStyle = PALETTE.bloodBright;
  ctx.lineWidth = LINE_WIDTHS.bladeHighlight;
  ctx.beginPath();
  ctx.arc(cx - 0.11 * u, groundY - 0.44 * u, 0.37 * u, Math.PI * 0.9, Math.PI * 1.4);
  ctx.stroke();
  ctx.restore();
}

function drawPenitentSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  flashing: boolean,
  vulnerable: boolean,
  art: EnemyArticulation,
): number {
  const c = PALETTE.enemies.penitent;

  drawGroundShadow(ctx, cx + art.dx * u, groundY, 0.14 * u, u);

  ctx.save();
  ctx.translate(cx + art.dx * u, groundY);
  if (art.fallAngle !== 0) {
    ctx.rotate(art.fallAngle);
  }
  ctx.translate(-cx, -groundY + art.dy * u);

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.08 * u, groundY - 0.06 * u],
      [cx - 0.02 * u, groundY - 0.06 * u],
      [cx - 0.02 * u, groundY],
      [cx - 0.095 * u, groundY],
    ],
    { fill: c.hood, flashing },
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.02 * u, groundY - 0.06 * u],
      [cx + 0.08 * u, groundY - 0.06 * u],
      [cx + 0.095 * u, groundY],
      [cx + 0.02 * u, groundY],
    ],
    { fill: c.hood, flashing },
  );

  ctx.save();
  ctx.translate(cx, groundY - 0.12 * u);
  ctx.rotate(art.bodyLean);
  ctx.translate(-cx, -(groundY - 0.12 * u));

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.105 * u, groundY - 0.03 * u],
      [cx + 0.105 * u, groundY - 0.03 * u],
      [cx + 0.08 * u, groundY - 0.56 * u],
      [cx - 0.08 * u, groundY - 0.56 * u],
    ],
    {
      fill: c.primary,
      flashing,
      hatchBox: [cx - 0.105 * u, groundY - 0.56 * u, cx + 0.105 * u, groundY - 0.03 * u],
      hatchLit: 0.48,
    },
  );

  if (!flashing) {
    ctx.save();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.beginPath();
    ctx.moveTo(cx - 0.035 * u, groundY - 0.34 * u);
    ctx.lineTo(cx - 0.05 * u, groundY - 0.05 * u);
    ctx.moveTo(cx + 0.025 * u, groundY - 0.34 * u);
    ctx.lineTo(cx + 0.04 * u, groundY - 0.05 * u);
    ctx.stroke();
    ctx.restore();

    drawWoodcutPoly(
      ctx,
      [
        [cx - 0.092 * u, groundY - 0.355 * u],
        [cx + 0.092 * u, groundY - 0.355 * u],
        [cx + 0.092 * u, groundY - 0.325 * u],
        [cx - 0.092 * u, groundY - 0.325 * u],
      ],
      { fill: c.rope, strokeWidth: LINE_WIDTHS.detail },
    );
    ctx.save();
    ctx.strokeStyle = c.rope;
    ctx.lineWidth = LINE_WIDTHS.detail + 1;
    ctx.beginPath();
    ctx.moveTo(cx - 0.02 * u, groundY - 0.325 * u);
    ctx.lineTo(cx - 0.035 * u, groundY - 0.21 * u);
    ctx.stroke();
    ctx.restore();
  }

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.10 * u, groundY - 0.49 * u],
      [cx + 0.10 * u, groundY - 0.49 * u],
      [cx + 0.075 * u, groundY - 0.58 * u],
      [cx - 0.075 * u, groundY - 0.58 * u],
    ],
    {
      fill: c.trim,
      flashing,
      hatchBox: [cx - 0.10 * u, groundY - 0.58 * u, cx + 0.10 * u, groundY - 0.49 * u],
      hatchLit: 0.45,
    },
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.075 * u, groundY - 0.57 * u],
      [cx + 0.075 * u, groundY - 0.57 * u],
      [cx + 0.062 * u, groundY - 0.71 * u],
      [cx + 0.014 * u, groundY - 0.84 * u],
      [cx - 0.062 * u, groundY - 0.69 * u],
    ],
    {
      fill: c.hood,
      flashing,
      hatchBox: [cx - 0.075 * u, groundY - 0.84 * u, cx + 0.075 * u, groundY - 0.57 * u],
      hatchLit: 0.48,
    },
  );

  if (!flashing) {
    drawWoodcutPoly(
      ctx,
      [
        [cx - 0.058 * u, groundY - 0.59 * u],
        [cx - 0.004 * u, groundY - 0.59 * u],
        [cx - 0.008 * u, groundY - 0.68 * u],
        [cx - 0.052 * u, groundY - 0.665 * u],
      ],
      { fill: c.faceShadow, strokeWidth: LINE_WIDTHS.detail },
    );
    ctx.save();
    ctx.fillStyle = c.eyeGlint;
    ctx.fillRect(cx - 0.044 * u, groundY - 0.642 * u, 0.028 * u, 0.013 * u);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx - 0.05 * u, groundY - 0.48 * u);
  ctx.rotate(art.weaponAngle);
  ctx.translate(-(cx - 0.05 * u), -(groundY - 0.48 * u));

  drawRotatedWoodcutShaft(
    ctx,
    cx - 0.03 * u,
    groundY - 0.25 * u,
    cx - 0.22 * u,
    groundY - 0.66 * u,
    0.028 * u,
    c.haft,
    flashing,
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.05 * u, groundY - 0.50 * u],
      [cx - 0.165 * u, groundY - 0.555 * u],
      [cx - 0.175 * u, groundY - 0.51 * u],
      [cx - 0.055 * u, groundY - 0.445 * u],
    ],
    { fill: c.primary, flashing },
  );

  ctx.save();
  ctx.translate(cx - 0.22 * u, groundY - 0.66 * u);
  ctx.rotate(-0.44);
  drawWoodcutPoly(
    ctx,
    [
      [-0.062 * u, -0.042 * u],
      [0.032 * u, -0.042 * u],
      [0.032 * u, 0.042 * u],
      [-0.062 * u, 0.042 * u],
    ],
    {
      fill: c.metal,
      flashing,
      hatchBox: [-0.062 * u, -0.042 * u, 0.032 * u, 0.042 * u],
      hatchLit: 0.4,
    },
  );
  drawWoodcutPoly(
    ctx,
    [
      [0.032 * u, -0.022 * u],
      [0.072 * u, 0],
      [0.032 * u, 0.022 * u],
    ],
    { fill: c.metal, flashing },
  );
  if (!flashing) {
    ctx.strokeStyle = c.metalEdge;
    ctx.lineWidth = LINE_WIDTHS.bladeHighlight;
    ctx.beginPath();
    ctx.moveTo(-0.062 * u, -0.04 * u);
    ctx.lineTo(-0.062 * u, 0.04 * u);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  if (vulnerable && !flashing) {
    drawVulnerableCracks(
      ctx,
      cx,
      groundY,
      0.08 * u,
      groundY - 0.56 * u,
      groundY - 0.08 * u,
      u,
    );
  }

  ctx.restore();
  if (!flashing) {
    drawStrikeSlashArc(ctx, cx, groundY, u, art.slashArc);
  }
  ctx.restore();

  return groundY - (0.84 - art.dy) * u;
}

function drawShieldKnightSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  shield: number,
  flashing: boolean,
  shieldGlinting: boolean,
  vulnerable: boolean,
  art: EnemyArticulation,
): number {
  const c = PALETTE.enemies.shield_knight;

  drawGroundShadow(ctx, cx - 0.02 * u + art.dx * u, groundY, 0.22 * u, u);

  ctx.save();
  ctx.translate(cx + art.dx * u, groundY);
  if (art.fallAngle !== 0) {
    ctx.rotate(art.fallAngle);
  }
  ctx.translate(-cx, -groundY + art.dy * u);

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.115 * u, groundY - 0.29 * u],
      [cx - 0.025 * u, groundY - 0.29 * u],
      [cx - 0.025 * u, groundY],
      [cx - 0.125 * u, groundY],
    ],
    { fill: c.armorDark, flashing },
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.025 * u, groundY - 0.29 * u],
      [cx + 0.115 * u, groundY - 0.29 * u],
      [cx + 0.125 * u, groundY],
      [cx + 0.025 * u, groundY],
    ],
    {
      fill: c.armorDark,
      flashing,
      hatchBox: [cx + 0.025 * u, groundY - 0.29 * u, cx + 0.125 * u, groundY],
      hatchLit: 0.3,
    },
  );

  ctx.save();
  ctx.translate(cx, groundY - 0.26 * u);
  ctx.rotate(art.bodyLean);
  ctx.translate(-cx, -(groundY - 0.26 * u));

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.145 * u, groundY - 0.64 * u],
      [cx + 0.145 * u, groundY - 0.64 * u],
      [cx + 0.135 * u, groundY - 0.26 * u],
      [cx - 0.135 * u, groundY - 0.26 * u],
    ],
    {
      fill: c.primary,
      flashing,
      hatchBox: [cx - 0.145 * u, groundY - 0.64 * u, cx + 0.145 * u, groundY - 0.26 * u],
      hatchLit: 0.48,
    },
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.185 * u, groundY - 0.665 * u],
      [cx - 0.075 * u, groundY - 0.665 * u],
      [cx - 0.075 * u, groundY - 0.56 * u],
      [cx - 0.18 * u, groundY - 0.56 * u],
    ],
    {
      fill: c.armorLight,
      flashing,
      hatchBox: [cx - 0.185 * u, groundY - 0.665 * u, cx - 0.075 * u, groundY - 0.56 * u],
      hatchLit: 0.6,
    },
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.075 * u, groundY - 0.665 * u],
      [cx + 0.185 * u, groundY - 0.665 * u],
      [cx + 0.18 * u, groundY - 0.56 * u],
      [cx + 0.075 * u, groundY - 0.56 * u],
    ],
    {
      fill: c.armorLight,
      flashing,
      hatchBox: [cx + 0.075 * u, groundY - 0.665 * u, cx + 0.185 * u, groundY - 0.56 * u],
      hatchLit: 0.35,
    },
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.08 * u, groundY - 0.65 * u],
      [cx + 0.08 * u, groundY - 0.65 * u],
      [cx + 0.076 * u, groundY - 0.805 * u],
      [cx, groundY - 0.85 * u],
      [cx - 0.076 * u, groundY - 0.805 * u],
    ],
    {
      fill: c.helm,
      flashing,
      hatchBox: [cx - 0.08 * u, groundY - 0.85 * u, cx + 0.08 * u, groundY - 0.65 * u],
      hatchLit: 0.52,
    },
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.015 * u, groundY - 0.835 * u],
      [cx + 0.032 * u, groundY - 0.90 * u],
      [cx + 0.068 * u, groundY - 0.815 * u],
      [cx + 0.02 * u, groundY - 0.825 * u],
    ],
    { fill: c.crest, flashing },
  );

  if (!flashing) {
    ctx.save();
    ctx.fillStyle = c.visor;
    ctx.fillRect(cx - 0.062 * u, groundY - 0.77 * u, 0.098 * u, 0.024 * u);
    ctx.fillRect(cx - 0.026 * u, groundY - 0.77 * u, 0.022 * u, 0.076 * u);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx + 0.125 * u, groundY - 0.52 * u);
  ctx.rotate(art.knightWeaponAngle);
  ctx.translate(-(cx + 0.125 * u), -(groundY - 0.52 * u));
  drawRotatedWoodcutShaft(
    ctx,
    cx + 0.125 * u,
    groundY - 0.52 * u,
    cx + 0.20 * u,
    groundY - 0.685 * u,
    0.026 * u,
    c.haft,
    flashing,
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.165 * u, groundY - 0.73 * u],
      [cx + 0.238 * u, groundY - 0.73 * u],
      [cx + 0.238 * u, groundY - 0.655 * u],
      [cx + 0.165 * u, groundY - 0.655 * u],
    ],
    {
      fill: c.armorLight,
      flashing,
      hatchBox: [cx + 0.165 * u, groundY - 0.73 * u, cx + 0.238 * u, groundY - 0.655 * u],
      hatchLit: 0.45,
    },
  );
  ctx.restore();

  const shX = cx - 0.255 * u;
  const shY = groundY - 0.65 * u;
  const shW = 0.155 * u;
  const shH = 0.61 * u;

  ctx.save();
  ctx.translate(shX + shW / 2 + art.shieldShiftX * u, shY + shH * 0.45 + art.shieldShiftY * u);
  ctx.rotate(art.shieldTilt);
  ctx.translate(-(shX + shW / 2), -(shY + shH * 0.45));

  if (shield > 0) {
    const shieldPts: [number, number][] = [
      [shX, shY + 0.055 * u],
      [shX + shW / 2, shY],
      [shX + shW, shY + 0.055 * u],
      [shX + shW, shY + shH - 0.085 * u],
      [shX + shW / 2, shY + shH],
      [shX, shY + shH - 0.085 * u],
    ];
    const fill =
      flashing || shieldGlinting ? PALETTE.status.flashFill : c.shieldBody;
    drawWoodcutPoly(ctx, shieldPts, {
      fill,
      flashing: flashing || shieldGlinting,
      hatchBox: [shX, shY, shX + shW, shY + shH],
      hatchLit: 0.42,
    });

    if (!flashing && !shieldGlinting) {
      ctx.save();
      const pad = 0.015 * u;
      ctx.strokeStyle = c.shieldRim;
      ctx.lineWidth = LINE_WIDTHS.bladeHighlight;
      ctx.beginPath();
      ctx.moveTo(shX + pad, shY + 0.065 * u);
      ctx.lineTo(shX + shW / 2, shY + pad);
      ctx.lineTo(shX + shW - pad, shY + 0.065 * u);
      ctx.lineTo(shX + shW - pad, shY + shH - 0.092 * u);
      ctx.lineTo(shX + shW / 2, shY + shH - pad);
      ctx.lineTo(shX + pad, shY + shH - 0.092 * u);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = c.shieldCross;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = LINE_WIDTHS.detail;
      const crossV = shW * 0.16;
      const crossH = 0.028 * u;
      ctx.fillRect(
        shX + shW / 2 - crossV / 2,
        shY + 0.075 * u,
        crossV,
        shH - 0.16 * u,
      );
      ctx.fillRect(
        shX + 0.025 * u,
        shY + shH * 0.34,
        shW - 0.05 * u,
        crossH,
      );

      ctx.beginPath();
      ctx.moveTo(shX + 0.022 * u, shY + shH * 0.56);
      ctx.lineTo(shX + shW - 0.022 * u, shY + shH * 0.72);
      ctx.moveTo(shX + shW - 0.022 * u, shY + shH * 0.56);
      ctx.lineTo(shX + 0.022 * u, shY + shH * 0.72);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    drawWoodcutPoly(
      ctx,
      [
        [shX + 0.012 * u, shY + shH * 0.52],
        [shX + shW * 0.42, shY + shH * 0.45],
        [shX + shW * 0.84, shY + shH * 0.56],
        [shX + shW * 0.84, shY + shH - 0.08 * u],
        [shX + shW * 0.46, shY + shH - 0.02 * u],
        [shX + 0.012 * u, shY + shH - 0.08 * u],
      ],
      { fill: c.shieldBroken, flashing },
    );
    if (!flashing) {
      ctx.save();
      ctx.strokeStyle = c.shieldBrokenEdge;
      ctx.lineWidth = LINE_WIDTHS.detail;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(shX, shY, shW, shH);
      ctx.restore();
    }
  }
  ctx.restore();

  if (vulnerable && !flashing) {
    drawVulnerableCracks(
      ctx,
      cx,
      groundY,
      0.13 * u,
      groundY - 0.64 * u,
      groundY - 0.26 * u,
      u,
    );
  }

  ctx.restore();
  if (!flashing) {
    drawStrikeSlashArc(ctx, cx, groundY, u, art.slashArc);
  }
  ctx.restore();

  return groundY - (0.90 - art.dy) * u;
}

function drawExecutionerSilhouette(
  ctx: CanvasRenderingContext2D,
  cx: number,
  groundY: number,
  u: number,
  flashing: boolean,
  vulnerable: boolean,
  art: EnemyArticulation,
): number {
  const c = PALETTE.enemies.executioner;

  drawGroundShadow(ctx, cx + art.dx * u, groundY, 0.28 * u, u);

  ctx.save();
  ctx.translate(cx + art.dx * u, groundY);
  if (art.fallAngle !== 0) {
    ctx.rotate(art.fallAngle);
  }
  ctx.translate(-cx, -groundY + art.dy * u);

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.145 * u, groundY - 0.24 * u],
      [cx - 0.04 * u, groundY - 0.24 * u],
      [cx - 0.04 * u, groundY],
      [cx - 0.155 * u, groundY],
    ],
    { fill: c.hood, flashing },
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.04 * u, groundY - 0.24 * u],
      [cx + 0.145 * u, groundY - 0.24 * u],
      [cx + 0.155 * u, groundY],
      [cx + 0.04 * u, groundY],
    ],
    { fill: c.hood, flashing },
  );

  ctx.save();
  ctx.translate(cx, groundY - 0.22 * u);
  ctx.rotate(art.bodyLean);
  ctx.translate(-cx, -(groundY - 0.22 * u));

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.24 * u, groundY - 0.12 * u],
      [cx + 0.24 * u, groundY - 0.12 * u],
      [cx + 0.20 * u, groundY - 0.79 * u],
      [cx - 0.20 * u, groundY - 0.79 * u],
    ],
    {
      fill: c.primary,
      flashing,
      hatchBox: [cx - 0.24 * u, groundY - 0.79 * u, cx + 0.24 * u, groundY - 0.12 * u],
      hatchLit: 0.45,
    },
  );

  if (!flashing) {
    ctx.save();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.beginPath();
    ctx.moveTo(cx - 0.09 * u, groundY - 0.34 * u);
    ctx.lineTo(cx - 0.12 * u, groundY - 0.14 * u);
    ctx.moveTo(cx + 0.07 * u, groundY - 0.34 * u);
    ctx.lineTo(cx + 0.10 * u, groundY - 0.14 * u);
    ctx.stroke();
    ctx.restore();

    drawWoodcutPoly(
      ctx,
      [
        [cx - 0.222 * u, groundY - 0.375 * u],
        [cx + 0.222 * u, groundY - 0.375 * u],
        [cx + 0.222 * u, groundY - 0.33 * u],
        [cx - 0.222 * u, groundY - 0.33 * u],
      ],
      { fill: c.belt, strokeWidth: LINE_WIDTHS.detail },
    );
    drawWoodcutPoly(
      ctx,
      [
        [cx - 0.032 * u, groundY - 0.386 * u],
        [cx + 0.032 * u, groundY - 0.386 * u],
        [cx + 0.032 * u, groundY - 0.319 * u],
        [cx - 0.032 * u, groundY - 0.319 * u],
      ],
      { fill: c.buckle, strokeWidth: LINE_WIDTHS.detail },
    );
  }

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.18 * u, groundY - 0.73 * u],
      [cx + 0.18 * u, groundY - 0.73 * u],
      [cx + 0.11 * u, groundY - 0.805 * u],
      [cx - 0.11 * u, groundY - 0.805 * u],
    ],
    {
      fill: c.hood,
      flashing,
      hatchBox: [cx - 0.18 * u, groundY - 0.805 * u, cx + 0.18 * u, groundY - 0.73 * u],
      hatchLit: 0.45,
    },
  );

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.115 * u, groundY - 0.77 * u],
      [cx + 0.115 * u, groundY - 0.77 * u],
      [cx + 0.08 * u, groundY - 0.895 * u],
      [cx, groundY - 1.03 * u],
      [cx - 0.08 * u, groundY - 0.895 * u],
    ],
    {
      fill: c.hood,
      flashing,
      hatchBox: [cx - 0.115 * u, groundY - 1.03 * u, cx + 0.115 * u, groundY - 0.77 * u],
      hatchLit: 0.46,
    },
  );

  if (!flashing) {
    drawWoodcutPoly(
      ctx,
      [
        [cx - 0.068 * u, groundY - 0.875 * u],
        [cx - 0.014 * u, groundY - 0.862 * u],
        [cx - 0.018 * u, groundY - 0.838 * u],
        [cx - 0.06 * u, groundY - 0.846 * u],
      ],
      { fill: c.eyeSlit, strokeWidth: LINE_WIDTHS.thin },
    );
    drawWoodcutPoly(
      ctx,
      [
        [cx + 0.068 * u, groundY - 0.875 * u],
        [cx + 0.014 * u, groundY - 0.862 * u],
        [cx + 0.018 * u, groundY - 0.838 * u],
        [cx + 0.06 * u, groundY - 0.846 * u],
      ],
      { fill: c.eyeSlit, strokeWidth: LINE_WIDTHS.thin },
    );
  }

  ctx.save();
  ctx.translate(cx - 0.02 * u, groundY - 0.52 * u + art.execWeaponDropY * u);
  ctx.rotate(art.execWeaponAngle);
  ctx.translate(-(cx - 0.02 * u), -(groundY - 0.52 * u));

  drawRotatedWoodcutShaft(
    ctx,
    cx - 0.17 * u,
    groundY - 0.22 * u,
    cx + 0.15 * u,
    groundY - 0.91 * u,
    0.036 * u,
    c.haft,
    flashing,
  );

  const bx = cx + 0.125 * u;
  const by = groundY - 0.86 * u;
  applyWoodcutPath(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(bx - 0.01 * u, by - 0.055 * u);
      ctx.lineTo(bx + 0.175 * u, by - 0.115 * u);
      ctx.quadraticCurveTo(
        bx + 0.285 * u,
        by + 0.055 * u,
        bx + 0.155 * u,
        by + 0.26 * u,
      );
      ctx.lineTo(bx - 0.025 * u, by + 0.09 * u);
      ctx.quadraticCurveTo(
        bx + 0.03 * u,
        by + 0.02 * u,
        bx - 0.01 * u,
        by - 0.055 * u,
      );
      ctx.closePath();
    },
    {
      fill: c.blade,
      flashing,
      hatchBox: [bx - 0.025 * u, by - 0.115 * u, bx + 0.23 * u, by + 0.26 * u],
      hatchLit: 0.72,
      hatchSide: 'left',
    },
  );

  if (!flashing) {
    ctx.save();
    ctx.strokeStyle = c.bladeEdge;
    ctx.lineWidth = LINE_WIDTHS.bladeHighlight;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx + 0.168 * u, by - 0.105 * u);
    ctx.quadraticCurveTo(
      bx + 0.272 * u,
      by + 0.055 * u,
      bx + 0.15 * u,
      by + 0.245 * u,
    );
    ctx.stroke();

    ctx.fillStyle = PALETTE.battlefield.skyTop;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.beginPath();
    ctx.arc(bx + 0.10 * u, by + 0.04 * u, 0.026 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  drawWoodcutPoly(
    ctx,
    [
      [cx - 0.19 * u, groundY - 0.76 * u],
      [cx - 0.11 * u, groundY - 0.46 * u],
      [cx - 0.06 * u, groundY - 0.48 * u],
      [cx - 0.13 * u, groundY - 0.77 * u],
    ],
    { fill: c.robeLight, flashing },
  );
  drawWoodcutPoly(
    ctx,
    [
      [cx + 0.19 * u, groundY - 0.76 * u],
      [cx + 0.045 * u, groundY - 0.61 * u],
      [cx + 0.005 * u, groundY - 0.645 * u],
      [cx + 0.145 * u, groundY - 0.785 * u],
    ],
    { fill: c.robeLight, flashing },
  );

  if (vulnerable && !flashing) {
    drawVulnerableCracks(
      ctx,
      cx,
      groundY,
      0.19 * u,
      groundY - 0.78 * u,
      groundY - 0.16 * u,
      u,
    );
  }

  ctx.restore();
  if (!flashing) {
    drawStrikeSlashArc(ctx, cx, groundY, u, art.slashArc);
  }
  ctx.restore();

  return groundY - (1.03 - art.dy) * u;
}

export function drawEnemySilhouette(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemyId: EnemyId | undefined,
  centerX: number,
  flashing: boolean,
  enemy: EnemyState | undefined,
  pulse: BattleVisualPulse,
  pose: EnemyPose = { id: 'idle', progress: 0 },
): number {
  const { W, groundY, Hz, stump } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const vulnerable = enemy?.phase === 'vulnerable';
  const art = resolveEnemyArticulation(pose, enemy?.phase);

  ctx.save();
  ctx.globalAlpha = art.alpha;

  let topY: number;
  if (enemyId === 'penitent') {
    topY = drawPenitentSilhouette(
      ctx,
      centerX,
      groundY,
      u,
      flashing,
      vulnerable,
      art,
    );
  } else if (enemyId === 'shield_knight') {
    topY = drawShieldKnightSilhouette(
      ctx,
      centerX,
      groundY,
      u,
      enemy?.shield ?? 0,
      flashing,
      pulse.shieldGlinting,
      vulnerable,
      art,
    );
  } else if (enemyId === 'executioner') {
    topY = drawExecutionerSilhouette(
      ctx,
      centerX,
      groundY,
      u,
      flashing,
      vulnerable,
      art,
    );
  } else {
    drawWoodcutPoly(
      ctx,
      [
        [centerX - stump.w / 2, groundY - stump.h],
        [centerX + stump.w / 2, groundY - stump.h],
        [centerX + stump.w / 2, groundY],
        [centerX - stump.w / 2, groundY],
      ],
      { fill: PALETTE.enemies.fallback, flashing },
    );
    topY = groundY - stump.h;
  }

  if (enemy?.phase === 'stunned' && pose.id !== 'dead') {
    topY = drawStunnedStarRing(ctx, centerX + art.dx * u, topY, u, enemy.phaseElapsedMs);
  }

  if (pulse.parryRingAlpha > 0) {
    ctx.globalAlpha = pulse.parryRingAlpha * 0.85;
    ctx.strokeStyle = PALETTE.status.parryRing;
    ctx.lineWidth = LINE_WIDTHS.parryRing;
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
    ctx.strokeStyle = PALETTE.status.shatterRing;
    ctx.lineWidth = LINE_WIDTHS.shatterRing;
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

export interface EnemyOverheadLayout {
  nameplate: Rect;
  phaseBadge: Rect;
  hpBar: Rect;
  shieldBar: Rect | null;
  windupBar: Rect | null;
}

export function computeEnemyTopY(
  layout: Layout,
  enemy: Pick<EnemyState, 'id' | 'phase'>,
): number {
  const { W, groundY, Hz } = layout;
  const u = Math.min(Hz, 0.55 * W);
  let baseTopY: number;
  if (enemy.id === 'penitent') {
    baseTopY = groundY - 0.84 * u;
  } else if (enemy.id === 'shield_knight') {
    baseTopY = groundY - 0.90 * u;
  } else {
    baseTopY = groundY - 1.03 * u;
  }
  if (enemy.phase === 'stunned') {
    const starR = Math.max(4.5, MODEL_STYLE.stunStarSizeRatio * u);
    return (
      baseTopY -
      MODEL_STYLE.stunOrbitYOffsetRatio * u -
      MODEL_STYLE.stunOrbitRyRatio * u -
      starR
    );
  }
  return baseTopY;
}

export function computeEnemyOverheadLayout(
  layout: Layout,
  enemy: Pick<EnemyState, 'name' | 'phase' | 'phaseDurationMs' | 'shield' | 'maxShield'>,
  centerX: number,
  topY: number,
): EnemyOverheadLayout {
  const { W, bfH, Hz } = layout;
  const u = Math.min(Hz, 0.55 * W);
  const barW = clamp(Math.round(0.46 * u), 84, 130);
  const barX = clamp(Math.round(centerX - barW / 2), 6, W - barW - 6);

  const nameChars = Array.from(enemy.name).length;
  const nameplateW = Math.min(
    W - 8,
    Math.max(barW, nameChars * MODEL_STYLE.nameplateFontPx + MODEL_STYLE.nameplatePadXPx),
  );
  const nameplateX = clamp(Math.round(centerX - nameplateW / 2), 4, W - nameplateW - 4);
  const phaseW = nameplateW;
  const phaseX = nameplateX;

  const hasWindup =
    (enemy.phase === 'windup_melee' || enemy.phase === 'windup_aoe') &&
    enemy.phaseDurationMs > 0;
  const hasShield = enemy.maxShield > 0 || enemy.shield > 0;

  const windupH = 9;
  const shieldH = 8;
  const hpH = 12;
  const phaseH = MODEL_STYLE.phaseBadgeHeightPx;
  const nameplateH = MODEL_STYLE.nameplateHeightPx;
  const gap = MODEL_STYLE.overheadGapPx;
  const stackGap = MODEL_STYLE.overheadStackGapPx;

  let stackH = nameplateH + stackGap + phaseH + gap + hpH;
  if (hasShield) stackH += shieldH + gap;
  if (hasWindup) stackH += windupH + gap;

  const spliceSafeX = 160;
  const preferredMinTop = nameplateX <= spliceSafeX ? 72 : 52;
  const maxCursorY = Math.max(stackH + 4, bfH - 4);
  const minCursorY = Math.min(maxCursorY, preferredMinTop + stackH);
  let cursorY = clamp(Math.round(topY - 6), minCursorY, maxCursorY);

  let windupBar: Rect | null = null;
  if (hasWindup) {
    const y = cursorY - windupH;
    windupBar = { x: barX, y, w: barW, h: windupH };
    cursorY = y - gap;
  }

  let shieldBar: Rect | null = null;
  if (hasShield) {
    const y = cursorY - shieldH;
    shieldBar = { x: barX, y, w: barW, h: shieldH };
    cursorY = y - gap;
  }

  const hpY = cursorY - hpH;
  const hpBar: Rect = { x: barX, y: hpY, w: barW, h: hpH };
  cursorY = hpY - gap;

  const phaseY = cursorY - phaseH;
  const phaseBadge: Rect = { x: phaseX, y: phaseY, w: phaseW, h: phaseH };
  cursorY = phaseY - stackGap;

  const nameplateY = cursorY - nameplateH;
  const nameplate: Rect = { x: nameplateX, y: nameplateY, w: nameplateW, h: nameplateH };

  return {
    nameplate,
    phaseBadge,
    hpBar,
    shieldBar,
    windupBar,
  };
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

export function drawEnemyOverheadHud(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  enemy: EnemyState,
  centerX: number,
  topY: number,
): void {
  const rects = computeEnemyOverheadLayout(layout, enemy, centerX, topY);
  const { nameplate, phaseBadge, hpBar, shieldBar, windupBar } = rects;

  ctx.save();

  if (windupBar && enemy.phaseDurationMs > 0) {
    const ratio = clamp(enemy.phaseElapsedMs / enemy.phaseDurationMs, 0, 1);
    ctx.fillStyle = PALETTE.hud.barTrack;
    ctx.fillRect(windupBar.x, windupBar.y, windupBar.w, windupBar.h);
    ctx.fillStyle =
      enemy.phase === 'windup_aoe'
        ? PALETTE.hud.windupAoeFill
        : PALETTE.hud.windupMeleeFill;
    ctx.fillRect(windupBar.x, windupBar.y, windupBar.w * ratio, windupBar.h);
    ctx.strokeStyle =
      enemy.phase === 'windup_aoe'
        ? PALETTE.hud.windupAoeBorder
        : PALETTE.hud.windupMeleeBorder;
    ctx.lineWidth = LINE_WIDTHS.barOutline;
    ctx.strokeRect(windupBar.x, windupBar.y, windupBar.w, windupBar.h);
  }

  if (shieldBar) {
    const maxS = Math.max(1, enemy.maxShield);
    const ratio = clamp(enemy.shield / maxS, 0, 1);
    ctx.fillStyle = PALETTE.hud.barTrack;
    ctx.fillRect(shieldBar.x, shieldBar.y, shieldBar.w, shieldBar.h);
    if (ratio > 0) {
      ctx.fillStyle = PALETTE.hud.shieldFill;
      ctx.fillRect(shieldBar.x, shieldBar.y, shieldBar.w * ratio, shieldBar.h);
    }
    ctx.strokeStyle =
      enemy.shield > 0 ? PALETTE.hud.barBorder : PALETTE.hud.shieldBrokenBorder;
    ctx.lineWidth = LINE_WIDTHS.barOutline;
    ctx.strokeRect(shieldBar.x, shieldBar.y, shieldBar.w, shieldBar.h);
  }

  const hpRatio = clamp(enemy.hp / Math.max(1, enemy.maxHp), 0, 1);
  ctx.fillStyle = PALETTE.hud.barTrack;
  ctx.fillRect(hpBar.x, hpBar.y, hpBar.w, hpBar.h);
  if (hpRatio > 0) {
    ctx.fillStyle = PALETTE.hud.enemyHpFill;
    ctx.fillRect(hpBar.x, hpBar.y, hpBar.w * hpRatio, hpBar.h);
  }
  ctx.strokeStyle = PALETTE.hud.barBorder;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(hpBar.x, hpBar.y, hpBar.w, hpBar.h);

  const hpText =
    enemy.shield > 0
      ? `${Math.ceil(enemy.hp)} + 盾${Math.ceil(enemy.shield)}`
      : `${Math.ceil(enemy.hp)}/${enemy.maxHp}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitBattleFont(ctx, hpText, 10, hpBar.w - 4, true);
  ctx.fillStyle = PALETTE.hud.hpText;
  ctx.fillText(hpText, hpBar.x + hpBar.w / 2, hpBar.y + hpBar.h / 2);

  const phaseLabel =
    enemy.phase === 'channel_heal'
      ? `${PHASE_LABEL_CN[enemy.phase]} ${Math.round(enemy.healInterruptAccDmg)}/40`
      : enemy.vulnMult > 1
        ? `${PHASE_LABEL_CN[enemy.phase]} ×${enemy.vulnMult}`
        : PHASE_LABEL_CN[enemy.phase];

  ctx.fillStyle = PALETTE.hud.enemyPillBg;
  ctx.fillRect(phaseBadge.x, phaseBadge.y, phaseBadge.w, phaseBadge.h);
  ctx.strokeStyle = PALETTE.hud.enemyPillBorder;
  ctx.lineWidth = LINE_WIDTHS.thin;
  ctx.strokeRect(phaseBadge.x, phaseBadge.y, phaseBadge.w, phaseBadge.h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitBattleFont(ctx, phaseLabel, MODEL_STYLE.phaseFontPx, phaseBadge.w - 8, true);
  ctx.fillStyle = PALETTE.hud.phaseColors[enemy.phase];
  ctx.fillText(
    phaseLabel,
    phaseBadge.x + phaseBadge.w / 2,
    phaseBadge.y + phaseBadge.h / 2 + 0.5,
  );

  const isBoss = enemy.id === 'executioner';
  ctx.fillStyle = isBoss ? PALETTE.hud.nameplateBossBg : PALETTE.hud.nameplateBg;
  ctx.fillRect(nameplate.x, nameplate.y, nameplate.w, nameplate.h);
  if (isBoss) {
    ctx.fillStyle = PALETTE.hud.nameplateBossAccent;
    ctx.fillRect(nameplate.x, nameplate.y, 4, nameplate.h);
  }
  ctx.strokeStyle = PALETTE.hud.nameplateBorder;
  ctx.lineWidth = LINE_WIDTHS.barOutline;
  ctx.strokeRect(nameplate.x, nameplate.y, nameplate.w, nameplate.h);

  fitBattleFont(
    ctx,
    enemy.name,
    MODEL_STYLE.nameplateFontPx,
    nameplate.w - (isBoss ? 12 : 8),
    true,
  );
  ctx.fillStyle = PALETTE.hud.nameplateText;
  ctx.fillText(
    enemy.name,
    nameplate.x + nameplate.w / 2 + (isBoss ? 1 : 0),
    nameplate.y + nameplate.h / 2 + 0.5,
  );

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
  ctx.fillStyle = PALETTE.hud.panelBg;
  ctx.fillRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);
  ctx.strokeStyle = PALETTE.hud.panelBorder;
  ctx.lineWidth = LINE_WIDTHS.hudBorder;
  ctx.strokeRect(hudWave.x, hudWave.y, hudWave.w, hudWave.h);

  ctx.fillStyle = isBoss ? PALETTE.hud.bossAccent : PALETTE.hud.waveAccent;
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
  ctx.fillStyle = PALETTE.hud.hpTrack;
  ctx.fillRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

  const innerW = Math.max(0, hudHp.w - 6);
  const innerH = Math.max(0, hudHp.h - 6);
  if (ratio > 0) {
    ctx.fillStyle =
      ratio <= 0.25
        ? PALETTE.hud.hpLow
        : ratio <= 0.5
          ? PALETTE.hud.hpMid
          : PALETTE.hud.hpHealthy;
    ctx.fillRect(hudHp.x + 3, hudHp.y + 3, innerW * ratio, innerH);
  }

  ctx.strokeStyle = PALETTE.hud.panelBorder;
  ctx.lineWidth = LINE_WIDTHS.hudBorder;
  ctx.strokeRect(hudHp.x, hudHp.y, hudHp.w, hudHp.h);

  const hpText = `HP ${Math.ceil(battle.zombieHp)}/${battle.zombieMaxHp}`;
  fitBattleFont(ctx, hpText, 12, hudHp.w - 10, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.hud.hpTextShadow;
  ctx.fillText(hpText, hudHp.x + hudHp.w / 2 + 1, hudHp.y + hudHp.h / 2 + 1);
  ctx.fillStyle = PALETTE.hud.hpText;
  ctx.fillText(hpText, hudHp.x + hudHp.w / 2, hudHp.y + hudHp.h / 2);

  ctx.restore();
}
