---
name: verify-lock-frame
description: Check a change against the formally verified Necro-Jockey lock-frame rule (applyDemoRotation / stepDemoRotation hit detection, 7.5 second saw line, 9.0 seam_arc cooldown, Overload Burst, Burnout, crossingLines, frameIndexOf, walkOverlap, setBounds clamp). Use before committing any change to src/core/game-state.ts, src/core/timeline.ts, the lock/walk/heat/cooldown constants in src/config.ts, or the onGrab/onSample/onRelease/resize wiring in src/main.ts; when a hit-rate, double-hit, lost-hit, cooldown, Burnout, frame-index or zombie-off-screen bug is suspected; or when asked whether the lock-frame verification is still true to the code.
---

# Verify Lock Frame Rule

A formal TLA+ verification of the turntable hit-detection and lock-frame rules lives in `verification/lockframe/`. Keeping it honest takes three commands and a quick diff against the code.

Last synced to code commit `2b9deae` (`src/core/game-state.ts`, `src/core/timeline.ts`, `src/config.ts`). Do not trust this skill without running the drift check below when `src/` changes.

## What it covers

| File | Symbol / section | Rule covered |
|---|---|---|
| `src/core/game-state.ts` | `applyDemoRotation`, `stepDemoRotation` | `7.0` 50 ms lock & forward/reverse `slash`/`saw`/`rip` (`RIP_ARM_T = 7.8`, `RIP_TRIGGER_T = 6.2`), `7.5` `double_edge_saw` 50 ms independent lock, `9.0` `seam_arc` 120 ms cooldown & Overload Burst exclusion, `Burnout` blocking `7.0`/`7.5`/`rip`, `DEMO_MOVE_FRAMES = 5` movement & clamp, `tc` interpolation when `0 < dt <= INTERP_MAX_GAP_MS`, `events.sort`, `hitTimes` push & `pruneHitTimes` (`> now - 1000`) |
| `src/core/game-state.ts` | `beginGrab`, `endGrab`, `setBounds` | Grab timestamp seeding, grab release, proportional `x` resize clamp |
| `src/core/timeline.ts` | `thetaToT`, `frameIndexOf`, `walkOverlap`, `crossingLines` | Frame wrapping `[0, 11]`, ratchet overlap, half-open crossing intervals `(a, b]` / `[b, a)` |
| `src/config.ts` | Lock / sector / heat constants | `FRAMES_PER_REV = 12`, `DEMO_MOVE_FRAMES = 5`, `WALK_FRAMES = 6`, `HIT_BOUNDARY = 7`, `SECOND_SAW_BOUNDARY = 7.5`, `DISCHARGE_BOUNDARY = 9`, `RIP_ARM_T = 7.8`, `RIP_TRIGGER_T = 6.2`, `LOCK_MS = 50`, `SEAM_ARC_COOLDOWN_MS = 120`, `INTERP_MAX_GAP_MS = 100`, `BURNOUT_MS = 1500`, `OVERLOAD_HEAT_THRESHOLD = 0.75`, `HEAT_MAX_DEFAULT = 1.0`, `HEAT_MAX_SUPERCONDUCT = 1.2` |

## Drift check first

Before editing or trusting old verification output, see what changed in the verified files since the last verified commit:

```sh
git diff 2b9deae -- src/core/game-state.ts src/core/timeline.ts src/config.ts src/main.ts src/render/layout.ts src/input/turntable-input.ts
```

No unexpected changes means the verification still describes the code.

## Run the check

```sh
npm run verify                              # everything, lockframe (~4 min) + enemy
npm run verify -- --quick                   # skips hits/saw75/seam_arc/window/nondec, runs moves.cfg + chart + mutants + conformance (~25 s)
npm run verify -- --mutate-code             # also applies each mutants/M*.patch to src/ and expects the test to fail; needs a clean src/
npm run verify -- --only lockframe          # runs only the lock-frame suite (--only lockframe|enemy)
npm run verify -- --only enemy --shard 1/3  # shards enemy mutants across n slices; enemy baseline, chart, and conformance run only on i = 1
npm run verify -- --list                    # prints the cfg paths that would run without running TLC
TLA2TOOLS_JAR=/path/to/tla2tools.jar npm run verify -- --only lockframe
```

Needs Java 11+ (Homebrew `openjdk@21` is found automatically, or set `JAVA=`) and `tla2tools.jar` pinned in `verification/tools.lock`. Set `TLA2TOOLS_JAR` to use a shared jar (checked first, before `verification/.tools/tla2tools.jar`); both are sha256-verified against `verification/tools.lock`, and `--list` skips the Java/jar checks. The script never downloads anything. If the jar is missing, it prints the one `curl` line to fetch it. TLC output for every config lands in `verification/lockframe/out/`, which is git-ignored.

Read the result like this:

- `FAIL lockframe/<cfg> -> <Property>`: the model breaks a property (`moves.cfg`, `hits.cfg`, `saw75.cfg`, `seam_arc.cfg`, `window.cfg`, or `nondec.cfg`). Inspect the error-trace in `verification/lockframe/out/<cfg>.out`, translate it step-by-step into `applyDemoRotation` / `beginGrab` / `setBounds` calls, and replay it in a vitest case. If the real code shows the bug, it is a finding: report it with that call sequence and stop. If the real code does not show it, suspect the model first and compare the failing action against `verification/lockframe/MAPPING.md` line by line.
- `FAIL lockframe/chart.mmd or chart-report.md is stale`: the model changed but the committed chart did not. Run `node verification/lockframe/chart.mjs`, review the diff of `chart.mmd` and `chart-report.md`, update the embedded chart in `verification/lockframe/REPORT.md`, and commit.
- `FAIL lockframe/M<n>: wanted <Property> violated, got pass`: a deliberate bug stopped failing its check (`M1`–`M16`). Fix the mutant config or the model before committing.
- `FAIL lockframe/M<n>.patch does not apply` (when `--mutate-code` or `npm run check:mutants` is used): `src/` moved around the patch context (`M1`/`M3` target `src/core/timeline.ts`; `M2`/`M4`–`M16` target `src/core/game-state.ts`). Re-generate that `.patch` file against the new lines without altering its defect.
- `FAIL lockframe/M<n>.patch: conformance test still passes`: `verification/lockframe/conformance.test.ts` is missing a case that exercises mutant `M<n>`. Add a targeted test for `M<n>` before committing.
- `note  lockframe/<Name>: counterexample found as expected`: expected report-only counterexamples in `expected/*.cfg` (`NoLostHitWide`, `HitTimesNotFuture`, `HitTimesOrdered`). Not a failure.

## Keep it synced

If you are changing one of the verified rules in `src/`:

1. Update the affected branch in `verification/lockframe/LockFrame.tla` and update `verification/lockframe/MAPPING.md` to match.
2. Regenerate the state chart with `node verification/lockframe/chart.mjs` (runs TLC on `chart.cfg`, maps states via `chart.view.mjs`, and writes `chart.mmd` and `chart-report.md`). Paste the new `chart.mmd` and state counts into `verification/lockframe/REPORT.md`.
3. Add a new property + dedicated mutant (`mutants/M*.cfg` and `.patch`) for any new rule, ensure `conformance.test.ts` catches it, update any displaced mutant `.patch`, and run `npm run verify -- --only lockframe --mutate-code` (plus `npm test && npm run build && npm run check:mutants`) after committing `src/`.
