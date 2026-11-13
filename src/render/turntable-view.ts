import { FRAMES_PER_REV, HIT_BOUNDARY } from '../config';
import type { Layout } from './layout';

const STEP_RAD = (Math.PI * 2) / FRAMES_PER_REV;

export function drawTurntable(
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  theta: number,
): void {
  const { W, bfH, ttH, disc } = layout;
  const { cx, cy, R } = disc;

  // 5. 转盘区背景
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(0, bfH, W, ttH);

  // 6. 唱片（随 θ 旋转）
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(theta);

  // 底盘圆 #111
  ctx.fillStyle = '#111';
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fill();

  // 外圈环 [0.80R, 1.00R] #333
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 0.20 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.90 * R, 0, Math.PI * 2);
  ctx.stroke();

  // 中圈环 [0.50R, 0.78R] #444
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 0.28 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.64 * R, 0, Math.PI * 2);
  ctx.stroke();

  // 内圈环 [0.28R, 0.48R] #333
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 0.20 * R;
  ctx.beginPath();
  ctx.arc(0, 0, 0.38 * R, 0, Math.PI * 2);
  ctx.stroke();

  // 中心标签圆 0.25R #555 + 白色径向线
  ctx.fillStyle = '#555';
  ctx.beginPath();
  ctx.arc(0, 0, 0.25 * R, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -0.25 * R);
  ctx.stroke();

  // 7. 中圈刻度：先画第 7 格红色填充，再画刻度和帧号，最后画第 7 格起始边（判定线）
  const hitStart = -Math.PI / 2 - HIT_BOUNDARY * STEP_RAD;
  const hitEnd = -Math.PI / 2 - (HIT_BOUNDARY + 1) * STEP_RAD;
  ctx.fillStyle = '#7a2020';
  ctx.beginPath();
  ctx.arc(0, 0, 0.78 * R, hitEnd, hitStart, false);
  ctx.arc(0, 0, 0.50 * R, hitStart, hitEnd, true);
  ctx.closePath();
  ctx.fill();

  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let k = 0; k < FRAMES_PER_REV; k++) {
    const startAngle = -Math.PI / 2 - k * STEP_RAD;
    const midAngle = -Math.PI / 2 - (k + 0.5) * STEP_RAD;

    if (k !== HIT_BOUNDARY) {
      ctx.strokeStyle = '#888';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.cos(startAngle) * 0.50 * R, Math.sin(startAngle) * 0.50 * R);
      ctx.lineTo(Math.cos(startAngle) * 0.78 * R, Math.sin(startAngle) * 0.78 * R);
      ctx.stroke();
    }

    ctx.fillStyle = '#bbb';
    ctx.fillText(
      String(k),
      Math.cos(midAngle) * 0.64 * R,
      Math.sin(midAngle) * 0.64 * R,
    );
  }

  // 第 7 格起始边（判定线）3px #ff4040
  ctx.strokeStyle = '#ff4040';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(Math.cos(hitStart) * 0.50 * R, Math.sin(hitStart) * 0.50 * R);
  ctx.lineTo(Math.cos(hitStart) * 0.78 * R, Math.sin(hitStart) * 0.78 * R);
  ctx.stroke();

  ctx.restore();

  // 8. 判定指针：固定在唱片正上方（屏幕角度 -90°），0.46R 到 0.84R 的 4px 白线
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 0.46 * R);
  ctx.lineTo(cx, cy - 0.84 * R);
  ctx.stroke();
}
