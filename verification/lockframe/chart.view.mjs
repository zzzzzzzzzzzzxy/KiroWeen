// View for the statechart of LockFrame.tla with chart.cfg: the reader's words.
const LOCK_MS = 2; // chart.cfg lockMs
const NEG = -1000000; // LockFrame.tla NegInf / NaN sentinels are below this

export const title = "Necro-Jockey 锁帧规则 搓盘 越线 命中";

const zombie = (v) =>
  v.frameIndex <= 5 ? "行走段（第 0–5 帧）" : v.frameIndex === 6 ? "举锯，判定线前（第 6 帧）" : "劈下，判定线后（第 7–11 帧）";
const cooling = (v) =>
  v.lastSampleTime > NEG && v.lastHitTime > NEG && v.lastSampleTime - v.lastHitTime < LOCK_MS;

// Parent states: hand on the record > zombie frame segment > lock state.
// With the hand off the record nothing can happen, so it is one state.
export const state = (v) =>
  v.grabbing
    ? ["手按在唱片上", zombie(v), cooling(v) ? "刚出刀，冷却中（< 50ms）" : "可以出刀"]
    : ["手没碰唱片"];

const len = (seq) => Object.keys(seq ?? {}).length;
const crossed = (from, to) =>
  Object.keys(to.net ?? {}).some((k) => to.net[k] !== from.net[k]);

export const step = (action, from, to) => {
  if (action === "BeginGrab") return "你按住唱片";
  if (action === "Release") return "你松手";
  if (action === "SetBounds") return null; // resize moves nothing the chart shows
  const hit = to.lastHitTc !== from.lastHitTc;
  const pause = to.lastSampleTime - from.lastSampleTime > 3; // > INTERP_MAX_GAP_MS
  const reverse = to.theta < from.theta;
  const when = pause ? " [停顿超过 100ms 后]" : "";
  if (hit) return (reverse ? "你反搓越过判定线 → 暴击" : "你正搓越过判定线 → 普通命中") + when;
  if (crossed(from, to)) return "你越过判定线，但还在冷却 → 不算" + when;
  return reverse ? "你往回搓" : "你往前搓";
};
