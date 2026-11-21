export interface KeyframeHitbox {
  frame: number;
  boundary: number;
  wedgeDeg: { start: number; end: number };
  lockMs: number;
}

export interface RecordSector {
  id: string;
  name: string;
  ring: { innerR: number; outerR: number };
  angleRange: { startDeg: number; endDeg: number };
  framesPerRevolution: number;
  keyframeHitboxes: KeyframeHitbox[];
  damage: { base: number; forwardMult: number; reverseMult: number };
  frictionHeat: { perRadian: number; decayPerSec: number; max: number };
}

export const BONE_SAW_SECTOR: RecordSector = {
  id: 'bone-saw-heavy',
  name: '骨锯重劈轨',
  ring: { innerR: 0.50, outerR: 0.78 },
  angleRange: { startDeg: 0, endDeg: 360 },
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
  frameStart: number;
  frameEnd: number;
  color: string;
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
