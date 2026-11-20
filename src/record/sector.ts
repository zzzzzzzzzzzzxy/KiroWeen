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

export type SectorId = 'move' | 'parry' | 'attack' | 'discharge';

export interface DiscSectorSpec {
  id: SectorId;
  name: string;
  frameStart: number; // inclusive in [0, 12)
  frameEnd: number;   // exclusive in (0, 12]
  color: string;
  /** Counter-clockwise degrees from 12 o'clock at theta=0 (matches turntable-view.ts) */
  degStart: number;
  degEnd: number;
}

export const DEMO_SECTORS: readonly DiscSectorSpec[] = [
  {
    id: 'move',
    name: '铁靴行进轨',
    frameStart: 0,
    frameEnd: 5,
    color: '#2ea043',
    degStart: 0,
    degEnd: 150,
  },
  {
    id: 'parry',
    name: '骨锯架盾轨',
    frameStart: 5,
    frameEnd: 7,
    color: '#388bfd',
    degStart: 150,
    degEnd: 210,
  },
  {
    id: 'attack',
    name: '链锯处刑轨',
    frameStart: 7,
    frameEnd: 9,
    color: '#da3633',
    degStart: 210,
    degEnd: 270,
  },
  {
    id: 'discharge',
    name: '伽伐尼散热轨',
    frameStart: 9,
    frameEnd: 12,
    color: '#8957e5',
    degStart: 270,
    degEnd: 360,
  },
];

export function sectorIdOfFrame(frameIndex: number): SectorId {
  if (frameIndex < 5) return 'move';
  if (frameIndex < 7) return 'parry';
  if (frameIndex < 9) return 'attack';
  return 'discharge';
}

export function getSectorSpec(id: SectorId): DiscSectorSpec {
  const found = DEMO_SECTORS.find((s) => s.id === id);
  if (!found) throw new Error(`Unknown sector: ${id}`);
  return found;
}
