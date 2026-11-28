import type { BattleFeedback } from '../combat/enemy';
import type { ActionEvent } from '../core/game-state';
import { VFX, VFX_BOLT_POINTS_MAX, VFX_POOL_MAX } from '../tuning';

export type VfxRandom = () => number;

export type VfxKind =
  | 'sparks'
  | 'lightningBolts'
  | 'shatterParticles'
  | 'smokeParticles';

export interface VfxCue {
  id: 'sparks' | 'lightningBolts' | 'shatterParticles';
  light: boolean;
}

export interface VfxPoint {
  x: number;
  y: number;
}

export interface VfxAnchors {
  needle: VfxPoint;
  shield: VfxPoint;
  hand: VfxPoint;
  discUnit: number;
  fieldUnit: number;
}

export type VfxCounts = Record<VfxKind, number>;

export interface VfxParticleView {
  kind: VfxKind;
  seq: number;
  x: number;
  y: number;
  ageMs: number;
  lifeMs: number;
}

interface Particle {
  alive: boolean;
  kind: VfxKind;
  seq: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
  size: number;
  rot: number;
  spin: number;
  gravity: number;
  colorIndex: number;
  light: boolean;
  pointCount: number;
  points: Float32Array;
}

const TAU = Math.PI * 2;

export function createVfxCounts(): VfxCounts {
  return {
    sparks: 0,
    lightningBolts: 0,
    shatterParticles: 0,
    smokeParticles: 0,
  };
}

export function vfxCuesForFeedback(feedback: BattleFeedback): VfxCue[] {
  switch (feedback.type) {
    case 'shatter':
      return [{ id: 'shatterParticles', light: false }];
    case 'hit':
      if (feedback.actionType === 'overload') {
        return [{ id: 'lightningBolts', light: false }];
      }
      if (feedback.actionType === 'seam_arc') {
        return [{ id: 'lightningBolts', light: true }];
      }
      return [];
    default:
      return [];
  }
}

export function vfxCuesForAction(event: Pick<ActionEvent, 'type'>): VfxCue[] {
  switch (event.type) {
    case 'slash':
    case 'saw':
    case 'rip':
      return [{ id: 'sparks', light: false }];
    default:
      return [];
  }
}

function createParticle(): Particle {
  return {
    alive: false,
    kind: 'sparks',
    seq: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    ageMs: 0,
    lifeMs: 1,
    size: 0,
    rot: 0,
    spin: 0,
    gravity: 0,
    colorIndex: 0,
    light: false,
    pointCount: 0,
    points: new Float32Array(VFX_BOLT_POINTS_MAX * 2),
  };
}

export class Vfx {
  private readonly pool: Particle[];
  private readonly random: VfxRandom;
  private nextSeq = 0;
  private emitting = true;
  private smokeCarry = 0;

  constructor(random: VfxRandom) {
    this.random = random;
    this.pool = Array.from({ length: VFX_POOL_MAX }, createParticle);
  }

  setEmitting(emitting: boolean): void {
    this.emitting = emitting;
    if (!emitting) {
      this.smokeCarry = 0;
    }
  }

  isEmitting(): boolean {
    return this.emitting;
  }

  counts(): VfxCounts {
    const counts = createVfxCounts();
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.alive) {
        counts[p.kind] += 1;
      }
    }
    return counts;
  }

  alive(): VfxParticleView[] {
    const out: VfxParticleView[] = [];
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (p.alive) {
        out.push({
          kind: p.kind,
          seq: p.seq,
          x: p.x,
          y: p.y,
          ageMs: p.ageMs,
          lifeMs: p.lifeMs,
        });
      }
    }
    return out;
  }

  spawn(cue: VfxCue, anchors: VfxAnchors): void {
    if (!this.emitting) return;
    switch (cue.id) {
      case 'sparks':
        this.spawnSparks(anchors.needle, anchors.discUnit);
        break;
      case 'lightningBolts':
        this.spawnBolt(anchors.needle, cue.light);
        break;
      case 'shatterParticles':
        this.spawnShards(anchors.shield, anchors.fieldUnit);
        break;
    }
  }

  emitSmoke(origin: VfxPoint, dtMs: number, unit: number): void {
    if (!this.emitting || dtMs <= 0) return;
    this.smokeCarry += (dtMs / 1000) * VFX.smoke.ratePerSec;
    const n = Math.floor(this.smokeCarry);
    this.smokeCarry -= n;
    for (let i = 0; i < n; i++) {
      this.spawnSmoke(origin, unit);
    }
  }

  update(dtMs: number): void {
    if (dtMs <= 0) return;
    const dt = dtMs / 1000;
    const dragSparks = Math.exp(-VFX.sparks.drag * dt);
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive) continue;
      p.ageMs += dtMs;
      if (p.ageMs >= p.lifeMs) {
        p.alive = false;
        continue;
      }
      switch (p.kind) {
        case 'sparks':
          p.vx *= dragSparks;
          p.vy = p.vy * dragSparks + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          break;
        case 'shatterParticles':
          p.vy += p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.spin * dt;
          break;
        case 'smokeParticles':
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          break;
        case 'lightningBolts':
          break;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, target: VfxPoint): void {
    this.drawSmoke(ctx);
    this.drawShards(ctx);
    this.drawSparks(ctx);
    this.drawBolts(ctx, target);
  }

  private range(min: number, max: number): number {
    return min + (max - min) * this.random();
  }

  private acquire(kind: VfxKind): Particle {
    let target: Particle | null = null;
    let oldest = this.pool[0];
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive) {
        target = p;
        break;
      }
      if (p.seq < oldest.seq) {
        oldest = p;
      }
    }
    const slot = target ?? oldest;
    slot.alive = true;
    slot.kind = kind;
    slot.seq = this.nextSeq;
    this.nextSeq += 1;
    slot.ageMs = 0;
    slot.rot = 0;
    slot.spin = 0;
    slot.gravity = 0;
    slot.vx = 0;
    slot.vy = 0;
    slot.light = false;
    slot.pointCount = 0;
    return slot;
  }

  private spawnSparks(origin: VfxPoint, unit: number): void {
    const cfg = VFX.sparks;
    for (let i = 0; i < cfg.count; i++) {
      const p = this.acquire('sparks');
      const angle = -Math.PI / 2 + (this.random() - 0.5) * cfg.coneRad;
      const speed = this.range(cfg.speedMin, cfg.speedMax) * unit;
      p.x = origin.x;
      p.y = origin.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.lifeMs = this.range(cfg.lifeMinMs, cfg.lifeMaxMs);
      p.size = cfg.sizePx;
      p.colorIndex = Math.floor(this.random() * cfg.colors.length);
      p.gravity = cfg.gravity * unit;
    }
  }

  private spawnShards(origin: VfxPoint, unit: number): void {
    const cfg = VFX.shatter;
    for (let i = 0; i < cfg.count; i++) {
      const p = this.acquire('shatterParticles');
      const angle = Math.PI + (this.random() - 0.5) * cfg.coneRad;
      const speed = this.range(cfg.speedMin, cfg.speedMax) * unit;
      p.x = origin.x;
      p.y = origin.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.lifeMs = this.range(cfg.lifeMinMs, cfg.lifeMaxMs);
      p.size = this.range(cfg.sizeMin, cfg.sizeMax) * unit;
      p.rot = this.random() * TAU;
      p.spin = (this.random() - 0.5) * 2 * cfg.spin;
      p.gravity = cfg.gravity * unit;
      p.colorIndex = Math.floor(this.random() * cfg.colors.length);
    }
  }

  private spawnSmoke(origin: VfxPoint, unit: number): void {
    const cfg = VFX.smoke;
    const p = this.acquire('smokeParticles');
    p.x = origin.x + (this.random() - 0.5) * 0.04 * unit;
    p.y = origin.y;
    p.vx = (this.random() - 0.5) * 2 * cfg.driftMax * unit;
    p.vy = -this.range(cfg.riseMin, cfg.riseMax) * unit;
    p.lifeMs = this.range(cfg.lifeMinMs, cfg.lifeMaxMs);
    p.size = cfg.sizeStart * unit;
    p.colorIndex = Math.floor(this.random() * cfg.colors.length);
  }

  private spawnBolt(origin: VfxPoint, light: boolean): void {
    const cfg = light ? VFX.lightBolt : VFX.bolt;
    const p = this.acquire('lightningBolts');
    p.x = origin.x;
    p.y = origin.y;
    p.lifeMs = cfg.lifeMs;
    p.light = light;
    p.size = cfg.widthPx;
    const n = Math.min(cfg.points, VFX_BOLT_POINTS_MAX);
    p.pointCount = n;
    let sign = this.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const base = (i + 1) / (n + 1);
      const jitter = (this.random() - 0.5) * 0.5 * (1 / (n + 1));
      p.points[i * 2] = base + jitter;
      p.points[i * 2 + 1] = sign * cfg.offset * (0.45 + 0.55 * this.random());
      sign = -sign;
    }
  }

  private drawSmoke(ctx: CanvasRenderingContext2D): void {
    const cfg = VFX.smoke;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive || p.kind !== 'smokeParticles') continue;
      const progress = p.ageMs / p.lifeMs;
      ctx.globalAlpha = cfg.alpha * (1 - progress);
      ctx.fillStyle = cfg.colors[p.colorIndex];
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 + (cfg.sizeGrowth - 1) * progress), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawShards(ctx: CanvasRenderingContext2D): void {
    const cfg = VFX.shatter;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive || p.kind !== 'shatterParticles') continue;
      const progress = p.ageMs / p.lifeMs;
      const c = Math.cos(p.rot) * p.size;
      const s = Math.sin(p.rot) * p.size;
      ctx.globalAlpha = 1 - progress * progress;
      ctx.fillStyle = cfg.colors[p.colorIndex];
      ctx.beginPath();
      ctx.moveTo(p.x + c * 1.6, p.y + s * 1.6);
      ctx.lineTo(p.x - s - c * 0.6, p.y + c - s * 0.6);
      ctx.lineTo(p.x + s - c * 0.6, p.y - c - s * 0.6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    const cfg = VFX.sparks;
    ctx.lineCap = 'round';
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive || p.kind !== 'sparks') continue;
      const progress = p.ageMs / p.lifeMs;
      ctx.globalAlpha = 1 - progress;
      ctx.strokeStyle = cfg.colors[p.colorIndex];
      ctx.lineWidth = p.size * (1 - 0.5 * progress);
      ctx.beginPath();
      ctx.moveTo(p.x - p.vx * cfg.streak, p.y - p.vy * cfg.streak);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawBolts(ctx: CanvasRenderingContext2D, target: VfxPoint): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.alive || p.kind !== 'lightningBolts') continue;
      const cfg = p.light ? VFX.lightBolt : VFX.bolt;
      const ex = p.x + (target.x - p.x) * cfg.reach;
      const ey = p.y + (target.y - p.y) * cfg.reach;
      const dx = ex - p.x;
      const dy = ey - p.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const px = -dy / len;
      const py = dx / len;
      const alpha = 1 - p.ageMs / p.lifeMs;
      ctx.globalAlpha = alpha * 0.5;
      ctx.strokeStyle = cfg.glowColor;
      ctx.lineWidth = p.size * cfg.glowRatio;
      this.tracePolyline(ctx, p, dx, dy, len, px, py);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = cfg.coreColor;
      ctx.lineWidth = p.size;
      this.tracePolyline(ctx, p, dx, dy, len, px, py);
    }
    ctx.globalAlpha = 1;
  }

  private tracePolyline(
    ctx: CanvasRenderingContext2D,
    p: Particle,
    dx: number,
    dy: number,
    len: number,
    px: number,
    py: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    for (let k = 0; k < p.pointCount; k++) {
      const t = p.points[k * 2];
      const off = p.points[k * 2 + 1] * len;
      ctx.lineTo(p.x + dx * t + px * off, p.y + dy * t + py * off);
    }
    ctx.lineTo(p.x + dx, p.y + dy);
    ctx.stroke();
  }
}
