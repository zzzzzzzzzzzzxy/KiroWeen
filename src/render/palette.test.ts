/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import type { EnemyId } from '../combat/enemy';
import type { SectorId } from '../record/sector';
import { MODEL_STYLE } from '../tuning';
import battleViewRaw from './battle-view.ts?raw';
import {
  colorDeltaE76,
  colorDistanceRgb,
  contrastRatio,
  LINE_WIDTHS,
  PALETTE,
} from './palette';
import rendererRaw from './renderer.ts?raw';
import zombieFramesRaw from './zombie-frames.ts?raw';

describe('palette: sector colors', () => {
  const sectorIds: readonly SectorId[] = ['move', 'parry', 'attack', 'discharge'];

  it('defines one color per SectorId', () => {
    expect(Object.keys(PALETTE.sectors).sort()).toEqual([...sectorIds].sort());
  });

  it('keeps all four sector colors perceptually distinct pairwise', () => {
    for (let i = 0; i < sectorIds.length; i++) {
      for (let j = i + 1; j < sectorIds.length; j++) {
        const a = PALETTE.sectors[sectorIds[i]];
        const b = PALETTE.sectors[sectorIds[j]];
        expect(colorDistanceRgb(a, b)).toBeGreaterThanOrEqual(60);
        expect(colorDeltaE76(a, b)).toBeGreaterThanOrEqual(30);
      }
    }
  });
});

describe('palette: foreground contrast against G-54 background', () => {
  const enemyIds: readonly EnemyId[] = ['penitent', 'shield_knight', 'executioner'];
  const skyColors = [PALETTE.battlefield.skyTop, PALETTE.battlefield.skyBottom];

  it('gives each enemy primary color >= 3:1 contrast against both G-54 sky stops', () => {
    for (const id of enemyIds) {
      const primary = PALETTE.enemies[id].primary;
      for (const bg of skyColors) {
        expect(contrastRatio(primary, bg)).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('gives ink outline and zombie coat >= 3:1 contrast against both G-54 sky stops', () => {
    for (const fg of [PALETTE.ink, PALETTE.zombie.coat]) {
      for (const bg of skyColors) {
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(3);
      }
    }
  });
});

describe('palette: styling centralization', () => {
  const guardedFiles: Record<string, string> = {
    'battle-view.ts': battleViewRaw,
    'zombie-frames.ts': zombieFramesRaw,
    'renderer.ts': rendererRaw,
  };

  it('removes hex color literals and shadowBlur from guarded render files', () => {
    for (const [name, source] of Object.entries(guardedFiles)) {
      expect(source, name).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
      expect(source, name).not.toContain("'#");
      expect(source, name).not.toContain('"#');
      expect(source, name).not.toContain('shadowBlur');
    }
  });

  it('reads unified outline width from tuning.ts', () => {
    expect(LINE_WIDTHS.outline).toBe(MODEL_STYLE.outlineWidthPx);
  });
});
