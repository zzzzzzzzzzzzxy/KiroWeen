## Q1（任务 T16）
- 位置：tasks.md T16 第 5 点（T04 用例 6）、design.md §3.2 第 3 步
- 问题：按 design.md §3.2 第 3 步实现越线时刻线性插值 `tc` 后，未改动的 T04 用例 6（`hit rate cap <= 20 hits per 1000ms half-open window`）运行结果为 39 次命中，而非期望的 40 次。此外，T16 新增用例 2 要求 `time === 50`，在 IEEE 754 浮点累加下 `framesToRad(6.5) + framesToRad(1)` 经 `thetaToT` 后得到 `7.499999999999999`，插值结果为 `50.000000000000085`（`toBe(50)` 失败，`toBeCloseTo(50, 9)` 可通过）。
- 我卡住的原因：
  1. 在 T04 用例 6 中，`i = 0 (time=0)` 因与上一步间隔 1000ms > `INTERP_MAX_GAP_MS(100)` 不插值，`tc = 0`；`i = 6 (time=60)` 插值 `tc ≈ 55` 命中；此后每 50ms 理论上界（`i = 11, 16, 21, ...`）恰好满足 `tc - lastHitTime === 50`。但在 IEEE 754 浮点累加 `s.theta += framesToRad(±0.2)` 下，实际差值出现约 `49.99999999999998 < 50`（例如 `54.99999999999996` 与后续 `tc` 之差），导致某次 50ms 边界越线被 `tc - s.lastHitTime < hitbox.lockMs` 跳过，总命中数变为 39（`[0, 54.99999999999996, ...]`）。
  2. tasks.md T16 第 5 点明确要求「其余 T04 用例 1、2、4、5、6、7 不改，必须仍通过……若不通过，停下写 open-questions.md，不要改用例」，因此不能自行修改用例 6 或擅自放宽锁帧容差。
- 可选方案（不要自己选）：
  - A：在 `tasks.md` 中更新 T04 用例 6 的期望值或步长/时间序列（以及明确 T16 用例 2 使用 `toBeCloseTo(50, 9)` 还是 `toBe(50)`），保持 `design.md` §3.2 严格 `< lockMs` 不变。
  - B：在 `design.md` §3.2 锁帧判定中引入浮点容差（例如 `tc - s.lastHitTime < lockMs - eps`），或对 `tc` 做舍入。

已由 Kiro 裁定：方案 B（见 tasks.md Q1 裁定）

## Q2（任务 S01）
- 位置：design.md §3.4 / tasks.md S01 测试用例 2
- 问题：`findOnset(x, 44100, 1.2, 100)` 对 1.2345s 处的 5ms 方波脉冲，按 1ms 步长、10ms 窗口 RMS 和 `env[i] - env[i - 3]` 计算，返回 1.232s（居中窗口）或 1.237s（后向窗口）或 1.227s（前向窗口），与 1.2345s 的最小误差为 0.0025s，超过用例要求的 ≤ 0.002s。
- 我卡住的原因：在 `aroundS - searchMs = 1.100s` 起的 1ms 整数步长网格上，10ms 居中窗口在 `t = 1.232s`（误差 0.0025s）处 `env[i] - env[i - 3]` 达到最大（覆盖 2.5ms 脉冲 vs 前 3ms 覆盖 0ms），任意标准 10ms 窗口对齐方式都无法满足 `≤ 0.002s`；我不能自行放宽测试用例阈值或修改算法参数。
- 可选方案（不要自己选）：A 将 tasks.md S01 测试用例 2 的容差放宽到 `≤ 0.003`（或改脉冲位置到整数 ms 如 `1.234s` 并明确窗口对齐方式，如居中 `[t - 5ms, t + 5ms)`） / B 修改 `findOnset` 的步长或窗口定义。

已由 Kiro 裁定：见 tasks.md

## Q3（任务 S01）
- 位置：design.md §3.5 / tasks.md S01 完成标准
- 问题：在无头 Chrome 中用 `OfflineAudioContext.decodeAudioData` 解码 `public/audio/in-a-heartbeat.mp3` 后，`findOnset` 测得 `measuredDownbeatS = 73.866`，与 `EXCERPT_OFFSET_S = 73.845` 相差 `0.021s`（21ms），超出 `|measuredDownbeatS − 73.845| ≤ 0.005` 的要求。
- 我卡住的原因：design.md §3.5 明确指出浏览器解码 MP3 可能存在几十毫秒的编码器延迟，且规定「超出时不要自己改常量，写进 `open-questions.md` 并停下」。
- 可选方案（不要自己选）：A 将 `EXCERPT_OFFSET_S` 调整为 `73.866`（或按浏览器实测结果更新） / B 保持 `EXCERPT_OFFSET_S = 73.845` 并在 `JUDGE_OFFSET_MS` 或音频偏移中补偿浏览器 MP3 解码延迟 / C 放宽 S01 的 `≤ 0.005` 验收阈值。

已由 Kiro 裁定：见 tasks.md

## M2-Q1（M2 规划，影响 T2）
- 位置：requirements.md R-S2.3、design.md §2.3 三波数值表
- 问题：逆向拔刀破盾时“一击直接击碎全部残余 100 点护盾并使重盾卫僵直 800ms”，没写这一刀的 30 点基础伤害是否同时扣 HP。紫电写了“生命/护盾混合伤害”，逆向拔刀没写。
- 推荐答案：护盾清零的同时，这一刀按 `30 × vulnMult` 扣 HP（倍率取破盾前的值，即进入僵直前）。理由：拔刀是唯一破盾手段，破盾那一下也掉血更符合“暴击”的反馈。
- 状态：已由用户裁定（2026-11-21）：采纳推荐答案。破盾那一刀的 30 点同时扣 HP，按破盾前的倍率（`30 × vulnMult`）算。见 `docs/necro-jockey-demo/m2-plan.md` G-16。

## M2-Q2（任务 M2-T2，Wave 2 圣银重盾卫）
- 位置：`docs/necro-jockey-demo/m2-plan.md` G-6 / §4 第 7 条 vs G-16 / `ops#13` 验收条件第 4 条
- 问题：当圣银重盾卫白盾大于 0 且**已经处于 `stunned` 状态**（例如先完美弹反使其进入 1500ms `stunned`、`vulnMult = 1.5`，或先紫电使其进入 1000ms `stunned`、`vulnMult = 1.0`）时，再用逆向拔刀触发 `shatter` 破盾：
  1. `m2-plan.md` G-6 规定“已在 `stunned` 时再来眩晕类效果不叠加、不刷新”，且 §4 第 7 条将作为 T5 形式化验证性质：“`stunned` 不叠加、不刷新（G-6）；`vulnMult` 只在弹反眩晕为 1.5、`vulnerable` 为 1.25，其余为 1.0（G-5）”。按此规则，已在 `stunned` 时 `shatter` 破盾并按破盾前 `vulnMult` 扣 HP 后，不应重置或覆盖正在进行的 `stunned`（保持原有剩余时长与 `vulnMult = 1.5`）。
  2. 但 `m2-plan.md` G-16（“倍率取破盾前的值（进入 800ms 僵直前）”）与 `ops#13` 第 4 条（“这一刀同时按 `30 × vulnMult` 扣 HP（倍率取破盾前的值，G-16），然后进入 `stunned` 800ms，`vulnMult = 1.0`”）字面写成破盾后进入 800ms `stunned` 并把 `vulnMult` 设为 `1.0`；而 `shield > 0` 时 `vulnMult` 唯一可能不为 `1.0` 的情况正是刚刚弹反触发了 `stunned`。
- 可选方案（不要自己选）：
  - **A（遵守 G-6 与 §4 第 7 条“不叠加、不刷新”）**：逆向拔刀破盾始终清零白盾并按破盾前 `vulnMult` 扣 `30 × vulnMult` HP；仅当 `enemy.phase !== 'stunned'` 时才进入 `800ms` `stunned`（`vulnMult = 1.0`）；若已在 `stunned`（弹反 1500ms 或紫电 1000ms），则不覆盖、不刷新原有 `stunned` 时长与 `vulnMult`。
  - **B（按 `ops#13` 第 4 条字面覆盖）**：逆向拔刀破盾无论当前是否已在 `stunned`，均按破盾前 `vulnMult` 扣 HP 后强制重置为 `800ms` `stunned`、`vulnMult = 1.0`（需同步在 G-6 / §4 第 7 条与 T5 性质中豁免 `shatter` 覆盖弹反/紫电眩晕）。
- 状态：已由用户裁定（2026-11-21）：选 A（不叠加、不刷新）。`shatter` 时清零白盾，按破盾前 `vulnMult` 扣 `30 × vulnMult` HP；若当时未在 `stunned` 中，进入 `stunned` 800ms、`vulnMult = 1.0`；若已在 `stunned` 中，保留原有剩余时长与 `vulnMult`，不叠加、不刷新（G-6 / §4 第 7 条）。见 `docs/necro-jockey-demo/m2-plan.md` G-17。

## M2-T5-Q1（T1 `tickBattle` 浮点精度死循环，影响 `src/combat/enemy.ts`）
- 位置：`src/combat/enemy.ts:601-647`（`tickBattle` 的 `approaching` ↔ `idle_ready` 循环）
- 问题：在 `verification/enemy/conformance.test.ts` 对 `computeLayout(1280, 720)`（`engageDistPx = 70.34939999999999`）与 `computeLayout(390, 844)`（`engageDistPx = 49.6485`）做真实浮点验证时，`tickBattle` 陷入死循环。原因：
  1. `approaching` 在 `maxMovePx >= neededPx` 时设置 `enemy.x = zombie.x + battle.arena.engageDistPx` 并切入 `idle_ready`；
  2. 同一 `tickBattle` 的下一轮 `while (remMs > 0)` 计算 `dist = enemy.x - zombie.x`，在 IEEE 754 下 `(zombie.x + engageDistPx) - zombie.x` 会向上舍入 1 ULP（如 `70.3494 > 70.34939999999999`，多出 `1.42e-14 px`）；
  3. `idle_ready` 判定 `dist > maxReadyDist`（`penitent`/`shield_knight` 下 `maxReadyDist === battle.arena.engageDistPx`）为真并无时间消耗地切回 `approaching`；`approaching` 算出 `timeUsedMs ≈ 2.37e-13 ms`，把 `enemy.x` 设为完全相同的浮点数并再次切回 `idle_ready`。当 `remMs >= 5000` 时 `remMs - timeUsedMs === remMs` 永不终止；即使在 `dtMs = 16` 帧内也会循环约 $6.75 \times 10^{13}$ 次卡死页面。
- 可选方案（T5 按规矩不改产品代码 `src/`，待用户裁定或后续修复）：
  - A：在 `idle_ready` 退回 `approaching` 的判定中加入浮点容差（例如 `dist > maxReadyDist + 1e-9`），且在 `approaching` 到达后保证不因 1 ULP 误差立即回退。
  - B：在 `approaching` 到达时对 `enemy.x` 向下修正 1 ULP（或仅在 `dist > maxReadyDist` 且超出容差时重新逼近）。
- 状态：已由用户裁定选 A 并已修复（2026-11-25，提交 `68a3d5b`）：在 `src/combat/enemy.ts` 引入 `DIST_EPS = 1e-9` 处理 `enterIdleReadyOrApproach` 与 `tickBattle` 中 `approaching` / `idle_ready` 的浮点残差判定；`npm test`（100/100）、`npm run build` 与 `npm run verify` 全绿，已推至 `exec/necro-jockey-day3`。

## M3-T0-Q1（任务 M3-T0，`verification/lockframe/conformance.test.ts` 的注释）
- 位置：`m3-tickets.md` T0 验收条件第 2 条（扫 `verification/**/*.ts`，报零注释违例）vs T0「涉及文件」与 T4「涉及文件」
- 问题：`verification/lockframe/conformance.test.ts` 现有 28 行 `//` 或 `/** */` 注释，M2 之前遗留。`check-terms` 接进 `npm test` 后该文件会让全局变红；T0 与 T4 的涉及文件都没有列它，没有 ticket 负责删这些注释。
- 我的处理（未选方案前的临时做法）：`scripts/check-terms.mjs` 的 `COMMENT_WHITELIST` 里放这一个文件，其余 `src/`、`tests/`、`verification/**/*.ts` 全部按零注释检查。没有改这个文件。
- 可选方案（不要自己选）：
  - A：T4 把这个文件的注释删掉，同时删掉白名单这一行（推荐，T4 本来就在重放代码上动 `verification/`；只删注释不改断言，`npm run verify` 能自证）。
  - B：单开一张小 ticket 删注释。
  - C：长期保留白名单（等于承认验证文件可以带注释，需要改 `AGENTS.md` 的规矩）。
- 状态：已由用户裁定（2026-11-26）：选 A。M3-T4 已删除该文件的全部遗留注释（只删注释，断言未改），并把 `scripts/check-terms.mjs` 的 `COMMENT_WHITELIST` 清空；`npm test`（含 `check-terms`）与 `npm run verify` 全绿。

## M3-T4-Q1（任务 M3-T4，`m3-plan.md` §4 第 6 条 vs G-24，影响 `src/combat/enemy.ts` 的 `resolveSeamArc`）
- 位置：`docs/necro-jockey-demo/m3-plan.md` §4 第 6 条“交界电弧不改变敌人 `phase`、不产生 `stunned`”；同文件 G-24“对吟唱回血只计入伤害累计（满 40 打断），不像紫电那样立即打断”。
- 问题：两处字面互相矛盾。`resolveSeamArc` 按 G-24 写：`phase === 'channel_heal'` 时累计 `healInterruptAccDmg`，达到 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG`（40）就发 `heal_interrupted` 并调 `enterIdleReadyOrApproach`，`phase` 从 `channel_heal` 变成 `idle_ready`（或 `approaching`、`windup_melee`）。`enemy.test.ts` 第 54 条也按这个写。按 §4 第 6 条字面读，这是一次 `phase` 改变。
- 反例（用代码里的词，模型里数值缩小，TLC 7 步，`verification/enemy/expected/SeamArcKeepsPhaseLiteral.cfg`）：
  1. Wave 1 `applyPlayerActions([overload])` 击败教廷苦修者，发 `wave_cleared`，进入选牌。
  2. `chooseSplice('seam_arc_splice')`，刷出圣银重盾卫（`approaching`）。
  3. `applyPlayerActions([overload])` 破盾，`phase` 为 `stunned`，`healCooldownMs` 启动。
  4. `tickBattle` 把 `stunned` 走完，进入 `channel_heal`。
  5. `applyPlayerActions([slash])` 命中，`healInterruptAccDmg` 累计。
  6. `applyPlayerActions([seam_arc])` 让 `healInterruptAccDmg` 达到阈值，发 `heal_interrupted`（`reason: 'damage'`），`phase` 变为 `idle_ready`。
- 我的处理：不改 `src/`，不放宽性质。`EnemyFSM.tla` 里拆成两条：`SeamArcKeepsPhase`（基线必须成立）只允许 `phase` 因 `channel_heal` 累计满阈值而改变，且绝不产生 `stunned`；`SeamArcKeepsPhaseLiteral`（字面版 §4 第 6 条）放在 `expected/`，`npm run verify` 里报 `note`，不计失败。代码目前满足前者，`M19`（交界电弧进 `stunned`）被前者抓到。
- 可选方案（不要自己选）：
  - A：改 `m3-plan.md` §4 第 6 条措辞为“交界电弧不产生 `stunned`；`phase` 只会因 G-24 的吟唱累计打断而改变”（推荐，代码与 `enemy.test.ts` 已是这个行为）。
  - B：改 G-24 与代码，让交界电弧对吟唱回血既不累计也不打断（要改 `src/combat/enemy.ts`、`enemy.test.ts` 与模型）。
- 状态：已由用户裁定（2026-11-27）：选 A，改 `m3-plan.md` §4 第 6 条措辞与 G-24 一致，代码按 G-24 实现是对的，不改 `src/` 与模型性质。M3 收尾已按此改措辞、删除字面版预期反例 `expected/SeamArcKeepsPhaseLiteral.cfg` 与 `run.sh` 里 enemy 的 expected 循环，并按 M3 模型重画 `chart.mmd`。

## M5-T2-Q1（任务 M5-T2，`applyDemoRotation` / `stepDemoRotation` 违反原有基线性质 `P5 HitTimesOrdered`）
- 位置：`src/core/game-state.ts:517-528`（`stepDemoRotation` 将所有非 `burnout` 动作事件写入 `s.hitTimes`）vs `verification/lockframe/LockFrame.tla:292` / `REPORT.md:22` / `verification/lockframe/conformance.test.ts:216`（`P5 HitTimesOrdered`：`hitTimes` 严格递增 `hitTimes[i] < hitTimes[i + 1]`）
- 问题：
  Day 2 的 `applyRotation` 只有 `7.0` 一条判定线和全局唯一的 `50ms` 锁帧（`lastHitTime`），因此无论 `dt = 0` 还是时间戳倒退（`ALLOW_BACKWARD_TIME = TRUE`），任意两次命中间隔至少 `50ms`，`s.hitTimes` 必然严格递增。
  迁移到 `applyDemoRotation` / `stepDemoRotation` 后，`7.0`（`lastBoundary7LockMs`）、`7.5`（`lastBoundary75LockMs`）、`9.0 seam_arc`（`lastSeamArcMs`）各自独立冷却，且 `rip` 与 `overload` 无时间锁，但全部非 `burnout` 事件（`slash`、`7.0 saw`、`7.5 saw`、`rip`、`overload`、`seam_arc`）都往同一个 `s.hitTimes` 追加 `ev.time`。在真实代码与临时 TLA+ 模型中，`P5 HitTimesOrdered` 在两类场景下均被打破：
  1. **时间戳严格递增（`dt > 0`）且无任何贴片（`modifiers = undefined`）也会产生相等项 `[200, 200]`**：
     - `createGameState` → `beginGrab(s, 0)` → 设 `s.heatState.heat = 0.7` → `applyDemoRotation(s, framesToRad(9.2), 200)`（`dt = 200 > INTERP_MAX_GAP_MS(100)`，`canInterp = false`）：同一次样本同时触发 `7.0` `slash`（`time = 200`）与 `9.0` `overload`（`time = 200`），`s.hitTimes` 为 `[200, 200]`，`200 < 200` 为假。
     - 装备 `double_edge_saw`（`hasSecondSawLine: true`）或 `seam_arc_splice`（`seamArcEnabled: true`）时同理（如 `dt = 200` 同帧越过 `7.0` 与 `7.5`，或两次 `dt = 0` 样本分别命中），真实代码 400 组随机一致性会话（`dt >= 0`）中相邻相等项共出现 **61,397 次**。
  2. **时间戳倒退 `1ms`（`ALLOW_BACKWARD_TIME = TRUE`，沿用 `hits.cfg`）时出现逆序 `[200, 199]`（弱单调 `<=` 同样被打破）**：
     - 真实代码复现（无贴片）：`beginGrab(s, 0)` → `applyDemoRotation(s, framesToRad(7.9), 200)`（`slash@200`、`sawEmbedded = true`、`s.hitTimes = [200]`）→ `applyDemoRotation(s, framesToRad(-1.8), 199)`（`dt = -1`、`rip` 无锁触发于 `tc = 199`），`s.hitTimes` 变为 `[200, 199]`（`200 > 199`）。装备 `hasSecondSawLine: true` 时先于 `t = 200` 触发 `7.0` 再于 `t = 199` 触发 `7.5` 同样产生 `[200, 199]`。
     - 临时 TLA+ 模型（`hits_ordered.cfg`）在 4 步内同样抓到反例：`Init` → `BeginGrab(t = 0)` → `ApplyDemoRotation(T: 0 -> -3.5 帧, t = -1)` 触发 `-3`（`9.0 - 12`）`seam_arc`（`hitTimes = <<-1>>`）→ `ApplyDemoRotation(T: -3.5 -> -3 帧, t = -2)` 触发 `overload`（`hitTimes = <<-1, -2>>`）。
- 实际影响与其余性质状态：
  - `src/core/game-state.ts` 中只有 `pruneHitTimes`（`:217-226`）与 `hitsPerSecond`（`:281-290`）读取 `s.hitTimes`，两者都遍历整个数组，不依赖有序或严格递增；游戏内 `hitsPerSec` 计算本身不受影响，受影响的是形式化性质 `P5 HitTimesOrdered` 及原依靠它抓错的突变体 `M7`（忘更新 `lastBoundary7LockMs`）。
  - 其余全部性质在临时 TLA+ 模型与 400 组真实代码随机测试中均未见违反：`OneHitPerCrossing`（`7.0` / `7.5` / `9.0`）、`NoLostHit`（含 `7.5` 与 `9.0 seam_arc`）、`FrameInRange`、`WalkOnlyMovesX`（`DEMO_MOVE_FRAMES = 5`）、`XInBounds`、`HitTimesWindowed`、`MinHitGap`（`7.0` 50ms）、`MinSecondSawGap`（`7.5` 50ms，与 `7.0` 独立）、`MinSeamArcGap`（`9.0` 120ms）、`SeamArcExcludesOverload`、`BurnoutBlocksRed`；原两项预期反例 `NoLostHitWide` 与 `HitTimesNotFuture` 仍按预期触发。
- 可选方案（按 `ops#47` 与 `verify` skill 不改 `applyDemoRotation`、不擅自放宽性质，待用户裁定）：
  - **A（推荐，参考 `M3-T4-Q1` 做法：不改 `src/`，明确性质口径并将原字面版归入 `expected/`）**：
    1. 将原全局严格递增 `HitTimesOrdered`（`<`）移入 `verification/lockframe/expected/HitTimesOrdered.cfg` 作预期反例报告（说明多线独立锁与无锁 `rip`/`overload`、以及倒退时间戳导致同值/逆序的原因）；
    2. 基线与 `conformance.test.ts` 改验实际契约：单条带锁判定线各自严格递增（`MinHitGap`、`MinSecondSawGap`、`MinSeamArcGap`）、单次 `applyDemoRotation` 返回的 `events` 时间非递减（`events[i-1].time <= events[i].time`）、不倒退时间下 `s.hitTimes` 非递减（`s.hitTimes[i-1] <= s.hitTimes[i]`）、`HitTimesWindowed` 仍对全体 `s.hitTimes` 成立；
    3. 原突变体 `M7`（忘写 `s.lastBoundary7LockMs = tc`）改为直接断言违反 `MinHitGap`。
  - **B（修改 `applyDemoRotation` 产品代码以保持 `HitTimesOrdered`）**：
    若要求 `s.hitTimes` 全局严格递增，需修改 `src/core/game-state.ts`（如 `hitTimes` 仅记录 `7.0`、或对同/倒退时间戳去重/夹紧），但这会改动 `hitsPerSec` 统计口径且违背 G-50 / `ops#47` 不改 `applyDemoRotation` 行为的约定。
- 状态：已由用户裁定（2026-12-02，`ops#47`）：选 A。不修改 `src/core/game-state.ts` 中的 `applyDemoRotation` 行为；将原全局严格递增 `HitTimesOrdered`（`<`）移入 `verification/lockframe/expected/HitTimesOrdered.cfg` 作预期反例说明；基线与 `conformance.test.ts` 改验单条带锁判定线严格递增（`MinHitGap` / `MinSecondSawGap` / `MinSeamArcGap`）、单次 `applyDemoRotation` 的 `events` 非递减、不倒退时间戳下 `s.hitTimes` 非递减与全体 `HitTimesWindowed`；突变体 `M7`（忘写 `lastBoundary7LockMs`）改为直接断言违反 `MinHitGap`。

## M5-T8-Q1（任务 M5-T8，用户试玩反馈调优需求 vs G-50/G-64 冻结边界与 `src/tuning.ts` 单文件限制）
- 位置：`ops#53` 用户试玩反馈评论（`#issuecomment-7344990191`，基于 `ceb6ef4`）vs `docs/necro-jockey-demo/m5-plan.md` §1「明确不做」/ G-50 / G-64、`m5-tickets.md` T8 验收条件与通用门、`AGENTS.md` 冻结规则。
- 问题：
  用户在 `ops#53` 提交试玩反馈，要求 T8「统一两端搓盘灵敏度口径，兼顾移动控制与单区反复搓，并适当提升难度」，并提及「设计真的可以，但内容确实太少，难度一般般」。经逐文件核查，当前要求与 M5 冻结规则及 T8 边界存在以下 4 项冲突/缺口：
  1. **`src/tuning.ts` 不含任何灵敏度或难度参数**：`src/tuning.ts`（497 行）仅包含程序化音效（`SFX`）、粒子/震屏/闪白（`VFX`、`SHAKE_MS`、`STUMP_FLASH_MS`）、HUD/横幅/选牌/结算/标题/教学布局尺寸与造型样式，无任何搓盘输入增益、伤害、HP、蓄力/间隔、过热或弹反窗口常量。而 `m5-plan.md` G-64 与 `ops#53` 规定 T8「只改 `src/tuning.ts`」，`AGENTS.md` 与 G-50 明确「不改 `combat-config.ts`、`config.ts` 里的冻结数值」。
  2. **两端搓盘灵敏度位于 `src/config.ts` 与 `src/input/turntable-input.ts`，且存在线性取舍**：
     - Mac 触控板 `wheel` 走 `computeWheelDeltaTheta`（`src/input/turntable-input.ts:38-45`），读取 `src/config.ts` 的 `WHEEL_SENSITIVITY_PX = 220` 与 `WHEEL_RELEASE_MS = 140`；macOS 双指滑动带高 DPI 与系统惯性，轻划即可连续输出数百至上千像素增量（`2π ≈ 1382 px`），便于在 `move`（`0~4` 帧）多圈移动，但极易冲出仅占 `2` 帧（`π/3 rad ≈ 230 px`）的 `parry` / `attack` 单区。
     - 手机触屏（`390×844` 下 `R ≈ 162.84 px`）走 `computeHybridDeltaTheta`（`src/input/turntable-input.ts:20-36`），读取 `src/config.ts` 的 `HYBRID_X_SCALE = 0.45`、`HYBRID_Y_SCALE = 0.90`、`HYBRID_EDGE_START = 0.35`、`HYBRID_EDGE_SPAN = 0.45`；`0.45 * R ≈ 73.28 px/rad`，转满 `1` 圈需 `460.4 px`（超出 `390 px` 整屏宽度），导致拇指移动局促，而 `±30–50 px` 小幅摆动正好落在 `±0.4–0.7 rad`（`±0.8–1.3` 帧），很容易在蓝/红/紫三区反复搓。此外 `src/debug/autoscratch.ts`、`src/input/turntable-input.test.ts` 与 `tests/e2e/actions.py`（硬编码 `0.45`）直接耦合这些口径。
  3. **难度参数全部在冻结的 `src/combat/combat-config.ts` 与 `src/config.ts`**：敌人 HP/白盾/伤害/蓄力/攻击间隔/回血速度/Boss 圣火与虚弱、`ZOMBIE_MAX_HP`、`PARRY_STUN_MS`、`PARRY_VULN_MULT`、`SPLICE_HEAL_HP` 在 `src/combat/combat-config.ts`；玩家输出伤害与过热/烧断/招架阈值在 `src/config.ts`。改动这两处属于解冻 v1 规则层数值，且触及 `AGENTS.md` 规定的 `npm run verify`（`verify-enemy` / `verify-lockframe`）形式化验证门与相关单测/E2E 断言。
  4. **G-53 rubric 评分与「内容太少」口径尚未确认**：`ops#53` 验收条件第 1 条要求用户按 G-53 rubric（剪影可读性 / 扇区可区分度 / 角色与背景对比 / 三敌一僵尸风格一致，1～5 分）打分；目前评论仅给定性评价，缺四项具体分数，也需确认「内容确实太少」是否仍遵守 G-50（不新增敌人/波次/贴片/模式），仅通过难度调优提升每波博弈强度。
- 我卡住的原因：按 `AGENTS.md`、`m5-plan.md` G-50/G-64、`ops#53` 与 `skills/implement` 规矩，不能擅自修改冻结的 `src/config.ts` / `src/combat/combat-config.ts` 或越界修改 `src/input/turntable-input.ts`，也不能在未获授权与口径选择前自行调参。
- 可选方案（不要自己选，待用户裁定）：
  - **维度 1（搓盘灵敏度口径统一与“兼顾移动与单区反复搓”）**：
    - **1A（只改线性标定常量）**：保留现有线性映射公式，将灵敏度参数迁入 `src/tuning.ts`（或直接解冻修改 `src/config.ts`），提高触屏水平增益（减小 `HYBRID_X_SCALE`）并大幅降低 Mac `wheel` 灵敏度（增大 `WHEEL_SENSITIVITY_PX`、视需要调整 `WHEEL_RELEASE_MS`），同步更新 `turntable-input.test.ts` 与 `tests/e2e/actions.py`。改动小，但同一线性倍率下“移动轻松”与“单区微搓稳”仍有取舍。
    - **1B（非线性能量响应曲线 + Mac 惯性阻尼，推荐）**：允许同步修改 `src/input/turntable-input.ts`（并将可调曲线参数放进 `src/tuning.ts`），对小幅/慢速微搓保持低增益稳态（易于蓝/红/紫单区精准反复搓与急刹招架），对大幅/连续快速滑动提高增益（让手机拇指也能顺畅移动），同时对 Mac `wheel` 单次/惯性长尾做限幅/衰减并统一两端“一划 ≈ 几帧”的手感口径，同步更新 `turntable-input.test.ts` 与 `tests/e2e/actions.py`。
  - **维度 2（难度提升解冻范围）**：
    - **2A（严格保持 G-50 冻结不改战斗/输入数值）**：不改 `config.ts` 与 `combat-config.ts`，T8 仅微调 `src/tuning.ts` 现有表现参数（无法回应“统一灵敏度”与“提升难度”）。
    - **2B（仅解冻 `src/combat/combat-config.ts` 战斗数值）**：保持状态机结构不变，适度提高敌人血量/伤害、缩短蓄力与攻击间隔、微调 `SPLICE_HEAL_HP` 等；改动后按规矩跑 `npm run verify -- --only enemy` 并同步 `enemy.test.ts` 与 E2E。
    - **2C（解冻 `src/combat/combat-config.ts` + `src/config.ts` 热量/招架/输出数值，推荐）**：在 2B 基础上微调红区积热 `HEAT_GAIN_PER_RAD`、电锯/紫电伤害或 `PARRY_GRACE_MS`，限制只靠蓝/红/紫三区站撸过关；改动后按规矩跑完整 `npm run verify`（`lockframe` + `enemy`）并同步相关单测与 E2E。
  - **维度 3（G-53 rubric 与内容范围）**：请补充 G-53 rubric 四项打分（1–5 分）；并确认对“内容太少”维持 G-50 边界（不加新敌人/波次/贴片，靠提升难度强化博弈深度）或另行指派需求。
- 状态：已裁定并落地执行（2026-12-02 23:48 CST，`ops#53#issuecomment-7350964386`）：**1B + 2C**，维持 G-50 内容边界；放开 `src/tuning.ts`、`src/input/turntable-input.ts`、`src/config.ts`、`src/combat/combat-config.ts` 调参及对应单测 / E2E / 形式化校验；G-53 rubric 评分延后至本轮重测后再补。
