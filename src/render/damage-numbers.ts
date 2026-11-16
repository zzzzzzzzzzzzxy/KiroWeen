import { DAMAGE_NUMBER_MS, DAMAGE_POOL } from '../config';
import type { Judgement } from '../slice/scoring';
import { POP_MS } from '../slice/slice-config';
import type { Layout } from './layout';

interface DamageEntry {
  active: boolean;
  crit: boolean;
  text: string;
  spawnTime: number;
  jitter: number;
  judgement: Judgement | null;
}

export class DamageNumbers {
  private readonly pool: DamageEntry[];
  private nextIndex = 0;
  private lastSpawnedIndex = -1;

  constructor() {
    this.pool = Array.from({ length: DAMAGE_POOL }, () => ({
      active: false,
      crit: false,
      text: '',
      spawnTime: 0,
      jitter: 0,
      judgement: null,
    }));
  }

  spawn(crit: boolean, damage: number, now: number): void {
    const entry = this.pool[this.nextIndex];
    entry.active = true;
    entry.crit = crit;
    entry.text = crit ? `${damage} 暴击!` : `${damage}`;
    entry.spawnTime = now;
    entry.jitter = (Math.random() * 2 - 1) * 12;
    entry.judgement = null;
    this.lastSpawnedIndex = this.nextIndex;
    this.nextIndex = (this.nextIndex + 1) % DAMAGE_POOL;
  }

  styleLast(judgement: Judgement | null): void {
    if (this.lastSpawnedIndex >= 0) {
      this.pool[this.lastSpawnedIndex].judgement = judgement;
    }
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
      const baseAlpha = 1 - progress;
      const alpha =
        entry.judgement === 'early' || entry.judgement === 'block'
          ? Math.min(0.5, baseAlpha)
          : baseAlpha;
      const pop = age < POP_MS ? 1 + 0.4 * (1 - age / POP_MS) : 1;
      const y = baseY - progress * 0.08 * bfH;
      const fontSize = (entry.crit ? 0.096 * bfH : 0.06 * bfH) * pop;

      ctx.font = `bold ${fontSize}px sans-serif`;
      const halfW = ctx.measureText(entry.text).width / 2;
      const minX = halfW + 4;
      const maxX = W - halfW - 4;
      const rawX = baseX + entry.jitter;
      const x = minX <= maxX ? Math.max(minX, Math.min(maxX, rawX)) : W / 2;

      ctx.globalAlpha = alpha;
      ctx.fillStyle = entry.crit
        ? '#ff3b3b'
        : entry.judgement === 'perfect'
          ? '#ffe14d'
          : '#ffffff';
      ctx.fillText(entry.text, x, y);
    }

    ctx.globalAlpha = 1;
  }
}
