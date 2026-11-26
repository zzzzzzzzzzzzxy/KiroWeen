# 敌人状态机模型与代码对照表

模型 `EnemyFSM.tla` 当前同步基线：`8a83e14`（M3-T3，含 M3-T1 选牌底座与 M3-T2 贴片战斗效果）。行号以该提交的 `src/combat/enemy.ts` 为准。

## 原子步骤

| 模型动作 | 代码 | 为什么是一个不可分的步骤 |
| :--- | :--- | :--- |
| `ApplyPlayerActions` | `src/main.ts:403` `handleActions` → `src/combat/enemy.ts:621` `applyPlayerActions(battle, events, zombie, _nowMs)` | 同步 JS 函数，单次事件批处理中间无 `await` |
| `TickBattle` | `src/main.ts:678` `frame` 内的 `tickBattle` → `src/combat/enemy.ts:740` `tickBattle(battle, dtMs, zombie, _nowMs)` | 同步 JS 函数，内部 `while (remMs > 0 && battle.outcome === 'ongoing' && !isDrafting(battle))` 连续推进并结算多段状态 |
| `ChooseSplice` | `src/main.ts:274` → `src/combat/enemy.ts:451` `chooseSplice(battle, spliceId)` | 同步 JS 函数，装备、回血、刷出下一名敌人在一次调用里完成 |
| `ZombieMove` | `src/main.ts` 更新 `state.x` 改变相对距离 | 在两帧或两次动作调用之间，僵尸在 `[xMin, xMax]` 内移动，离散化为 `distStep`；`drafting` 期间唱片不可抓，模型里 `ZombieMove` 要求 `draftChoices = {}` |

`resizeBattle`（`src/combat/enemy.ts:465`）是视口缩放时的像素坐标重映射，不推进状态机阶段；相对位置约束由 `conformance.test.ts` 与 `enemy.test.ts` 检查。

## 选牌（M3-T1，G-18、G-19）

| 代码 | 模型 |
| :--- | :--- |
| `:377` `isDrafting(battle)` = `battle.draftChoices.length > 0` | `Drafting(st) == st.draftChoices # {}` |
| `:381-397` `handleEnemyDefeated`：清 `aoeZone`；Wave 3 发 `victory`；Wave 1 / 2 清 `dodgeCritReady` 并 `drawSpliceChoices` | `HandleEnemyDefeated`：Wave 3 设 `outcome = "victory"`；否则 `draftChoices = Pool(s0)`、`dodgeCritReady = FALSE`；敌人保持 `hp = 0`，不再刷新 |
| `drawSpliceChoices(equipped, rng)`（`roguelike.ts`）随机抽 3 张未装备且互不重复的贴片 | 抽象：`draftChoices` 取全部未装备贴片（`Pool`），`ChooseSplice` 可选其中任一张。任一种抽法选中的 id 都在该集合内。「3 张、互不重复、未装备」由 `roguelike.test.ts` 与 `conformance.test.ts` 的 `checkDraftState` 检查，不在模型里 |
| `:627`、`:641`、`:746`、`:755` 四处 `isDrafting` 守卫 | `ApplyPlayerActions` / `TickBattle` 顶部守卫、`ActionLoop` / `TickLoop` 内的守卫（`M11` 去掉） |
| `:451-463` `chooseSplice`：`outcome !== 'ongoing'` 或 id 不在 `draftChoices` 时返回 `[]` 且不改状态；否则 `equipped.push`、清 `draftChoices`、`healZombie(SPLICE_HEAL_HP)`、`spawnNextEnemy` | `ChooseSplice`：`accepted == outcome = "ongoing" /\ (sid \in draftChoices \/ MUTANT = "M12")`，否则 `choose_rejected` 空转步；接受时 `equipped \cup {sid}`、`zombieHp' = Min(ZOMBIE_MAX_HP, zombieHp + SPLICE_HEAL_HP)`（`M13` 漏回血）、`SpawnNext` |
| `:399-411` `spawnNextEnemy`：`createEnemy`（`x = enemySpawnX`、`approaching`、`windupStartedInRange = false`）、重设 `meleeCooldownMs`、`healCooldownMs = null` | `SpawnNext`：同一批字段，`distStep = 2` |

## `applyPlayerActions` 内部顺序（`src/combat/enemy.ts:621-738`）

| 代码 | 模型（`ApplyPlayerActions` / `ActionLoop`） |
| :--- | :--- |
| `:627-629` `if (battle.outcome !== 'ongoing' \|\| isDrafting(battle)) return [];` | `IF (MUTANT # "M6" /\ outcome # "ongoing") \/ (MUTANT # "M11" /\ draftChoices # {}) THEN UNCHANGED ...` |
| `:631` `enforcePushback(battle, zombie.x)` | 隐含保持 `distStep \in {0, 1, 2}`，由 `conformance.test.ts` 检查真实坐标 `enemy.x > zombie.x` |
| `:641-643` 循环内 `if (outcome !== 'ongoing' \|\| isDrafting(battle)) break;` | `ActionLoop` 开头两个守卫：击败 Wave 1 / 2 后后续事件不再作用于任何敌人 |
| `:646-648` `burnout` | 无伤害无状态变更，不建模 |
| `:650-655` `seam_arc`：装备 `seam_arc_splice`（`mods.seamArcEnabled`）才调 `resolveSeamArc`，无射程判定 | `ev = "seam_arc"`：`SeamArcEquipped(st)` 才调 `SeamArc(st)`，不看 `distStep` |
| `:580-619` `resolveSeamArc`：`15 × vulnMult`，先扣盾后扣 HP，击败走 `handleEnemyDefeated`，破盾启动回血周期，`channel_heal` 只累计 `healInterruptAccDmg`，满 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG` 才 `enterIdleReadyOrApproach`，不进 `stunned` | `SeamArc(st)`；`M19` 让它像紫电一样进 `stunned`；幽灵标记 `seamPhaseDrift` / `seamPhaseChanged` |
| `:657-663` `slash` / `saw` / `rip`：`dist > attackRangePx` 为 `whiff` | `IF st.distStep = 2 THEN ActionLoop(...)`（空挥不消耗蓄势） |
| `:665-676` `(slash \| saw) && shield > 0`：`deflect` 固定扣 `DEFLECT_DAMAGE`，不消耗蓄势 | `ev \in {"slash", "saw"} /\ st.shield > 0` |
| `:677-709` `rip && shield > 0`：`strikeDamage`（消耗蓄势）后 `shatter`，G-17 仅 `phase !== 'stunned'` 时进 `SHATTER_STUN_MS` | `ev = "rip" /\ st.shield > 0`：`Strike(st, ev)`、`EnterStunned` 守卫（`M4` 强覆盖） |
| `:514-532` `strikeDamage`：`ev.type !== 'saw' && battle.dodgeCritReady` 时 ×`SPLICE_DODGE_CRIT_MULT` 并清 `dodgeCritReady` | `Strike(st, ev)`：`consumes == st.dodgeCritReady /\ (ev # "saw" \/ MUTANT = "M17")` |
| `:711-731` 无盾或已破盾命中；`channel_heal` 累计 `healInterruptAccDmg` 满阈值打断 | 末尾分支；`acc >= SHIELD_KNIGHT_HEAL_INTERRUPT_DMG` 且 `MUTANT # "M7"` 时打断 |
| `:732-736` `overload` → `resolveOverload` | `OverloadHit(st)` |
| `:534-578` `resolveOverload`：先扣盾余量扣 HP；击败走 `handleEnemyDefeated`；`channel_heal` 必打断进 `OVERLOAD_STUN_MS`；仅 `approaching` / `idle_ready` / `windup_melee` 进 `stunned`；`windup_aoe` 与 `vulnerable` 不改状态 | `OverloadHit(st)`；`M7` 跳过打断，`M9` 错误取消 `windup_aoe`，`M4` 在 `stunned` 上也覆盖 |
| `heat`、`ripDamageMult`、`highHeatDamageMult`、`ripHealHp` | 不建模（见 REPORT.md「范围」） |

## `tickBattle` 内部顺序（`src/combat/enemy.ts:740-1000`）

| 代码 | 模型（`TickBattle` / `TickLoop`） |
| :--- | :--- |
| `:746-748` `if (battle.outcome !== 'ongoing' \|\| isDrafting(battle)) return [];` | `TickBattle` 顶部守卫（`M6` 去掉 `outcome` 条件，`M11` 去掉 `drafting` 条件） |
| `:755` `while (remMs > 0 && battle.outcome === 'ongoing' && !isDrafting(battle))` | `TickLoop(remMs, st)` 递归模拟单帧连续阶段推进，击败 Wave 1 / 2 后循环结束 |
| `:760-791` `approaching` | `enemyId = "executioner" /\ comboPatternIdx >= 2` 调 `StartWindupAoe`；否则到达时 `AdvanceHealCooldown` + `EnterIdleReady` |
| `:793-835` `idle_ready` | `maxReadyDist` 按 `enemyId` 区分（`1` vs `0`），按 `nextDue` 推进冷却 |
| `:275-283` `startWindupMelee`：`windupStartedInRange = enemy.x - zombieX <= attackRangePx` | `StartWindupMelee`：`windupStartedInRange' = (distStep <= 1)` |
| `:837-911` `windup_melee`：满条时 `hitDist > attackRangePx` 且 `windupStartedInRange` 发 `dodge`；`isParrying` 发 `perfect_parry`，装备带电铁处女时随后 `resolveOverload(OVERLOAD_BASE_DAMAGE)`；否则 `zombie_hit` | 三分支，`expected == ExpectedMelee(distStep, windupStartedInRange, isParrying)` 与分支实际发出的集合比较，不等写 `invalidMeleeOutcome`；免费紫电走同一个 `OverloadHit`；`M3` 绕过射程判定，`M14` 弹反也发 `dodge`，`M20` 免费紫电后再进 `stunned` |
| `:504-512` `registerDodge`：发 `dodge`；装备 `recoil_spring_boots` 才置 `dodgeCritReady` | `RegisterDodge(st)`（`M16` 去掉装备判定） |
| `:913-947` `windup_aoe`：满 `1000ms` 清空 `aoeZone`；圈外发 `dodge`，圈内扣 `EXECUTIONER_AOE_DAMAGE` 且无视 `isParrying` | 圈内 / 圈外各一个结果，与 `ExpectedMelee` 同样的 `emitted` / `expected` 比较；`M9` 漏防，`M15` 圈内也发 `dodge` |
| `:949-962` `vulnerable` | 重置倍率与连段计数并调 `EnterIdleReadyOrApproach` |
| `:964-980` `channel_heal` | `M8` 在 `meleeCooldownMs <= 0` 时抢占进 `windup_melee` |
| `:982-998` `stunned` | `M5` 漏重置 `vulnMult` |

## 变量与常量

| 模型 | 代码（`src/combat/enemy.ts` & `combat-config.ts`） | 备注 |
| :--- | :--- | :--- |
| `wave`、`outcome`、`meleeCooldownMs`、`healCooldownMs`、`equipped`、`draftChoices`、`dodgeCritReady` | `BattleState` 同名字段 | `healCooldownMs = null` 用哨兵 `NULL_CD = -1`；`equipped` 在模型里是集合（代码是数组，装备顺序没有效果），重复装备由 `Cardinality(equipped) = wave - 1` 抓 |
| `zombieHp` | `BattleState.zombie.hp` | 常量 `ZOMBIE_MAX_HP`（100 缩为 50） |
| `enemyId`、`hp`、`maxHp`、`shield`、`maxShield`、`phase`、`phaseElapsedMs`、`phaseDurationMs`、`aoeZone`、`vulnMult`、`healInterruptAccDmg`、`comboPatternIdx`、`windupStartedInRange` | `EnemyState` 同名字段 | `vulnMult` 用整数 `100 / 125 / 150`；`aoeZone` 用 `"null"` / `"active"` |
| `distStep` | `enemy.x - zombie.x` 的离散分区 | `0`（`<= engageDistPx`）、`1`（`<= attackRangePx`）、`2`（`> attackRangePx`） |
| `SpliceIds` | `SPLICE_IDS`（`roguelike.ts`） | 基线只放 4 个：三张有敌人侧效果的 `recoil_spring_boots`、`charged_iron_maiden`、`seam_arc_splice`，加一张没有敌人侧效果的 `double_edge_saw` 当代表（`barbed_soul_hook`、`superconduct_oil` 只改伤害数值，不建模） |
| `SLASH_DAMAGE`、`SAW_DAMAGE`、`RIP_DAMAGE`、`OVERLOAD_DAMAGE`、`SEAM_ARC_DAMAGE`、`SPLICE_HEAL_HP`、`SPLICE_DODGE_CRIT_MULT` | `ev.baseDamage`、`SPLICE_HEAL_HP`、`SPLICE_DODGE_CRIT_MULT` | 缩放成小整数，`SPLICE_HEAL_HP = 20` 配 `ZOMBIE_MAX_HP = 50`，让回血上限钳位可达 |
| `SHIELD_KNIGHT_*`、`EXECUTIONER_*`、`DEFLECT_DAMAGE`、`SHATTER_STUN_MS`、`PARRY_STUN_MS`、`OVERLOAD_STUN_MS` | `combat-config.ts` | 保留相对顺序，缩放至小整数 |

## 与 M2 模型的一处修正

M2 模型在非处刑官命中后写成 `distStep < 2` 进 `EnterIdleReady`，代码是 `hitDist <= battle.arena.engageDistPx`（`:897`，即 `distStep = 0`）。`distStep = 1` 时模型会立刻启动 `channel_heal`，代码只回 `idle_ready`。M3 同步时改成 `distStep = 0`，与代码一致。

## 只在模型里的幽灵变量

| 变量 | 用途 |
| :--- | :--- |
| `stunReason` | 区分 `stunned` 来自 `"parry"`、`"overload"`、`"shatter"` 还是 `"none"`，用于 `VulnMultValid` |
| `windupResolved`、`aoeResolved` | 记录单次 `windup_melee` 与 `windup_aoe` 是否已完成结算，用于 `MeleeAtMostOnce` 与 `AoeExactOnce` |
| `step` | 记录 `doubleWindup`、`invalidMeleeOutcome`、`invalidAoeOutcome`、`missedHealInterrupt`、`preemptedHealOrMelee`、`stunMutated`、`mutatedAfterOutcome`、`mutatedWhileDrafting`、`invalidChoose`、`chooseWrong`、`critMisuse`、`seamPhaseDrift`、`seamPhaseChanged` |

## 模型检查用的视图

`baseline.cfg`、`mutants/M*.cfg`、`expected/*.cfg` 都带 `VIEW CheckView`。它去掉 `step.kind`、`step.action`、`step.isParrying`（只有 `step` 里的标志位被不变量读取），并且只在 `phase = "windup_melee"` 时区分 `windupStartedInRange`（只有这个阶段读它）。这是一个等价类折叠，用来把状态数从约 147 万降到约 21 万。
