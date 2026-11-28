import { describe, expect, it } from 'vitest';
import {
  PENITENT_ATTACK_INTERVAL_MS,
  PENITENT_WINDUP_MS,
} from '../combat/combat-config';
import {
  createBattle,
  tickBattle,
  type BattleArena,
  type BattleFeedback,
} from '../combat/enemy';
import { zombieCombatView } from '../combat-wiring';
import { createGameState } from '../core/game-state';
import {
  SFX,
  SFX_BUS_GAIN,
  SFX_LIGHT_GAIN_RATIO,
  SFX_PEAK_GAIN_MAX,
  SHAKE_MS,
  STUMP_FLASH_MS,
} from '../tuning';
import { FakeAudioContext, FakeNode } from './audio-fake';
import {
  createSfxCounts,
  genSfxNoise,
  peakBound,
  resolveSfx,
  scheduleSfx,
  sfxCuesForAction,
  sfxCuesForFeedback,
  tallySfx,
  type SfxId,
} from './combat-sfx';

const ARENA: BattleArena = {
  attackRangePx: 80,
  enemySpawnX: 400,
  engageDistPx: 68,
  minSeparationPx: 44,
  moveSpeedPxPerS: 100,
};

const ALL_IDS = Object.keys(SFX) as SfxId[];

function hit(actionType: 'slash' | 'saw' | 'rip' | 'overload' | 'seam_arc'): BattleFeedback {
  return {
    type: 'hit',
    actionType,
    damage: 10,
    hpDamage: 10,
    isCrit: false,
    isRanged: false,
  };
}

describe('M4-T4 feedback to sfx mapping', () => {
  it('maps perfect_parry, deflect and shatter to their own sound', () => {
    expect(
      sfxCuesForFeedback({ type: 'perfect_parry', heatDelta: -0.3 }),
    ).toEqual([{ id: 'parry', light: false }]);
    expect(
      sfxCuesForFeedback({ type: 'deflect', actionType: 'slash', damage: 1 }),
    ).toEqual([{ id: 'deflect', light: false }]);
    expect(
      sfxCuesForFeedback({ type: 'shatter', damage: 30, hpDamage: 30 }),
    ).toEqual([{ id: 'shatter', light: false }]);
  });

  it('maps an overload hit to the full overload sound', () => {
    expect(sfxCuesForFeedback(hit('overload'))).toEqual([
      { id: 'overload', light: false },
    ]);
  });

  it('maps a seam_arc hit to the light overload sound', () => {
    expect(sfxCuesForFeedback(hit('seam_arc'))).toEqual([
      { id: 'overload', light: true },
    ]);
  });

  it('leaves slash, saw and rip hits to the slice sound', () => {
    expect(sfxCuesForFeedback(hit('slash'))).toEqual([]);
    expect(sfxCuesForFeedback(hit('saw'))).toEqual([]);
    expect(sfxCuesForFeedback(hit('rip'))).toEqual([]);
  });

  it('stays silent for feedback that has no combat sound', () => {
    const silent: BattleFeedback[] = [
      { type: 'whiff', actionType: 'slash' },
      { type: 'dodge' },
      { type: 'zombie_hit', damage: 10, source: 'melee' },
      { type: 'heal_interrupted', reason: 'damage' },
      { type: 'wave_cleared', wave: 1 },
      { type: 'victory' },
      { type: 'defeat' },
    ];
    for (const fb of silent) {
      expect(sfxCuesForFeedback(fb)).toEqual([]);
    }
  });

  it('maps only the burnout action event to a sound', () => {
    expect(sfxCuesForAction({ type: 'burnout' })).toEqual([
      { id: 'burnout', light: false },
    ]);
    for (const type of ['slash', 'saw', 'rip', 'overload', 'seam_arc'] as const) {
      expect(sfxCuesForAction({ type })).toEqual([]);
    }
  });

  it('maps real feedback of a parry with charged_iron_maiden to parry plus a free overload', () => {
    const battle = createBattle(ARENA, () => 0);
    battle.equipped = ['charged_iron_maiden'];
    battle.enemy.x = 160;
    tickBattle(
      battle,
      PENITENT_ATTACK_INTERVAL_MS,
      { x: 100, isParrying: false },
      0,
    );
    const state = createGameState({ xMin: 0, xMax: 300, stridePx: 4 });
    state.x = 100;
    state.isParrying = true;
    const feedbacks = tickBattle(
      battle,
      PENITENT_WINDUP_MS,
      zombieCombatView(state),
      PENITENT_ATTACK_INTERVAL_MS + PENITENT_WINDUP_MS,
    );
    const cues = feedbacks.flatMap(sfxCuesForFeedback);
    expect(cues).toEqual([
      { id: 'parry', light: false },
      { id: 'overload', light: false },
    ]);
  });
});

describe('M4-T4 sfx tally', () => {
  it('counts full cues and skips the light overload', () => {
    const counts = createSfxCounts();
    tallySfx(counts, { id: 'overload', light: false });
    tallySfx(counts, { id: 'overload', light: true });
    tallySfx(counts, { id: 'parry', light: false });
    expect(counts).toEqual({
      parry: 1,
      deflect: 0,
      shatter: 0,
      overload: 1,
      burnout: 0,
    });
  });
});

describe('M4-T4 sfx parameter table', () => {
  it('has exactly the five combat sounds', () => {
    expect(ALL_IDS.sort()).toEqual(
      ['burnout', 'deflect', 'overload', 'parry', 'shatter'].sort(),
    );
  });

  it('keeps every peak gain at or below 0.5', () => {
    for (const id of ALL_IDS) {
      expect(SFX[id].peakGain).toBeGreaterThan(0);
      expect(SFX[id].peakGain).toBeLessThanOrEqual(SFX_PEAK_GAIN_MAX);
    }
  });

  it('keeps layer levels summing to at most 1 so the output peak stays at or below 0.5', () => {
    for (const id of ALL_IDS) {
      for (const light of [false, true]) {
        const sfx = resolveSfx({ id, light });
        const sum = sfx.layers.reduce((acc, l) => acc + l.level, 0);
        expect(sum).toBeLessThanOrEqual(1);
        expect(peakBound(sfx)).toBeLessThanOrEqual(SFX_PEAK_GAIN_MAX);
      }
    }
  });

  it('uses positive pitches, filters and times in every layer', () => {
    for (const id of ALL_IDS) {
      for (const layer of SFX[id].layers) {
        expect(layer.level).toBeGreaterThan(0);
        expect(layer.attackS).toBeGreaterThan(0);
        expect(layer.decayS).toBeGreaterThan(0);
        if (layer.kind === 'tone') {
          expect(layer.startHz).toBeGreaterThan(0);
          expect(layer.endHz).toBeGreaterThan(0);
        } else {
          expect(layer.hz).toBeGreaterThan(0);
          expect(layer.q).toBeGreaterThan(0);
        }
      }
    }
  });

  it('gives each sound a different layer recipe', () => {
    const recipes = new Set(ALL_IDS.map((id) => JSON.stringify(SFX[id].layers)));
    expect(recipes.size).toBe(ALL_IDS.length);
  });

  it('keeps the sfx bus gain at or below 1', () => {
    expect(SFX_BUS_GAIN).toBeGreaterThan(0);
    expect(SFX_BUS_GAIN).toBeLessThanOrEqual(1);
  });

  it('plays the light overload at half volume without the low blast', () => {
    const full = resolveSfx({ id: 'overload', light: false });
    const light = resolveSfx({ id: 'overload', light: true });
    expect(SFX_LIGHT_GAIN_RATIO).toBe(0.5);
    expect(light.peakGain).toBeCloseTo(full.peakGain * 0.5, 10);
    expect(light.layers.length).toBeLessThan(full.layers.length);
    expect(light.layers.some((l) => l.lightOmit === true)).toBe(false);
    expect(full.layers.some((l) => l.lightOmit === true)).toBe(true);
    expect(peakBound(light)).toBeLessThan(peakBound(full) * 0.5);
  });

  it('keeps flash and shake durations as positive numbers', () => {
    for (const ms of [...Object.values(STUMP_FLASH_MS), ...Object.values(SHAKE_MS)]) {
      expect(ms).toBeGreaterThan(0);
    }
  });
});

describe('M4-T4 sfx noise', () => {
  it('is deterministic and stays within [-1, 1]', () => {
    const a = genSfxNoise(8000);
    const b = genSfxNoise(8000);
    expect(a.length).toBe(12000);
    expect(Array.from(a.slice(0, 64))).toEqual(Array.from(b.slice(0, 64)));
    let max = 0;
    for (let i = 0; i < a.length; i++) {
      max = Math.max(max, Math.abs(a[i]));
    }
    expect(max).toBeLessThanOrEqual(1);
    expect(max).toBeGreaterThan(0.9);
  });
});

describe('M4-T4 scheduleSfx on a recording context', () => {
  function run(id: SfxId, light: boolean) {
    const ctx = new FakeAudioContext();
    const bus = ctx.createGain();
    const noise = ctx.createBuffer(1, 72000, 48000);
    scheduleSfx(
      ctx as unknown as BaseAudioContext,
      bus as unknown as AudioNode,
      noise as unknown as AudioBuffer,
      { id, light },
      1.5,
    );
    return { ctx, bus };
  }

  it('routes the output gain into the bus with the peak gain from the table', () => {
    for (const id of ALL_IDS) {
      const { ctx, bus } = run(id, false);
      const outs = ctx
        .nodesOf('gain')
        .filter((n) => n.targets.includes(bus) && n !== bus);
      expect(outs).toHaveLength(1);
      expect(outs[0].gain.value).toBe(SFX[id].peakGain);
      expect(outs[0].gain.value).toBeLessThanOrEqual(0.5);
    }
  });

  it('builds one envelope, one source per layer and starts them at the given time', () => {
    for (const id of ALL_IDS) {
      const { ctx } = run(id, false);
      const layers = SFX[id].layers;
      const sources = [
        ...ctx.nodesOf('oscillator'),
        ...ctx.nodesOf('bufferSource'),
      ];
      expect(sources).toHaveLength(layers.length);
      for (const src of sources) {
        expect(src.started[0]).toBe(1.5);
        expect(src.stopped[0]).toBeGreaterThan(1.5);
      }
    }
  });

  it('never ramps an envelope above its layer level', () => {
    for (const id of ALL_IDS) {
      const { ctx } = run(id, false);
      const envelopes = ctx
        .nodesOf('gain')
        .filter((n) => n.gain.calls.some((c) => c[0] === 'linear'));
      expect(envelopes).toHaveLength(SFX[id].layers.length);
      const levels = SFX[id].layers.map((l) => l.level).sort((a, b) => a - b);
      const peaks = envelopes
        .map((n) => n.gain.calls.find((c) => c[0] === 'linear')?.[1] ?? NaN)
        .sort((a, b) => a - b);
      expect(peaks).toEqual(levels);
    }
  });

  it('drops the blast layers of the light overload', () => {
    const full = run('overload', false);
    const light = run('overload', true);
    const count = (c: FakeAudioContext) =>
      c.nodesOf('oscillator').length + c.nodesOf('bufferSource').length;
    expect(count(light.ctx)).toBe(count(full.ctx) - 2);
    const lightOut = light.ctx
      .nodesOf('gain')
      .find((n: FakeNode) => n.targets.includes(light.bus) && n !== light.bus);
    expect(lightOut?.gain.value).toBeCloseTo(SFX.overload.peakGain * 0.5, 10);
  });
});
