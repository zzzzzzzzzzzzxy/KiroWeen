# Necro-Jockey: Scratch the Dead

> **Play Online**: [https://zzzzzzzzzzzzxy.github.io/KiroWeen/](https://zzzzzzzzzzzzxy.github.io/KiroWeen/)

A zero-dependency, browser-playable **turntable-driven action roguelike** in a procedural Gothic woodcut style. A zombie DJ rides a 130 BPM vinyl turntable to march, parry, saw, rip shields, and unleash galvanic lightning against three escalating waves of ecclesiastical foes—built with TypeScript (`strict`), Vite, HTML5 Canvas 2D, and Web Audio (`AudioWorklet`), and backed by exhaustive TLA+ formal verification.

---

## 1. Gameplay & Controls

### Core Loop

1. **Title Screen & First-Run Tutorial**: Opens on the `title` screen (motor and combat paused). Click/tap anywhere or press `Enter` / `Space` to begin (the top-right mute button and `M` key stay on the title screen). Wave 1 displays a non-pausing, 3-step skippable tutorial (`1/3 搓盘`, `2/3 弹反`, `3/3 拔刀`).
2. **Free-Spinning Motor vs. Direct Scratch Control**:
   - **Released (`!grabbing`)**: The turntable spins clockwise continuously at **130 BPM** (1 revolution = 4 beats = `12` frames, $\omega_0 = \frac{130}{240} \times 2\pi \approx 3.403\text{ rad/s}$). Audio plays the CC BY 4.0 music loop while the scratch worklet stays silent and tracks position.
   - **Grabbed (`grabbing`)**: Press and drag anywhere in the lower turntable half (`y >= bfH`, excluding the mute button) on desktop mouse or mobile touch—or scroll with two fingers on a trackpad (`wheel`)—to disengage the motor clutch and scrub the timeline backward or forward in real time.
3. **Controls Summary**:
   - **Mouse / Touch Drag**: Horizontal push/pull (`HYBRID_X_SCALE = 0.45`) blended with outer-edge vertical tangents (`HYBRID_Y_SCALE = 0.90`), shaped by a non-linear response curve (`src/input/turntable-input.ts` + `INPUT_CURVE` in `src/tuning.ts`) for fine control inside single sectors and fast multi-frame sweeps across the ring.
   - **Trackpad / Wheel**: Bidirectional `wheel` scrubbing (`WHEEL_SENSITIVITY_PX = 460`) with inertia-tail suppression and `140 ms` auto-release.
   - **Audio Mute**: Click `声音：开/关` (top-right) or press `M` to mute/unmute all music, scratch audio, and combat SFX.
   - **Instant Restart**: After `victory` or `defeat`, the end-of-run modal unlocks in `1000 ms`; click **重开** or press anywhere in the lower turntable zone to start a fresh run without reloading the page.

### 12-Frame Four-Sector Vinyl Ring

The needle sits fixed at **12 o'clock** while the 12-frame disc rotates beneath it:

| Frames | Sector (`SectorId`) | Mechanics |
| :--- | :--- | :--- |
| **0–4** | `move` (`铁靴行进轨`) | Clockwise advances the zombie forward (`1.0x` stride); counter-clockwise retreats (`0.7x` stride, boosted by `recoil_spring_boots`) to space melee range or escape ground AoE zones. |
| **5–6** | `parry` (`骨锯架盾轨`) | Hold near-still (`|ω| < 0.5 rad/s`) or within `120 ms` grace upon sliding in to enter `isParrying`. Intercepts melee impacts at full windup for **Perfect Parry** (`perfect_parry`): zero damage taken, enemy `stunned` (`1350 ms`, `1.5x` `vulnMult`), and `-0.30` heat relief. |
| **7–8** | `attack` (`链锯处刑轨`) | **Slash** (`slash`, `12` dmg) on forward `7.0` crossing; **Chainsaw** (`saw`, `5` dmg per crossing, `50 ms` lock-frame) by scrubbing back-and-forth across `7.0`; **Reverse Rip** (`rip`, `30` dmg + shield shatter) by pushing past `T >= 7.8` then yanking back to `T <= 6.2`. Every motion in frames 7–8 builds friction `heat`. |
| **9–11** | `discharge` (`伽伐尼散热轨`) | Cools friction heat at `3.75x` normal speed (`0.75/s`). Crossing `9.0` into frames 9–11 while `heat` is in the **sweet spot (`0.75 <= heat < maxHeat`)** vents all heat and fires **Overload** (`overload`, `40` full-screen lightning dmg + `900 ms` `stunned`). Overheating to `maxHeat` (`1.0` default, `1.2` with `superconduct_oil`) triggers **Burnout** (`burnout`, `1800 ms` red-sector lockout with black smoke VFX). |

### Three-Wave Ecclesiastical Foes & Roguelike Vinyl Splices

- **Wave 1 — `教廷苦修者` (`penitent`, 260 HP)**: Advances to engagement distance and swings a telegraphed melee hammer (`750 ms` `windup_melee`, `18` dmg). Teaches spacing and `parry` timing.
- **Wave 2 — `圣银重盾卫` (`shield_knight`, 460 HP + 120 Shield)**: Blocks normal `slash`/`saw` hits (`deflect` for `1` HP damage). Requires a **Reverse Rip** (`rip`) to `shatter` the shield (`750 ms` `stunned`), then interrupts its periodic `channel_heal` (`+25 HP/s`) via `40` accumulated HP damage or `overload`.
- **Wave 3 Boss — `断头台处刑官` (`executioner`, 850 HP)**: Cycles a two-hit `windup_melee` combo (`650 ms` windup, `22` dmg each) into an unblockable ground holy-fire ring (`windup_aoe`, `±70 px`, `1000 ms`, `38` dmg—must retreat out via `move`), followed by a `2200 ms` `vulnerable` window (`1.25x` `vulnMult`).
- **Between-Wave 3-Choose-1 Vinyl Splices (`SpliceId`)**: Defeating Wave 1 or Wave 2 pauses combat (`drafting`) and offers 3 distinct unequipped splices (also healing `25 HP` up to `100`, max `2` equipped per run):
  - `double_edge_saw` (`双刃链锯片`): Adds a second saw boundary at `7.5`, doubling `saw` cadence.
  - `barbed_soul_hook` (`倒刺夺魂钩`): `rip` deals `2.0x` damage and heals `12 HP` per hit.
  - `seam_arc_splice` (`交界电弧贴片`): Scrubbing back-and-forth across `9.0` triggers `15`-dmg `seam_arc` bolts (`120 ms` cooldown, active even during `burnout`).
  - `recoil_spring_boots` (`反冲弹簧靴`): `1.8x` backstep speed; dodging an attack grants `dodgeCritReady` (`3x` damage on the next `slash` or `rip`).
  - `charged_iron_maiden` (`带电铁处女`): `perfect_parry` sets `heat = 0.85` and fires a free `overload`.
  - `superconduct_oil` (`超导尸油`): Raises `maxHeat` to `1.2` and multiplies `slash`/`saw`/`rip` damage by `1.5x` whenever `heat >= 0.5`.

---

## 2. How Kiro Was Used (`.kiro/` & `verification/`)

Kiro drove the spec-first workflow, invariant enforcement, and formal verification loop across every milestone:

- **Specs (`.kiro/specs/` & `docs/necro-jockey-demo/`)**:
  - [`.kiro/specs/necro-jockey-greybox-day1/`](./.kiro/specs/necro-jockey-greybox-day1/) (`requirements.md`, `design.md`, `tasks.md`, `review-day1.md`) — Day 1 greybox specification, 17-task execution plan, and Kiro review catching the timestamp-drift lock-frame bug (`F1`).
  - [`.kiro/specs/necro-jockey-slice-day2/`](./.kiro/specs/necro-jockey-slice-day2/) (`requirements.md`, `design.md`, `tasks.md`, `review-day2.md`) — Day 2 30-second vertical slice specification and review.
  - [`docs/necro-jockey-demo/`](./docs/necro-jockey-demo/) (`requirements.md`, `design.md`, `m2-plan.md`–`m5-plan.md`, `m2-tickets.md`–`m5-tickets.md`) — frozen v1 full-demo specifications, grill decisions (`G-1`–`G-74`), and ticket breakdowns, unified under [`GLOSSARY.md`](./GLOSSARY.md).
- **Steering & Handoff (`.kiro/steering/`, `.kiro/handoff/`, `AGENTS.md`)**:
  - [`.kiro/steering/necro-jockey-day1.md`](./.kiro/steering/necro-jockey-day1.md) & [`.kiro/steering/necro-jockey-day2.md`](./.kiro/steering/necro-jockey-day2.md) enforced strict scope, zero-dependency rules, and protected lock-frame cores during Day 1–2; [`.kiro/handoff/agy-execution-prompt.md`](./.kiro/handoff/agy-execution-prompt.md) seeded Day 1 execution; [`AGENTS.md`](./AGENTS.md) governs Day 3 milestones (`M2`–`M5`).
- **Verification Skills (`.kiro/skills/`)**:
  - [`.kiro/skills/verify-lock-frame/SKILL.md`](./.kiro/skills/verify-lock-frame/SKILL.md) — drift-check and TLC/conformance runbook for turntable lock-frame rules (`applyDemoRotation` / `stepDemoRotation`).
  - [`.kiro/skills/verify-enemy-fsm/SKILL.md`](./.kiro/skills/verify-enemy-fsm/SKILL.md) — drift-check and TLC/conformance runbook for the 3-wave enemy FSM and splice interactions.
- **TLA+ / TLC Formal Verification (`verification/`)**:
  - **Lock-Frame Model ([`verification/lockframe/`](./verification/lockframe/))**: [`LockFrame.tla`](./verification/lockframe/LockFrame.tla), [`MAPPING.md`](./verification/lockframe/MAPPING.md), and [`REPORT.md`](./verification/lockframe/REPORT.md) exhaustively check `moves.cfg`, `hits.cfg`, `saw75.cfg`, `seam_arc.cfg`, `window.cfg`, and `nondec.cfg` across `7.0` / `7.5` independent 50 ms locks, `9.0` `120 ms` `seam_arc` cooldown and `overload` exclusion, `burnout` gating, `events` ordering, and sliding-window pruning—paired with `16` falsifiable mutants (`M1`–`M16`), `3` documented expected counterexamples, an auto-generated Mermaid state chart ([`chart.mjs`](./verification/lockframe/chart.mjs) → [`chart.mmd`](./verification/lockframe/chart.mmd)), and [`conformance.test.ts`](./verification/lockframe/conformance.test.ts) fuzzing 400 random floating-point sessions.
  - **Enemy FSM Model ([`verification/enemy/`](./verification/enemy/))**: [`EnemyFSM.tla`](./verification/enemy/EnemyFSM.tla), [`MAPPING.md`](./verification/enemy/MAPPING.md), and [`REPORT.md`](./verification/enemy/REPORT.md) verify `212,568` distinct states (`5,703,853` generated states) across Wave 1–3 phases, `drafting` freeze, non-stacking `stunned`, `vulnMult` bounds, `windup_aoe` exact-once detonation, `channel_heal` interruption, `dodgeCritReady`, and `seam_arc` non-stun guarantees—paired with `21` falsifiable mutants (`M1`–`M21`), auto-generated state diagram ([`chart.mjs`](./verification/enemy/chart.mjs) → [`chart.mmd`](./verification/enemy/chart.mmd)), and [`conformance.test.ts`](./verification/enemy/conformance.test.ts) (which also caught and proved the fix for a real IEEE 754 ULP infinite loop in `tickBattle`, [`M2-T5-Q1`](./open-questions.md)).
  - **Runner & CI ([`verification/run.sh`](./verification/run.sh), [`.github/workflows/ci.yml`](./.github/workflows/ci.yml))**: Pinned to `tla2tools.jar` v1.7.4 via [`verification/tools.lock`](./verification/tools.lock) SHA-256 verification, supporting `--only lockframe|enemy`, `--shard i/n`, `--quick`, `--mutate-code`, `--list`, and cached CI shards.
- **Automated Repo Guardrails (`scripts/`)**:
  - [`scripts/check-terms.mjs`](./scripts/check-terms.mjs) (run inside Vitest) enforces zero comments across `src/`, `tests/`, `verification/`, and `scripts/`, bans obsolete terms, and verifies all `GLOSSARY.md` literal coverage.
  - [`scripts/check-mutants.mjs`](./scripts/check-mutants.mjs), [`scripts/check-commit-prefix.mjs`](./scripts/check-commit-prefix.mjs), and [`scripts/scan-history.mjs`](./scripts/scan-history.mjs) guard mutant diff integrity, signed milestone commit conventions, and full-history secret scanning.

---

## 3. Milestone Summary (M1 – M5)

- **M1 — Audio-Locked Scratch Foundation (Day 1 Greybox & Day 2 Vertical Slice)**: Built the zero-dependency TypeScript + Vite + Canvas 2D + `AudioWorklet` (`public/scratch-processor.js`) turntable core with linear-interpolated `50 ms` lock-frame, `in-a-heartbeat.mp3` SHA-256 verification and playback ducking, and the initial lock-frame TLA+ model.
- **M2 — True Battlefield & 3-Wave Enemy AI**: Replaced the static training stump with a `100 HP` zombie, `attackRangePx` spacing checks, pushback ratcheting, and 3 distinct enemy state machines (`penitent`, `shield_knight`, `executioner` Boss), formally verified by `EnemyFSM.tla` (`212,568` distinct states) and real-viewport conformance tests.
- **M3 — Roguelike Vinyl Splices (3-Choose-1)**: Added between-wave `drafting` overlays, all 6 `SpliceId` build modifiers (`double_edge_saw`, `barbed_soul_hook`, `seam_arc_splice`, `recoil_spring_boots`, `charged_iron_maiden`, `superconduct_oil`), disc rim markers, `EnemyFSM.tla` sync (`21` mutants), and automated `GLOSSARY.md` / zero-comment guardrails.
- **M4 — Audiovisual Polish & Full Game Loop**: Added 5 procedural Web Audio combat SFX (`parry`, `deflect`, `shatter`, `overload`, `burnout`) through a `-1 dBFS` limiter, global mute toggle (`声音：开/关` / `M`), pre-allocated 160-particle VFX pool (needle sparks, zigzag lightning bolts, shatter shards, burnout smoke), HUD splice badges, end-of-run statistics modal with CC BY 4.0 attribution and `1000 ms`-locked instant restart, `src/tuning.ts`, and `main.ts` wiring tests.
- **M5 — Gothic Woodcut Modeling, Content, Hardening & Submission**:
  - Unified `src/render/palette.ts` and upgraded characters, 12-frame disc, HUD, splice cards, and modals to a cohesive Gothic woodcut aesthetic (`G-54`).
  - Added 3 architectural wave backdrops (`cathedral_cloister`, `silver_gate`, `gallows_square`), wave intro banners, enemy nameplates, reactive entity poses (`src/render/poses.ts`), the `title` screen, and the skippable Wave 1 tutorial (`src/tutorial.ts`).
  - Hardened engineering: sharded CI verification + `TLA2TOOLS_JAR` support, migrated `LockFrame.tla` to `applyDemoRotation` (removing legacy `src/slice/` and `applyRotation`), added post-limiter `±0.97` `WaveShaperNode` hard clipping, built the dual-viewport Playwright E2E suite (`tests/e2e/run_e2e.py`), tuned cross-device scratch response curves and wave balance (`M5-T8`), added `/KiroWeen/` GitHub Pages deployment and `scan-history.mjs`, completed independent `M5-T10` review + `M5-fix:` (`090b6e7`), and prepared submission artifacts (`M5-T11`).

---

## 4. Credits & Toolchain

### Music Attribution (Verbatim from [`public/audio/LICENSE.md`](./public/audio/LICENSE.md))

```text
Track: "In a Heartbeat" by Kevin MacLeod (incompetech.com)
Source: https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100197
License: Creative Commons Attribution 4.0 International (CC BY 4.0)
https://creativecommons.org/licenses/by/4.0/

Attribution: "In a Heartbeat" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0 License
http://creativecommons.org/licenses/by/4.0/
```

### Toolchain

- **Runtime**: 0 external npm runtime dependencies; pure TypeScript (`strict`), HTML5 Canvas 2D, and Web Audio API (`AudioWorklet`).
- **Build & Test**: Vite `^8.3.8`, TypeScript `^7.0.2`, Vitest `^5.1.0`, Node.js v24 built-in CLI tools (`scripts/*.mjs`).
- **Formal Verification**: TLA+ / TLC v1.7.4 (`tla2tools.jar`, Java 21 Temurin / OpenJDK).
- **End-to-End Verification**: Python 3.11 + Playwright `1.62.0` (Chromium headless desktop `1280×720` & mobile `390×844`).

---

## 5. Local Development & Verification

```bash
npm ci                 # install dev dependencies (typescript, vite, vitest)
npm run dev            # start local dev server
npm test               # run unit, conformance, and guardrail tests (26 files, 343+ tests)
npm run build          # typecheck + production bundle (/)
npm run build:pages    # production bundle for GitHub Pages (/KiroWeen/)
npm run verify         # run full TLA+ lockframe + enemy FSM verification (requires Java 11+ and tla2tools.jar)
npm run scan:history   # scan full git history for leaked secrets or sensitive files
```

---

## 6. License

- **Source Code**: Licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 Zuxuan Zhou`).
- **Audio Asset (`public/audio/in-a-heartbeat.mp3`)**: Licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](./public/audio/LICENSE.md) by Kevin MacLeod (`incompetech.com`).
