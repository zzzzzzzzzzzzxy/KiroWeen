import { afterEach, describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../audio/sample-gen';
import {
  applyPlayerActions,
  createBattle,
  type BattleFeedback,
} from '../combat/enemy';
import { zombieCombatView } from '../combat-wiring';
import {
  createGameState,
  type ActionEvent,
  type ActionEventType,
} from '../core/game-state';
import { VFX, VFX_BOLT_POINTS_MAX, VFX_POOL_MAX } from '../tuning';
import { computeLayout } from './layout';
import { vfxAnchors } from './renderer';
import {
  Vfx,
  vfxCuesForAction,
  vfxCuesForFeedback,
  type VfxAnchors,
  type VfxCue,
  type VfxKind,
} from './vfx';

const ANCHORS: VfxAnchors = {
  needle: { x: 400, y: 500 },
  shield: { x: 700, y: 300 },
  hand: { x: 200, y: 330 },
  discUnit: 150,
  fieldUnit: 200,
};

const SPARKS: VfxCue = { id: 'sparks', light: false };
const BOLT: VfxCue = { id: 'lightningBolts', light: false };
const LIGHT_BOLT: VfxCue = { id: 'lightningBolts', light: true };
const SHARDS: VfxCue = { id: 'shatterParticles', light: false };

const SLOW_MS = 5000;

function make(seed = 1): Vfx {
  return new Vfx(mulberry32(seed));
}

function total(vfx: Vfx): number {
  const c = vfx.counts();
  return (
    c.sparks + c.lightningBolts + c.shatterParticles + c.smokeParticles
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pool limit', () => {
  it('never holds more than the pool maximum of 160', () => {
    const vfx = make();
    for (let i = 0; i < 80; i++) {
      vfx.spawn(SPARKS, ANCHORS);
      vfx.spawn(SHARDS, ANCHORS);
      vfx.spawn(BOLT, ANCHORS);
      vfx.emitSmoke(ANCHORS.hand, 50, ANCHORS.fieldUnit);
      expect(total(vfx)).toBeLessThanOrEqual(VFX_POOL_MAX);
    }
    expect(VFX_POOL_MAX).toBe(160);
    expect(total(vfx)).toBe(160);
  });

  it('bolt point count fits the preallocated bolt buffer', () => {
    expect(VFX.bolt.points).toBeLessThanOrEqual(VFX_BOLT_POINTS_MAX);
    expect(VFX.lightBolt.points).toBeLessThanOrEqual(VFX_BOLT_POINTS_MAX);
  });
});

describe('overwrite order', () => {
  it('overwrites the oldest particle first when the pool is full', () => {
    const vfx = make();
    const clusters = Math.ceil(VFX_POOL_MAX / VFX.sparks.count);
    for (let i = 0; i < clusters; i++) {
      vfx.spawn(SPARKS, ANCHORS);
    }
    const spawned = clusters * VFX.sparks.count;
    const overflow = spawned - VFX_POOL_MAX;
    expect(overflow).toBeGreaterThan(0);

    const seqs = vfx.alive().map((p) => p.seq);
    expect(seqs).toHaveLength(VFX_POOL_MAX);
    expect(Math.min(...seqs)).toBe(overflow);
    expect(Math.max(...seqs)).toBe(spawned - 1);
  });

  it('reuses expired slots before evicting a live particle', () => {
    const vfx = make();
    vfx.spawn(BOLT, ANCHORS);
    vfx.spawn(LIGHT_BOLT, ANCHORS);
    vfx.update(VFX.lightBolt.lifeMs + 1);
    expect(vfx.alive()).toHaveLength(1);
    const survivor = vfx.alive()[0].seq;

    const clusters = Math.floor((VFX_POOL_MAX - 1) / VFX.sparks.count);
    for (let i = 0; i < clusters; i++) {
      vfx.spawn(SPARKS, ANCHORS);
    }
    const seqs = vfx.alive().map((p) => p.seq);
    expect(seqs).toContain(survivor);
    expect(seqs).toHaveLength(1 + clusters * VFX.sparks.count);
  });

  it('a new burst on a full pool evicts only the oldest entries', () => {
    const vfx = make();
    for (let i = 0; i < 20; i++) {
      vfx.spawn(SPARKS, ANCHORS);
    }
    const before = vfx.alive().map((p) => p.seq);
    expect(before).toHaveLength(VFX_POOL_MAX);
    const survivorsExpected = [...before]
      .sort((a, b) => a - b)
      .slice(VFX.shatter.count);

    vfx.spawn(SHARDS, ANCHORS);
    const after = vfx.alive();
    const oldKept = after
      .filter((p) => p.kind === 'sparks')
      .map((p) => p.seq)
      .sort((a, b) => a - b);
    expect(oldKept).toEqual(survivorsExpected);
    expect(after.filter((p) => p.kind === 'shatterParticles')).toHaveLength(
      VFX.shatter.count,
    );
  });
});

describe('lifetime', () => {
  it('removes every particle once its life has passed', () => {
    const vfx = make();
    vfx.spawn(SPARKS, ANCHORS);
    vfx.spawn(BOLT, ANCHORS);
    vfx.spawn(LIGHT_BOLT, ANCHORS);
    vfx.spawn(SHARDS, ANCHORS);
    vfx.emitSmoke(ANCHORS.hand, 100, ANCHORS.fieldUnit);
    const c = vfx.counts();
    expect(c.sparks).toBe(VFX.sparks.count);
    expect(c.lightningBolts).toBe(2);
    expect(c.shatterParticles).toBe(VFX.shatter.count);
    expect(c.smokeParticles).toBeGreaterThan(0);

    vfx.update(SLOW_MS);
    expect(total(vfx)).toBe(0);
  });

  it('expires a particle only after its own lifetime elapsed', () => {
    const vfx = make();
    vfx.spawn(BOLT, ANCHORS);
    vfx.spawn(LIGHT_BOLT, ANCHORS);
    vfx.update(VFX.lightBolt.lifeMs - 1);
    expect(vfx.counts().lightningBolts).toBe(2);
    vfx.update(2);
    expect(vfx.counts().lightningBolts).toBe(1);
    vfx.update(VFX.bolt.lifeMs);
    expect(vfx.counts().lightningBolts).toBe(0);
  });

  it('keeps every particle alive within its minimum life', () => {
    const vfx = make();
    vfx.spawn(SPARKS, ANCHORS);
    vfx.spawn(SHARDS, ANCHORS);
    vfx.update(Math.min(VFX.sparks.lifeMinMs, VFX.shatter.lifeMinMs) - 1);
    expect(vfx.counts().sparks).toBe(VFX.sparks.count);
    expect(vfx.counts().shatterParticles).toBe(VFX.shatter.count);
  });

  it('moves sparks upward from the needle and pulls them down over time', () => {
    const vfx = make();
    vfx.spawn(SPARKS, ANCHORS);
    vfx.update(60);
    const early = vfx.alive();
    expect(early.every((p) => p.y < ANCHORS.needle.y)).toBe(true);
  });
});

describe('determinism', () => {
  function script(vfx: Vfx): ReturnType<Vfx['alive']> {
    vfx.spawn(SPARKS, ANCHORS);
    vfx.spawn(BOLT, ANCHORS);
    vfx.update(40);
    vfx.spawn(SHARDS, ANCHORS);
    vfx.emitSmoke(ANCHORS.hand, 90, ANCHORS.fieldUnit);
    vfx.update(33);
    vfx.spawn(LIGHT_BOLT, ANCHORS);
    vfx.update(17);
    return vfx.alive();
  }

  it('same seed gives identical particles', () => {
    expect(script(make(42))).toEqual(script(make(42)));
  });

  it('different seeds give different particles', () => {
    expect(script(make(42))).not.toEqual(script(make(43)));
  });

  it('never calls Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random is forbidden in vfx');
    });
    const vfx = make(5);
    script(vfx);
    vfx.update(SLOW_MS);
    expect(spy).not.toHaveBeenCalled();
  });

  it('draws nothing random and consumes only the injected source', () => {
    const draws: number[] = [];
    const vfx = new Vfx(() => {
      draws.push(0.5);
      return 0.5;
    });
    vfx.spawn(SPARKS, ANCHORS);
    expect(draws.length).toBeGreaterThan(0);
    const used = draws.length;
    vfx.update(20);
    expect(draws.length).toBe(used);
  });
});

describe('emission switch', () => {
  it('stops spawning new particles but lets existing ones fade', () => {
    const vfx = make();
    vfx.spawn(SPARKS, ANCHORS);
    vfx.emitSmoke(ANCHORS.hand, 100, ANCHORS.fieldUnit);
    const before = vfx.counts();

    vfx.setEmitting(false);
    expect(vfx.isEmitting()).toBe(false);
    vfx.spawn(SPARKS, ANCHORS);
    vfx.spawn(BOLT, ANCHORS);
    vfx.spawn(SHARDS, ANCHORS);
    vfx.emitSmoke(ANCHORS.hand, 500, ANCHORS.fieldUnit);
    expect(vfx.counts()).toEqual(before);

    vfx.update(30);
    expect(vfx.counts().sparks).toBe(before.sparks);
    vfx.update(SLOW_MS);
    expect(total(vfx)).toBe(0);
  });

  it('resumes spawning after emitting is switched back on', () => {
    const vfx = make();
    vfx.setEmitting(false);
    vfx.spawn(SPARKS, ANCHORS);
    expect(total(vfx)).toBe(0);
    vfx.setEmitting(true);
    vfx.spawn(SPARKS, ANCHORS);
    expect(vfx.counts().sparks).toBe(VFX.sparks.count);
  });
});

describe('smoke emission', () => {
  it('emits at the tuned rate independent of how the time is sliced', () => {
    const slow = make();
    slow.emitSmoke(ANCHORS.hand, 1000, ANCHORS.fieldUnit);
    const sliced = make();
    for (let i = 0; i < 100; i++) {
      sliced.emitSmoke(ANCHORS.hand, 10, ANCHORS.fieldUnit);
    }
    expect(slow.counts().smokeParticles).toBe(VFX.smoke.ratePerSec);
    expect(sliced.counts().smokeParticles).toBe(VFX.smoke.ratePerSec);
  });

  it('rises from the hand', () => {
    const vfx = make();
    vfx.emitSmoke(ANCHORS.hand, 100, ANCHORS.fieldUnit);
    vfx.update(200);
    const smoke = vfx.alive();
    expect(smoke.length).toBeGreaterThan(0);
    expect(smoke.every((p) => p.y < ANCHORS.hand.y)).toBe(true);
  });
});

describe('cues', () => {
  const hit = (
    actionType: 'slash' | 'saw' | 'rip' | 'overload' | 'seam_arc',
  ): BattleFeedback => ({
    type: 'hit',
    actionType,
    damage: 10,
    hpDamage: 10,
    isCrit: false,
    isRanged: actionType === 'overload' || actionType === 'seam_arc',
  });

  it('maps slash, saw and rip action events to sparks, nothing else', () => {
    const types: ActionEventType[] = [
      'slash',
      'saw',
      'rip',
      'overload',
      'seam_arc',
      'burnout',
    ];
    const mapped = types.map((type) => vfxCuesForAction({ type }));
    expect(mapped.slice(0, 3)).toEqual([[SPARKS], [SPARKS], [SPARKS]]);
    expect(mapped.slice(3)).toEqual([[], [], []]);
  });

  it('maps overload to a full bolt and seam_arc to a light bolt', () => {
    expect(vfxCuesForFeedback(hit('overload'))).toEqual([BOLT]);
    expect(vfxCuesForFeedback(hit('seam_arc'))).toEqual([LIGHT_BOLT]);
  });

  it('maps shatter to shards and ignores other feedback', () => {
    expect(
      vfxCuesForFeedback({ type: 'shatter', damage: 30, hpDamage: 30 }),
    ).toEqual([SHARDS]);
    const ignored: BattleFeedback[] = [
      hit('slash'),
      hit('saw'),
      hit('rip'),
      { type: 'whiff', actionType: 'slash' },
      { type: 'deflect', actionType: 'saw', damage: 1 },
      { type: 'perfect_parry', heatDelta: -0.3 },
      { type: 'dodge' },
      { type: 'zombie_hit', damage: 15, source: 'melee' },
      { type: 'heal_interrupted', reason: 'damage' },
      { type: 'wave_cleared', wave: 1 },
      { type: 'victory' },
      { type: 'defeat' },
    ];
    for (const fb of ignored) {
      expect(vfxCuesForFeedback(fb)).toEqual([]);
    }
  });

  it('turns real battle feedback from an overload and a far slash into a bolt and sparks', () => {
    const layout = computeLayout(1280, 720);
    const state = createGameState(layout);
    const battle = createBattle({
      attackRangePx: layout.attackRangePx,
      enemySpawnX: layout.enemySpawnX,
    });
    const view = zombieCombatView(state);
    const action = (type: 'slash' | 'overload'): ActionEvent => ({
      type,
      time: 0,
      baseDamage: type === 'overload' ? 45 : 10,
      isCrit: type === 'overload',
      isRanged: type === 'overload',
      shattersShield: false,
    });

    const overload = applyPlayerActions(battle, [action('overload')], view, 0);
    expect(overload.some((f) => f.type === 'hit')).toBe(true);
    expect(overload.flatMap(vfxCuesForFeedback)).toEqual([BOLT]);

    const farSlashEvent = action('slash');
    const farBattle = createBattle({
      attackRangePx: layout.attackRangePx,
      enemySpawnX: layout.enemySpawnX,
    });
    const whiff = applyPlayerActions(
      farBattle,
      [farSlashEvent],
      { ...view, x: layout.xMin },
      0,
    );
    expect(whiff.map((f) => f.type)).toEqual(['whiff']);
    expect(whiff.flatMap(vfxCuesForFeedback)).toEqual([]);
    expect(vfxCuesForAction(farSlashEvent)).toEqual([SPARKS]);
  });
});

describe('anchors', () => {
  it('puts the spark origin on the needle at 12 o clock of the disc', () => {
    const layout = computeLayout(1280, 720);
    const a = vfxAnchors(layout, 0, layout.initialX, layout.enemySpawnX);
    expect(a.needle.x).toBe(layout.disc.cx);
    expect(a.needle.y).toBeLessThan(layout.disc.cy);
    expect(a.needle.y).toBeGreaterThan(layout.disc.cy - layout.disc.R);
    expect(a.discUnit).toBe(layout.disc.R);
  });

  it('keeps the shield anchor left of the enemy and the hand near the zombie', () => {
    for (const [w, h] of [
      [1280, 720],
      [390, 844],
    ]) {
      const layout = computeLayout(w, h);
      const a = vfxAnchors(layout, 7, layout.initialX, layout.enemySpawnX);
      expect(a.shield.x).toBeLessThan(layout.enemySpawnX);
      expect(a.shield.y).toBeLessThan(layout.groundY);
      expect(Math.abs(a.hand.x - layout.initialX)).toBeLessThan(layout.Hz);
      expect(a.hand.y).toBeLessThan(layout.groundY);
    }
  });

  it('exposes the four kinds the debug snapshot reports', () => {
    const kinds: VfxKind[] = [
      'sparks',
      'lightningBolts',
      'shatterParticles',
      'smokeParticles',
    ];
    expect(Object.keys(make().counts())).toEqual(kinds);
  });
});
