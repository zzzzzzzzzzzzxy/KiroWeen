const TWO_PI = 2 * Math.PI;

export function normalizeDelta(d: number): number {
  let r = ((d % TWO_PI) + TWO_PI) % TWO_PI;
  if (r > Math.PI) r -= TWO_PI;
  return r;
}

export function thetaToT(theta: number, fpr: number): number {
  return (theta / TWO_PI) * fpr;
}

export function frameIndexOf(T: number, fpr: number): number {
  return ((Math.floor(T) % fpr) + fpr) % fpr;
}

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

export function walkOverlap(
  a: number,
  b: number,
  walkFrames: number,
  fpr: number,
): number {
  return walkPrefix(b, walkFrames, fpr) - walkPrefix(a, walkFrames, fpr);
}
