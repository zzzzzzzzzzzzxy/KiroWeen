const TWO_PI = 2 * Math.PI;

/** 把两个 atan2 角度之差归一到 (-π, π] */
export function normalizeDelta(d: number): number {
  let r = ((d % TWO_PI) + TWO_PI) % TWO_PI;
  if (r > Math.PI) r -= TWO_PI;
  return r;
}

/** θ（弧度，累计）→ T（帧，连续值）：T = θ / (2π) × framesPerRevolution */
export function thetaToT(theta: number, fpr: number): number {
  return (theta / TWO_PI) * fpr;
}

/** FrameIndex = floor(T) 的正模：((floor(T) % fpr) + fpr) % fpr */
export function frameIndexOf(T: number, fpr: number): number {
  return ((Math.floor(T) % fpr) + fpr) % fpr;
}

/** 区间 (a, b] 或 [b, a) 内 boundary + fpr·k 的越线记录，按时间顺序。
 *  恰好落在线上：a < line ≤ b 计 +1；b < line ≤ a 计 -1。 */
export function crossingLines(
  a: number,
  b: number,
  boundary: number,
  fpr: number,
): Array<{ dir: 1 | -1; line: number }> {
  if (a === b) return [];
  const result: Array<{ dir: 1 | -1; line: number }> = [];
  if (b > a) {
    const kStart = Math.floor((a - boundary) / fpr) + 1;
    const kEnd = Math.floor((b - boundary) / fpr);
    for (let k = kStart; k <= kEnd; k++) {
      result.push({ dir: 1, line: boundary + fpr * k });
    }
  } else {
    const kStart = Math.floor((b - boundary) / fpr) + 1;
    const kEnd = Math.floor((a - boundary) / fpr);
    for (let k = kEnd; k >= kStart; k--) {
      result.push({ dir: -1, line: boundary + fpr * k });
    }
  }
  return result;
}

/** 区间 (a, b] 或 [b, a) 内 boundary + fpr·k 的越线次数及方向。
 *  返回数组，每个元素 +1（顺时针越线）或 -1（逆时针越线），按时间顺序。
 *  恰好落在线上：a < line ≤ b 计 +1；b < line ≤ a 计 -1。 */
export function crossings(
  a: number,
  b: number,
  boundary: number,
  fpr: number,
): Array<1 | -1> {
  return crossingLines(a, b, boundary, fpr).map((c) => c.dir);
}

function walkPrefix(x: number, walkFrames: number, fpr: number): number {
  const k = Math.floor(x / fpr);
  const rem = x - k * fpr;
  return k * walkFrames + Math.min(rem, walkFrames);
}

/** 区间 [a, b] 与行走段 ∪[fpr·k, fpr·k + walkFrames) 的有向重叠长度（b<a 时为负） */
export function walkOverlap(
  a: number,
  b: number,
  walkFrames: number,
  fpr: number,
): number {
  return walkPrefix(b, walkFrames, fpr) - walkPrefix(a, walkFrames, fpr);
}
