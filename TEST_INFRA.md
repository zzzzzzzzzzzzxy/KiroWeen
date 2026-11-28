# Test Infrastructure — Necro-Jockey: Scratch the Dead (E2E Testing Track)

## 1. Testing Philosophy & Methodology

This E2E test suite is **strictly opaque-box and requirement-driven**, derived directly from the authoritative specifications (`docs/necro-jockey-demo/requirements.md` `R-S1`–`R-S4`, `docs/necro-jockey-demo/design.md`, and `PROJECT.md`).

- **Zero Source Coupling**: Tests never import `src/` TypeScript modules and never mutate application internals. All gameplay is driven through real browser inputs (`mouse`, CDP `touch`, `wheel`, `keyboard`) against `<canvas id="game">`, and observed via DOM geometry, canvas pixel sampling, network/console interceptors, and the read-only `?debug=1` `window.__nj.snapshot()` telemetry contract.
- **4-Tier Systematic Design**:
  - **Tier 1 — Category-Partition Feature Coverage (`155` cases)**: 5 functional/positive cases per feature (`F01`–`F31`).
  - **Tier 2 — Boundary Value Analysis (`155` cases)**: 5 threshold, edge, error-handling, and corner cases per feature (`F01`–`F31`).
  - **Tier 3 — Pairwise Cross-Feature Combinations (`32` cases)**: Cross-sector, cross-stage, and roguelike patch synergy combinations.
  - **Tier 4 — Real-World Application Scenarios (`18` cases)**: Full 3-wave runs, build archetypes, restarts without reload, viewport resizes, AFK motor-only runs, and real-clock audio/touch smoke checks.

---

## 2. Runtime Toolchain & Environment

- **Python Runtime**: `/Library/Frameworks/Python.framework/Versions/3.11/bin/python3` (stdlib `unittest`; zero extra `pip` packages required)
- **Browser Automation**: `playwright == 1.62.0` (pre-installed in Python 3.11)
- **Browser Binary**: Cached Chromium in `/Users/zhouzuxuan/Library/Caches/ms-playwright/` (`chromium-1234` / `chromium_headless_shell-1234`), launched with `--autoplay-policy=no-user-gesture-required`
- **Target Application**: Built static bundle (`npm run build`: `tsc --noEmit && vite build`) served via `npx vite preview --host 127.0.0.1 --port <ephemeral_port> --strictPort` (`PATH` prepended with `/Users/zhouzuxuan/.nvm/versions/node/v24.16.0/bin`)
- **Viewport Profiles**:
  - `desktop`: `1280 × 720`, `device_scale_factor=1`, `has_touch=False`
  - `mobile`: `390 × 844`, `device_scale_factor=2`, `has_touch=True`, `is_mobile=True`

---

## 3. Global Mandatory Invariants (Every Page Session)

1. **Zero Console Errors**: `page.on("console")` errors count MUST be `0`.
2. **Zero Uncaught Page Errors**: `page.on("pageerror")` exceptions count MUST be `0`.
3. **Zero External Network Requests**: Only same-origin (`127.0.0.1` / `localhost`) and in-memory `data:` / `blob:` URLs are allowed; any external `http://` or `https://` request is aborted and fails the test.
4. **Same-Origin Audio Asset**: `/audio/in-a-heartbeat.mp3` responds with HTTP `200` / `206` and non-zero content length.
5. **Layout Bounds & Zero Occlusion (`assert_layout_clean`)**:
   - `canvas#game` matches `[0, 0, W, H]` with zero document scrollbars (`scrollWidth <= innerWidth`, `scrollHeight <= innerHeight`).
   - All visible `uiRects` (`muteBtn`, `hudWave`, `hudHp`, `hudSplices[]`, `draftCards[]`, `endModal`, `restartBtn`) fit inside viewport, do not overlap each other, keep HUD inside `y + h <= bfH`, keep draft cards pairwise disjoint (`w >= 90, h >= 120`), and keep `restartBtn` inside `endModal`.
6. **Audio Safety**: Whenever non-silent audio is sampled, `peakDbfs < 0.0` (`R-S4.1`).

---

## 4. 31-Feature Inventory (`F01`–`F31`)

| Feature ID | Feature Name | Stage / Source | Tier 1 | Tier 2 |
|---|---|---|---|---|
| `F01` | `130 BPM` Constant-Speed Motor | Stage 1 / `R-S1.1` | 5 | 5 |
| `F02` | Instant Clutch Brake & Resume | Stage 1 / `R-S1.1` | 5 | 5 |
| `F03` | Full Lower-Screen Hitbox (`y >= bfH`) | Stage 1 / `R-S1.2` | 5 | 5 |
| `F04` | Horizontal / Tangential Hybrid Gesture | Stage 1 / `R-S1.2` | 5 | 5 |
| `F05` | Desktop Trackpad `wheel` Scratching (`140ms`) | Stage 1 / `R-S1.2` | 5 | 5 |
| `F06` | 4-Sector 12-Frame Disc & 12 o'clock Stylus | Stage 1 / `R-S1.3` | 5 | 5 |
| `F07` | Green Sector: Iron-Boot March (`0~4`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F08` | Blue Sector: Bone-Saw Guard (`5~6`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F09` | Red Sector: Cleave (`7.0`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F10` | Red Sector: Frenzy Chainsaw (`lockMs=50`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F11` | Red Sector: Reverse Draw-Slash (`8->6`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F12` | Purple Sector: Galvanic Cooling (`9~11`, `3x`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F13` | Purple Sector: Overload Lightning Burst (`>=75%`) | Stage 1 / `R-S1.3` | 5 | 5 |
| `F14` | Friction Heat (`+0.16*|Δθ|`) & Thermometer Arc | Stage 1 / `R-S1.4` | 5 | 5 |
| `F15` | Tendon Burnout Penalty (`100%` / `1500ms`) | Stage 1 / `R-S1.4` | 5 | 5 |
| `F16` | Remove Legacy Rhythm Judgement (`JUDGE_POINTS`) | Stage 1 / `R-S1.5` | 5 | 5 |
| `F17` | Zombie `100 HP` & Spatial Attack Range | Stage 2 / `R-S2.1` | 5 | 5 |
| `F18` | Wave 1: Church Penitent (`200 HP`, Parry) | Stage 2 / `R-S2.2` | 5 | 5 |
| `F19` | Wave 2: Silver Heavy Shieldbearer (`380/100`) | Stage 2 / `R-S2.3` | 5 | 5 |
| `F20` | Shieldbearer Holy Chant Heal (`+20 HP/s`, `40` int.) | Stage 2 / `R-S2.3` | 5 | 5 |
| `F21` | Wave 3 Boss: Guillotine Executioner (`750 HP`) | Stage 2 / `R-S2.4` | 5 | 5 |
| `F22` | Inter-Wave 3-Choose-1 Patch Draft (`+30 HP`) | Stage 3 / `R-S3.1` | 5 | 5 |
| `F23` | Patch #1: 【双刃链锯片】 (`7.5` Dual Saw Line) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F24` | Patch #2: 【倒刺夺魂钩】 (`2x` Rip + `+12 HP`) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F25` | Patch #3: 【交界电弧贴片】 (`9.0` Seam Arc) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F26` | Patch #4: 【反冲弹簧靴】 (`1.8x` Backstep + `3x` Evade) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F27` | Patch #5: 【带电铁处女】 (Parry -> `0.85` + Overload) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F28` | Patch #6: 【超导尸油】 (`1.20` Cap + `1.5x` >= `0.50`) | Stage 3 / `R-S3.2` | 5 | 5 |
| `F29` | 5 Procedural Combat SFX (`peakDbfs < 0`) | Stage 4 / `R-S4.1` | 5 | 5 |
| `F30` | Disc & Battlefield VFX (Sparks, Lightning, Shatter, Smoke) | Stage 4 / `R-S4.2` | 5 | 5 |
| `F31` | Top HUD, End-Screen (CC BY 4.0) & `1s` Restart | Stage 4 / `R-S4.2` | 5 | 5 |

---

## 5. Tier 4 Real-World Scenarios (`18` Scenarios)

| Case ID | Scenario | Viewport / Mode |
|---|---|---|
| `T4-01` | Desktop Mouse Full 3-Wave Victory | `1280×720` / Mouse |
| `T4-02` | Mobile Portrait `390×844` Full 3-Wave Victory | `390×844` / Touch |
| `T4-03` | Desktop Trackpad `wheel` Full 3-Wave Victory | `1280×720` / Wheel + Click |
| `T4-04` | Defeat in Wave 1 -> 1-Click Restart -> Full Victory | `1280×720` / Mouse |
| `T4-05` | Defeat in Wave 3 Boss Red Ring -> Turntable Grab Restart | `390×844` / Touch |
| `T4-06` | Build A: Frenzy Chainsaw + Corpse Oil (`#1 + #6`) | `1280×720` / Mouse |
| `T4-07` | Build B: Seam-Arc Lightning Kiter (`#3 + #6`) | `1280×720` / Mouse |
| `T4-08` | Build C: Parry Iron-Maiden Overload Tank (`#5 + #6`) | `1280×720` / Mouse |
| `T4-09` | Build D: Vampire Reverse-Draw Assassin (`#2 + #4`) | `1280×720` / Mouse |
| `T4-10` | Build E: Dual-Saw + Seam-Arc Hybrid (`#1 + #3`) | `390×844` / Touch |
| `T4-11` | Passive / Motor-Only Observer Run (Zero-Input AFK) | `1280×720` / Motor-Only |
| `T4-12` | Burnout-Prone Aggressive Player Recovery | `1280×720` / Mouse |
| `T4-13` | Back-to-Back 3 Consecutive Runs Without Page Reload | `1280×720` / Mouse |
| `T4-14` | Dynamic Viewport Resize Mid-Run (`1280×720` <-> `390×844`) | Both / Mouse |
| `T4-15` | Audio Mute Toggle & Real-Time Audio Safety Run | `1280×720` / Real-Clock |
| `T4-16` | Anti-Heal Rush vs Shieldbearer Chant | `1280×720` / Mouse |
| `T4-17` | Unseeded Natural Draft Adaptation Run | `1280×720` / Mouse |
| `T4-18` | Mobile Touch + Audio Real-Clock Smoke Check | `390×844` / Real-Clock Touch |

---

## 6. Coverage Thresholds & Invocation

- **Tier 1**: `155` cases (`31` features × `5`)
- **Tier 2**: `155` cases (`31` features × `5`)
- **Tier 3**: `32` pairwise combination cases (`>= 31`)
- **Tier 4**: `18` real-world full-run scenarios (`>= 16`)
- **Total**: **`360`** E2E test cases (required pass threshold: **100%** across all tiers)

```bash
# Run full suite via CLI runner
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py --tier all

# Run specific tier or Stage 1 smoke subset
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py --tier 1 --stage 1

# Or standard unittest discovery
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 -m unittest discover -s tests/e2e -p "test_*.py" -v
```
