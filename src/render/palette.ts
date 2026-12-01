import type { EnemyPhase } from '../combat/enemy';
import type { SectorId } from '../record/sector';
import { MODEL_STYLE } from '../tuning';

export const PALETTE = {
  ink: '#14100c',
  bone: '#efe4c8',
  boneBright: '#fff7e6',
  metal: '#505450',
  metalMid: '#7d7f76',
  metalLight: '#c8c2b0',
  gold: '#c9a227',
  goldDark: '#9e7a14',
  blood: '#5a1414',
  bloodBright: '#9c2a1f',
  bloodEdge: '#a82218',
  mossDark: '#434f33',
  moss: '#63734a',
  mossLight: '#9fb07e',
  linen: '#584a3c',
  linenDark: '#3b2f26',
  linenLight: '#7b6b59',
  wood: '#4a3524',
  woodDark: '#2e2015',

  battlefield: {
    skyTop: '#e8dcc0',
    skyBottom: '#c9b48a',
    ground: '#3b2a1c',
    groundLine: '#120c08',
    groundShadow: 'rgba(20, 16, 12, 0.28)',
    groundHatch: 'rgba(18, 12, 8, 0.45)',
    hintText: '#d6c8a8',
  },

  backdrop: {
    distantFillLight: '#ddd0b2',
    distantFillMid: '#cbb890',
    distantFillDark: '#b39d73',
    distantSilhouette: '#9a8460',
    distantStroke: '#8f7b5d',
    distantHatch: 'rgba(122, 102, 74, 0.34)',
    stainedGlassRose: 'rgba(156, 72, 62, 0.32)',
    stainedGlassBlue: 'rgba(66, 102, 134, 0.32)',
    stainedGlassGold: 'rgba(182, 146, 62, 0.32)',
    silverGateTint: '#cfc7b4',
    silverGateBar: '#9e8a6b',
    gallowsWood: '#9e8a6b',
    gallowsBlade: '#cfc8b6',
    gallowsBladeEdge: '#a66559',
    moonFill: '#f5edd6',
    moonCrater: '#d4c39d',
  },

  turntable: {
    base: '#1b1510',
    hatch: '#2e241b',
    disc: '#2a211a',
    discRim: '#4a3a2d',
    groove: '#3a2e24',
    centerHub: '#9c2a1f',
    sectorDivider: '#14100c',
    sectorHatch: 'rgba(20, 16, 12, 0.34)',
    parryHighlight: '#78b7e8',
    frameText: '#efe4c8',
    hitBoundary: '#e05347',
    dischargeBoundary: '#c48de6',
    ripTrigger: '#e6a23c',
    spliceMarkFill: '#f0c43c',
    needleDefault: '#fff7e6',
    needleParry: '#78b7e8',
    needleBurnout: '#e05347',
    heatTrack: '#14100c',
    heatNormal: '#c9a227',
    heatSweetTick: '#f0c43c',
    heatSweetRange: 'rgba(201, 162, 39, 0.34)',
    heatSweetActive: '#b983d9',
    heatMaxTick: '#e05347',
    heatBurnoutOn: '#e05347',
    heatBurnoutOff: '#5a1414',
    hubText: '#fff7e6',
    hubBurnoutText: '#f7b2a8',
    hubSweetText: '#ead6f7',
    hubMarker: '#efe4c8',
  },

  sectors: {
    move: '#5f7a3a',
    parry: '#356692',
    attack: '#9c2a1f',
    discharge: '#6f3c7d',
  } satisfies Record<SectorId, string>,

  enemies: {
    penitent: {
      primary: '#584a3c',
      hood: '#3b2f26',
      trim: '#7b6b59',
      rope: '#9e7a14',
      visor: '#14100c',
      faceShadow: '#241b15',
      eyeGlint: '#efe4c8',
      haft: '#4a3524',
      metal: '#505450',
      metalEdge: '#c8c2b0',
      bloodAccent: '#7d2219',
    },
    shield_knight: {
      primary: '#505450',
      armorDark: '#393c39',
      armorLight: '#6e726b',
      helm: '#585c57',
      crest: '#7d2219',
      visor: '#14100c',
      shieldBody: '#636861',
      shieldRim: '#d4cfc0',
      shieldCross: '#b7b2a2',
      shieldGlint: '#fff7e6',
      shieldBroken: '#3e3d3a',
      shieldBrokenEdge: '#6e6a60',
      haft: '#4a3524',
    },
    executioner: {
      primary: '#5a1414',
      robeLight: '#781d18',
      hood: '#1c1410',
      belt: '#c9a227',
      buckle: '#e8d27d',
      eyeSlit: '#efe4c8',
      haft: '#4a3524',
      blade: '#88867c',
      bladeEdge: '#9c2a1f',
    },
    fallback: '#584a3c',
  },

  zombie: {
    flesh: '#7c8b64',
    fleshShadow: '#5e6b4a',
    coat: '#434f33',
    coatTrim: '#596745',
    trousers: '#353e29',
    boot: '#241c15',
    headphone: '#14100c',
    headphoneCup: '#3b2f26',
    headphoneRim: '#c9a227',
    eye: '#b91c1c',
    sawHandle: '#4a3524',
    sawBlade: '#88867c',
    sawBladeActive: '#a82218',
    sawEdge: '#efe4c8',
    burnoutArm: '#3f3530',
    burnoutBlade: '#4a4742',
    parryArc: '#356692',
    parryHighlight: '#7db8e8',
    flashAura: 'rgba(156, 42, 31, 0.35)',
  },

  status: {
    flashFill: '#fff8e7',
    flashAccent: '#efe4c8',
    stunStarFill: '#78b7e8',
    stunOrbitStroke: '#356692',
    vulnerableCrack: '#f0c43c',
    vulnerableCrackShadow: '#14100c',
    parryRing: '#4f8cc9',
    shatterRing: '#78b7e8',
  },

  aoe: {
    columnTop: 'rgba(156, 42, 31, 0)',
    columnBottomRgb: '156, 42, 31',
    zoneFill: 'rgba(156, 42, 31, 0.28)',
    progressFill: 'rgba(156, 42, 31, 0.5)',
    border: '#9c2a1f',
    ticks: '#efe4c8',
    pillBg: 'rgba(20, 16, 12, 0.92)',
    pillText: '#efe4c8',
  },

  heal: {
    groundFill: 'rgba(63, 122, 68, 0.28)',
    groundStroke: '#3f7a44',
    auraFill: 'rgba(63, 122, 68, 0.16)',
    auraStroke: '#2d5c32',
    progressStroke: '#65a35e',
    nodeFill: '#cfe3b4',
  },

  hud: {
    panelBg: '#efe4c8',
    panelBorder: '#14100c',
    panelText: '#14100c',
    bossAccent: '#9c2a1f',
    waveAccent: '#14100c',
    hpTrack: '#14100c',
    hpHealthy: '#5f7a3a',
    hpMid: '#b88e1e',
    hpLow: '#9c2a1f',
    hpText: '#fff7e6',
    hpTextShadow: '#14100c',
    barTrack: '#14100c',
    barBorder: '#14100c',
    enemyHpFill: '#9c2a1f',
    shieldFill: '#fffaf0',
    shieldBrokenBorder: '#6e6a60',
    windupMeleeFill: '#d4a21a',
    windupMeleeBorder: '#14100c',
    windupAoeFill: '#9c2a1f',
    windupAoeBorder: '#14100c',
    enemyPillBg: 'rgba(20, 16, 12, 0.88)',
    enemyPillBorder: '#14100c',
    enemyNameText: '#efe4c8',
    nameplateBg: '#efe4c8',
    nameplateBossBg: '#f4e8cd',
    nameplateBorder: '#14100c',
    nameplateText: '#14100c',
    nameplateBossAccent: '#9c2a1f',
    bannerBg: '#efe4c8',
    bannerInnerBorder: '#7b6b59',
    bannerWaveBg: '#14100c',
    bannerWaveText: '#efe4c8',
    bannerBossBg: '#9c2a1f',
    bannerBossText: '#fff7e6',
    bannerTitleText: '#14100c',
    badgeBorder: '#14100c',
    badgeInnerBorder: 'rgba(239, 228, 200, 0.42)',
    badgeReadyBorder: '#f0c43c',
    badgeReadyOverlay: 'rgba(255, 247, 230, 0.24)',
    badgeText: '#fff7e6',
    badgeTextShadow: '#14100c',
    phaseColors: {
      approaching: '#d6c8a8',
      idle_ready: '#d6c8a8',
      windup_melee: '#e6b830',
      windup_aoe: '#e05347',
      channel_heal: '#78b86e',
      stunned: '#78b7e8',
      vulnerable: '#e6b830',
    } satisfies Record<EnemyPhase, string>,
    fallbackBg: 'rgba(20, 16, 12, 0.85)',
    fallbackText: '#efe4c8',
    burnoutStroke: '#9c2a1f',
    burnoutText: '#e05347',
    parryAccent: '#78b7e8',
    sweetText: '#d4b4f0',
    neutralBorder: '#584a3c',
  },

  picker: {
    overlayBg: 'rgba(20, 16, 12, 0.8)',
    headerTitle: '#efe4c8',
    headerSubtitle: '#c9b48a',
    cardBg: '#efe4c8',
    cardBorder: '#14100c',
    cardInnerRule: '#7b6b59',
    tagText: '#fff7e6',
    titleText: '#14100c',
    bodyText: '#3b2f26',
  },

  modal: {
    backdrop: 'rgba(20, 16, 12, 0.68)',
    panelBg: '#efe4c8',
    panelBorder: '#14100c',
    panelInnerBorder: '#7b6b59',
    victoryAccent: '#434f33',
    defeatAccent: '#9c2a1f',
    rowLabel: '#584a3c',
    rowValue: '#14100c',
    rowDivider: 'rgba(88, 74, 60, 0.25)',
    creditText: '#584a3c',
    btnUnlockedBg: '#434f33',
    btnUnlockedBorder: '#14100c',
    btnUnlockedText: '#fff7e6',
    btnLockedBg: '#c9b48a',
    btnLockedBorder: '#584a3c',
    btnLockedText: '#584a3c',
  },
} as const;

export const LINE_WIDTHS = {
  outline: MODEL_STYLE.outlineWidthPx,
  detail: MODEL_STYLE.detailLineWidthPx,
  hatch: MODEL_STYLE.hatchLineWidthPx,
  bladeHighlight: MODEL_STYLE.bladeHighlightWidthPx,
  weakCrack: MODEL_STYLE.weakCrackWidthPx,
  weakCrackShadow: MODEL_STYLE.weakCrackShadowWidthPx,
  hudBorder: MODEL_STYLE.hudBoxBorderWidthPx,
  barOutline: MODEL_STYLE.barOutlineWidthPx,
  aoeBorder: MODEL_STYLE.aoeBorderWidthPx,
  aoeTicks: MODEL_STYLE.aoeTicksWidthPx,
  auraOutline: MODEL_STYLE.auraOutlineWidthPx,
  auraProgress: MODEL_STYLE.auraProgressWidthPx,
  parryRing: MODEL_STYLE.parryRingWidthPx,
  shatterRing: MODEL_STYLE.shatterRingWidthPx,
  thin: 1,
} as const;

export function rgbaWithAlpha(rgbCsv: string, alpha: number): string {
  return `rgba(${rgbCsv}, ${alpha})`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function colorDistanceRgb(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function rgbToLab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.0;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function colorDeltaE76(hexA: string, hexB: string): number {
  const [l1, a1, b1] = rgbToLab(hexA);
  const [l2, a2, b2] = rgbToLab(hexB);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
