import { MODEL_STYLE } from '../tuning';
import {
  applyWoodcutPath,
  drawGroundShadow,
  drawWoodcutPoly,
} from './battle-view';
import { LINE_WIDTHS, PALETTE } from './palette';
import type { ZombiePose as ZombieActionPose } from './poses';

export interface ZombiePose {
  lean: number;
  legF: number;
  legB: number;
  arm: number;
}

export interface ZombieVisualFlags {
  isParrying?: boolean;
  burnoutActive?: boolean;
  nowMs?: number;
  zombieFlashing?: boolean;
  zombiePose?: ZombieActionPose;
}

interface ResolvedZombiePose extends ZombiePose {
  hipDx: number;
  hipDy: number;
  celebrate: boolean;
  defeatEye: boolean;
  hitTint: boolean;
}

export const ZOMBIE_POSES: readonly ZombiePose[] = [
  { lean: 5, legF: 20, legB: -20, arm: -30 },
  { lean: 5, legF: 10, legB: -10, arm: -25 },
  { lean: 5, legF: 0, legB: 0, arm: -20 },
  { lean: 5, legF: -20, legB: 20, arm: -30 },
  { lean: 5, legF: -10, legB: 10, arm: -25 },
  { lean: 5, legF: 0, legB: 0, arm: -20 },
  { lean: -5, legF: 15, legB: -15, arm: 200 },
  { lean: 20, legF: 25, legB: -10, arm: 70 },
  { lean: 22, legF: 25, legB: -10, arm: 65 },
  { lean: 12, legF: 15, legB: -10, arm: 30 },
  { lean: 8, legF: 5, legB: -5, arm: 0 },
  { lean: 5, legF: 0, legB: 0, arm: -15 },
];

const DEG_TO_RAD = Math.PI / 180;

export interface ZombieArmPoints {
  shoulderX: number;
  shoulderY: number;
  handX: number;
  handY: number;
}

function zombieScale(Hz: number): number {
  return Hz * MODEL_STYLE.zombieScaleRatio;
}

function resolveZombiePoseGeometry(
  frameIndex: number,
  zombiePose?: ZombieActionPose,
): ResolvedZombiePose {
  const idx = ((Math.floor(frameIndex) % 12) + 12) % 12;
  const base = ZOMBIE_POSES[idx];
  if (!zombiePose || zombiePose.id === 'walk') {
    return {
      ...base,
      hipDx: 0,
      hipDy: 0,
      celebrate: false,
      defeatEye: false,
      hitTint: false,
    };
  }
  const p = Math.max(0, Math.min(1, zombiePose.progress));
  switch (zombiePose.id) {
    case 'hit':
      return {
        lean: -22 * (1 - 0.35 * p),
        legF: 26,
        legB: -12,
        arm: -68,
        hipDx: -0.04 * (1 - p),
        hipDy: 0.025,
        celebrate: false,
        defeatEye: false,
        hitTint: true,
      };
    case 'burnout':
      return {
        lean: 24,
        legF: 12,
        legB: -14,
        arm: 14 + Math.sin(p * Math.PI * 6) * 7,
        hipDx: 0,
        hipDy: 0.032,
        celebrate: false,
        defeatEye: false,
        hitTint: false,
      };
    case 'victory':
      return {
        lean: -9,
        legF: 24,
        legB: -22,
        arm: 162 - Math.sin(p * Math.PI * 2) * 14,
        hipDx: 0,
        hipDy: -0.03 * Math.abs(Math.sin(p * Math.PI * 2)),
        celebrate: true,
        defeatEye: false,
        hitTint: false,
      };
    case 'defeat': {
      const ease = 1 - (1 - p) * (1 - p);
      return {
        lean: 66 * ease,
        legF: 60 * ease,
        legB: -48 * ease,
        arm: 24,
        hipDx: -0.05 * ease,
        hipDy: 0.22 * ease,
        celebrate: false,
        defeatEye: true,
        hitTint: false,
      };
    }
  }
}

export function zombieArmPoints(
  frameIndex: number,
  x: number,
  groundY: number,
  Hz: number,
  zombiePose?: ZombieActionPose,
): ZombieArmPoints {
  const pose = resolveZombiePoseGeometry(frameIndex, zombiePose);
  const s = zombieScale(Hz);
  const hipX = x + pose.hipDx * s;
  const hipY = groundY - (0.42 - pose.hipDy) * s;
  const leanRad = pose.lean * DEG_TO_RAD;
  const armRad = pose.arm * DEG_TO_RAD;
  const shoulderX = hipX + Math.sin(leanRad) * 0.34 * s;
  const shoulderY = hipY - Math.cos(leanRad) * 0.34 * s;
  const armLen = 0.28 * s;
  return {
    shoulderX,
    shoulderY,
    handX: shoulderX + Math.sin(armRad) * armLen,
    handY: shoulderY + Math.cos(armRad) * armLen,
  };
}

function drawLeg(
  ctx: CanvasRenderingContext2D,
  hipX: number,
  hipY: number,
  angleRad: number,
  legLen: number,
  s: number,
  fill: string,
  flashing: boolean,
  hatchSide: 'left' | 'right' | 'full',
): void {
  const footX = hipX + Math.sin(angleRad) * legLen;
  const footY = hipY + Math.cos(angleRad) * legLen;
  const kneeX = hipX + Math.sin(angleRad) * (legLen * 0.52) + 0.025 * s;
  const kneeY = hipY + Math.cos(angleRad) * (legLen * 0.52);
  const nx = Math.cos(angleRad) * 0.042 * s;
  const ny = -Math.sin(angleRad) * 0.042 * s;
  const bx0 = Math.min(hipX, footX, kneeX) - 0.06 * s;
  const bx1 = Math.max(hipX, footX, kneeX) + 0.06 * s;
  drawWoodcutPoly(
    ctx,
    [
      [hipX - nx, hipY - ny],
      [hipX + nx, hipY + ny],
      [kneeX + nx * 0.85, kneeY + ny * 0.85],
      [footX + nx * 0.72, footY],
      [footX - nx * 0.72, footY],
      [kneeX - nx * 0.85, kneeY - ny * 0.85],
    ],
    {
      fill,
      flashing,
      hatchBox: [bx0, hipY, bx1, footY],
      hatchSide,
      hatchLit: 0.45,
    },
  );
  drawWoodcutPoly(
    ctx,
    [
      [footX - 0.045 * s, footY - 0.045 * s],
      [footX + 0.065 * s, footY - 0.025 * s],
      [footX + 0.075 * s, footY],
      [footX - 0.045 * s, footY],
    ],
    { fill: PALETTE.zombie.boot, flashing },
  );
}

export function drawZombie(
  ctx: CanvasRenderingContext2D,
  frameIndex: number,
  x: number,
  groundY: number,
  Hz: number,
  flags?: ZombieVisualFlags,
): void {
  const idx = ((Math.floor(frameIndex) % 12) + 12) % 12;
  const pose = resolveZombiePoseGeometry(frameIndex, flags?.zombiePose);
  const s = zombieScale(Hz);
  const hipX = x + pose.hipDx * s;
  const hipY = groundY - (0.42 - pose.hipDy) * s;
  const legLen = Math.max(0.18 * s, groundY - hipY);
  const leanRad = pose.lean * DEG_TO_RAD;
  const legFRad = pose.legF * DEG_TO_RAD;
  const legBRad = pose.legB * DEG_TO_RAD;
  const armRad = pose.arm * DEG_TO_RAD;
  const flashing = Boolean(flags?.zombieFlashing);
  const burnout = Boolean(flags?.burnoutActive) || flags?.zombiePose?.id === 'burnout';

  drawGroundShadow(ctx, hipX, groundY, 0.24 * s, s);

  if (flashing || pose.hitTint) {
    ctx.save();
    ctx.fillStyle = PALETTE.zombie.flashAura;
    ctx.beginPath();
    ctx.arc(hipX, hipY - 0.24 * s, 0.34 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawLeg(
    ctx,
    hipX - 0.03 * s,
    hipY,
    legBRad,
    legLen,
    s,
    PALETTE.zombie.fleshShadow,
    flashing,
    'full',
  );
  drawLeg(
    ctx,
    hipX + 0.03 * s,
    hipY,
    legFRad,
    legLen,
    s,
    PALETTE.zombie.trousers,
    flashing,
    'left',
  );

  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(leanRad);
  drawWoodcutPoly(
    ctx,
    [
      [-0.145 * s, 0.03 * s],
      [-0.115 * s, -0.37 * s],
      [0.125 * s, -0.40 * s],
      [0.145 * s, 0.01 * s],
      [0.06 * s, 0.03 * s],
      [0.01 * s, -0.02 * s],
      [-0.05 * s, 0.04 * s],
    ],
    {
      fill: PALETTE.zombie.coat,
      flashing,
      hatchBox: [-0.145 * s, -0.40 * s, 0.145 * s, 0.04 * s],
      hatchSide: 'left',
      hatchLit: 0.45,
    },
  );
  if (!flashing) {
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const sy = (-0.28 + k * 0.068) * s;
      ctx.moveTo(-0.02 * s, sy);
      ctx.lineTo(0.055 * s, sy - 0.022 * s);
    }
    ctx.stroke();
  }
  ctx.restore();

  const headX = hipX + Math.sin(leanRad) * 0.50 * s + 0.04 * s;
  const headY = hipY - Math.cos(leanRad) * 0.50 * s;
  const headR = 0.125 * s;

  applyWoodcutPath(
    ctx,
    () => {
      ctx.beginPath();
      ctx.moveTo(headX - headR * 0.95, headY + headR * 0.72);
      ctx.quadraticCurveTo(
        headX - headR * 1.1,
        headY - headR * 1.05,
        headX + headR * 0.15,
        headY - headR,
      );
      ctx.quadraticCurveTo(
        headX + headR * 1.25,
        headY - headR * 0.85,
        headX + headR * 1.05,
        headY + headR * 0.35,
      );
      ctx.lineTo(headX + headR * 0.78, headY + headR * 1.02);
      ctx.lineTo(headX - headR * 0.3, headY + headR * 0.95);
      ctx.closePath();
    },
    {
      fill: PALETTE.zombie.flesh,
      flashing,
      hatchBox: [
        headX - headR * 1.1,
        headY - headR,
        headX + headR * 1.25,
        headY + headR,
      ],
      hatchSide: 'left',
      hatchLit: 0.48,
    },
  );

  if (!flashing) {
    ctx.save();
    if (pose.defeatEye) {
      const ex = headX + 0.45 * headR;
      const ey = headY - 0.14 * headR;
      const er = 0.22 * headR;
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = LINE_WIDTHS.detail;
      ctx.beginPath();
      ctx.moveTo(ex - er, ey - er);
      ctx.lineTo(ex + er, ey + er);
      ctx.moveTo(ex + er, ey - er);
      ctx.lineTo(ex - er, ey + er);
      ctx.stroke();
    } else {
      ctx.fillStyle = PALETTE.zombie.eye;
      ctx.beginPath();
      ctx.arc(headX + 0.45 * headR, headY - 0.14 * headR, 0.23 * headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = LINE_WIDTHS.thin;
      ctx.stroke();
    }

    ctx.strokeStyle = PALETTE.zombie.headphone;
    ctx.lineWidth = LINE_WIDTHS.outline + 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(headX - 0.04 * headR, headY - 0.08 * headR, headR * 1.18, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    ctx.fillStyle = PALETTE.zombie.headphoneCup;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.beginPath();
    ctx.ellipse(headX - 0.85 * headR, headY + 0.08 * headR, 0.34 * headR, 0.52 * headR, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = PALETTE.zombie.headphoneRim;
    ctx.lineWidth = LINE_WIDTHS.thin;
    ctx.beginPath();
    ctx.ellipse(headX - 0.85 * headR, headY + 0.08 * headR, 0.19 * headR, 0.34 * headR, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const { shoulderX, shoulderY, handX, handY } = zombieArmPoints(
    frameIndex,
    x,
    groundY,
    Hz,
    flags?.zombiePose,
  );
  const dx = handX - shoulderX;
  const dy = handY - shoulderY;
  const armLen = Math.max(1, Math.hypot(dx, dy));
  const anx = (-dy / armLen) * 0.036 * s;
  const any = (dx / armLen) * 0.036 * s;

  drawWoodcutPoly(
    ctx,
    [
      [shoulderX - anx, shoulderY - any],
      [shoulderX + anx, shoulderY + any],
      [handX + anx * 0.8, handY + any * 0.8],
      [handX - anx * 0.8, handY - any * 0.8],
    ],
    {
      fill: burnout ? PALETTE.zombie.burnoutArm : PALETTE.zombie.flesh,
      flashing,
      hatchBox: [
        Math.min(shoulderX, handX) - 0.04 * s,
        Math.min(shoulderY, handY) - 0.04 * s,
        Math.max(shoulderX, handX) + 0.04 * s,
        Math.max(shoulderY, handY) + 0.04 * s,
      ],
      hatchSide: 'left',
      hatchLit: 0.45,
    },
  );

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(Math.PI / 2 - armRad);
  const bladeLen = 0.34 * s;
  const bladeHalf = 0.042 * s;
  const bladeColor = burnout
    ? PALETTE.zombie.burnoutBlade
    : pose.celebrate || idx === 7 || idx === 8
      ? PALETTE.zombie.sawBladeActive
      : PALETTE.zombie.sawBlade;

  drawWoodcutPoly(
    ctx,
    [
      [-0.03 * s, -0.032 * s],
      [0.06 * s, -0.032 * s],
      [0.06 * s, 0.032 * s],
      [-0.03 * s, 0.032 * s],
    ],
    { fill: PALETTE.zombie.sawHandle, flashing, strokeWidth: LINE_WIDTHS.detail },
  );

  drawWoodcutPoly(
    ctx,
    [
      [0.055 * s, -bladeHalf],
      [bladeLen, -bladeHalf * 0.72],
      [bladeLen + 0.035 * s, 0],
      [bladeLen, bladeHalf * 0.85],
      [bladeLen * 0.78, bladeHalf * 0.45],
      [bladeLen * 0.62, bladeHalf * 0.92],
      [bladeLen * 0.44, bladeHalf * 0.45],
      [bladeLen * 0.28, bladeHalf * 0.92],
      [0.055 * s, bladeHalf * 0.65],
    ],
    {
      fill: bladeColor,
      flashing,
      hatchBox: [0.055 * s, -bladeHalf, bladeLen + 0.035 * s, bladeHalf],
      hatchSide: 'right',
      hatchLit: 0.45,
    },
  );

  if (!flashing && !burnout) {
    ctx.strokeStyle = PALETTE.zombie.sawEdge;
    ctx.lineWidth = LINE_WIDTHS.bladeHighlight;
    ctx.beginPath();
    ctx.moveTo(0.065 * s, -bladeHalf + 1);
    ctx.lineTo(bladeLen, -bladeHalf * 0.72 + 1);
    ctx.stroke();
  }
  ctx.restore();

  if (flags?.isParrying) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = Math.max(5, MODEL_STYLE.parryArcOuterRatio * Hz);
    ctx.beginPath();
    ctx.arc(
      hipX + 0.1 * Hz,
      hipY - 0.22 * s,
      0.32 * Hz,
      -0.42 * Math.PI,
      0.36 * Math.PI,
    );
    ctx.stroke();

    ctx.strokeStyle = PALETTE.zombie.parryArc;
    ctx.lineWidth = Math.max(3, MODEL_STYLE.parryArcWidthRatio * Hz);
    ctx.stroke();

    ctx.strokeStyle = PALETTE.zombie.parryHighlight;
    ctx.lineWidth = LINE_WIDTHS.detail;
    ctx.stroke();
    ctx.restore();
  }
}
