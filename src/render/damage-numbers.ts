import { DAMAGE_NUMBER_MS, DAMAGE_POOL, POP_MS } from '../config';
import type { Layout } from './layout';

interface DamageEntry {
  active: boolean;
  crit: boolean;
  text: string;
  color: string;
  dim: boolean;
  spawnTime: number;
  jitter: number;
  anchorX: number | null;
}

export class DamageNumbers {
  private readonly pool: DamageEntry[];
  private nextIndex = 0;

  constructor() {
    this.pool = Array.from({ length: DAMAGE_POOL }, () => ({
      active: false,
      crit: false,
      text: '',
      color: '#ffffff',
      dim: false,
      spawnTime: 0,
      jitter: 0,
      anchorX: null,
    }));
  }

  spawn(crit: boolean, damage: number, now: number, anchorX?: number): void {
    this.spawnText(
      crit ? `${damage} 暴击!` : `${damage}`,
      crit ? '#ff3b3b' : '#ffffff',
      crit,
      now,
      false,
      anchorX,
    );
  }

  spawnText(
    text: string,
    color: string,
    crit: boolean,
    now: number,
    dim = false,
    anchorX?: number,
  ): void {
    const entry = this.pool[this.nextIndex];
    entry.active = true;
    entry.crit = crit;
    entry.text = text;
    entry.color = color;
    entry.dim = dim;
    entry.spawnTime = now;
    entry.jitter = (Math.random() * 2 - 1) * 14;
    entry.anchorX = anchorX ?? null;
    this.nextIndex = (this.nextIndex + 1) % DAMAGE_POOL;
  }

  draw(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    now: number,
    enemyX?: number,
  ): void {
    const { W, bfH, groundY, stump } = layout;
    const defaultBaseX = enemyX ?? stump.x + 0.03 * W;
    const baseY = groundY - 0.35 * bfH;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    for (let i = 0; i < this.pool.length; i++) {
      const entry = this.pool[i];
      if (!entry.active) continue;

      const age = now - entry.spawnTime;
      if (age >= DAMAGE_NUMBER_MS) {
        entry.active = false;
        continue;
      }
      if (age < 0) continue;

      const progress = age / DAMAGE_NUMBER_MS;
      const baseAlpha = 1 - progress;
      const alpha = entry.dim ? Math.min(0.55, baseAlpha) : baseAlpha;
      const pop = age < POP_MS ? 1 + 0.4 * (1 - age / POP_MS) : 1;
      const y = baseY - progress * 0.08 * bfH;
      const fontSize = (entry.crit ? 0.092 * bfH : 0.056 * bfH) * pop;

      ctx.font = `bold ${fontSize}px sans-serif`;
      const halfW = ctx.measureText(entry.text).width / 2;
      const minX = halfW + 4;
      const maxX = W - halfW - 4;
      const rawX = (entry.anchorX ?? defaultBaseX) + entry.jitter;
      const x = minX <= maxX ? Math.max(minX, Math.min(maxX, rawX)) : W / 2;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = entry.color;
      ctx.fillText(entry.text, x, y);
    }

    ctx.globalAlpha = 1;
  }
}
