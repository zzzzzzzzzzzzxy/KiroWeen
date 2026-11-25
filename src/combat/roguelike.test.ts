import { describe, expect, it } from 'vitest';
import type { DemoModifiers } from '../core/game-state';
import {
  SPLICE_DEFS,
  SPLICE_IDS,
  computeModifiers,
  drawSpliceChoices,
  type SpliceId,
  type SpliceModifiers,
} from './roguelike';

function fixedRng(values: readonly number[]): () => number {
  let i = 0;
  return () => {
    const v = values[Math.min(i, values.length - 1)];
    i += 1;
    return v;
  };
}

function seededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const DEFAULT_MODIFIERS: SpliceModifiers = {
  hasSecondSawLine: false,
  ripDamageMult: 1.0,
  ripHealHp: 0,
  seamArcEnabled: false,
  backstepMult: 1.0,
  dodgeCritBuff: false,
  parryAutoDischarge: false,
  maxHeat: 1.0,
  highHeatDamageMult: 1.0,
};

describe('splice catalogue', () => {
  it('lists the 6 SpliceIds with Chinese names, sectors (G-28), and effect text', () => {
    expect(SPLICE_IDS).toHaveLength(6);
    expect(new Set(SPLICE_IDS).size).toBe(6);
    const summary = SPLICE_IDS.map((id) => ({
      id,
      name: SPLICE_DEFS[id].name,
      sector: SPLICE_DEFS[id].sector,
    }));
    expect(summary).toEqual([
      { id: 'double_edge_saw', name: '双刃链锯片', sector: 'attack' },
      { id: 'barbed_soul_hook', name: '倒刺夺魂钩', sector: 'attack' },
      { id: 'seam_arc_splice', name: '交界电弧贴片', sector: 'discharge' },
      { id: 'recoil_spring_boots', name: '反冲弹簧靴', sector: 'move' },
      { id: 'charged_iron_maiden', name: '带电铁处女', sector: 'parry' },
      { id: 'superconduct_oil', name: '超导尸油', sector: 'attack' },
    ]);
    for (const id of SPLICE_IDS) {
      expect(SPLICE_DEFS[id].id).toBe(id);
      expect(SPLICE_DEFS[id].effectText.length).toBeGreaterThan(0);
    }
  });
});

describe('drawSpliceChoices (G-19)', () => {
  it('reproduces the same 3 choices for the same fixed rng sequence', () => {
    expect(drawSpliceChoices([], fixedRng([0]))).toEqual([
      'double_edge_saw',
      'barbed_soul_hook',
      'seam_arc_splice',
    ]);
    expect(drawSpliceChoices([], fixedRng([0.99]))).toEqual([
      'superconduct_oil',
      'double_edge_saw',
      'barbed_soul_hook',
    ]);
    expect(drawSpliceChoices([], fixedRng([0.5, 0.2, 0.9]))).toEqual(
      drawSpliceChoices([], fixedRng([0.5, 0.2, 0.9])),
    );
    expect(drawSpliceChoices([], fixedRng([0.5, 0.2, 0.9]))).toEqual([
      'recoil_spring_boots',
      'seam_arc_splice',
      'superconduct_oil',
    ]);
  });

  it('returns 3 distinct choices for every rng value, including 0 and values just below 1', () => {
    for (const v of [0, 0.1, 0.5, 0.999999, 1]) {
      const choices = drawSpliceChoices([], fixedRng([v]));
      expect(choices).toHaveLength(3);
      expect(new Set(choices).size).toBe(3);
    }
    const rng = seededRng(7);
    for (let n = 0; n < 200; n++) {
      const choices = drawSpliceChoices([], rng);
      expect(new Set(choices).size).toBe(3);
    }
  });

  it('never offers an equipped splice and draws 3 of the remaining 5 after one is equipped', () => {
    const rng = seededRng(11);
    for (const id of SPLICE_IDS) {
      for (let n = 0; n < 50; n++) {
        const choices = drawSpliceChoices([id], rng);
        expect(choices).toHaveLength(3);
        expect(new Set(choices).size).toBe(3);
        expect(choices).not.toContain(id);
      }
    }
  });

  it('draws 3 of the remaining 4 with two equipped and can reach every unequipped splice', () => {
    const equipped: SpliceId[] = ['double_edge_saw', 'superconduct_oil'];
    const rng = seededRng(3);
    const seen = new Set<SpliceId>();
    for (let n = 0; n < 200; n++) {
      const choices = drawSpliceChoices(equipped, rng);
      expect(choices).toHaveLength(3);
      expect(new Set(choices).size).toBe(3);
      for (const c of choices) {
        expect(equipped).not.toContain(c);
        seen.add(c);
      }
    }
    expect([...seen].sort()).toEqual(
      ['barbed_soul_hook', 'charged_iron_maiden', 'recoil_spring_boots', 'seam_arc_splice'],
    );
  });

  it('does not mutate the equipped list', () => {
    const equipped: SpliceId[] = ['seam_arc_splice'];
    drawSpliceChoices(equipped, fixedRng([0.3]));
    expect(equipped).toEqual(['seam_arc_splice']);
  });
});

describe('computeModifiers (design.md §2.4)', () => {
  it('returns defaults when nothing is equipped', () => {
    expect(computeModifiers([])).toEqual(DEFAULT_MODIFIERS);
  });

  it('double_edge_saw only adds the 7.5 second saw line', () => {
    expect(computeModifiers(['double_edge_saw'])).toEqual({
      ...DEFAULT_MODIFIERS,
      hasSecondSawLine: true,
    });
  });

  it('barbed_soul_hook doubles rip damage and heals 12 HP', () => {
    expect(computeModifiers(['barbed_soul_hook'])).toEqual({
      ...DEFAULT_MODIFIERS,
      ripDamageMult: 2.0,
      ripHealHp: 12,
    });
  });

  it('seam_arc_splice enables the seam arc', () => {
    expect(computeModifiers(['seam_arc_splice'])).toEqual({
      ...DEFAULT_MODIFIERS,
      seamArcEnabled: true,
    });
  });

  it('recoil_spring_boots raises backstepMult to 1.8 and turns on dodgeCritBuff', () => {
    expect(computeModifiers(['recoil_spring_boots'])).toEqual({
      ...DEFAULT_MODIFIERS,
      backstepMult: 1.8,
      dodgeCritBuff: true,
    });
  });

  it('charged_iron_maiden turns on parryAutoDischarge', () => {
    expect(computeModifiers(['charged_iron_maiden'])).toEqual({
      ...DEFAULT_MODIFIERS,
      parryAutoDischarge: true,
    });
  });

  it('superconduct_oil raises maxHeat to 1.2 and highHeatDamageMult to 1.5', () => {
    expect(computeModifiers(['superconduct_oil'])).toEqual({
      ...DEFAULT_MODIFIERS,
      maxHeat: 1.2,
      highHeatDamageMult: 1.5,
    });
  });

  it('combines two splices without interference', () => {
    expect(computeModifiers(['barbed_soul_hook', 'superconduct_oil'])).toEqual({
      ...DEFAULT_MODIFIERS,
      ripDamageMult: 2.0,
      ripHealHp: 12,
      maxHeat: 1.2,
      highHeatDamageMult: 1.5,
    });
    expect(computeModifiers(['superconduct_oil', 'barbed_soul_hook'])).toEqual(
      computeModifiers(['barbed_soul_hook', 'superconduct_oil']),
    );
  });

  it('can be passed straight to the turntable as DemoModifiers', () => {
    const forTurntable: DemoModifiers = computeModifiers(['double_edge_saw']);
    expect(forTurntable.hasSecondSawLine).toBe(true);
    expect(forTurntable.maxHeat).toBe(1.0);
  });
});
