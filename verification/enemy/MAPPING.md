# 敌人状态机模型与代码对照表

模型 `EnemyFSM.tla` 当前同步基线：`68a3d5b`（M2-T1 + M2-T2 + M2-T3 三波完整敌人状态机 + `M2-T5-Q1` `DIST_EPS = 1e-9` 浮点容差修复）。

## 原子步骤

| 模型动作 | 代码 | 为什么是一个不可分的步骤 |
| :--- | :--- | :--- |
| `ApplyPlayerActions` | `src/main.ts:388` `handleActions` → `src/combat/enemy.ts:438` `applyPlayerActions(battle, events, zombie, _nowMs)` | 同步 JS 函数，单次事件批处理中间无 `await` |
| `TickBattle` | `src/main.ts:616` `frame` → `src/combat/enemy.ts:581` `tickBattle(battle, dtMs, zombie, _nowMs)` | 同步 JS 函数，内部 `while (remMs > 0 && battle.outcome === 'ongoing')` 连续推进并结算多段状态 |
| `ZombieMove` | `src/main.ts:551` / `:611` 更新 `state.x` 改变相对距离 | 在两帧或两次动作调用之间，僵尸在 `[xMin, xMax]` 内移动，离散化为 `distStep` |

`resizeBattle`（`src/combat/enemy.ts:403`）是视口缩放时的像素坐标重映射（仅缩放 `enemy.x`、`attackRangePx`、`aoeZone.centerX`），不推进状态机阶段；相对位置约束由 `conformance.test.ts` 与 `enemy.test.ts` 检查。

## `applyPlayerActions` 内部顺序（`src/combat/enemy.ts:438-579`）

| 代码 | 模型（`ApplyPlayerActions` / `ActionLoop`） |
| :--- | :--- |
| `:444-446` `if (battle.outcome !== 'ongoing') return [];` | `IF MUTANT # "M6" /\ outcome # "ongoing" THEN UNCHANGED ...` |
| `:448` `enforcePushback(battle, zombie.x)` | 隐含保持 `distStep \in {0, 1, 2}`，由 `conformance.test.ts` 检查真实坐标 `enemy.x > zombie.x` |
| `:455-459` `for (...) { if (battle.outcome !== 'ongoing') break; const enemy = battle.enemy; ... }` | `ActionLoop(evs, i, st)`；波次切换（`1->2->3`）后下一事件作用于新 `enemy` |
| `:461-463` `if (ev.type === 'burnout' \|\| ev.type === 'seam_arc') continue;` | M2 无伤害无状态变更 |
| `:465-470` `slash` / `saw` / `rip`：`if (dist > enemy.attackRangePx) continue;` | `IF st.distStep = 2 THEN ActionLoop(...)`（`whiff`） |
| `:472-483` `(slash \| saw) && shield > 0`：`deflect` 固定扣 `DEFLECT_DAMAGE` HP，不扣盾、不乘倍率 | `ev \in {"slash", "saw"} /\ st.shield > 0` 扣 `DEFLECT_DAMAGE`，归零走 `HandleEnemyDefeated` |
| `:485-505` `rip && shield > 0`：`shatter` 清盾并按 `baseDamage * vulnMult` 扣 HP（G-16），启动回血周期，未在 `stunned` 才进 `SHATTER_STUN_MS`（G-17） | `ev = "rip" /\ st.shield > 0` 清 `shield = 0`、扣 HP、`StartHealCycleIfBroken`、仅 `phase # "stunned"` 进 `EnterStunned`（`M4` 强覆盖） |
| `:507-533` 破盾/无盾近战 `hit`；若 `phase === 'channel_heal'` 累加 `healInterruptAccDmg`，达 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG` 打断并重设 `healCooldownMs` | `acc >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG /\ MUTANT # "M7"` 清零并调 `EnterIdleReadyOrApproach` |
| `:536-575` `overload`：先扣 `shield` 余量扣 `hp`；破盾启动回血周期（G-8）；`channel_heal` 必打断进 `OVERLOAD_STUN_MS`；`windup_aoe` 与 `vulnerable` 不改状态（G-6） | `ev = "overload"` 先扣盾后扣血、`phase = "channel_heal"` 必打断（`M7` 跳过）、`windup_aoe` 正常不取消（`M9` 错误取消） |

## `tickBattle` 内部顺序（`src/combat/enemy.ts:581-824`）

| 代码 | 模型（`TickBattle` / `TickLoop`） |
| :--- | :--- |
| `:587-589` `if (battle.outcome !== 'ongoing') return [];` | `IF MUTANT # "M6" /\ outcome # "ongoing" THEN UNCHANGED ...` |
| `:596-599` `while (remMs > 0 && battle.outcome === 'ongoing')` | `TickLoop(remMs, st)` 递归模拟单帧连续阶段推进 |
| `:601-632` `approaching`：若为 `executioner` 且 `comboPatternIdx >= 2` 直接放下红圈 `startWindupAoe`；否则进 `engageDistPx` 后调 `enterIdleReady` | `enemyId = "executioner" /\ comboPatternIdx >= 2` 调 `StartWindupAoe`；否则到达时 `AdvanceHealCooldown` + `EnterIdleReady` |
| `:634-676` `idle_ready`：`executioner` 满二连锤直接 `startWindupAoe`；`executioner` 距离上限为 `attackRangePx`，其余为 `engageDistPx`；推进冷却并触发 `startWindupMelee` 或 `startChannelHeal` | `maxReadyDist` 按 `enemyId` 区分（`1` vs `0`），按 `nextDue` 推进冷却 |
| `:678-736` `windup_melee`：期间推进 `healCooldownMs`（不抢占）；满条判 `hitDist > attackRangePx` 躲开（`M3` 绕过）、`isParrying` 完美弹反、否则扣僵尸 HP（归零 `defeat`）；`executioner` 无论哪种结果 `comboPatternIdx += 1` 且调用 `enterIdleReadyOrApproach` | 结算三分支并递增 `executioner` 的 `comboPatternIdx`；`M2` 滞留 `windup_melee` |
| `:738-769` `windup_aoe`：满 `1000ms` 清空 `aoeZone`，若 `\|zombie.x - zone.centerX\| <= zone.halfWidth` 无论 `isParrying` 扣 `35` HP（归零 `defeat`），否则进入 `startVulnerable`（`2500ms`、`1.25x`） | `inAoeZone` 与 `isParrying` 无关（`M9` 漏防）；清空 `aoeZone = "null"` 后进 `StartVulnerable`（`M10` 漏设 `1.25x`） |
| `:771-784` `vulnerable`：满 `2500ms` 重置 `vulnMult = 1.0`、`comboPatternIdx = 0`、`meleeCooldownMs = 0`，调 `enterIdleReadyOrApproach` | 重置倍率与连段计数并调 `EnterIdleReadyOrApproach` |
| `:786-802` `channel_heal`：回血上限 `maxHp`、推进 `meleeCooldownMs`（不抢占），满 `2500ms` 后重置 `healInterruptAccDmg = 0`、`healCooldownMs = 5000` 并调 `enterIdleReadyOrApproach` | `M8` 在 `meleeCooldownMs <= 0` 时抢占进 `windup_melee`；正常等 `newElapsed >= phaseDurationMs` 后再转 |
| `:804-818` `stunned`：推进 `healCooldownMs`，满条重置 `vulnMult = 1.0`（`M5` 漏重置）与 `meleeCooldownMs` 并调 `enterIdleReadyOrApproach`（`executioner` 按已推进的 `comboPatternIdx` 续接二连锤或红圈，G-9） | `newVuln = IF MUTANT = "M5" THEN st.vulnMult ELSE VULN_NORMAL`，调用 `EnterIdleReadyOrApproach` |

## 变量与常量

| 模型 | 代码（`src/combat/enemy.ts` & `combat-config.ts`） | 备注 |
| :--- | :--- | :--- |
| `wave`、`outcome`、`meleeCooldownMs`、`healCooldownMs` | `BattleState` 同名字段（`enemy.ts:98-106`） | `healCooldownMs = null` 用哨兵 `NULL_CD = -1` 表示 |
| `zombieHp` | `BattleState.zombie.hp` | 常量 `ZOMBIE_MAX_HP`（100 缩为 50） |
| `enemyId`、`hp`、`maxHp`、`shield`、`maxShield`、`phase`、`phaseElapsedMs`、`phaseDurationMs`、`aoeZone`、`vulnMult`、`healInterruptAccDmg`、`comboPatternIdx` | `EnemyState` 同名字段（`enemy.ts:51-67`） | `vulnMult` 用整数 `100 / 125 / 150` 对应 `1.0 / 1.25 / 1.5`；`aoeZone` 用 `"null"` / `"active"` |
| `distStep` | `enemy.x - zombie.x` 的离散分区 | `0`（`<= engageDistPx`）、`1`（`<= attackRangePx`）、`2`（`> attackRangePx`） |
| `SHIELD_KNIGHT_*`、`EXECUTIONER_*`、`DEFLECT_DAMAGE`、`SHATTER_STUN_MS`、`PARRY_STUN_MS`、`OVERLOAD_STUN_MS` | `combat-config.ts:14-43` | 保留相对顺序，缩放至小整数 |

## 只在模型里的幽灵变量

| 变量 | 用途 |
| :--- | :--- |
| `stunReason` | 区分 `stunned` 来自 `"parry"`、`"overload"`、`"shatter"` 还是 `"none"`，用于 `VulnMultValid` |
| `windupResolved`、`aoeResolved` | 记录单次 `windup_melee` 与 `windup_aoe` 是否已完成结算，用于 `MeleeAtMostOnce` 与 `AoeExactOnce` |
| `step` | 记录 `doubleWindup`、`invalidMeleeOutcome`、`invalidAoeOutcome`、`missedHealInterrupt`、`preemptedHealOrMelee`、`stunMutated`、`mutatedAfterOutcome` |
