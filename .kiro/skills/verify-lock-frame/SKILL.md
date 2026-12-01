---
name: verify-lock-frame
description: Check a change against the formally verified Necro-Jockey lock-frame rule (applyRotation hit detection, crossingLines, frameIndexOf, walkOverlap, setBounds clamp). Use before committing any change to src/core/game-state.ts, src/core/timeline.ts, src/record/sector.ts, the lock/walk constants in src/config.ts, or the onGrab/onSample/onRelease/resize wiring in src/main.ts; when a hit-rate, double-hit, lost-hit, frame-index or zombie-off-screen bug is suspected; or when asked whether the lock-frame verification is still true to the code.
---

# Verify the lock-frame rule

The hit rule of Necro-Jockey is the core of the hand feel: a turn of the record crosses the hit line at T = 7 + 12k, every crossing gives at most one hit, and two hits are at least `lockMs` (50 ms) apart. A TLA+ model (`verification/lockframe/LockFrame.tla`) checks that rule over every order of input samples within small bounds. A conformance test (`verification/lockframe/conformance.test.ts`) checks the same properties on the real float code. Read `verification/lockframe/REPORT.md` for the properties in plain words, the bounds, and what is left out. Read `verification/lockframe/MAPPING.md` for which model line is which code line.

## Coverage record

Sync commit: `8a83e14` (M3-T3). The model and the test were confirmed to describe the code below. Since `d24c71d` (T16) the covered functions only changed in form: the pruning loop in `applyRotation` became `pruneHitTimes`, and comments were removed.

**Coverage boundary: only `applyRotation` is covered.** The function the game actually runs is `applyDemoRotation` (`src/core/game-state.ts`, called from `src/main.ts` `onSample`). Its second hit line at 7.5, the `seam_arc` cooldown, heat and burnout are not in the model or the conformance test. A green `npm run verify` says nothing about them. Moving the lock-frame verification onto `applyDemoRotation` is planned for M5 (`m3-plan.md` G-25).

| File | Covered | What the verification relies on |
|---|---|---|
| `src/core/game-state.ts` | `createGameState`, `beginGrab`, `setBounds`, `applyRotation` (and `pruneHitTimes`) | the whole function body and its order of steps; `hitsPerSecond` and `applyDemoRotation` are not covered |
| `src/core/timeline.ts` | `crossingLines`, `frameIndexOf`, `thetaToT`, `walkOverlap` (and `walkPrefix`) | formulas, half-open interval `a < line <= b`, time order of crossings |
| `src/record/sector.ts` | `BONE_SAW_SECTOR` | `framesPerRevolution = 12`, `keyframeHitboxes[0].boundary = 7`, `lockMs = 50`, `damage` multipliers (crit iff reverse) |
| `src/config.ts` | `WALK_FRAMES`, `INTERP_MAX_GAP_MS`, `LOCK_EPS_MS` | values 6, 100, 1e-6 |
| `src/main.ts` | `onGrab`, `onSample`, `onRelease`, `resize` | `grabbing = true` then `beginGrab(e.timeStamp)`; one `applyRotation` per sample; release only clears `grabbing` |
| `src/render/layout.ts` | `computeLayout` | guarantees `xMin <= xMax` |
| `src/input/turntable-input.ts` | `onPointerMove` | samples only for the grabbing pointer; `normalizeDelta` keeps one sample within pi (6 frames). The baseline model allows larger steps and timestamps 1 ms backwards, so it does not rely on either |

## Does my change touch the verified code?

```sh
git diff 8a83e14 -- src/core/game-state.ts src/core/timeline.ts src/record/sector.ts src/config.ts src/main.ts src/render/layout.ts src/input/turntable-input.ts
```

No output means the verification still describes the code, and nothing below is required. Output means you read each hunk and sort it:

- **No effect on the rule**: comments, formatting, a new constant nobody in the table reads, or code in `main.ts` after `applyRotation` returns, such as what is done with `HitEvent[]`. Run `npm run verify -- --quick` once to be safe.
- **The code changed shape**: a step reordered, a branch added, a new writer of `lastHitTime`, `lastSampleTime`, `hitTimes`, `x`, `theta` or `T`, a value range changed. Update `LockFrame.tla`, `MAPPING.md` and the test so they describe the new code. Do this before you look at results, then run `npm run verify`.
- **The promise changed on purpose**: for example, a new `lockMs` decided in the spec. Change the property or constant, and write the old wording, the new wording and the evidence (spec section or commit) into `REPORT.md`.

## Run the check

```sh
npm run verify                              # everything, about 2 minutes on 10 cores
npm run verify -- --quick                   # skips the big hits.cfg baseline, about 30 s
npm run verify -- --mutate-code             # also applies each mutants/M*.patch to src/ and expects the test to fail; needs a clean src/
npm run verify -- --only lockframe          # runs only the lock-frame suite (--only lockframe|enemy)
npm run verify -- --only enemy --shard 1/3  # shards enemy mutants across n slices; enemy baseline, chart, and conformance run only on i = 1
npm run verify -- --list                    # prints the cfg paths that would run without running TLC
TLA2TOOLS_JAR=/path/to/tla2tools.jar npm run verify -- --only lockframe
```

Needs Java 11+ (Homebrew `openjdk@21` is found automatically, or set `JAVA=`) and `tla2tools.jar` pinned in `verification/tools.lock`. Set `TLA2TOOLS_JAR` to use a shared jar (checked first, before `verification/.tools/tla2tools.jar`); both are sha256-verified against `verification/tools.lock`, and `--list` skips the Java/jar checks. The script never downloads anything. If the jar is missing, it prints the one `curl` line to fetch it. TLC output for every config lands in `verification/lockframe/out/`, which is git-ignored.

Read the result like this:

- `ok` lines: as expected. `note` lines: the two expected counterexamples (`NoLostHitWide`, `HitTimesNotFuture`). They are open design questions for the user, not failures. Do not "fix" them in product code unless the user decides so.
- `FAIL hits.cfg -> <Property>` or `FAIL moves.cfg -> <Property>`: the model breaks a property. Read the trace in `out/hits.out` or `out/moves.out` with the `/statechart` skill. It turns the trace into the shortest path in plain words. Then replay the path against the real code, one `applyRotation` / `beginGrab` / `setBounds` call per model step, as a vitest case. If the real code shows the bug, it is a finding: report it with that sequence of calls and stop. Do not weaken the property or the model to make it pass. If the real code does not show it, suspect the model first. Compare the failing action with `MAPPING.md` line by line.
- `FAIL M<n>: wanted <P> violated, got pass`: the model no longer catches that mutant. The model drifted from the code or a property got weaker. Fix the model.
- `FAIL conformance.test.ts`: the real code breaks a property, or the model's assumption about the interpolated `tc` no longer holds. The first five violations are printed with seed and operation index. Treat it like a model failure: reproduce, then report.

## After an intended change

1. Update the model, `MAPPING.md` line numbers, the mutant patches (`git apply --check verification/lockframe/mutants/*.patch` must succeed), and the test.
2. `npm run verify -- --mutate-code` must end with `verify: all checks as expected`.
3. Regenerate the chart with the `/statechart` skill on `verification/lockframe/chart.cfg` with view `chart.view.mjs`. Copy its `chart.mmd` into `verification/lockframe/` and into REPORT.md.
4. Only now move the sync commit above to the commit you confirmed, and say in the commit message that the lock-frame verification was re-confirmed.

Executors (agy) may read and run this skill, but must not edit anything under `.kiro/`. If the verification needs updating, write it into `open-questions.md` and stop.
