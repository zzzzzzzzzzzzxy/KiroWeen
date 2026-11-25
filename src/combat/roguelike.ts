import { HEAT_MAX_DEFAULT } from '../config';
import type { SectorId } from '../record/sector';
import {
  SPLICE_BACKSTEP_MULT,
  SPLICE_CHOICE_COUNT,
  SPLICE_HIGH_HEAT_DAMAGE_MULT,
  SPLICE_MAX_HEAT,
  SPLICE_RIP_DAMAGE_MULT,
  SPLICE_RIP_HEAL_HP,
} from './combat-config';

export type SpliceId =
  | 'double_edge_saw'
  | 'barbed_soul_hook'
  | 'seam_arc_splice'
  | 'recoil_spring_boots'
  | 'charged_iron_maiden'
  | 'superconduct_oil';

export interface SpliceDef {
  id: SpliceId;
  name: string;
  sector: SectorId;
  effectText: string;
}

export interface SpliceModifiers {
  hasSecondSawLine: boolean;
  ripDamageMult: number;
  ripHealHp: number;
  seamArcEnabled: boolean;
  backstepMult: number;
  dodgeCritBuff: boolean;
  parryAutoDischarge: boolean;
  maxHeat: number;
  highHeatDamageMult: number;
}

export const SPLICE_DEFS: Record<SpliceId, SpliceDef> = {
  double_edge_saw: {
    id: 'double_edge_saw',
    name: '双刃链锯片',
    sector: 'attack',
    effectText: '红区新增 7.5 第二条判定线，鬼畜电锯频率翻倍。',
  },
  barbed_soul_hook: {
    id: 'barbed_soul_hook',
    name: '倒刺夺魂钩',
    sector: 'attack',
    effectText: '逆向拔刀伤害 ×2，每次命中回复 12 点生命。',
  },
  seam_arc_splice: {
    id: 'seam_arc_splice',
    name: '交界电弧贴片',
    sector: 'discharge',
    effectText: '在 9.0 红紫交界来回搓，每次越线放出 15 点闪电。',
  },
  recoil_spring_boots: {
    id: 'recoil_spring_boots',
    name: '反冲弹簧靴',
    sector: 'move',
    effectText: '逆搓后撤速度 +80%，躲开攻击后下一次顺劈或逆向拔刀伤害 ×3。',
  },
  charged_iron_maiden: {
    id: 'charged_iron_maiden',
    name: '带电铁处女',
    sector: 'parry',
    effectText: '完美弹反时热量直接充到 85%，并自动放一次过载尸电爆发。',
  },
  superconduct_oil: {
    id: 'superconduct_oil',
    name: '超导尸油',
    sector: 'attack',
    effectText: '过热上限提高到 120%，热量达到 50% 后顺劈、鬼畜电锯、逆向拔刀伤害 +50%。',
  },
};

export const SPLICE_IDS: readonly SpliceId[] = [
  'double_edge_saw',
  'barbed_soul_hook',
  'seam_arc_splice',
  'recoil_spring_boots',
  'charged_iron_maiden',
  'superconduct_oil',
];

export function drawSpliceChoices(
  equipped: readonly SpliceId[],
  rng: () => number,
): SpliceId[] {
  const pool = SPLICE_IDS.filter((id) => !equipped.includes(id));
  const count = Math.min(SPLICE_CHOICE_COUNT, pool.length);
  for (let i = 0; i < count; i++) {
    const span = pool.length - i;
    const offset = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
    const j = i + offset;
    const picked = pool[j];
    pool[j] = pool[i];
    pool[i] = picked;
  }
  return pool.slice(0, count);
}

export function computeModifiers(
  equipped: readonly SpliceId[],
): SpliceModifiers {
  const mods: SpliceModifiers = {
    hasSecondSawLine: false,
    ripDamageMult: 1.0,
    ripHealHp: 0,
    seamArcEnabled: false,
    backstepMult: 1.0,
    dodgeCritBuff: false,
    parryAutoDischarge: false,
    maxHeat: HEAT_MAX_DEFAULT,
    highHeatDamageMult: 1.0,
  };
  for (const id of equipped) {
    if (id === 'double_edge_saw') {
      mods.hasSecondSawLine = true;
    } else if (id === 'barbed_soul_hook') {
      mods.ripDamageMult = SPLICE_RIP_DAMAGE_MULT;
      mods.ripHealHp = SPLICE_RIP_HEAL_HP;
    } else if (id === 'seam_arc_splice') {
      mods.seamArcEnabled = true;
    } else if (id === 'recoil_spring_boots') {
      mods.backstepMult = SPLICE_BACKSTEP_MULT;
      mods.dodgeCritBuff = true;
    } else if (id === 'charged_iron_maiden') {
      mods.parryAutoDischarge = true;
    } else if (id === 'superconduct_oil') {
      mods.maxHeat = SPLICE_MAX_HEAT;
      mods.highHeatDamageMult = SPLICE_HIGH_HEAT_DAMAGE_MULT;
    }
  }
  return mods;
}
