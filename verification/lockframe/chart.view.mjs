const LOCK_MS = 2;
const SEAM_ARC_MS = 2;
const NEG = -1000000;

export const title = 'Necro-Jockey 锁帧与判定状态图（applyDemoRotation / stepDemoRotation）';

const isCooling7 = (v) =>
  v.lastDemoSampleTime > NEG &&
  v.lastBoundary7LockMs > NEG &&
  v.lastDemoSampleTime - v.lastBoundary7LockMs < LOCK_MS;

const isCooling75 = (v) =>
  v.lastDemoSampleTime > NEG &&
  v.lastBoundary75LockMs > NEG &&
  v.lastDemoSampleTime - v.lastBoundary75LockMs < LOCK_MS;

const isCoolingArc = (v) =>
  v.lastDemoSampleTime > NEG &&
  v.lastSeamArcMs > NEG &&
  v.lastDemoSampleTime - v.lastSeamArcMs < SEAM_ARC_MS;

export function stateGroup(v) {
  if (v.burnoutActive) {
    return {
      id: 'burnout',
      label: '过热烧毁锁定（阻塞 7.0/7.5 与 Rip，保留 9.0 电弧）',
      order: 6,
    };
  }

  if (v.frameIndex <= 4) {
    return { id: 'walk', label: '绿区行走段（0–4 帧）', order: 0 };
  }
  if (v.frameIndex <= 6) {
    return { id: 'parry', label: '蓝区弹反姿态（5–6 帧）', order: 1 };
  }
  if (v.frameIndex <= 8) {
    if (isCooling7(v) || isCooling75(v)) {
      return { id: 'red_cool', label: '红区（7.0 / 7.5 50ms 锁帧冷却中）', order: 3 };
    }
    return { id: 'red_ready', label: '红区（7.0 / 7.5 判定就绪，>=7.8 嵌锯）', order: 2 };
  }

  return isCoolingArc(v)
    ? { id: 'disch_cool', label: '紫区卸力段（9–11 帧，120ms 电弧冷却中）', order: 5 }
    : { id: 'disch_ready', label: '紫区卸力段（9–11 帧，9.0 过载/电弧就绪）', order: 4 };
}

export function edgeText(fromId, toId) {
  if (toId === 'burnout') return '红区积热满槽 -> Burnout';
  if (fromId === 'burnout') return '烧毁期满恢复';
  if (toId === 'red_cool') return '越过 7.0/7.5 进入 50ms 锁帧';
  if (fromId === 'red_cool' && toId === 'red_ready') return '50ms 锁帧期满';
  if (fromId === 'red_cool' && toId === 'parry') return '回转入蓝区（可触发 Rip）';
  if (toId === 'disch_cool') return '越过 9.0 触发交界电弧';
  if (fromId === 'disch_ready' && toId === 'parry') return '回转穿越红区（未冷却/反拉）';
  return '搓盘旋转';
}
