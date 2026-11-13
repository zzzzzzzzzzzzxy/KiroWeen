export interface KeyframeHitbox {
  /** 判定帧：命中时僵尸处于该帧（第 7 帧 = 劈中） */
  frame: number;
  /** 判定线在时间线上的位置（单位：帧）。T 越过 boundary + 12k 即为越线 */
  boundary: number;
  /** 判定帧扇区的唱片本地角度区间（度，从判定指针方向起逆时针量，θ=0 时），仅用于绘制红色楔形 */
  wedgeDeg: { start: number; end: number };
  /** 锁帧期：两次命中的最小间隔（毫秒） */
  lockMs: number;
}

export interface RecordSector {
  id: string;
  name: string;
  /** 所在圆环，取值为唱片半径 R 的比例 */
  ring: { innerR: number; outerR: number };
  /** 扇区覆盖的唱片本地角度区间（度，从判定指针方向起逆时针量，θ=0 时；与 §8.2 格子方向一致） */
  angleRange: { startDeg: number; endDeg: number };
  /** 每圈对应的动画帧数 */
  framesPerRevolution: number;
  keyframeHitboxes: KeyframeHitbox[];
  /** 正逆向伤害乘区 */
  damage: { base: number; forwardMult: number; reverseMult: number };
  /** 摩擦发热系数。Day 1 只定义数据，任何代码都不得读取或实现发热玩法 */
  frictionHeat: { perRadian: number; decayPerSec: number; max: number };
}

export const BONE_SAW_SECTOR: RecordSector = {
  id: 'bone-saw-heavy',
  name: '骨锯重劈轨',
  ring: { innerR: 0.50, outerR: 0.78 },
  angleRange: { startDeg: 0, endDeg: 360 },   // Day 1：中圈整圈就是这一个扇区
  framesPerRevolution: 12,
  keyframeHitboxes: [
    { frame: 7, boundary: 7, wedgeDeg: { start: 210, end: 240 }, lockMs: 50 },
  ],
  damage: { base: 10, forwardMult: 1, reverseMult: 2 },
  frictionHeat: { perRadian: 0.08, decayPerSec: 0.5, max: 1 },
};
