# 敌人状态机形式化验证报告（Wave 1–3 全波次 + M3 选牌与贴片战斗效果）

验证对象：`src/combat/enemy.ts` 的 `createBattle`、`applyPlayerActions`、`tickBattle`、`chooseSplice` 敌人战斗状态机。
代码版本：同步至提交 `8a83e14`（M3-T3；其中 `src/combat/` 最后改动是 M3-T2 `3a2682f`）。M2 基线是 `68a3d5b`。
重跑：`npm run verify`（锁帧与敌人状态机一并检查）；`npm run verify -- --mutate-code` 会同时把每个突变补丁打到真实代码上验证。

## 结论

1. **没有发现现有代码违反性质。** 基线配置在 212,568 个去重状态（5,703,853 个生成状态，约 1.5 分钟）内，M2 的全部性质与 M3 新增的 7 条性质都成立；21 个故意改坏的变体（`M1`–`M21`）在模型和真实代码补丁上都被抓到。
2. **发现过一处 spec 自相矛盾，不是代码违反，已裁定**：`m3-plan.md` §4 第 6 条原文“交界电弧不改变 `phase`”与 G-24“对吟唱回血累计满 40 就打断”字面冲突（`open-questions.md` `M3-T4-Q1`）。用户 2026-11-27 裁定改 §4 第 6 条措辞与 G-24 一致，代码按 G-24 实现是对的，不改 `src/` 与模型性质。基线检查的 `SeamArcKeepsPhase` 现在与 §4 第 6 条同义，字面版预期反例已删除。
3. **修正了 M2 模型的一处与代码不符**：非处刑官命中后，M2 模型写成 `distStep < 2` 进 `EnterIdleReady`，代码是 `hitDist <= engageDistPx`（`distStep = 0`）。已改成 `distStep = 0`，见 `MAPPING.md`。
4. M2 的 `M2-T5-Q1` 浮点死循环修复（`DIST_EPS`）在 M3 代码里仍在，真实视口终止性检查继续通过。

## 发现的反例

### 反例 1（M2 遗留，已修复）：`tickBattle` 在 `approaching` 与 `idle_ready` 之间浮点舍入死循环


- **代码位置**：`src/combat/enemy.ts:601-647`（`tickBattle` 的 `approaching` 与 `idle_ready` 分支）。
- **复现输入**：`computeLayout(1280, 720)` 下 `engageDistPx = 70.34939999999999`，取 `zombie.x = 268.8428787878788`、`enemy.x = zombie.x + engageDistPx + 0.5`、`dtMs = 16`（`computeLayout(390, 844)` 同样可触发，如 `zombie.x = 86.19886363636363`、`engageDistPx = 49.6485`）。
- **发生了什么（用代码里的词）**：
  1. `tickBattle` 进入 `approaching`（Wave 1 `penitent` 或 Wave 2 `shield_knight`），因 `maxMovePx >= neededPx`，执行 `enemy.x = zombie.x + battle.arena.engageDistPx`（`339.1922787878788`），扣除 `timeUsedMs`，调 `enterIdleReady(battle, zombie.x)` 切入 `idle_ready`，进入下一次 `while (remMs > 0 && battle.outcome === 'ongoing')` 循环。
  2. 下一轮循环开始计算 `const dist = enemy.x - zombie.x`。由于 IEEE 754 双精度加法后再减法，`(zombie.x + engageDistPx) - zombie.x` 向上舍入 1 ULP，得到 `70.3494 > 70.34939999999999`（即 `dist > engageDistPx` 多出约 `1.42e-14 px`）。
  3. `idle_ready` 分支检查 `if (dist > maxReadyDist)`（此时 `maxReadyDist === battle.arena.engageDistPx`）为真，立即调 `enterApproaching(battle)` 切回 `approaching` 并 `continue`（不消耗 `remMs`）。
  4. `approaching` 分支再次看到 `dist > engageDistPx`，算出 `neededPx ≈ 1.42e-14`、`timeUsedMs ≈ 2.37e-13 ms`，把 `enemy.x` 重新赋成完全相同的浮点数并回到 `idle_ready`。
  5. 当 `remMs >= 5000` 时，`remMs - timeUsedMs === remMs`，`while` 循环永不终止；即使在普通 60fps 的 `dtMs = 16` 帧内，每轮仅扣减 `2.37e-13 ms`，需循环约 $6.75 \times 10^{13}$ 次才能结束，直接卡死页面。
- **报告产物处理与修复状态**：在 `verification/enemy/conformance.test.ts` 中通过代理属性读取计数（上限 5000 次）忠实检出该违规并记入 `open-questions.md` `M2-T5-Q1`；按用户裁定方案 A 于提交 `68a3d5b` 在 `src/combat/enemy.ts` 引入 `DIST_EPS = 1e-9` 修复后，1280×720 与 390×844 真实视口终止性检查及 `npm test`（100/100）、`npm run verify` 已全部转绿。

### 已裁定的 spec 矛盾（`M3-T4-Q1`）：§4 第 6 条措辞

原措辞“交界电弧不改变 `phase`”在模型里有 7 步反例：Wave 1 `overload` 击败教廷苦修者 → `chooseSplice('seam_arc_splice')` → `overload` 破盾（`stunned`）→ `tickBattle` 走完后进 `channel_heal` → `slash` 累计 `healInterruptAccDmg` → `seam_arc` 让它达到阈值，发 `heal_interrupted`，`phase` 变 `idle_ready`。这是 G-24 要求的行为，不是代码 bug。用户裁定后 §4 第 6 条改为“对吟唱回血按累计伤害计入，累计满 40 才打断并改变 `phase`，其余情况不改变 `phase`，且绝不进 `stunned`”，`SeamArcKeepsPhase` 逐字对应这句话，那条反例随原措辞一起作废，对应的 `expected/` 配置与 `run.sh` 里 enemy 的 expected 循环已删除。

## 性质和结果（对照 `m2-plan.md` §4 与 `m3-plan.md` §4）

| 编号 | 性质名 | 大白话 | 坏了的后果 | 模型 | 真实代码 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| M2 §4.1 | `ResourcesInBounds` | 僵尸和敌人的 `hp` 恒在 `[0, maxHp]`，`shield` 恒在 `[0, maxShield]` | 血量或护盾变负或溢出上限 | 成立 | 成立 |
| M2 §4.2 | `EnemyRightOfZombie` | 敌人恒在僵尸右侧：`enemy.x > zombie.x`（G-12） | 僵尸走穿敌人，攻击方向错乱 | 边界外（见下文） | 成立（`conformance.test.ts` 与 `enemy.test.ts`；`drafting` 期间不检查，敌人已死） |
| M2 §4.3 | `MeleeAtMostOnce` | 每次 `windup_melee` 至多结算一次 | 一次蓄力打两下 | 成立 | 成立 |
| M2 §4.3 / M3 §4.4 | `MeleeValidOutcome` | 每次 `windup_melee` 满条的结果只有四种：命中扣血（`zombie_hit`）、完美弹反（`perfect_parry`）、`dodge`（开始蓄力时在射程内、满条时不在）、开始蓄力时就不在射程内的落空（不发任何反馈）。`perfect_parry` 不带 `dodge` | 一次蓄力同时算弹反和躲开，或走出射程还掉血 | 成立 | 成立 |
| M2 §4.4 / M3 §4.4 | `AoeExactOnce` | 地面圣火红圈恰好爆燃一次；圈内必掉 35 且无视 `isParrying`、不发 `dodge`；圈外只发 `dodge`；紫电与弹反取消不了 | 红圈被取消、爆两次、或圈内外结果错 | 成立 | 成立 |
| M2 §4.5 | `ChannelHealInterruptComplete` | `channel_heal` 累计实际 HP 伤害达 40 或受 `overload` 必打断，离开后累计值归零 | 吟唱回血打不断，或残留旧伤害导致下次秒断 | 成立 | 成立 |
| M2 §4.6 | `HealMeleeNoOverlap` | `channel_heal` 与 `windup_melee` 不重叠 | 边吟唱边蓄力，或吟唱被冷却抢占 | 成立 | 成立 |
| M2 §4.7 / M3 §4.7 | `StunNoStackOrRefresh`、`VulnMultValid` | `stunned` 不叠加不刷新（含 `shatter` G-17、带电铁处女的免费紫电落在弹反 `stunned` 上，G-6、G-23）；`vulnMult` 只在弹反眩晕为 1.5、`vulnerable` 为 1.25、其余为 1.0 | 紫电或免费紫电把 1.5x 弹反易伤刷掉 | 成立 | 成立 |
| M2 §4.8 | `FrozenAfterOutcome` | `victory` 或 `defeat` 后 `BattleState` 不再变化 | 结算后还在掉血或切状态 | 成立 | 成立 |
| M3 §4.1 | `DraftOnlyAfterWave12`、`FrozenWhileDrafting` | `drafting` 只在 Wave 1 / 2 被击败后出现（此时 `outcome` 仍是 `ongoing`、敌人 `hp = 0`）；`drafting` 期间 `applyPlayerActions`、`tickBattle` 不改变 `BattleState` | Wave 3 击败后进选牌、选牌时敌人还在打人 | 成立 | 成立 |
| M3 §4.2 | `EquippedValid` | `equipped` 无重复且数量等于 `wave - 1`（至多 2）；`chooseSplice` 只接受当前候选；候选与已装备不相交 | 同一张贴片装两次、点候选以外的 id 也生效 | 成立（抽牌抽象见下文） | 成立；「候选恰好 3 张互不重复」由 `roguelike.test.ts` 与 `conformance.test.ts` 的随机局 `checkDraftState` 覆盖 |
| M3 §4.3 | `ChooseSpliceEffect` | `chooseSplice` 之后 `zombie.hp = min(maxHp, 原 hp + 30)`，下一名敌人在出场位置、`approaching`、满血 | 选牌不回血，或下一名敌人站在僵尸脸上 | 成立 | 成立 |
| M3 §4.5 | `CritReadyValid`、`CritConsumedOnlyByHit` | `dodgeCritReady` 是布尔，天然至多 1 层；只有装备 `recoil_spring_boots` 才可能为真；进入 `drafting` 时清掉；只被实际命中的顺劈或逆向拔刀消耗，鬼畜电锯与空挥不消耗 | 蓄势平白出现，或被鬼畜电锯吃掉 | 成立 | 成立 |
| M3 §4.6 | `SeamArcKeepsPhase` | 交界电弧绝不产生 `stunned`；`phase` 只会因 `channel_heal` 累计满阈值（G-24）而改变 | 交界电弧像紫电一样麻痹敌人 | 成立 | 成立 |
| 活性 | `tickBattle` 有限步终止 | 对真实布局坐标必须在有限步内返回 | 游戏帧死循环卡死页面 | 整数离散模型不覆盖 | 成立（`conformance.test.ts` 的真实视口检查） |

### `SeamArcKeepsPhase`

`SeamArcKeepsPhase` 对应裁定后的 §4 第 6 条：`channel_heal` 里累计到阈值，发 `heal_interrupted`（G-24），是唯一允许的 `phase` 变化；其余任何 `phase` 变化（包括进 `stunned`）都违反它。`M19`（交界电弧进 `stunned`）被它抓到。

### 抽牌的抽象

`drawSpliceChoices` 的随机抽 3 张在模型里抽象成“候选 = 全部未装备贴片”（`Pool`），`ChooseSplice` 可以选其中任一张。任何一种抽法选中的 id 都在这个集合内。因此模型能检查“只接受候选”“装备不重复”“选后回血和刷怪”，不能检查“恰好 3 张”。后者由 `roguelike.test.ts` 与 `conformance.test.ts` 随机局里每次进入 `drafting` 时的 `checkDraftState` 覆盖。

## 能失败才算数：突变体（`mutants/M1`–`M21`）

每个突变体在模型中通过 `MUTANT` 开关（`mutants/M*.cfg`）验证，在真实代码中通过补丁（`mutants/M*.patch`）验证。`npm run check:mutants` 对全部 29 个补丁（敌人 21 个、锁帧 8 个）做 `git apply --check`，CI 里这一步现在必须通过。

| 变体 | 改坏的地方 | 模型里违反的性质 | 一致性测试抓到的情况 |
| :--- | :--- | :--- | :--- |
| `M1` | 去掉命中与 `overload` 的 `Math.max(0, ...)` 下界钳位 | `ResourcesInBounds` | `enemy.hp out of bounds` |
| `M2` | `windup_melee` 命中后忘记把 `phase` 切回 `idle_ready` | `MeleeAtMostOnce` | `too many melee resolutions` |
| `M3` | `windup_melee` 满条时忽略 `hitDist > attackRangePx` 检查 | `MeleeValidOutcome` | `melee resolved out of range`、`dodge` 追踪 |
| `M4` | `shatter` / `overload` 命中时去掉 `phase !== 'stunned'` 守卫 | `StunNoStackOrRefresh` | `stun stacked or refreshed` |
| `M5` | `stunned` 结束时忘记重置 `vulnMult = 1.0` | `VulnMultValid` | `bad vulnMult in approaching` |
| `M6` | 去掉 `applyPlayerActions` 与 `tickBattle` 开头的 `outcome !== 'ongoing'` 守卫 | `FrozenAfterOutcome` | `mutated after victory/defeat` |
| `M7` | `channel_heal` 期间收到伤害或紫电时漏掉打断判定 | `ChannelHealInterruptComplete` | `healInterruptAccDmg failed to interrupt` |
| `M8` | `channel_heal` 期间 `meleeCooldownMs` 归零时提前抢占切入 `windup_melee` | `HealMeleeNoOverlap` | `channel_heal preempted before completion` |
| `M9` | `overload` 错误取消 `windup_aoe` 并清掉 `aoeZone` | `AoeExactOnce` | `windup_aoe cancelled by player action` |
| `M10` | `startVulnerable` 忘记设置 `vulnMult = 1.25` | `VulnMultValid` | `bad vulnMult in vulnerable (1)` |
| `M11` | 去掉 `applyPlayerActions` 与 `tickBattle` 里的 `isDrafting` 守卫 | `FrozenWhileDrafting` | `mutated while drafting`、选牌重放用例 |
| `M12` | `chooseSplice` 不再检查 id 在 `draftChoices` 里 | `EquippedValid` | `chooseSplice accepted ... outside the candidates`、选牌重放用例 |
| `M13` | `chooseSplice` 漏掉 `healZombie(SPLICE_HEAL_HP)` | `ChooseSpliceEffect` | `zombie.hp ... wanted ...` |
| `M14` | 完美弹反时也 `registerDodge` | `MeleeValidOutcome` | 弹反追踪里 `perfect_parry` 后多出 `dodge` |
| `M15` | 红圈命中僵尸时也 `registerDodge` | `AoeExactOnce` | 红圈追踪里 `zombie_hit` 后多出 `dodge` |
| `M16` | `registerDodge` 不再要求装备 `recoil_spring_boots` | `CritReadyValid` | `dodgeCritReady without recoil_spring_boots` |
| `M17` | 鬼畜电锯也消耗 `dodgeCritReady` | `CritConsumedOnlyByHit` | `dodgeCritReady consumed by a non slash/rip action` |
| `M18` | `handleEnemyDefeated` 进入 `drafting` 时不清 `dodgeCritReady` | `CritReadyValid` | `dodgeCritReady kept while drafting` |
| `M19` | 交界电弧像紫电一样让敌人进 `stunned` | `SeamArcKeepsPhase` | `seam_arc stunned the enemy` |
| `M20` | 带电铁处女的免费紫电之后再 `enterStunned`（在弹反 `stunned` 上刷新） | `StunNoStackOrRefresh` | 免费紫电追踪里 `phaseElapsedMs` / 时长不对 |
| `M21` | Wave 3 击败后也进 `drafting`，不发 `victory` | `DraftOnlyAfterWave12` | 选牌重放用例里 `victory` 缺失 |

## 工具和为什么选它

- **TLA+ / TLC v1.7.4**（`tla2tools.jar`，sha256 见 `verification/tools.lock`），Java 21：敌人状态机核心风险是动作批处理（`applyPlayerActions`）、帧步进循环（`tickBattle` 的 `while (remMs > 0)`）、冷却调度、二连重锤→红圈→虚弱循环、选牌暂停与僵尸移动交错时的离散状态转移，用 TLC 穷举所有合法交错顺序最直接。
- **一致性测试 `verification/enemy/conformance.test.ts`（Vitest）**：分三部分：
  1. **模型迹回放（model-trace replay）**：Wave 1–3 代表路径（含 `deflect`、`shatter`、G-17 不叠加、回血打断、二连锤弹反接续、红圈无视招架、`1.25x` 虚弱、三波通关冻结），加 M3 三条：选牌冻结与 `chooseSplice` 回血刷怪、`dodge` 与蓄势、交界电弧与免费紫电。
  2. **400 组随机序列（每组 200 步）**：全部 §4 性质，加选牌后检查（`pickAndCheck`）、`drafting` 期间动作与 tick 不改状态、不在候选里的 id 不生效、`checkDraftState`（`drafting` 只在 Wave 1 / 2、候选 3 张互不重复未装备、装备无重复、`dodgeCritReady` 前提）、交界电弧不进 `stunned`、蓄势只被顺劈与逆向拔刀消耗。
  3. **真实视口浮点终止性检查**：`computeLayout(1280, 720)` 与 `computeLayout(390, 844)`。

## 范围与边界（验证了什么，没验证什么）

**模型的边界（`baseline.cfg`）：**

- 阶段范围：Wave 1 `penitent`、Wave 2 `shield_knight`、Wave 3 `executioner`，7 种 `EnemyPhase`，外加选牌（`draftChoices` 非空）。
- 数值缩放：`ZOMBIE_MAX_HP = 50`、`PENITENT_MAX_HP = 12`、`SHIELD_KNIGHT_MAX_HP = 16`、`SHIELD_KNIGHT_SHIELD = 8`、`EXECUTIONER_MAX_HP = 24`、`DEFLECT_DAMAGE = 1`、`HEAL_INTERRUPT_DMG = 8`、`EXECUTIONER_AOE_DAMAGE = 35`；动作伤害 `SLASH = SAW = SEAM_ARC = 4`、`RIP = 8`、`OVERLOAD = 12`，`SPLICE_HEAL_HP = 20`、`SPLICE_DODGE_CRIT_MULT = 3`；时间参数缩为 `DtSet = {1, 2, 3}` 等，同 M2。
- 贴片范围：`SpliceIds` 只放 4 个：有敌人侧效果的 `recoil_spring_boots`（蓄势）、`charged_iron_maiden`（免费紫电）、`seam_arc_splice`（交界电弧），加 `double_edge_saw` 当没有敌人侧效果的代表。
- 状态数：5,703,853 个生成状态，212,568 个去重状态，TLC 约 1.5 分钟（M4-T3 删掉没人读的幽灵标记 `seamPhaseChanged` 后，从 5,739,798 / 213,905 降到这个数）。折叠视图 `CheckView` 去掉不影响不变量的 `step.kind`、`step.action`、`step.isParrying`，且只在 `windup_melee` 时区分 `windupStartedInRange`；不折叠是约 147 万去重状态、约 12 分钟。
- 事件序列：单事件 `slash`、`saw`、`rip`、`overload`、`seam_arc`，两事件组合 `slash+overload`、`rip+slash`、`saw+rip`、`seam_arc+slash`。

**不覆盖（及由谁覆盖）：**

- **连续像素距离与 `enemy.x > zombie.x`（M2 §4.2）**：离散模型把距离抽象为 `distStep`，红圈命中抽象为 `inAoeZone`，不建模坐标、`enforcePushback`、`resizeBattle`。由 `enemy.test.ts` 与 `conformance.test.ts` 覆盖。
- **贴片伤害数值**：`ripDamageMult`（倒刺夺魂钩 ×2）、`highHeatDamageMult` 与 `heat`（超导尸油）、`ripHealHp`（倒刺夺魂钩回血）、`zombie.heat`。这些只改数值，不改状态机结构；模型里没有 `barbed_soul_hook` 与 `superconduct_oil`。由 `enemy.test.ts` 第 40、61 条等和 `conformance.test.ts` 随机局里的 HP 上下界检查覆盖。
- **`drawSpliceChoices` 的随机性与候选数量**：见「抽牌的抽象」。
- **浮点舍入误差**：模型使用精确整数；反例 1 就是在真实浮点测试中被抓出的。
- **`main.ts` 表现层与 `game-state.ts` 降热、设定热量接线**：不在战斗状态机模型内。
- **`perfect_parry` 反馈里 `setHeat` 与 `heatDelta` 的数值**：模型只区分“发了免费紫电”，不看热量；由 `enemy.test.ts` 与本文件的免费紫电重放用例覆盖。
- **`windupStartedInRange` 为假的落空**：模型和代码里开始蓄力前都先判距离，该分支实际不可达（`M3` 补丁因此靠 `dodge` 反馈被抓）。

## 状态图（Wave 1–3 与选牌 `drafting`，已按 M3 重画，对应提交 `8a83e14` 的模型）

这张图已按当前 `EnemyFSM.tla` 重画，覆盖 M3 新增的 `drafting`（选牌，Wave 1 与 Wave 2 击败后各一个）、`chooseSplice`、`dodge`、蓄势（`dodgeCritReady`）、交界电弧累计打断吟唱和带电铁处女的免费紫电。上一版是 M2 基线 `68a3d5b`，没有这些。

图由 `chart.mjs`（只用 Node 内置模块）生成，不用 `/statechart`：脚本用 `chart.cfg` 跑 TLC 并导出状态（`-dump dot,actionlabels`），按 `chart.view.mjs` 的 `state`、`flag`、`step`、`flagStep` 把每个状态与每条迁移映射成图上的节点和箭头，相同（起点、终点、文字）合并，同时写出 `chart-report.md`（状态数、箭头数、成立的性质）。状态名与箭头文字取自 `chart.view.mjs`（变量与状态名用代码里的写法）。重画：`node verification/enemy/chart.mjs`，需要 `verification/.tools/tla2tools.jar` 和 Java（`--java` 或环境变量 `JAVA` 指定）。`npm run verify` 的 enemy 段每次都重新生成到临时目录，与库里的 `chart.mmd`、`chart-report.md` 逐字节比对，不一致报 `FAIL`，`--quick` 也会跑这一步。M3 重画时图的 Mermaid 语法用 mermaid 11 的解析器检查过，没有渲染成图片做目视检查；M4-T3 入库脚本后重新生成的 `chart.mmd` 与 M3 版逐字节相同。

`chart.cfg` 的变化：

- 去掉 `VIEW`。原来的 `ChartView` 不含 `equipped`、`draftChoices`、`dodgeCritReady`，带它跑 TLC 只保留每组折叠状态里的一个代表，装备分支会被漏掉，所以改成导出完整状态图：60,039 个去重状态（861,612 个生成状态），TLC 约 15 秒，下面 17 条不变式全部成立、无死锁。`EnemyFSM.tla` 里没人引用的 `ChartView`、`SeamArcKeepsPhaseLiteral`、幽灵标记 `seamPhaseChanged` 已在 M4-T3 删除，数字比删除前少 51 个去重状态（60,090 → 60,039）。
- 不变式列表补上 M3 的 7 条（`DraftOnlyAfterWave12`、`FrozenWhileDrafting`、`EquippedValid`、`ChooseSpliceEffect`、`CritReadyValid`、`CritConsumedOnlyByHit`、`SeamArcKeepsPhase`）。
- 三个缩放常量：`SEAM_ARC_DAMAGE = 1`（累计一次未达 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG = 2`，才能画出“只累计不打断”）、`SHIELD_KNIGHT_MAX_HP = 8`、`EXECUTIONER_MAX_HP = 8`（带蓄势的顺劈与逆向拔刀、逆向拔刀破盾不会一击致死，才能画出消耗蓄势与破盾僵直）。

怎么读这张图：

- 三个大框是三个波次。`drafting` 是画在框外的节点，因为选牌期间战局暂停，不属于任何一波；Wave 1 / Wave 2 的敌人 HP 归零后进入对应的 `drafting`，`chooseSplice` 之后进入下一波的框。每个 `drafting` 都有“任何动作与 tick 都不改变战局”的自环（`FrozenWhileDrafting`）；Wave 2 之后的那个还有“候选以外的 id 无效”的自环（Wave 1 之后候选是全部 4 张贴片，没有候选以外的 id，所以没有这条）。
- Wave 2 与 Wave 3 的框里有第二个并行区域：`无蓄势` 与 `蓄势 dodgeCritReady`，因为蓄势独立于 `phase`。Wave 1 没有，因为那时还没有装备反冲弹簧靴。
- 吟唱回血上的 `交界电弧只累计伤害，未达标不打断` 自环与 `交界电弧累计伤害达标 → 打断吟唱，不进入 stunned` 是裁定后 §4 第 6 条的样子：交界电弧没有任何通向 `stunned` 的箭头。
- 两条“弹反”箭头并存：带电铁处女装备时额外放免费紫电，仍进同一个弹反眩晕，不叠加、不刷新。
- 不改变 `phase`、蓄势、选牌或胜负的迁移（`ZombieMove`、没有效果的动作）没有画。
- 图里没有“蓄力满条命中僵尸”与“红圈爆燃命中”两条存活迁移：`chart.cfg` 里 `ZOMBIE_MAX_HP = 15` 等于各敌人的重锤与红圈伤害，命中即战败，所以只画战败。完整数值下的命中由 `baseline.cfg` 覆盖。

```mermaid
---
title: "Necro-Jockey 敌人状态机 Wave 1-3 与选牌 drafting"
---
stateDiagram-v2
  state "Wave 1 教廷苦修者" as s0 {
    s1: 逼近 approaching
    s2: 待命 idle_ready
    s3: 近战蓄力 windup_melee
    s4: 紫电麻痹 stunned 1.0x
    s5: 弹反眩晕 stunned 1.5x
    [*] --> s1
  }
  s6: 选牌 drafting（Wave 1 击败后）战局暂停
  state "Wave 2 圣银重盾卫" as s7 {
    s8: 逼近 approaching
    s9: 待命 idle_ready
    s10: 近战蓄力 windup_melee
    s11: 吟唱回血 channel_heal
    s12: 紫电麻痹 stunned 1.0x
    s13: 破盾僵直 stunned 1.0x
    s14: 弹反眩晕 stunned 1.5x
    [*] --> s8
    --
    s15: 无蓄势
    s16: 蓄势 dodgeCritReady
    [*] --> s15
  }
  s17: 选牌 drafting（Wave 2 击败后）战局暂停
  state "Wave 3 断头台处刑官" as s18 {
    s19: 逼近 approaching
    s20: 近战蓄力 windup_melee
    s21: 红圈蓄力 windup_aoe
    s22: 拔锤虚弱 vulnerable 1.25x
    s23: 紫电麻痹 stunned 1.0x
    s24: 弹反眩晕 stunned 1.5x
    [*] --> s19
    --
    s25: 无蓄势
    s26: 蓄势 dodgeCritReady
    [*] --> s25
  }
  s27: 战败 战斗冻结
  s28: 胜利 战斗冻结
  [*] --> s0
  s0 --> s6: Wave 1 教廷苦修者 HP 归零 #8594; 波次清除#65292;进入选牌 drafting
  s1 --> s2: 进入交战距离
  s1 --> s3: 进入交战距离并蓄力
  s1 --> s4: 紫电命中 #8594; 麻痹 1.0s
  s2 --> s1: 僵尸远离#65292;重新逼近
  s2 --> s3: 冷却结束#65292;开始近战蓄力
  s2 --> s4: 紫电命中 #8594; 麻痹 1.0s
  s3 --> s2: 满条躲开 dodge
  s3 --> s4: 紫电命中 #8594; 麻痹 1.0s
  s3 --> s5: 招架态命中 #8594; 完美弹反
  s3 --> s6: 完美弹反后免费紫电击败 #8594; 波次清除#65292;进入选牌 drafting
  s3 --> s27: 重锤命中且僵尸 HP 归零 #8594; 战败
  s4 --> s1: 眩晕结束#65288;远距#65289;
  s4 --> s2: 眩晕结束#65288;近距#65289;
  s5 --> s1: 眩晕结束#65288;远距#65289;
  s5 --> s2: 眩晕结束#65288;近距#65289;
  s6 --> s6: 任何动作与 tick 都不改变战局
  s6 --> s7: chooseSplice 选 1 张贴片 #8594; 回血并刷出圣银重盾卫
  s7 --> s17: Wave 2 圣银重盾卫 HP 归零 #8594; 波次清除#65292;进入选牌 drafting
  s8 --> s9: 进入交战距离
  s8 --> s10: 进入交战距离并蓄力
  s8 --> s11: 进入交战距离并吟唱
  s8 --> s12: 紫电命中 #8594; 麻痹 1.0s
  s8 --> s13: 逆向拔刀破盾 #8594; 僵直 800ms
  s9 --> s8: 僵尸远离#65292;重新逼近
  s9 --> s10: 冷却结束#65292;开始近战蓄力
  s9 --> s11: 回血冷却到点#65292;开始吟唱
  s9 --> s12: 紫电命中 #8594; 麻痹 1.0s
  s9 --> s13: 逆向拔刀破盾 #8594; 僵直 800ms
  s10 --> s9: 满条躲开 dodge
  s10 --> s12: 紫电命中 #8594; 麻痹 1.0s
  s10 --> s13: 逆向拔刀破盾 #8594; 僵直 800ms
  s10 --> s14: 招架态命中 #8594; 完美弹反
  s10 --> s14: 招架态命中 #8594; 完美弹反#65292;带电铁处女放免费紫电#65288;不叠加、不刷新#65289;
  s10 --> s17: 完美弹反后免费紫电击败 #8594; 波次清除#65292;进入选牌 drafting
  s10 --> s27: 重锤命中且僵尸 HP 归零 #8594; 战败
  s11 --> s8: 交界电弧累计伤害达标 #8594; 打断吟唱#65292;不进入 stunned
  s11 --> s8: 吟唱完成#65292;重新逼近
  s11 --> s8: 累计实际HP伤达标 #8594; 打断吟唱
  s11 --> s9: 交界电弧累计伤害达标 #8594; 打断吟唱#65292;不进入 stunned
  s11 --> s9: 累计实际HP伤达标 #8594; 打断吟唱
  s11 --> s10: 吟唱完成立即近战蓄力
  s11 --> s11: 交界电弧只累计伤害#65292;未达标不打断
  s11 --> s12: 紫电打断吟唱 #8594; 麻痹
  s12 --> s8: 眩晕结束#65288;远距#65289;
  s12 --> s11: 眩晕结束立即吟唱
  s13 --> s8: 眩晕结束#65288;远距#65289;
  s13 --> s11: 眩晕结束立即吟唱
  s14 --> s8: 眩晕结束#65288;远距#65289;
  s14 --> s9: 眩晕结束#65288;近距#65289;
  s14 --> s11: 眩晕结束立即吟唱
  s15 --> s16: 满条躲开 dodge #8594; 获得蓄势
  s16 --> s15: 顺劈或逆向拔刀命中 #8594; 消耗蓄势#65288;鬼畜电锯不消耗#65289;
  s17 --> s17: 任何动作与 tick 都不改变战局
  s17 --> s17: 候选以外的 id 无效#65292;战局不变
  s17 --> s18: chooseSplice 选 1 张贴片 #8594; 回血并刷出断头台处刑官
  s18 --> s28: 断头台处刑官 HP 归零 #8594; 胜利
  s19 --> s20: 进入交战距离并蓄力
  s19 --> s23: 紫电命中 #8594; 麻痹 1.0s
  s19 --> s27: 重锤命中且僵尸 HP 归零 #8594; 战败
  s20 --> s19: 满条躲开 dodge #8594; 重新逼近
  s20 --> s21: 二连重锤结束 #8594; 放下圣火红圈
  s20 --> s23: 紫电命中 #8594; 麻痹 1.0s
  s20 --> s24: 招架态命中 #8594; 完美弹反
  s20 --> s24: 招架态命中 #8594; 完美弹反#65292;带电铁处女放免费紫电#65288;不叠加、不刷新#65289;
  s20 --> s27: 重锤命中且僵尸 HP 归零 #8594; 战败
  s20 --> s28: 完美弹反后免费紫电击败断头台处刑官 #8594; 胜利
  s21 --> s22: 红圈爆燃#65292;僵尸在圈外 dodge #8594; 进入拔锤虚弱期
  s21 --> s27: 圣火红圈爆燃且僵尸 HP 归零 #8594; 战败
  s22 --> s19: 虚弱结束 #8594; 重新逼近
  s22 --> s20: 虚弱结束 #8594; 下一轮
  s23 --> s19: 眩晕结束#65288;远距#65289;
  s23 --> s20: 眩晕结束立即蓄力
  s24 --> s19: 眩晕结束#65288;远距#65289;
  s24 --> s20: 眩晕结束立即蓄力
  s24 --> s21: 二连重锤结束 #8594; 放下圣火红圈
  s25 --> s26: 满条躲开 dodge #8594; 获得蓄势
  s25 --> s26: 红圈爆燃时僵尸在圈外 dodge #8594; 获得蓄势
  s26 --> s25: 顺劈或逆向拔刀命中 #8594; 消耗蓄势#65288;鬼畜电锯不消耗#65289;
```

## 重跑

```sh
npm run verify                  # 运行锁帧 + 敌人状态机全部验证
npm run verify -- --quick       # 跳过耗时较长的锁帧 hits.cfg，仍跑全部敌人验证
npm run verify -- --mutate-code # 同时把 M1–M21 补丁打到 src/ 验证能抓到（需工作区干净）
node verification/enemy/chart.mjs # 模型改了以后重画 chart.mmd 与 chart-report.md，再把 chart.mmd 贴进上面的状态图
```
