---
name: verify-enemy-fsm
description: Check changes to the Necro-Jockey enemy combat state machine (createBattle, applyPlayerActions, tickBattle, combat constants, and layout attackRangePx/enemySpawnX) against the formally verified TLA+ model and conformance tests. Use before committing any change to src/combat/enemy.ts, src/combat/combat-config.ts, or combat-relevant layout bounds in src/render/layout.ts; when a phase transition, stun stacking, vulnMult, melee resolution, heal interrupt, AoE detonation, or outcome freeze bug is suspected; or when checking whether enemy verification is still true to the code.
---

# Verify the enemy FSM

The enemy combat state machine in `src/combat/enemy.ts` governs wave progression, the splice draft between waves (`drafting`, `chooseSplice`), melee windup resolution, `dodge` and `dodgeCritReady`, perfect parry vs overload stun rules, the free overload of `charged_iron_maiden`, `seam_arc` damage, vulnerability multipliers, shield/heal interruption, AoE detonation, and post-outcome freeze. A TLA+ model (`verification/enemy/EnemyFSM.tla`) checks all discrete interleavings of `applyPlayerActions`, `tickBattle`, `chooseSplice`, and zombie distance changes within finite scaled bounds. A conformance suite (`verification/enemy/conformance.test.ts`) replays model traces and random seeded sessions on the real TypeScript code, including real floating-point layout coordinates. Read `verification/enemy/REPORT.md` for properties, bounds, findings, and what is excluded, and `verification/enemy/MAPPING.md` for line-by-line code mapping.

## Coverage record

Sync commit: `8a83e14` (M3-T3; `src/combat/` last changed in M3-T2 `3a2682f`). At this commit the model, the 21 mutants and the conformance suite were confirmed against `src/combat/enemy.ts` and `src/combat/combat-config.ts`. The previous sync was `68a3d5b` (M2).

| File | Covered | What the verification relies on |
| :--- | :--- | :--- |
| `src/combat/enemy.ts` | `createBattle`, `applyPlayerActions`, `tickBattle`, `chooseSplice`, `isDrafting` | phase transition order across Wave 1–3, `while (remMs > 0)` loop semantics, HP/shield clamping, `deflect`/`shatter`, `channel_heal` interrupt & melee non-overlap, `windup_aoe` detonation & `vulnerable` `1.25x`, stun non-stacking (including the free overload on a parry stun), `vulnMult` rules, `drafting` freeze, `chooseSplice` heal and spawn, `dodge` (`windupStartedInRange`), `dodgeCritReady` rules, `seam_arc` never stuns, post-outcome freeze; `resizeBattle` is coordinate scaling only |
| `src/combat/combat-config.ts` | combat constants | relative durations (`PARRY_STUN_MS > OVERLOAD_STUN_MS >= SHATTER_STUN_MS`), damage/HP/shield/threshold/combo values, `SPLICE_HEAL_HP`, `SPLICE_DODGE_CRIT_MULT` |
| `src/combat/roguelike.ts` | only the contract of `drawSpliceChoices` (3 distinct unequipped ids) and `computeModifiers` flags (`seamArcEnabled`, `parryAutoDischarge`) | the model abstracts the draw; `roguelike.test.ts` and `checkDraftState` in the conformance suite check it. Damage multipliers and heat (`ripDamageMult`, `highHeatDamageMult`, `ripHealHp`) are not modeled |
| `src/render/layout.ts` | `computeLayout` | `attackRangePx`, `enemySpawnX`, and `xMax <= enemySpawnX - 0.35 * Hz` so `enemy.x > zombie.x` holds after `enforcePushback` |

## Does my change touch the verified code?

```sh
git diff 8a83e14 -- src/combat/enemy.ts src/combat/combat-config.ts src/combat/roguelike.ts src/render/layout.ts
```

No output means the verification still matches the covered code. If there is output, read each hunk and classify it:

- **No effect on the FSM**: comments, formatting, or UI-only layout fields that do not alter `attackRangePx`, `enemySpawnX`, `xMin`, or `xMax`. Run `npm run verify -- --quick` once to confirm.
- **The code changed shape**: a new wave, phase, feedback or splice effect (`drafting`, `dodge`, `dodgeCritReady`, `seam_arc`, free overload), reordered branches, changed `vulnMult` or stun guard, or altered `while (remMs > 0)` behavior. Update `verification/enemy/EnemyFSM.tla`, `verification/enemy/MAPPING.md`, mutants, and `verification/enemy/conformance.test.ts` before relying on results, then run `npm run verify`.
- **A property or spec rule changed on purpose**: update the invariant and record the old wording, new wording, and spec/issue reference in `verification/enemy/REPORT.md`.

## Run the check

```sh
npm run verify                              # lock-frame + enemy FSM TLC baseline, mutants, and conformance tests
npm run verify -- --quick                   # skips the slow lock-frame hits.cfg, runs all enemy FSM checks (the state chart check included)
npm run verify -- --mutate-code             # also applies mutants/M*.patch to src/ and expects conformance tests to catch each break (requires clean src/)
npm run verify -- --only enemy              # runs only the enemy FSM suite (--only lockframe|enemy)
npm run verify -- --only enemy --shard 1/3  # shards enemy mutants across n slices; baseline, state chart, and conformance run only on i = 1
npm run verify -- --list                    # prints the cfg paths that would run without running TLC
TLA2TOOLS_JAR=/path/to/tla2tools.jar npm run verify -- --only enemy
npm run check:mutants                       # every mutants/*.patch must still git apply --check; CI runs this and it must pass
```

Requires Java 11+ and `tla2tools.jar` pinned in `verification/tools.lock`. Set `TLA2TOOLS_JAR` to use a shared jar (checked first, before `verification/.tools/tla2tools.jar`); both are sha256-verified against `verification/tools.lock`, and `--list` skips the Java/jar checks. The enemy baseline takes about 1.5 minutes. TLC runs with `VIEW CheckView`, which folds states that differ only in `step.kind`, `step.action`, `step.isParrying` or an unread `windupStartedInRange`.

## How to read results and separate real bugs from modeling errors

- `ok` lines: property or mutant check behaved as expected.
- `FAIL ... -> <Property>` in TLC: the model broke an invariant. Read the counterexample trace in the output file named in the FAIL line (TLC prints the shortest path as numbered `State N` blocks) and replay the exact sequence of `applyPlayerActions`, `tickBattle`, and zombie moves as a test against `src/combat/enemy.ts`.
  - If the real code reproduces the failure, it is a **real bug**: report the counterexample in the code's terms in `verification/enemy/REPORT.md` and `open-questions.md`, and do not weaken the property or hide it in the model.
  - If the real code does not fail, suspect a **modeling error**: compare the failing TLA+ action line-by-line against `src/combat/enemy.ts` using `verification/enemy/MAPPING.md`.
- `FAIL enemy/chart.mmd or chart-report.md is stale`: the model changed but the committed chart did not. Run `node verification/enemy/chart.mjs`, read the `git diff` of `chart.mmd` and `chart-report.md` to confirm the new states and arrows are what the change intended, update the chart in `REPORT.md`, and commit. This step runs on every `npm run verify`, `--quick` included; it adds about 15 seconds.
- `FAIL M<n>: wanted <P> violated, got pass`: a mutant was no longer caught. Either the model drifted or the property became too weak. Fix the model or invariant.
- `FAIL conformance.test.ts`: the real TypeScript code violated an invariant or hung (for example, an IEEE 754 floating-point precision edge not visible in the integer TLA+ model). Treat it as a real code finding unless the test oracle itself is demonstrably wrong against `m2-plan.md` / `GLOSSARY.md`.

## After an intended change

1. Update `EnemyFSM.tla`, `MAPPING.md`, `mutants/M*.cfg`, `mutants/M*.patch` (verify `git apply --check verification/enemy/mutants/*.patch`), and `conformance.test.ts`.
2. Regenerate the state chart with `node verification/enemy/chart.mjs` (it runs TLC on `verification/enemy/chart.cfg`, maps the exported states through `verification/enemy/chart.view.mjs`, and writes `verification/enemy/chart.mmd` and `verification/enemy/chart-report.md`; pass `--java <path>` if `java` is not on the PATH). If the change adds a state, phase or transition, extend `chart.view.mjs` first so the new transition gets an arrow. Then paste the new `chart.mmd` into the chart section of `verification/enemy/REPORT.md` and update its numbers.
3. Confirm `npm run verify -- --mutate-code` passes completely (`verify: all checks as expected`).
4. Advance the sync commit in this skill only after confirming everything above at that commit.
