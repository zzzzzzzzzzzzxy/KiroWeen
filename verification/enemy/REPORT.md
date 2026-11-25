# 敌人状态机形式化验证报告（Wave 1–3 全波次）

验证对象：`src/combat/enemy.ts` 的 `createBattle`、`applyPlayerActions`、`tickBattle` 敌人战斗状态机。
代码版本：同步至提交 `68a3d5b`（在 `82e18fe` M2-T1/T2/T3 三波全状态机基础上完成 `M2-T5-Q1` 浮点容差最小修复）。
重跑：`npm run verify`（锁帧与敌人状态机一并检查）；`npm run verify -- --mutate-code` 会同时把每个突变补丁打到真实代码上验证。

## 结论

1. **三波离散事件顺序性质全部成立**：在 TLA+/TLC 模型覆盖的全部可达状态空间内（1,452,929 个生成状态 / 77,180 个去重状态，耗时约 13 秒），HP/盾边界、近战蓄力单次三种结果、圣火红圈恰好爆燃一次且无视招架与紫电、`channel_heal` 打断完备性、`channel_heal` 与 `windup_melee` 不重叠、眩晕不叠加不刷新（含 G-17 `shatter`）、`vulnMult` 倍率约束（1.5 / 1.25 / 1.0）、`victory`/`defeat` 后状态冻结均成立；10 个故意改坏的突变体（`M1`–`M10`）在模型和真实代码补丁测试中均被抓到。
2. **真实浮点一致性测试检出的 `M2-T5-Q1` 死循环已按用户裁定（方案 A）修复并全绿**：
   验证阶段在 `82e18fe` 检出 `src/combat/enemy.ts` `tickBattle` 于 `computeLayout(1280, 720)` 和 `computeLayout(390, 844)` 真实视口尺寸下因 IEEE 754 浮点舍入在 `approaching` ↔ `idle_ready` 之间陷入死循环（`open-questions.md` `M2-T5-Q1`）。经用户裁定方案 A 后，已在提交 `68a3d5b` 引入 `DIST_EPS = 1e-9` 最小修复（不改战斗语义、不放宽验证性质、不改 spec）；修复后 `npm test`（100/100）、`npm run build` 与 `npm run verify` 全部通过。

## 发现的反例（现有代码 Bug）

### 反例 1：`tickBattle` 在 `approaching` 与 `idle_ready` 之间浮点舍入死循环

- **代码位置**：`src/combat/enemy.ts:601-647`（`tickBattle` 的 `approaching` 与 `idle_ready` 分支）。
- **复现输入**：`computeLayout(1280, 720)` 下 `engageDistPx = 70.34939999999999`，取 `zombie.x = 268.8428787878788`、`enemy.x = zombie.x + engageDistPx + 0.5`、`dtMs = 16`（`computeLayout(390, 844)` 同样可触发，如 `zombie.x = 86.19886363636363`、`engageDistPx = 49.6485`）。
- **发生了什么（用代码里的词）**：
  1. `tickBattle` 进入 `approaching`（Wave 1 `penitent` 或 Wave 2 `shield_knight`），因 `maxMovePx >= neededPx`，执行 `enemy.x = zombie.x + battle.arena.engageDistPx`（`339.1922787878788`），扣除 `timeUsedMs`，调 `enterIdleReady(battle, zombie.x)` 切入 `idle_ready`，进入下一次 `while (remMs > 0 && battle.outcome === 'ongoing')` 循环。
  2. 下一轮循环开始计算 `const dist = enemy.x - zombie.x`。由于 IEEE 754 双精度加法后再减法，`(zombie.x + engageDistPx) - zombie.x` 向上舍入 1 ULP，得到 `70.3494 > 70.34939999999999`（即 `dist > engageDistPx` 多出约 `1.42e-14 px`）。
  3. `idle_ready` 分支检查 `if (dist > maxReadyDist)`（此时 `maxReadyDist === battle.arena.engageDistPx`）为真，立即调 `enterApproaching(battle)` 切回 `approaching` 并 `continue`（不消耗 `remMs`）。
  4. `approaching` 分支再次看到 `dist > engageDistPx`，算出 `neededPx ≈ 1.42e-14`、`timeUsedMs ≈ 2.37e-13 ms`，把 `enemy.x` 重新赋成完全相同的浮点数并回到 `idle_ready`。
  5. 当 `remMs >= 5000` 时，`remMs - timeUsedMs === remMs`，`while` 循环永不终止；即使在普通 60fps 的 `dtMs = 16` 帧内，每轮仅扣减 `2.37e-13 ms`，需循环约 $6.75 \times 10^{13}$ 次才能结束，直接卡死页面。
- **报告产物处理与修复状态**：在 `verification/enemy/conformance.test.ts` 中通过代理属性读取计数（上限 5000 次）忠实检出该违规并记入 `open-questions.md` `M2-T5-Q1`；按用户裁定方案 A 于提交 `68a3d5b` 在 `src/combat/enemy.ts` 引入 `DIST_EPS = 1e-9` 修复后，1280×720 与 390×844 真实视口终止性检查及 `npm test`（100/100）、`npm run verify` 已全部转绿。

## 性质和结果（对照 `m2-plan.md` §4）

| 编号 | 性质名 | 大白话 | 坏了的后果 | 模型（Wave 1–3） | 真实代码 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| §4.1 | `ResourcesInBounds` | 僵尸和敌人的 `hp` 恒在 `[0, maxHp]`，`shield` 恒在 `[0, maxShield]` | 血量或护盾变负或溢出上限 | 成立 | 成立 |
| §4.2 | `EnemyRightOfZombie` | 敌人恒在僵尸右侧：`enemy.x > zombie.x`（G-12） | 僵尸走穿敌人，攻击方向错乱 | 边界外（见下文） | 成立（`conformance.test.ts` 与 `enemy.test.ts`） |
| §4.3 | `MeleeAtMostOnce` / `MeleeValidOutcome` | 每次 `windup_melee` 至多结算一次命中，且结果只能是命中扣血、完美弹反、射程外躲开之一 | 一次蓄力打两下，或者走出射程还掉血 | 成立 | 成立 |
| §4.4 | `AoeExactOnce` | 地面圣火红圈一旦放下恰好爆燃一次；紫电与弹反不能取消，爆燃时圈内必掉 35 且无视 `isParrying` | 红圈被紫电取消、爆两次、或蓝区硬抗 | 成立 | 成立 |
| §4.5 | `ChannelHealInterruptComplete` | `channel_heal` 累计实际 HP 伤害达 40 或受 `overload` 必打断，且离开后累计值归零 | 吟唱回血打不断，或残留旧伤害导致下次秒断 | 成立 | 成立 |
| §4.6 | `HealMeleeNoOverlap` | `channel_heal` 与 `windup_melee` 不重叠，进行中不被后到点的冷却抢占 | 边吟唱回血边蓄力挥锤，或吟唱半途被直接打断切挥锤 | 成立 | 成立 |
| §4.7 | `StunNoStackOrRefresh` / `VulnMultValid` | `stunned` 不叠加不刷新（含 `shatter` G-17）；`vulnMult` 只在弹反眩晕为 1.5、`vulnerable` 为 1.25、其余为 1.0 | 破盾或紫电把 1.5x 弹反易伤刷掉，或虚弱期/眩晕结束倍率错误 | 成立 | 成立 |
| §4.8 | `FrozenAfterOutcome` | `outcome` 为 `victory` 或 `defeat` 后，`BattleState` 不再变化 | 结算后还在掉血或切状态 | 成立 | 成立 |
| 活性 | `tickBattle` 有限步终止 | `tickBattle` 对真实布局坐标必须在有限步内返回 | 游戏帧死循环卡死页面 | 整数离散模型不覆盖 | **成立**（`82e18fe` 检出反例 1，`68a3d5b` 已修复） |

## 能失败才算数：突变体（`mutants/M1`–`M10`）

每个突变体在模型中通过 `MUTANT` 开关（`mutants/M*.cfg`）验证，在真实代码中通过补丁（`mutants/M*.patch`）验证。

| 变体 | 改坏的地方 | 模型里违反的性质 | 一致性测试抓到的情况 |
| :--- | :--- | :--- | :--- |
| `M1` | 去掉 `enemy.hp` / `zombie.hp` 的 `Math.max(0, ...)` 下界钳位 | `ResourcesInBounds` | `enemy.hp out of bounds` |
| `M2` | `windup_melee` 命中后忘记把 `phase` 切回 `idle_ready` | `MeleeAtMostOnce` | `too many melee resolutions` |
| `M3` | `windup_melee` 满条时忽略 `hitDist > attackRangePx` 检查 | `MeleeValidOutcome` | `melee resolved out of range` |
| `M4` | `shatter` / `overload` 命中时去掉 `phase !== 'stunned'` 守卫，覆盖已有眩晕 | `StunNoStackOrRefresh` | `stun stacked or refreshed` |
| `M5` | `stunned` 结束时忘记重置 `vulnMult = 1.0` | `VulnMultValid` | `bad vulnMult in approaching` |
| `M6` | 去掉 `applyPlayerActions` 与 `tickBattle` 开头的 `outcome !== 'ongoing'` 守卫 | `FrozenAfterOutcome` | `mutated after victory/defeat` |
| `M7` | `channel_heal` 期间收到伤害或紫电时漏掉打断判定 | `ChannelHealInterruptComplete` | `healInterruptAccDmg failed to interrupt` |
| `M8` | `channel_heal` 期间 `meleeCooldownMs` 归零时提前抢占切入 `windup_melee` | `HealMeleeNoOverlap` | `channel_heal preempted before completion` |
| `M9` | `overload` 错误取消 `windup_aoe` 并清掉 `aoeZone`（且模型同时检查招架不可挡） | `AoeExactOnce` | `windup_aoe cancelled by player action` |
| `M10` | `startVulnerable` 忘记设置 `vulnMult = 1.25` | `VulnMultValid` | `bad vulnMult in vulnerable (1)` |

## 工具和为什么选它

- **TLA+ / TLC v1.7.4**（`tla2tools.jar`，sha256 见 `verification/tools.lock`），Java 21：敌人状态机核心风险是动作批处理（`applyPlayerActions`）、帧步进循环（`tickBattle` 的 `while (remMs > 0)`）与冷却调度、二连重锤→红圈→虚弱循环、僵尸移动交错时的离散状态转移，用 TLC 穷举所有合法交错顺序最直接。
- **一致性测试 `verification/enemy/conformance.test.ts`（Vitest）**：分三部分：
  1. **模型迹回放（model-trace replay）**：将 `EnemyFSM.tla` 的 Wave 1–3 代表路径（含 `deflect`、`shatter`、G-17 不叠加、回血打断、不重叠、二连锤弹反接续、红圈无视招架/紫电、压线命中、`1.25x` 虚弱与三波通关冻结）逐拍在真实 `src/combat/enemy.ts` 上重放。
  2. **400 组随机序列（每组 200 步）**：在整数坐标战场测试全部 §4 性质与 `enemy.x > zombie.x`。
  3. **真实视口浮点终止性检查**：使用 `computeLayout(1280, 720)` 与 `computeLayout(390, 844)` 检测 `tickBattle` 循环读取次数上限（`82e18fe` 捕捉到反例 1，`68a3d5b` 修复后通过）。

## 范围与边界（验证了什么，没验证什么）

**模型的边界（`baseline.cfg`）：**

- 阶段范围：Wave 1 教廷苦修者（`penitent`）、Wave 2 圣银重盾卫（`shield_knight`）与 Wave 3 断头台处刑官（`executioner`），覆盖全部 7 种 `EnemyPhase`（`approaching`、`idle_ready`、`windup_melee`、`windup_aoe`、`channel_heal`、`stunned`、`vulnerable`）。
- 数值缩放：`ZOMBIE_MAX_HP = 50`、`PENITENT_MAX_HP = 12`、`SHIELD_KNIGHT_MAX_HP = 16`、`SHIELD_KNIGHT_SHIELD = 8`、`EXECUTIONER_MAX_HP = 24`、`DEFLECT_DAMAGE = 1`、`HEAL_INTERRUPT_DMG = 8`、`EXECUTIONER_AOE_DAMAGE = 35`；动作伤害 `4 / 8 / 12` 使 `1.0x / 1.25x / 1.5x` 均为整数；时间参数缩为 `DtSet = {1, 2, 3}`、`WINDUP = 2`、`INTERVAL = 2 / 0`、`HEAL_INTERVAL = 3`、`HEAL_DURATION = 2`、`AOE_WINDUP = 2`、`VULNERABLE = 2`、`PARRY_STUN = 2`、`OVERLOAD_STUN = 1`、`SHATTER_STUN = 1`，保留单帧跨越多阶段与眩晕时长顺序。
- 全状态空间：1,452,929 个生成状态，77,180 个去重状态，TLC 耗时约 13 秒。

**不覆盖（及由谁覆盖）：**

- **连续像素距离与 `enemy.x > zombie.x`（§4.2）**：离散模型把 `enemy.x - zombie.x` 抽象为 `distStep \in {0, 1, 2}`，把红圈命中抽象为 `inAoeZone \in BOOLEAN`，不建模连续坐标、`enforcePushback`、`centerX ± halfWidth` 浮点边界与 `resizeBattle`。该部分由 `src/combat/enemy.test.ts` 与 `verification/enemy/conformance.test.ts` 覆盖（依赖 `layout.ts` 保证 `xMax <= enemySpawnX - 0.35 * Hz`）。
- **浮点舍入误差**：模型使用精确整数，不建模 IEEE 754 浮点运算——反例 1 正是在真实浮点一致性测试中被抓出的。
- **`main.ts` 表现层与 `game-state.ts` 降热接线**：不在战斗状态机模型内。

## 状态图（Wave 1–3）

`chart.mmd` 由状态图工具基于 `chart.cfg`（含 `VIEW ChartView`，396 个去重状态，在 500 状态预算内）与 `chart.view.mjs` 生成。

```mermaid
---
title: "Necro-Jockey 敌人状态机 Wave 1-3"
---
stateDiagram-v2
  state "Wave 1 教廷苦修者" as s0 {
    s1: 逼近 approaching
    s2: 紫电麻痹 stunned 1.0x
    s3: 待命 idle_ready
    s4: 近战蓄力 windup_melee
    s5: 弹反眩晕 stunned 1.5x
    [*] --> s1
  }
  state "Wave 2 圣银重盾卫" as s6 {
    s7: 逼近 approaching
    s8: 紫电麻痹 stunned 1.0x
    s9: 待命 idle_ready
    s10: 近战蓄力 windup_melee
    s11: 吟唱回血 channel_heal
    s12: 弹反眩晕 stunned 1.5x
    [*] --> s7
  }
  s13: 战败 战斗冻结
  state "Wave 3 断头台处刑官" as s14 {
    s15: 逼近 approaching
    s16: 紫电麻痹 stunned 1.0x
    s17: 弹反眩晕 stunned 1.5x
    s18: 近战蓄力 windup_melee
    s19: 红圈蓄力 windup_aoe
    s20: 拔锤虚弱 vulnerable 1.25x
    [*] --> s15
  }
  s21: 胜利 战斗冻结
  [*] --> s0
  s1 --> s2: 紫电命中 #8594; 麻痹 1.0s
  s1 --> s4: 进入交战距离并蓄力
  s1 --> s3: 进入交战距离
  s2 --> s1: 眩晕结束#65288;远距#65289;
  s7 --> s8: 紫电命中 #8594; 麻痹 1.0s
  s3 --> s2: 紫电命中 #8594; 麻痹 1.0s
  s3 --> s4: 冷却结束#65292;开始近战蓄力
  s2 --> s3: 眩晕结束#65288;近距#65289;
  s4 --> s2: 紫电命中 #8594; 麻痹 1.0s
  s4 --> s5: 招架态命中 #8594; 完美弹反
  s4 --> s13: 重锤命中且僵尸 HP 归零 #8594; 战败
  s7 --> s10: 进入交战距离并蓄力
  s7 --> s9: 进入交战距离
  s3 --> s1: 僵尸远离#65292;重新逼近
  s8 --> s7: 眩晕结束#65288;远距#65289;
  s4 --> s3: 满条躲开
  s15 --> s16: 紫电命中 #8594; 麻痹 1.0s
  s9 --> s8: 紫电命中 #8594; 麻痹 1.0s
  s9 --> s10: 冷却结束#65292;开始近战蓄力
  s8 --> s11: 眩晕结束立即吟唱
  s5 --> s3: 眩晕结束#65288;近距#65289;
  s10 --> s8: 紫电命中 #8594; 麻痹 1.0s
  s10 --> s12: 招架态命中 #8594; 完美弹反
  s10 --> s13: 重锤命中且僵尸 HP 归零 #8594; 战败
  s15 --> s13: 重锤命中且僵尸 HP 归零 #8594; 战败
  s15 --> s18: 进入交战距离并蓄力
  s7 --> s11: 进入交战距离并吟唱
  s11 --> s8: 紫电打断吟唱 #8594; 麻痹
  s11 --> s9: 累计实际HP伤达标 #8594; 打断吟唱
  s11 --> s10: 吟唱完成立即近战蓄力
  s9 --> s7: 僵尸远离#65292;重新逼近
  s16 --> s15: 眩晕结束#65288;远距#65289;
  s5 --> s1: 眩晕结束#65288;远距#65289;
  s10 --> s9: 满条躲开
  s11 --> s7: 累计实际HP伤达标 #8594; 打断吟唱 or 吟唱完成#65292;重新逼近
  s16 --> s18: 眩晕结束立即蓄力
  s12 --> s9: 眩晕结束#65288;近距#65289;
  s18 --> s16: 紫电命中 #8594; 麻痹 1.0s
  s18 --> s17: 招架态命中 #8594; 完美弹反
  s18 --> s13: 重锤命中且僵尸 HP 归零 #8594; 战败
  s9 --> s11: 回血冷却到点#65292;开始吟唱
  s17 --> s18: 眩晕结束立即蓄力
  s12 --> s7: 眩晕结束#65288;远距#65289;
  s12 --> s11: 眩晕结束立即吟唱
  s18 --> s15: 蓄力结束 #8594; 重新逼近
  s17 --> s15: 眩晕结束#65288;远距#65289;
  s18 --> s19: 二连重锤结束 #8594; 放下圣火红圈
  s17 --> s19: 二连重锤结束 #8594; 放下圣火红圈
  s19 --> s20: 红圈爆燃 #8594; 进入拔锤虚弱期
  s19 --> s13: 圣火红圈爆燃且僵尸 HP 归零 #8594; 战败
  s20 --> s15: 虚弱结束 #8594; 重新逼近
  s20 --> s18: 虚弱结束 #8594; 下一轮
  s0 --> s6: Wave 1 归零 #8594; 刷出圣银重盾卫
  s6 --> s14: Wave 2 归零 #8594; 刷出断头台处刑官
  s14 --> s21: 断头台处刑官 HP 归零 #8594; 胜利
```

## 重跑

```sh
npm run verify                  # 运行锁帧 + 敌人状态机全部验证
npm run verify -- --quick       # 跳过耗时较长的锁帧 hits.cfg，仍跑全部敌人验证
npm run verify -- --mutate-code # 同时把 M1–M10 补丁打到 src/ 验证能抓到（需工作区干净）
```
