import { BAR_MS, BEAT_MS } from './slice-config';

const q = BEAT_MS / 1000;
const b = BAR_MS / 1000;
const L = 43;

export function roundGoodT(u: number): number {
  if (u < 0) return 0;
  if (u <= 2 * q) return (7 * u) / (2 * q);

  const e1 = 2 * q + 3 * b + 0.5;
  const top = 7 + (12 * (e1 - 2 * q)) / b;
  if (u <= e1) return 7 + (12 * (u - 2 * q)) / b;
  if (u <= 4 * b) return top + ((L - top) * (u - e1)) / (4 * b - e1);
  if (u <= 8 * b - q / 2) {
    return L - 3 * Math.sin((2 * Math.PI * (u - 4 * b)) / (2 * q));
  }

  const c0 = 8 * b + 0.05;
  if (u <= c0 - 0.05) return L + 3;
  if (u <= c0) return L + 3 - (2.6 * (u - c0 + 0.05)) / 0.05;

  const c1 = c0 + Math.floor((12 * b - 0.15 - c0) * 9.25) / 9.25;
  if (u <= c1) return L + 0.4 * Math.cos(2 * Math.PI * 9.25 * (u - c0));
  if (u <= 12 * b - 0.1) return L + 0.4;
  if (u <= 12 * b) return L + 0.4 - (0.4 * (u - 12 * b + 0.1)) / 0.1;
  if (u <= 15 * b) return L - 3 * Math.sin((Math.PI * (u - 12 * b)) / (2 * q));

  const endU = 16 * b - q / 2;
  const evalU = u <= endU ? u : endU;
  return L - 3 * Math.sin((Math.PI * (evalU - 15 * b)) / q);
}

export function roundSpamT(u: number): number {
  if (u < 1) return 7 * u;
  return 7 - 0.4 * Math.sin(2 * Math.PI * 9.25 * (u - 1));
}

export function roundLazyT(u: number): number {
  return 6 * u;
}

export function roundIdleT(): number {
  return 0;
}
