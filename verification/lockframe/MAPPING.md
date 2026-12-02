# 模型与代码对照（LockFrame）

[LockFrame.tla](./LockFrame.tla) 形式化模型与线上运行时代码一一对应；Day 1 / Day 2 遗留的 `applyRotation` 与 `src/slice/` 已于 M5-T2 移除。

## 状态变量映射

| 模型变量 | 代码位置 | 含义 |
|---|---|---|
| `theta` | `GameState.theta`（`src/core/game-state.ts:72`） | 累计角度（模型以 $1/Q$ 帧为单位，$Q = 2$ 时 $1$ 圈为 $P = 24$ 单位） |
| `T` | `GameState.T`（`:73`、`thetaToT` 于 `src/core/timeline.ts:9`） | 累计帧位置（模型取 $T = \theta$） |
| `frameIndex` | `GameState.frameIndex`（`:74`、`frameIndexOf` 于 `src/core/timeline.ts:13`） | 盘面当前帧索引 $[0, 11]$ |
| `x`, `xMin`, `xMax` | `GameState.x`, `xMin`, `xMax`（`:75-77`） | 玩家角色水平位置与窗口边界（与敌兵相对锚点边界） |
| `lastBoundary7LockMs` | `GameState.lastBoundary7LockMs`（`:85`） | `7.0` 判定线最近一次命中锁帧时间戳（ms） |
| `lastBoundary75LockMs` | `GameState.lastBoundary75LockMs`（`:86`） | `7.5` 双线锯（`double_edge_saw`）最近一次命中锁帧时间戳（ms） |
| `lastSeamArcMs` | `GameState.lastSeamArcMs`（`:94`） | `9.0` 交界电弧（`seam_arc`）最近一次触发时间戳（ms） |
| `lastDemoSampleTime` | `GameState.lastDemoSampleTime`（`:89`） | 最近一次抓盘搓盘或 `beginGrab` 的采样时间戳（初始 `NaN`） |
| `hitTimeSet` / `hitTimes` | `GameState.hitTimes`（`:82`） | 滑动时间窗（`now - 1000..now`）内非 `burnout` 事件时间戳集合 / 保序序列（同值连续游程压缩至长度 $\le 2$） |
| `grabbing` | `GameState.grabbing`（`:83`） | 是否处于抓盘态 |
| `heat`, `burnoutActive`, `burnoutUntilMs` | `GameState.heatState.{heat, burnoutUntilMs}` 与 `burnoutActive`（`:78-80`） | 红区积热、过热烧毁（Burnout）锁定标记与期满时间戳 |
| `sawEmbedded` | `GameState.sawEmbedded`（`:92`） | 是否已在红区后半段嵌锯等待反拉触发 `rip` |
| `net7`, `net75`, `net9`（幽灵变量） | — | `crossingLines` 对 `7.0`、`7.5`、`9.0` 各线越线方向之和（`+1` / `-1`） |
| `lastHit7Tc`, `lastHit75Tc`, `lastSeamArcTc`（幽灵变量） | — | 各带锁判定线实际最近一次命中的真实 `tc`（不受 mutant 对锁计时器的篡改） |
| `step`（幽灵变量） | — | 单步迁移产生的标志：`lost*`、`lostWide*`、`tooClose*`、`slid`、`both9`、`redInBurnout`、`unsortedEvents` |

## 常量映射（模型缩小比例）

| 模型常量 | 代码出处（`src/config.ts` / 修饰符） | 说明 |
|---|---|---|
| `Q = 2` | — | 以半帧（$0.5$ 帧）为最小整数步，精准表示 `SECOND_SAW_BOUNDARY = 7.5`（$15$） |
| `FPR = 12` | `FRAMES_PER_REV = 12` | 旋转一周总帧数（$P = 24$） |
| `DEMO_MOVE_FRAMES = 5` | `DEMO_MOVE_FRAMES = 5` | 绿区行走段 `[0, 5)` |
| `INIT_WALK_FRAMES = 6` | `WALK_FRAMES = 6` | `createGameState` 计算初始 `x` 使用的步幅帧数 |
| `BOUNDARY = 14` | `HIT_BOUNDARY = 7` | $7 \times Q = 14$ |
| `SECOND_BOUNDARY = 15` | `SECOND_SAW_BOUNDARY = 7.5` | $7.5 \times Q = 15$（装备 `double_edge_saw` 时启用） |
| `DISCHARGE_BOUNDARY = 18` | `DISCHARGE_BOUNDARY = 9` | $9 \times Q = 18$ |
| `RIP_TRIGGER_T = 13`, `RIP_ARM_T = 16` | `RIP_TRIGGER_T = 6.2`, `RIP_ARM_T = 7.8` | 保持严格全序 $6 < \text{RIP\_TRIGGER} < 7 < 7.5 < \text{RIP\_ARM} < 9$ |
| `lockMs = 1..2`, `SEAM_ARC_COOLDOWN_MS = 2..4` | `LOCK_MS = 50`, `SEAM_ARC_COOLDOWN_MS = 120` | 按模型时间尺度缩小；正交配置 `seam_arc.cfg` 取 `SEAM_ARC_COOLDOWN_MS = 4 > lockMs = 2` |
| `INTERP_MAX_GAP_MS = 1..3`, `WINDOW_MS = 2..4`, `BURNOUT_MS = 2..4` | `INTERP_MAX_GAP_MS = 100`, 窗口 `1000`, `BURNOUT_MS = 1500` | 保持：触发、锁定中、插值阈上下界、滑窗修剪与 Burnout 到期解除全可达 |
| `OVERLOAD_HEAT = 1..2`, `MAX_HEAT = 2..3` | `OVERLOAD_HEAT_THRESHOLD = 0.75`, `HEAT_MAX_DEFAULT = 1.0` | 保留低热 / 过载区间 `[OVERLOAD, MAX)` / 满热 `Burnout` 三段语义；每次半帧红区重叠记 1 单位热量 |
| `MaxStep = 10`（或 `18`） | `normalizeDelta` 限幅 $(-\pi, \pi]$（$\le 6$ 帧 $= 12$ 单位） | `MaxStep = 10`（$5$ 帧，安全 $< P = 24$）与 `moves.cfg` 的 `MaxStep = 18` 均单步至多越同一条判定线 1 次 |

## 动作映射

| 模型动作 | 代码函数 | 说明 |
|---|---|---|
| `ApplyDemoRotation` | `applyDemoRotation` → `stepDemoRotation`（`src/core/game-state.ts:469`, `:253`） | 更新 `theta`/`T`/`frameIndex`、按 `walkOverlap(a, b, 5, 12)` 移位并钳制 `x`、检测 Burnout 到期与红区积热触发 `burnout`、判定 `rip` 嵌锯/反拉、执行 `7.0`/`7.5` 50ms 锁与 `9.0` Overload Burst / `seam_arc` 120ms 冷却互斥、`events.sort`、追加非 `burnout` 事件到 `hitTimes` 并执行 `pruneHitTimes` |
| `BeginGrab` | `beginGrab`（`src/core/game-state.ts:164`）与调用侧设 `grabbing = true` | 进入抓盘态并更新 `lastDemoSampleTime` |
| `Release` | `endGrab`（`src/core/game-state.ts:179`） | 退出抓盘态，角度与锁帧计时保持不变 |
| `SetBounds` | `setBounds`（`src/core/game-state.ts:193`） | 缩放并钳制 `x` 至 `[xMin, xMax]`（仅在 `XLo < XHi` 的位移配置中启用） |

## M5-T2-Q1 裁定与正交分解说明

- **Option A 裁定（`open-questions.md` M5-T2-Q1）**：因 `applyDemoRotation` 对 `7.0`、`7.5`、`9.0 seam_arc` 采用独立冷却锁，且 `rip` 与 `overload` 无时间锁，所有非 `burnout` 事件共写一个 `s.hitTimes`，并发命中或倒退时间戳必然导致相邻相等（如 `[200, 200]`）或逆序（`[200, 199]`）。裁定不修改产品代码，原全局严格递增 `HitTimesOrdered`（`<`）移入 [expected/HitTimesOrdered.cfg](./expected/HitTimesOrdered.cfg) 作为预期反例说明；基线改验单线各自严格间隔（`MinHitGap` / `MinSecondSawGap` / `MinSeamArcGap`）、单次 `events` 非递减（`EventsNonDecreasing`）与不倒退时间下 `s.hitTimes` 非递减（`HitTimesNonDecreasing`）。
- **无 `VIEW` 正交分解**：`7.0` 锁、`7.5` 锁与 `9.0 seam_arc` 锁互不读取对方的冷却时间戳，仅共享 `burnoutActive`/`heat` 与 `events`/`hitTimes` 汇合。因此基线拆分为 `moves.cfg`（纯位移动态）、`hits.cfg`（`7.0` + `rip` + `overload` + `burnout`）、`saw75.cfg`（`7.5` 双线锁 + `burnout`）、`seam_arc.cfg`（`9.0` 冷却 + 过载互斥）、`window.cfg`（倒退与滑窗集合）与 `nondec.cfg`（`7.0 + 7.5 + 9.0 + hitTimes` 序列合并交互）。全部 6 个配置均不使用有损 `VIEW` 状态折叠。

## 性质与改坏版（Mutants）对应关系

| 性质 | 含义 | 改坏版 `.patch` / `.cfg` |
|---|---|---|
| `OneHitPerCrossing` | `7.0`/`7.5`/`9.0` 净越线数等于阶跃计数差 | `M1`（`src/core/timeline.ts` 闭区间） |
| `NoLostHit` | 插值窗口内且未进冷却/未被 `rip`/过载占用的合法越线不丢命中 | `M2`（`7.0` 被锁更新）、`M9`（`7.5` 被锁更新）、`M11`（`overload` 误写 `lastSeamArcMs`） |
| `FrameInRange` | `frameIndex` 恒在 `[0, 11]` | `M3`（`src/core/timeline.ts` 未正数取模） |
| `WalkOnlyMovesX` | 非绿区 `[0, 5)` 旋转不改变 `x` | `M4`（全周位移替代 `walkOverlap`） |
| `XInBounds` | `x` 恒在 `[xMin, xMax]` | `M5`（移除 `clamp`） |
| `HitTimesWindowed` | `s.hitTimes` 仅保留 `> now - WINDOW_MS` 项 | `M6`（移除 `pruneHitTimes`） |
| `MinHitGap` | `7.0` 任意连续两次真实命中时间差 $\ge$ `LOCK_MS` | `M7`（忘更新 `lastBoundary7LockMs`，Option A）、`M8`（移除 `7.0` 锁判断） |
| `MinSecondSawGap` | `7.5` 任意连续两次命中时间差 $\ge$ `LOCK_MS` | `M10`（移除 `7.5` 锁判断） |
| `MinSeamArcGap` | `9.0` 任意连续两次 `seam_arc` 时间差 $\ge$ `SEAM_ARC_COOLDOWN_MS` | `M12`（移除 `120ms` 冷却判断） |
| `SeamArcExcludesOverload` | `9.0` 正转触发 Overload Burst 时不同时发 `seam_arc` | `M13`（移除 `!discharged` 互斥） |
| `BurnoutBlocksRed` | Burnout 期间不产生 `7.0`/`7.5`/`rip` 命中 | `M14`（移除 `!s.burnoutActive` 保护） |
| `EventsNonDecreasing` | 单次 `applyDemoRotation` 返回 `events` 按时间戳非递减 | `M15`（移除 `events.sort`） |
| `HitTimesNonDecreasing` | 时间戳不倒退（$dt \ge 0$）时 `s.hitTimes` 非递减 | `M16`（`unshift` 替代 `push`） |
