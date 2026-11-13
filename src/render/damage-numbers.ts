import { DAMAGE_NUMBER_MS, DAMAGE_POOL } from '../config';
import type { Layout } from './layout';

interface DamageEntry {
  active: boolean;
  crit: boolean;
  text: string;
  spawnTime: number;
  jitter: number;
}

export class DamageNumbers {
  private readonly pool: DamageEntry[];
  private nextIndex = 0;

  constructor() {
    this.pool = Array.from({ length: DAMAGE_POOL }, () => ({
      active: false,
      crit: false,
      text: '',
      spawnTime: 0,
      jitter: 0,
    }));
  }

  spawn(crit: boolean, damage: number, now: number): void {
    const entry = this.pool[this.nextIndex];
    entry.active = true;
    entry.crit = crit;
    entry.text = crit ? `${damage} 暴击!` : `${damage}`;
    entry.spawnTime = now;
    entry.jitter = (Math.random() * 2 - 1) * 12;
    this.nextIndex = (this.nextIndex + 1) % DAMAGE_POOL;
  }

  draw(ctx: CanvasRenderingContext2D, layout: Layout, now: number): void {
    const { W, bfH, groundY, stump } = layout;
    const baseX = stump.x + 0.03 * W;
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
      const alpha = 1 - progress;
      const y = baseY - progress * 0.08 * bfH;
      const fontSize = entry.crit ? 0.096 * bfH : 0.06 * bfH;

      ctx.font = `bold ${fontSize}px sans-serif`;
      const halfW = ctx.measureText(entry.text).width / 2;
      const minX = halfW + 4;
      const maxX = W - halfW - 4;
      const rawX = baseX + entry.jitter;
      const x = minX <= maxX ? Math.max(minX, Math.min(maxX, rawX)) : W / 2;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = entry.crit ? '#ff3b3b' : '#ffffff';
      ctx.fillText(entry.text, x, y);
    }

    ctx.globalAlpha = 1;
  }
}
