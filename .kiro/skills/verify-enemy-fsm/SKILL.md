---
name: verify-enemy-fsm
description: Check changes to the Necro-Jockey enemy combat state machine (createBattle, applyPlayerActions, tickBattle, combat constants, and layout attackRangePx/enemySpawnX) against the formally verified TLA+ model and conformance tests. Use before committing any change to src/combat/enemy.ts, src/combat/combat-config.ts, or combat-relevant layout bounds in src/render/layout.ts; when a phase transition, stun stacking, vulnMult, melee resolution, heal interrupt, AoE detonation, or outcome freeze bug is suspected; or when checking whether enemy verification is still true to the code.
---

# Verify the enemy FSM

The enemy combat state machine in `src/combat/enemy.ts` governs wave progression, melee windup resolution, perfect parry vs overload stun rules, vulnerability multipliers, shield/heal interruption, AoE detonation, and post-outcome freeze. A TLA+ model (`verification/enemy/EnemyFSM.tla`) checks all discrete interleavings of `applyPlayerActions`, `tickBattle`, and zombie distance changes within finite scaled bounds. A conformance suite (`verification/enemy/conformance.test.ts`) replays model traces and random seeded sessions on the real TypeScript code, including real floating-point layout coordinates. Read `verification/enemy/REPORT.md` for properties, bounds, findings, and what is excluded, and `verification/enemy/MAPPING.md` for line-by-line code mapping.

## Coverage record

Sync commit: `68a3d5b` (M2-T1 + M2-T2 + M2-T3, all 3 waves + `M2-T5-Q1` `DIST_EPS` float-tolerance fix). At this commit the full 3-wave model and conformance suite were confirmed against `src/combat/enemy.ts` and `src/combat/combat-config.ts`.

| File | Covered | What the verification relies on |
| :--- | :--- | :--- |
| `src/combat/enemy.ts` | `createBattle`, `applyPlayerActions`, `tickBattle` | phase transition order across Wave 1–3, `while (remMs > 0)` loop semantics, HP/shield clamping, `deflect`/`shatter`, `channel_heal` interrupt & melee non-overlap, `windup_aoe` unparryable/overload-proof detonation & `vulnerable` `1.25x`, stun non-stacking, `vulnMult` rules, post-outcome freeze; `resizeBattle` is coordinate scaling only |
| `src/combat/combat-config.ts` | combat constants | relative durations (`PARRY_STUN_MS > OVERLOAD_STUN_MS >= SHATTER_STUN_MS`), damage/HP/shield/threshold/combo values |
| `src/render/layout.ts` | `computeLayout` | `attackRangePx`, `enemySpawnX`, and `xMax <= enemySpawnX - 0.35 * Hz` so `enemy.x > zombie.x` holds after `enforcePushback` |

## Does my change touch the verified code?

```sh
git diff 68a3d5b -- src/combat/enemy.ts src/combat/combat-config.ts src/render/layout.ts
```

No output means the verification still matches the covered code. If there is output, read each hunk and classify it:

- **No effect on the FSM**: comments, formatting, or UI-only layout fields that do not alter `attackRangePx`, `enemySpawnX`, `xMin`, or `xMax`. Run `npm run verify -- --quick` once to confirm.
- **The code changed shape**: a new wave/phase (`shield_knight`, `executioner`, `channel_heal`, `windup_aoe`, `vulnerable`), reordered branches, changed `vulnMult` or stun guard, or altered `while (remMs > 0)` behavior. Update `verification/enemy/EnemyFSM.tla`, `verification/enemy/MAPPING.md`, mutants, and `verification/enemy/conformance.test.ts` before relying on results, then run `npm run verify`.
- **A property or spec rule changed on purpose**: update the invariant and record the old wording, new wording, and spec/issue reference in `verification/enemy/REPORT.md`.

## Run the check

```sh
npm run verify                  # lock-frame + enemy FSM TLC baseline, mutants, and conformance tests
npm run verify -- --quick       # skips the slow lock-frame hits.cfg, runs all enemy FSM checks
npm run verify -- --mutate-code # also applies mutants/M*.patch to src/ and expects conformance tests to catch each break (requires clean src/)
```

Requires Java 11+ and `verification/.tools/tla2tools.jar` pinned in `verification/tools.lock`.

## How to read results and separate real bugs from modeling errors

- `ok` lines: property or mutant check behaved as expected.
- `FAIL ... -> <Property>` in TLC: the model broke an invariant. Read the counterexample trace with the `/statechart` skill (which produces the shortest path in plain words) and replay the exact sequence of `applyPlayerActions`, `tickBattle`, and zombie moves as a test against `src/combat/enemy.ts`.
  - If the real code reproduces the failure, it is a **real bug**: report the counterexample in the code's terms in `verification/enemy/REPORT.md` and `open-questions.md`, and do not weaken the property or hide it in the model.
  - If the real code does not fail, suspect a **modeling error**: compare the failing TLA+ action line-by-line against `src/combat/enemy.ts` using `verification/enemy/MAPPING.md`.
- `FAIL M<n>: wanted <P> violated, got pass`: a mutant was no longer caught. Either the model drifted or the property became too weak. Fix the model or invariant.
- `FAIL conformance.test.ts`: the real TypeScript code violated an invariant or hung (for example, an IEEE 754 floating-point precision edge not visible in the integer TLA+ model). Treat it as a real code finding unless the test oracle itself is demonstrably wrong against `m2-plan.md` / `GLOSSARY.md`.

## After an intended change

1. Update `EnemyFSM.tla`, `MAPPING.md`, `mutants/M*.cfg`, `mutants/M*.patch` (verify `git apply --check verification/enemy/mutants/*.patch`), and `conformance.test.ts`.
2. Regenerate the statechart with `/statechart` from `verification/enemy/chart.cfg` and `verification/enemy/chart.view.mjs`, and update `verification/enemy/chart.mmd` and `verification/enemy/REPORT.md`.
3. Confirm `npm run verify -- --mutate-code` passes completely (`verify: all checks as expected`).
4. Advance the sync commit in this skill only after confirming everything above at that commit.
