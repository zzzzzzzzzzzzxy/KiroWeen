# Project: Necro-Jockey: Scratch the Dead (《搓盘赶尸人：死灵黑胶》)

**Target**: Full 60–90s Playable Action-Roguelike Hackathon Demo (Stages 1–4)
**Authoritative Sources**:
- `.agents/teamwork/ORIGINAL_REQUEST.md`
- `docs/necro-jockey-demo/README.md`
- `docs/necro-jockey-demo/requirements.md` (`R-S1`–`R-S4`)
- `docs/necro-jockey-demo/design.md`

---

## Architecture

- **Upper Screen (`bfH = round(0.58 * H)`)**: Real 1v1 Canvas 2D combat arena (`zombie.hp = 100`, `zombie.x ∈ [xMin, xMax]` vs single active wave enemy/Boss to the right, `attackRangePx ≈ 0.36 * Hz`), top HUD (`Wave 1/3`, `2/3`, `BOSS`, Zombie HP bar, equipped-patch badges), enemy telegraphs (yellow windup bar, white shield bar, green chant circle, red ground AoE ring `centerX ± 70px`), VFX pools, and modal overlays (inter-wave 3-choose-1 patch draft, victory/defeat end-screen with CC BY 4.0 credit & 1s-guarded restart).
- **Lower Screen (`y >= bfH`)**: Constant-speed `130 BPM` (`ω0 = (130/240)*2π ≈ 3.4034 rad/s`) turntable motor with full lower-screen grab (`y >= bfH` minus standalone buttons), hybrid horizontal-primary + edge-tangential touch/mouse gesture, and desktop `wheel` trackpad scratching (`140ms` auto-release).
- **12-Frame 4-Sector Disc & Heat Loop**:
  - Frames `0–4` (`move`, `#2ea043` Green): advance (`+1.0 * stridePx`) / retreat (`-0.7 * stridePx * backstepMult`).
  - Frames `5–6` (`parry`, `#388bfd` Blue): active Parry Stance when `grabbing && (|ω| < 0.5 || timeInSectorMs <= 150)`.
  - Frames `7–8` (`attack`, `#da3633` Red): Cleave (`7.0` forward, `12` dmg), Chainsaw (`7.0` / `7.5` rapid oscillation, `lockMs = 50`, `6` dmg), Reverse Draw-Slash (`T >= 7.8` arm -> continuous pull `T <= 6.2`, `30` dmg + Shield Break). Raises `heat` (`+0.16 * |Δθ|`). Hitting `maxHeat` (`1.0`, or `1.2` with Patch #6) triggers `1500ms` Tendon Burnout lockout (red attacks disabled, `heat -> 0` on end).
  - Frames `9–11` (`discharge`, `#8957e5` Purple): `3x` heat cooling (`0.75 * dt`); crossing `8 -> 9` (`9.0`) with `heat ∈ [0.75, maxHeat)` fires Overload Necro-Lightning Burst (`45` ranged dmg + `1.0s` paralyze, `heat -> 0`).
- **Audio Architecture**: Existing `AudioEngine.master` (`DynamicsCompressorNode` -> `AnalyserNode`, `peakDbfs < 0 dBFS`) hosts `in-a-heartbeat.mp3` playback, `AudioWorklet` (`scratch-processor.js` extended with silent pointer `sync`), and 5 procedural Web Audio combat SFX (`combat-sfx.ts`). Zero external network requests, zero new npm packages.
- **Read-Only & Compatibility Invariants**: `.kiro/` and `verification/` remain untouched. `verification/lockframe/conformance.test.ts` remains green via backward-compatible core lockframe exports (`BONE_SAW_SECTOR`, `WALK_FRAMES`, `INTERP_MAX_GAP_MS`, `LOCK_EPS_MS`, and legacy `applyRotation(s, dTheta, time)` signature).

---

## Feature Inventory

Every feature from `requirements_inventory.md` (31 total) is assigned to a milestone below:

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | `130 BPM` Constant-Speed Motor | Auto-rotates clockwise at `ω0 = (130/240)*2π` when `playing && !grabbing && !draftPaused` (`BAR_MS = 1846.15ms`) | M1 | `R-S1.1` |
| 2 | Instant Clutch Brake & Resume | Holding (`grabbing=true`) disconnects motor (`ω=0` if still); release resumes `ω0`; silent Worklet `sync` on grab | M1 | `R-S1.1` |
| 3 | Full Lower-Screen Hitbox | Removes `0.45R~0.83R` ring restriction; `y >= bfH` (excluding standalone buttons) grabs turntable | M1 | `R-S1.2` |
| 4 | Horizontal / Tangential Hybrid Gesture | Primary `Δx / (0.45R)` + edge-weighted `Δy` formula; no center dead-zone jump | M1 | `R-S1.2` |
| 5 | Desktop Trackpad `wheel` Scratching | `wheel` input drives `Δθ`, enters transient grab, auto-releases after `140ms` idle | M1 | `R-S1.2` |
| 6 | 4-Sector 12-Frame Disc & Top Stylus | `0–4` Green, `5–6` Blue, `7–8` Red, `9–11` Purple with fixed 12 o'clock stylus | M1 | `R-S1.3` |
| 7 | Green Sector: Iron-Boot March (`0~4`) | Forward `+1.0 * stridePx/frame`, reverse `-0.7 * stridePx/frame`, clamped `[xMin, xMax]` | M1 | `R-S1.3` |
| 8 | Blue Sector: Bone-Saw Guard (`5~6`) | Parry Stance active when `frameIndex ∈ {5,6} && grabbing && (\|ω\| < 0.5 \|\| entryElapsed <= 150ms)` | M1 | `R-S1.3` |
| 9 | Red Sector: Cleave (`7~8`) | Forward crossing `7.0` deals `12` base dmg (blocked on burnout) | M1 | `R-S1.3` |
| 10 | Red Sector: Frenzy Chainsaw (`7~8`) | Rapid oscillation across `7.0` (`lockMs = 50ms`) deals `6` base dmg (`15–20 Hits/s`) | M1 | `R-S1.3` |
| 11 | Red Sector: Reverse Draw-Slash (`8->6`) | Arm at `T >= 7.8`, continuous pull to `T <= 6.2` deals `30` base dmg + Shield Break | M1 | `R-S1.3` |
| 12 | Purple Sector: Galvanic Cooling (`9~11`) | `heat` cools at `3x` normal rate (`0.75 * dt`) inside frames `9–11` | M1 | `R-S1.3` |
| 13 | Purple Sector: Overload Lightning Burst | Forward `9.0` entry with `heat ∈ [0.75, maxHeat)` resets `heat = 0`, fires `45` ranged dmg + `1.0s` paralyze | M1 (state) + M2 (enemy hit) + M4 (VFX/SFX) | `R-S1.3` |
| 14 | Friction Heat & Thermometer Arc | Heating `0.16 * \|Δθ\|` in red; cooling `0.25*dt` in `0~6`, `0.05*dt` idle in `7~8`, `0.75*dt` in `9~11`; center ring arc + `75%–99%` band | M1 | `R-S1.4` |
| 15 | Tendon Burnout Penalty (`100%` / `120%`) | `heat >= maxHeat` locks red attacks & draw-slash for `1500ms`, resets `heat = 0` after | M1 (lockout) + M4 (smoke/SFX) | `R-S1.4` |
| 16 | Remove Legacy Rhythm Judgement | Remove Day 2's 22 `JUDGE_POINTS` and `early` (`-5`) penalty from gameplay | M1 (active gameplay) + M4 (final `src/slice/` cleanup) | `R-S1.5` |
| 17 | Zombie HP & Spatial Attack Range | Zombie `100 HP` (max `100`); melee requires `enemy.x - zombie.x <= attackRangePx`; out-of-range whiffs (`MISS`, 0 dmg) | M2 | `R-S2.1` |
| 18 | Wave 1: Church Penitent (`HP = 200`) | Approaches; every `3.5s` winds up `800ms` yellow hammer (`15` dmg); Parry -> `0` dmg, `1500ms` stun, `1.5x` vuln, `-0.30` heat | M2 | `R-S2.2` |
| 19 | Wave 2: Silver Heavy Shieldbearer (`380/100`) | `100` white shield: Cleave/Chainsaw deal `1` dmg; Overload Burst deals full dmg; Reverse Draw shatters shield (`->0`) + `800ms` stagger; melee hammer (`18` dmg) | M2 | `R-S2.3` |
| 20 | Shieldbearer Holy Chant Heal | Post-break every `5.0s`, channels `2.5s` green heal (`20 HP/s`), interrupted by `40` cum. dmg or Overload Burst | M2 | `R-S2.3` |
| 21 | Wave 3 Boss: Guillotine Executioner (`750`) | Double `700ms` hammer (`18` dmg each, parryable) -> `1000ms` unblockable ground red ring (`centerX ± 70px`, `35` dmg) -> `2500ms` `1.25x` vulnerable phase | M2 | `R-S2.4` |
| 22 | Inter-Wave 3-Choose-1 Card Draft | Wave 1 & 2 defeat pauses motor/battle, shows 3 unique patch cards; picking equips patch, heals `+30 HP` (cap `100`), starts next wave | M3 | `R-S3.1` |
| 23 | Patch #1: 【双刃链锯片】 | Adds secondary red line at `7.5`, doubling chainsaw hits (`30+ Hits/s`) | M3 | `R-S3.2` |
| 24 | Patch #2: 【倒刺夺魂钩】 | Reverse Draw-Slash `×2` dmg (`30 -> 60`) and heals `+12 HP` (cap `100`) on enemy hit | M3 | `R-S3.2` |
| 25 | Patch #3: 【交界电弧贴片】 | Crossing `9.0` seam triggers `15` dmg mini-lightning (`120ms` cooldown) without `75%` heat | M3 | `R-S3.2` |
| 26 | Patch #4: 【反冲弹簧靴】 | `0~4` retreat speed `+80%` (`1.8x`); evading attack grants 【蓄势】 (`×3.0` on next Cleave/Draw-Slash) | M3 | `R-S3.2` |
| 27 | Patch #5: 【带电铁处女】 | Perfect Parry sets `heat = 0.85` and fires free Overload Burst (`45` dmg + `1.0s` paralyze) instead of `-0.30` heat | M3 | `R-S3.2` |
| 28 | Patch #6: 【超导尸油】 | Raises burnout cap to `1.20`; while `heat >= 0.50`, all Cleave/Chainsaw/Draw-Slash deal `×1.5` dmg | M3 | `R-S3.2` |
| 29 | 5 Procedural Combat SFX | Web Audio synthesized Parry (*CLANG*), Shield Deflect (*TINK*), Shield Shatter, Overload Burst, Burnout steam on `AudioEngine.master`, `peakDbfs < 0 dBFS` | M4 | `R-S4.1` |
| 30 | Disc & Battlefield VFX | Friction sparks, zigzag lightning from stylus to enemy, shield-shatter/smoke particles, enemy silhouettes & telegraphs, patch edge dots | M4 | `R-S4.2` |
| 31 | Top HUD, End-Screen & 1-Click Restart | Wave badge, Zombie HP bar, patch badges; Victory/Defeat stats + CC BY 4.0 credit + `1s`-guarded restart without reload | M4 | `R-S4.2` |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|--------------|--------|
| M1 | Stage 1: Motor, 4-Sector State, Heat & Hybrid Input | `scratch-processor.js` silent sync, `config.ts`, `core/game-state.ts`, `record/sector.ts`, `input/turntable-input.ts`, `audio/{audio-engine,song}.ts`, `render/turntable-view.ts`, Stage 1 loop wiring in `main.ts`, remove Day 2 `JUDGE_POINTS`/`EARLY_PENALTY`, keep `conformance.test.ts` green, setup gitignored `node_modules` | none | PLANNED |
| E2E | E2E Testing Track (Tiers 1–4) | Independent opaque-box E2E test suite (Python Playwright + Chromium) covering all 31 features across Tiers 1–4 at `1280×720` & `390×844`; publishes `TEST_INFRA.md` & `TEST_READY.md` | none | PLANNED |
| M2 | Stage 2: Combat Engine, 3-Wave AI & Battlefield Render | `combat/enemy.ts`, `combat/enemy.test.ts`, `render/{layout,renderer,zombie-frames,damage-numbers}.ts`, wire Stage 2 combat loop in `main.ts` | M1 | PLANNED |
| M3 | Stage 3: Inter-Wave Roguelike Patches & Draft UI | `combat/roguelike.ts`, `combat/roguelike.test.ts`, `render/splice-picker.ts`, integrate `SpliceModifiers` in `core/game-state.ts`, `combat/enemy.ts`, `render/turntable-view.ts`, `main.ts` | M1, M2 | PLANNED |
| M4 | Stage 4: Combat SFX, VFX, HUD & Complete Loop | `audio/combat-sfx.ts`, `audio/combat-sfx.test.ts`, `render/vfx.ts`, `render/combat-hud.ts`, full `main.ts` & `debug/` integration, retire legacy `slice/{chart,scoring,round}` | M1, M2, M3 | PLANNED |
| M5 | Final Milestone: E2E Pass (Tiers 1–4) & Tier 5 Hardening | Phase 1: pass 100% E2E tests after `TEST_READY.md`; Phase 2: white-box adversarial coverage hardening (`Challenger -> Worker -> Reviewer`) | M1, M2, M3, M4, E2E | PLANNED |

---

## Interface Contracts

### 1. Core State & 4-Sector Action Contract (`src/core/game-state.ts` & `src/record/sector.ts`)
- **Backward Compatibility for Read-Only `verification/lockframe/conformance.test.ts`**:
  - Keep `WALK_FRAMES`, `INTERP_MAX_GAP_MS`, `LOCK_EPS_MS` exported in `src/config.ts`.
  - Keep `BONE_SAW_SECTOR` exported in `src/record/sector.ts` with `framesPerRevolution: 12`, `keyframeHitboxes[0].boundary: 7`, `keyframeHitboxes[0].lockMs: 50`.
  - Keep `createGameState`, `beginGrab`, `setBounds`, `applyRotation(s, dTheta, time)` returning `HitEvent[]` and satisfying invariants `P1`–`P6` on legacy state fields (`theta`, `T`, `frameIndex`, `x`, `hitsNormal`, `hitsCrit`, `hitTimes`, `lastHitTime`).
- **Demo 4-Sector & Heat Extensions (`GameState` / `HeatState` / `ActionEvent`)**:
  - `HeatState`: `{ heat: number; maxHeat: number; burnoutUntilMs: number }`.
  - `ActionEventType`: `'slash' | 'saw' | 'rip' | 'discharge' | 'seam_arc' | 'burnout'`.
  - `ActionEvent`: `{ type: ActionEventType; time: number; baseDamage: number; isCrit: boolean; isRanged: boolean; shattersShield: boolean }`.
  - `tickMotor(state, dt, nowMs, paused)`: when `!state.grabbing && !paused`, advances `theta += OMEGA_0 * Math.min(dt, 0.05)` (`OMEGA_0 = (130 / 240) * 2 * Math.PI`) and routes sector movement/cooling/actions cleanly.
  - `applyDemoRotation(state, dTheta, nowMs, modifiers)` (or `applyRotation` populating `state.pendingActions: ActionEvent[]` + `heat` + `isParrying` + `sawEmbedded`):
    - **Move (`0~4`)**: `walkOverlap(T0, T1, 5, 12)` -> `+1.0 * stridePx` forward, `-0.7 * stridePx * modifiers.backstepMult` reverse, clamped to `[xMin, xMax]`.
    - **Parry (`5~6`)**: `isParrying = frameIndex ∈ {5, 6} && grabbing && (|ω| < 0.5 || timeInSectorMs <= 150)`.
    - **Attack (`7~8`)**:
      - Heat gain: `heat += |dTheta| * 0.16`. If `heat >= modifiers.maxHeat`, clamp `heat = modifiers.maxHeat`, set `burnoutUntilMs = nowMs + 1500`, disarm `sawEmbedded = false`, emit `'burnout'`.
      - While `nowMs < burnoutUntilMs`: suppress all `'slash' | 'saw' | 'rip'` damage events; when `nowMs >= burnoutUntilMs` after an active burnout, reset `heat = 0`.
      - Forward `7.0` crossing (when not locked by `lockMs = 50ms`): emit `'slash'` (`12` dmg) on initial forward entry or `'saw'` (`6` dmg) on rapid oscillation across `7.0` (and `7.5` when `modifiers.hasSecondSawLine`).
      - Reverse Draw-Slash: reaching `T_mod >= 7.8` in red sector sets `sawEmbedded = true`; continuous counter-clockwise pull reaching `T_mod <= 6.2` (without advancing into purple `>= 9.0` or burning out) consumes `sawEmbedded` and emits `'rip'` (`30` base dmg, `shattersShield: true`, `isCrit: true`).
    - **Discharge (`9~11`)**:
      - Cooling: `0.75 * dt` in `9~11` (vs `0.25 * dt` in `0~6`, `0.05 * dt` idle in `7~8`).
      - Forward `9.0` crossing (`8 -> 9`) while `heat >= 0.75 && heat < modifiers.maxHeat`: resets `heat = 0`, emits `'discharge'` (`45` dmg, `isRanged: true`).
      - With `modifiers.seamArcEnabled`, crossing `9.0` in either direction with `120ms` cooldown emits `'seam_arc'` (`15` dmg, `isRanged: true`).

### 2. Hybrid Input & Audio Sync Contract (`src/input/turntable-input.ts`, `src/audio/audio-engine.ts`, `public/scratch-processor.js`)
- `turntable-input.ts` accepts `canGrab(x, y): boolean` (or `isUiHit` callback so standalone buttons & active modal overlays take priority over `y >= layout.bfH` turntable grab).
- Pointer move delta: `wEdge = clamp((|x - cx| - 0.35*R) / (0.45*R), 0, 1)`, `dTheta = dx / (0.45*R) + sign(x - cx) * (dy / (0.90*R)) * wEdge`.
- Trackpad `wheel`: `dTheta = (-e.deltaX + e.deltaY) / 220`, enters transient grab (`onGrab`) if not grabbing, resets `140ms` timer to invoke `onRelease`.
- `scratch-processor.js`: supports `{ type: 'sync', pos }` setting `readPos = targetPos = msg.pos` without opening `gate`.

### 3. Combat Engine Contract (`src/combat/enemy.ts`)
- `ZombieState`: `{ hp: number; maxHp: 100; x: number; dodgeCritReady: boolean }`.
- `EnemyState`: `{ id: 'penitent' | 'shield_knight' | 'executioner'; name: string; hp: number; maxHp: number; shield: number; maxShield: number; x: number; attackRangePx: number; phase: EnemyPhase; phaseElapsedMs: number; phaseDurationMs: number; aoeZone: { centerX: number; halfWidth: number } | null; vulnMult: number; healInterruptAccDmg: number; comboPatternIdx: number; windupStartedInRange: boolean }`.
- Spatial melee check: `inRange = (enemy.x - zombie.x) <= layout.attackRangePx` (`attackRangePx ≈ 0.36 * layout.Hz`). Melee events (`slash`, `saw`, `rip`) out of range whiff (`0` dmg, `'whiff'` feedback). `discharge` and `seam_arc` ignore range.
- Wave specifics:
  - Wave 1 `penitent`: `200 HP / 0 Shield`, `3.5s` idle -> `800ms` windup (`15` dmg). Parry -> `0` dmg taken, `1500ms` `stunned` (`vulnMult = 1.5`), `-0.30` heat (or Patch #5: `heat = 0.85` + free Overload Burst keeping `heat = 0.85`).
  - Wave 2 `shield_knight`: `380 HP / 100 Shield`, `3.5s` idle -> `800ms` windup (`18` dmg). While `shield > 0`, `slash`/`saw` deal `1` shield/HP deflect (`'deflect'` feedback); `rip` shatters `shield -> 0` + `800ms` `stunned` (`'shatter'` feedback); `discharge` deals full `45` dmg (absorbs remaining shield + overflows to HP, or full mixed dmg); post-break every `5.0s` channels `2.5s` `channel_heal` (`+20 HP/s`, interrupted by `40` cumulative damage or `discharge`).
  - Wave 3 `executioner`: `750 HP / 0 Shield`, double `700ms` hammer (`18` dmg each, parryable) -> `1000ms` `windup_aoe` (`centerX = zombie.x`, `halfWidth = 70`, `35` unblockable dmg) -> `2500ms` `vulnerable` (`vulnMult = 1.25`).
- Patch #4 (`recoil_spring_boots`) dodge buff: escaping an active `windup_aoe` (`centerX ± 70`) at explosion OR moving out of `attackRangePx` before a `windup_melee` impact that started in range grants `zombie.dodgeCritReady = true` (consumed on next `'slash'` or `'rip'` hit for `×3.0` damage).

### 4. Roguelike Patch Contract (`src/combat/roguelike.ts`)
- `SpliceId`: `'double_edge_saw' | 'barbed_soul_hook' | 'seam_arc_splice' | 'recoil_spring_boots' | 'charged_iron_maiden' | 'superconduct_oil'`.
- `drawDraftChoices(equipped, rng)`: picks 3 unique patches from `[all 6] \ equipped`.
- `computeModifiers(equipped)`: pure deterministic mapping to `SpliceModifiers`.
- Patch #5 (`charged_iron_maiden`): Perfect Parry sets `heat = 0.85` and triggers an immediate free Overload Burst (`45` dmg + `1.0s` paralyze) **without** wiping the `0.85` heat charge it just applied.
- Patch #6 (`superconduct_oil`): `maxHeat = 1.20`; while `heat >= 0.50`, `'slash' | 'saw' | 'rip'` deal `×1.5` damage; sweet spot `[0.75, 1.20)` triggers Overload Burst on `8 -> 9`.

### 5. Audio, VFX & HUD Contract (`src/audio/combat-sfx.ts`, `src/render/vfx.ts`, `src/render/combat-hud.ts`)
- `CombatSfx`: connects to `AudioEngine.master`, provides `playParry()`, `playDeflect()`, `playShatter()`, `playOverload()`, `playBurnout()` keeping overall `peakDbfs < 0 dBFS`.
- `CombatHud`: top Wave (`Wave 1/3`, `Wave 2/3`, `BOSS`), Zombie HP bar (`100/100`), equipped patch badges, victory/defeat end-screen (elapsed active time, max streak, parries, reverse draws, overload bursts, CC BY 4.0 credit for Kevin MacLeod's *In a Heartbeat*), and `1000ms` post-end click/grab restart guard.

---

## Code Layout

```
public/
├── scratch-processor.js        # AudioWorklet with silent pointer 'sync'
└── audio/in-a-heartbeat.mp3    # Same-origin CC BY 4.0 audio track
src/
├── config.ts                   # Motor, 4-sector, heat/burnout, shared audio/UX constants
├── main.ts                     # rAF loop, run lifecycle, input/audio/combat/render wiring
├── core/
│   ├── timeline.ts             # Pure radian/frame math (retained)
│   ├── game-state.ts           # Motor tick, 4-sector actions, HeatState, Parry, Reverse Draw
│   └── game-state.test.ts
├── input/
│   └── turntable-input.ts      # Full lower-screen grab, hybrid Δx/Δy, wheel + 140ms release
├── record/
│   └── sector.ts               # 4-sector metadata/colors + backward-compat BONE_SAW_SECTOR
├── combat/
│   ├── enemy.ts                # 3-wave Enemy AI, distance check, parry/shield/AoE/dodge
│   ├── enemy.test.ts
│   ├── roguelike.ts            # 6 patches, 3-of-N draft draw, computeModifiers
│   └── roguelike.test.ts
├── audio/
│   ├── song.ts                 # MP3 decode/SHA-256/slice (retained)
│   ├── sample-gen.ts           # Procedural buffers (retained)
│   ├── audio-engine.ts         # AudioContext, Worklet sync, loop playback, master bus
│   ├── combat-sfx.ts           # 5 procedural combat SFX
│   └── combat-sfx.test.ts
├── render/
│   ├── layout.ts               # 1280x720 & 390x844 responsive geometry + attackRangePx
│   ├── turntable-view.ts       # 4-color sectors, 12 o'clock needle, heat ring, patch dots
│   ├── zombie-frames.ts        # Zombie poses + parry shield + burnout smoke
│   ├── renderer.ts             # Battlefield, 3 enemy silhouettes, telegraphs
│   ├── damage-numbers.ts       # Floating numbers + MISS/CRIT/LIGHTNING/DEFLECT
│   ├── splice-picker.ts        # Responsive 3-choose-1 patch draft modal
│   ├── vfx.ts                  # Friction sparks, zigzag lightning, shatter/smoke pools
│   └── combat-hud.ts           # Top Wave/HP/Patch HUD & End-screen stats + restart
└── debug/
    ├── hud.ts                  # Updated debug overlay
    ├── autoscratch.ts          # Updated auto-scratch helper
    └── latency.ts              # Latency meter (retained)
```
