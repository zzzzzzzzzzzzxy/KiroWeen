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

export function zombieArmPoints(
  frameIndex: number,
  x: number,
  groundY: number,
  Hz: number,
): ZombieArmPoints {
  const idx = ((Math.floor(frameIndex) % 12) + 12) % 12;
  const pose = ZOMBIE_POSES[idx];
  const hipY = groundY - 0.42 * Hz;
  const leanRad = pose.lean * DEG_TO_RAD;
  const armRad = pose.arm * DEG_TO_RAD;
  const shoulderX = x + Math.sin(leanRad) * 0.33 * Hz;
  const shoulderY = hipY - Math.cos(leanRad) * 0.33 * Hz;
  const armLen = 0.24 * Hz;
  return {
    shoulderX,
    shoulderY,
    handX: shoulderX + Math.sin(armRad) * armLen,
    handY: shoulderY + Math.cos(armRad) * armLen,
  };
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
  const pose = ZOMBIE_POSES[idx];

  const hipX = x;
  const hipY = groundY - 0.42 * Hz;
  const legLen = 0.42 * Hz;

  const leanRad = pose.lean * DEG_TO_RAD;
  const legFRad = pose.legF * DEG_TO_RAD;
  const legBRad = pose.legB * DEG_TO_RAD;
  const armRad = pose.arm * DEG_TO_RAD;

  const flashing = Boolean(flags?.zombieFlashing);

  if (flashing) {
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(hipX, hipY - 0.24 * Hz, 0.28 * Hz, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.strokeStyle = flashing ? '#ffffff' : '#6f7d63';
  ctx.lineWidth = 0.07 * Hz;
  ctx.lineCap = 'round';

  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(
    hipX + Math.sin(legBRad) * legLen,
    hipY + Math.cos(legBRad) * legLen,
  );
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(
    hipX + Math.sin(legFRad) * legLen,
    hipY + Math.cos(legFRad) * legLen,
  );
  ctx.stroke();

  ctx.save();
  ctx.translate(hipX, hipY);
  ctx.rotate(leanRad);
  ctx.fillStyle = flashing ? '#ffffff' : '#8a9a7a';
  ctx.fillRect(-0.11 * Hz, -0.38 * Hz, 0.22 * Hz, 0.38 * Hz);
  ctx.restore();

  const headX = hipX + Math.sin(leanRad) * 0.48 * Hz;
  const headY = hipY - Math.cos(leanRad) * 0.48 * Hz;
  ctx.fillStyle = flashing ? '#ffffff' : '#9fb08c';
  ctx.beginPath();
  ctx.arc(headX, headY, 0.1 * Hz, 0, Math.PI * 2);
  ctx.fill();

  const { shoulderX, shoulderY, handX, handY } = zombieArmPoints(
    frameIndex,
    x,
    groundY,
    Hz,
  );

  ctx.strokeStyle = flashing
    ? '#ffffff'
    : flags?.burnoutActive
      ? '#5a4a4a'
      : '#6f7d63';
  ctx.lineWidth = 0.06 * Hz;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(handX, handY);
  ctx.stroke();

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(Math.PI / 2 - armRad);
  ctx.fillStyle = flashing
    ? '#fecaca'
    : flags?.burnoutActive
      ? '#555555'
      : idx === 7 || idx === 8
        ? '#e04848'
        : '#c8c8c8';
  ctx.fillRect(0, -0.035 * Hz, 0.32 * Hz, 0.07 * Hz);
  ctx.restore();

  if (flags?.isParrying) {
    ctx.save();
    ctx.strokeStyle = '#79c0ff';
    ctx.lineWidth = Math.max(3, 0.035 * Hz);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      hipX + 0.1 * Hz,
      hipY - 0.22 * Hz,
      0.34 * Hz,
      -0.42 * Math.PI,
      0.36 * Math.PI,
    );
    ctx.stroke();

    ctx.globalAlpha = 0.24;
    ctx.strokeStyle = '#388bfd';
    ctx.lineWidth = Math.max(7, 0.07 * Hz);
    ctx.beginPath();
    ctx.arc(
      hipX + 0.1 * Hz,
      hipY - 0.22 * Hz,
      0.34 * Hz,
      -0.42 * Math.PI,
      0.36 * Math.PI,
    );
    ctx.stroke();
    ctx.restore();
  }
}
