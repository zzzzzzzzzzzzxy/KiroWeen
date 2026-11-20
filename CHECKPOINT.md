# Project Checkpoint — Necro-Jockey: Scratch the Dead (v1 Demo)

**Updated at**: `2026-11-20 18:25 +08:00`  
**Branch / Worktree**: `continue_project_planning`  
**Status**: **M1 (Stage 1) Complete & Verified**; ready for M2 (Stage 2) and remaining milestones (`M3`–`M5` + `E2E`).

---

## 1. Completed & Verified: M1 (Stage 1 — Control Overhaul, 4-Sector Disc & Heat Base)

### Core & Config
- `src/config.ts`: Added `130 BPM` motor (`OMEGA_0`, `MOTOR_RAD_PER_S`, `MOTOR_MAX_DT_S`), hybrid & wheel input constants (`HYBRID_X_SCALE`, `HYBRID_Y_SCALE`, `HYBRID_EDGE_START`, `HYBRID_EDGE_SPAN`, `WHEEL_SENSITIVITY_PX`, `WHEEL_RELEASE_MS`), 4-sector thresholds, damage/heat/burnout constants, and shared audio/UI constants (`SHAKE_PX`, `POP_MS`, `SONG_URL`, etc.), preserving legacy Day 1 exports (`WALK_FRAMES`, `INTERP_MAX_GAP_MS`, `LOCK_EPS_MS`).
- `src/record/sector.ts`: Added `DEMO_SECTORS`, `SectorId`, `sectorIdOfFrame`, `getSectorSpec`, preserving `BONE_SAW_SECTOR`.
- `src/core/game-state.ts` & `src/core/game-state.test.ts`: Implemented `HeatState`, `ActionEvent`, `DemoModifiers`, `tickMotor`, `applyDemoRotation`, `computeIsParrying`, `endGrab`, while keeping legacy lockframe `applyRotation` / `conformance.test.ts` invariants green.

### Hybrid Input & Audio Sync
- `src/input/turntable-input.ts` & `src/input/turntable-input.test.ts`: Full lower-screen grab (`y >= layout.bfH`, respecting `canGrab`), `computeHybridDeltaTheta`, `computeWheelDeltaTheta` + `140ms` auto-release.
- `public/scratch-processor.js`: Added silent `{ type: 'sync', pos }` handler resetting `readPos = targetPos = msg.pos`, `gate = 0`.
- `src/audio/song.ts` & `src/audio/audio-engine.ts`: Decoupled from `slice-config.ts`; added `playMusic` / `stopMusic` looping from `EXCERPT_OFFSET_S`, `syncTarget`, `workletSyncCount`, and `masterNode` getter.
- `src/slice/slice-config.ts`: Re-exports shared constants from `../config` so legacy `src/slice/*.test.ts` remain green until M4 retires `src/slice/`.

### Stage 1 Render, Debug & Main Loop
- `src/render/turntable-view.ts`: 4-color sectors (`0–4` green, `5–6` blue, `7–8` red, `9–11` purple), `7.0` / `7.5` / `9.0` / `6.2` lines, active parry highlight, fixed 12 o'clock needle + pointer tip, center circular heat thermometer (`75%–99%` sweet-spot band, center `%` / `烧断` readout).
- `src/render/zombie-frames.ts`: Added Parry shield arc and burnout smoke effects.
- `src/render/damage-numbers.ts`: Decoupled from `src/slice/*`; added `spawnText`.
- `src/render/renderer.ts`: Decoupled from `src/slice/*`; added Stage 1 top-left sector/heat telemetry strip (`getTopHudRects`), non-overlapping mute button (`getMuteButtonRect`), and Stage 1 bottom hint.
- `src/debug/hud.ts` & `src/debug/autoscratch.ts`: Updated for Stage 1 motor/heat/4-sector telemetry and horizontal-primary auto-scratch modes (`forward`, `reverse`, `baby`, `draw-slash`, `overload`), clamping `DebugHud` width/y to avoid narrow-screen overlap.
- `src/main.ts`: Wired `tickMotor`, `applyDemoRotation`, `syncTarget` + looping music, `canGrab`, `NjDebugSnapshot` on `window.__nj.snapshot()`, and removed all `JUDGE_POINTS` / `EARLY_PENALTY` / `RoundState` gameplay execution.

### M1 Verification Results
- `npm test` (`vitest run`): **11/11 test files, 68/68 tests PASS** (including `verification/lockframe/conformance.test.ts`, `src/core/game-state.test.ts`, `src/input/turntable-input.test.ts`).
- `npm run build` (`tsc --noEmit && vite build`): **PASS** (exit code 0).
- Headless Chromium (`vite preview` + Playwright) on **`1280×720` (desktop)** & **`390×844` (mobile)**:
  - Motor auto-rotation (`~3.403 rad/s`), hold-to-freeze, release-to-resume, full lower-screen grab, mute button exclusion, desktop `wheel` + `140ms` release, Parry (`5–6`), Reverse Draw (`7.8 -> 6.2`), Chainsaw, `75%+` Overload Discharge (`9.0`), Burnout (`1.0` -> `1500ms` -> `0`), zero console/page errors, zero external requests.
  - Real-clock audio check: `/audio/in-a-heartbeat.mp3` HTTP `200`, `audioState = running`, `workletSyncCount = 1`, `audioDriftFrames = 0`, `peakDbfs = -1.67 dBFS (< 0)`.
- Protected files check: `.kiro/`, `verification/`, `package.json`, `package-lock.json`, `.gitignore` untouched.

---

## 2. In Progress (Paused E2E Testing Track)
- `TEST_INFRA.md` and `tests/e2e/` (`__init__.py`, `harness.py`, `actions.py`, `assertions.py`, `data_tier1.py`) are in place from earlier work; remaining E2E scripts (`test_tier1_features.py`, `data_tier2..4.py`, `test_tier2..4_*.py`, `run_e2e.py`, `TEST_READY.md`) remain to be completed.

---

## 3. Remaining Milestones
- **M2 (Stage 2)**: Real battlefield combat engine (`src/combat/enemy.ts`, `enemy.test.ts`), spatial `attackRangePx`, Zombie `100 HP`, Wave 1–3 enemy AI (Church Penitent / Silver Shieldbearer / Guillotine Executioner), telegraphs & silhouettes in `renderer.ts` / `layout.ts` / `main.ts`.
- **M3 (Stage 3)**: Inter-wave Roguelike 3-choose-1 (`src/combat/roguelike.ts`, `roguelike.test.ts`, `src/render/splice-picker.ts`), all 6 patches integrated into `game-state.ts`, `enemy.ts`, `turntable-view.ts`, `main.ts`.
- **M4 (Stage 4)**: 5 procedural Web Audio SFX (`src/audio/combat-sfx.ts`), VFX pools (`src/render/vfx.ts`), full HUD & Victory/Defeat end-screen with CC BY 4.0 credit and `1000ms`-guarded 1-click restart (`src/render/combat-hud.ts`), and retiring legacy `src/slice/{chart,scoring,round}`.
- **M5 (Final)**: Full E2E suite execution (`Tiers 1–4`, 360 cases across `1280×720` & `390×844`) + Tier 5 adversarial hardening & final acceptance verification.
