/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import type { EnemyId } from '../combat/enemy';
import type { SectorId } from '../record/sector';
import { MODEL_STYLE } from '../tuning';
import backdropRaw from './backdrop.ts?raw';
import battleViewRaw from './battle-view.ts?raw';
import combatHudRaw from './combat-hud.ts?raw';
import {
  colorDeltaE76,
  colorDistanceRgb,
  contrastRatio,
  LINE_WIDTHS,
  PALETTE,
} from './palette';
import rendererRaw from './renderer.ts?raw';
import splicePickerRaw from './splice-picker.ts?raw';
import turntableViewRaw from './turntable-view.ts?raw';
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
    'backdrop.ts': backdropRaw,
    'battle-view.ts': battleViewRaw,
    'combat-hud.ts': combatHudRaw,
    'renderer.ts': rendererRaw,
    'splice-picker.ts': splicePickerRaw,
    'turntable-view.ts': turntableViewRaw,
    'zombie-frames.ts': zombieFramesRaw,
  };

  it('removes hex color literals and shadowBlur from guarded render files', () => {
    for (const [name, source] of Object.entries(guardedFiles)) {
      expect(source, name).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
      expect(source, name).not.toContain("'#");
      expect(source, name).not.toContain('"#');
      expect(source, name).not.toContain('shadowBlur');
    }
  });

  it('uses PALETTE.sectors instead of sector.ts color in UI and turntable views', () => {
    for (const [name, source] of Object.entries({
      'turntable-view.ts': turntableViewRaw,
      'combat-hud.ts': combatHudRaw,
      'splice-picker.ts': splicePickerRaw,
    })) {
      expect(source, name).toContain('PALETTE.sectors');
      expect(source, name).not.toContain('.color');
    }
  });

  it('uses serif hudFontFamily instead of sans-serif in styled UI views', () => {
    for (const [name, source] of Object.entries({
      'combat-hud.ts': combatHudRaw,
      'splice-picker.ts': splicePickerRaw,
      'turntable-view.ts': turntableViewRaw,
    })) {
      expect(source, name).toContain('MODEL_STYLE.hudFontFamily');
      expect(source, name).not.toContain('sans-serif');
    }
  });

  it('reads unified outline width from tuning.ts', () => {
    expect(LINE_WIDTHS.outline).toBe(MODEL_STYLE.outlineWidthPx);
  });
});
