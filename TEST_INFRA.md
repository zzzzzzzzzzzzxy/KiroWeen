# Test Infrastructure — Necro-Jockey: Scratch the Dead (E2E Testing Track)

## 1. Testing Philosophy & Methodology

This E2E test suite is **strictly opaque-box and requirement-driven**, derived directly from the authoritative specifications (`docs/necro-jockey-demo/requirements.md` `R-S1`–`R-S4`, `docs/necro-jockey-demo/design.md`, and `docs/necro-jockey-demo/m5-plan.md`).

- **Zero Source Coupling**: Tests never import `src/` TypeScript modules and never mutate application internals. All gameplay is driven through real browser inputs (`mouse`, CDP `touch`, `wheel`, `keyboard`) against `<canvas id="game">`, and observed via DOM geometry, canvas pixel sampling, network/console interceptors, and the read-only `?debug=1` `window.__nj.snapshot()` telemetry contract.
- **M5 Full E2E Suite Structure**:
  - **5 Core Flows (`desktop` + `mobile` = 10 flow runs)**:
    1. `main_flow`: Title dismiss → Wave 1 (`penitent`) with parry, rip, overload → Draft 1 → Wave 2 (`shield_knight`) → Draft 2 → Wave 3 (`executioner`) → `victory` settlement (`elapsedActiveMs`, `maxStreak`, `parries`, `rips`, `overloads` > 0 and `creditShown=true`) → one-click restart → active Wave 1 second run.
    2. `defeat`: Hold non-parry inside melee range until `zombie.hp = 0` → `defeat` modal (`creditShown=true`, `restartUnlocked=true`).
    3. `mute_all`: Real-clock `AudioContext` playback → `muteBtn` silences music and SFX (`peakDbfs` silent) → `M` key restores audio (`peakDbfs < 0.0`).
    4. `burnout_recovery`: Overheat in red sector → `burnout` lockout + `smokeParticles > 0` (red attacks blocked while green movement works) → recovery resets `heat` and restores attacks.
    5. `title_and_tutorial_skip`: `title` screen freezes battle/motor and keeps `M`/mute on title → start run enters Wave 1 tutorial → `跳过教学` hides hint without pausing battle.
  - **8 Ticket-Level Scripts (M3–M5)**:
    - `tests.e2e.screenshots_m3_t3`: M3 draft and Wave 3 battle screenshots.
    - `tests.e2e.sfx_m4_t4`: 5 procedural SFX, stacking safety, and mute controls.
    - `tests.e2e.vfx_m4_t5`: VFX pool cap (`160`), burst stress, burnout smoke, and `drawP95 <= 8 ms`.
    - `tests.e2e.restart_m4_t6`: Splice badges, end modal lock/unlock, `wheel` non-restart, button/lower-half restart.
    - `tests.e2e.clip_m5_t3`: G-31 stack and 45-concurrent-SFX clip stress (`peakDbfs < 0`).
    - `tests.e2e.model_m5_t4`: Woodcut palette, entity/status modeling, 64 px grayscale silhouette, and `drawP95 <= 8 ms`.
    - `tests.e2e.backdrop_m5_t5`: Three-wave backdrops, `waveBanner`, `nameplate`, UI rects, and `drawP95 <= 8 ms`.
    - `tests.e2e.content_m5_t6`: Title freeze, 3-step tutorial, enemy/zombie poses, and no-title restart.
  - **Pages Subpath Smoke (standalone)**: `tests.e2e.base_smoke_m5_t9` verifies `/KiroWeen/` preview or `--url <deployed_url>`.

---

## 2. Runtime Toolchain & Environment

- **Python Runtime**: `/Library/Frameworks/Python.framework/Versions/3.11/bin/python3` (stdlib only beyond `playwright`)
- **Python Dependencies**: `tests/e2e/requirements.txt` (`playwright==1.62.0`)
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
4. **Same-Origin Audio Assets**: `${BASE_URL}audio/in-a-heartbeat.mp3` and `${BASE_URL}scratch-processor.js` respond with HTTP `200` / `206` without `404`.
5. **Layout Bounds & Zero Occlusion (`assert_layout_clean`)**:
   - `canvas#game` matches `[0, 0, W, H]` with zero document scrollbars (`scrollWidth <= innerWidth`, `scrollHeight <= innerHeight`).
   - All visible `uiRects` (`muteBtn`, `hudWave`, `hudHp`, `hudSplices[]`, `nameplate`, `title`, `draftCards[]`, `endModal`, `restartBtn`) fit inside viewport, do not overlap each other, keep HUD inside `y + h <= bfH`, keep draft cards pairwise disjoint (`w >= 90, h >= 120`), and keep `restartBtn` inside `endModal`.
6. **Audio Safety**: Whenever non-silent audio is sampled, `peakDbfs < 0.0` (`R-S4.1`).

---

## 4. Runner Installation, Invocation & Evidence

```bash
# Install Python dependency and Chromium browser (one-time)
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 -m pip install -r tests/e2e/requirements.txt
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 -m playwright install chromium

# Run the full E2E suite (5 core flows on desktop + mobile, plus all 8 M3-M5 ticket scripts)
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py

# Optional flags: run core flows only, single viewport, or ticket scripts only
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py --flows-only
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py --viewport desktop
/Library/Frameworks/Python.framework/Versions/3.11/bin/python3 tests/e2e/run_e2e.py --scripts-only
```

- **Timeouts (G-63)**: `60 s` per step, `300 s` (`5 min`) per ticket script subprocess, `900 s` (`15 min`) overall runner budget.
- **Output Directory**: `acceptance/m5-e2e/`
  - `acceptance/m5-e2e/summary.json`: status, duration, failure reason, and counts for every flow and ticket script.
  - Keyframe screenshots from all 5 core flows across both `desktop` and `mobile` viewports.
