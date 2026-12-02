# 锁帧规则形式化验证报告（Day 3：`applyDemoRotation` / `stepDemoRotation`）

[LockFrame.tla](./LockFrame.tla) 对 Necro-Jockey 运行时实际调用的搓盘判定主路径（`src/core/game-state.ts` 中的 `applyDemoRotation` / `stepDemoRotation` / `beginGrab` / `endGrab` / `setBounds` 与 `src/core/timeline.ts`）进行了状态空间穷举检验，并通过 [conformance.test.ts](./conformance.test.ts) 与真实 TypeScript 浮点代码对齐；原有仅在旧测试中残留的 `applyRotation` 与 `src/slice/` 已按 M5-T2 删除。

## 覆盖范围

| 模块 | 覆盖函数 / 常量 | 说明 |
|---|---|---|
| `src/core/game-state.ts` | `applyDemoRotation`、`stepDemoRotation`、`beginGrab`、`endGrab`、`setBounds`、`syncBurnoutAndMaxHeat`、`pruneHitTimes` | 绿区 `[0, 5)` 双向移动、蓝区 `[5, 7)` 扇区边界、红区 `7.0` 50ms 锁帧、`7.5` `double_edge_saw` 50ms 独立锁、`rip` 嵌锯 `>=7.8` 与反拉 `<=6.2`、`Burnout` 积热上限与阻塞、紫区 `9.0` Overload Burst 与 `seam_arc` 120ms 冷却互斥、`events` 排序及 `hitTimes` 滑窗修剪 |
| `src/core/timeline.ts` | `thetaToT`、`frameIndexOf`、`walkOverlap`、`crossingLines` | 开闭区间越线净计数、负方向旋转帧索引正模wrap |
| `src/config.ts` | `FRAMES_PER_REV`、`DEMO_MOVE_FRAMES`、`WALK_FRAMES`、`HIT_BOUNDARY`、`SECOND_SAW_BOUNDARY`、`DISCHARGE_BOUNDARY`、`RIP_ARM_T`、`RIP_TRIGGER_T`、`LOCK_MS`、`SEAM_ARC_COOLDOWN_MS`、`INTERP_MAX_GAP_MS`、`BURNOUT_MS`、`OVERLOAD_HEAT_THRESHOLD`、`HEAT_MAX_DEFAULT` | 与 [MAPPING.md](./MAPPING.md) 的缩放参数严格对照 |

注：本模型聚焦抓盘采样与位置/冷却判定主路径；`tickMotor` 冷却与蓝区停盘/格挡宽限（`isParrying`、`PARRY_OMEGA_MAX`、`PARRY_GRACE_MS`）以及伤害/特效数值由 `src/core/game-state.test.ts` 单元测试覆盖。

## 验证性质与 TLC 基线结果

按 `open-questions.md` 中的 **M5-T2-Q1 Option A** 用户裁定（2026-12-02，`ops#47`），`s.hitTimes` 不要求全局严格递增 `<`；基线验证拆为 6 个无有损 `VIEW` 裁剪的正交与交互配置，全部无反例通过：

| 配置 | 检验焦点与性质 | 不同状态数 / 总生成状态 | 耗时 |
|---|---|---:|---:|
| [moves.cfg](./moves.cfg) | `Q = 2` 半帧位移：`TypeOK`、`OneHitPerCrossing`（`7.0`/`7.5`/`9.0`）、`FrameInRange`、`WalkOnlyMovesX`（`DEMO_MOVE_FRAMES = 5`）、`XInBounds` | 4,880 / 417,561 | 1s |
| [hits.cfg](./hits.cfg) | `7.0` 锁、`rip`、`overload`、`Burnout` 与 `-1ms` 倒退时间戳：`TypeOK`、`OneHitPerCrossing`、`NoLostHit`、`FrameInRange`、`EventsNonDecreasing`、`MinHitGap`、`BurnoutBlocksRed` | 20,773 / 1,483,305 | 29s |
| [saw75.cfg](./saw75.cfg) | `7.5` `double_edge_saw` 独立 50ms 锁与 `Burnout` 隔离：`TypeOK`、`OneHitPerCrossing`、`NoLostHit`、`FrameInRange`、`EventsNonDecreasing`、`MinSecondSawGap`、`BurnoutBlocksRed` | 28,574 / 2,986,894 | 62s |
| [seam_arc.cfg](./seam_arc.cfg) | `9.0` `seam_arc` 120ms 冷却与 Overload Burst 互斥：`TypeOK`、`OneHitPerCrossing`、`NoLostHit`、`FrameInRange`、`EventsNonDecreasing`、`MinSeamArcGap`、`SeamArcExcludesOverload` | 24,175 / 2,066,070 | 35s |
| [window.cfg](./window.cfg) | `-1ms` 倒退与滑窗清理：`HitTimesWindowed` 及 `7.0`/`rip` 主属性 | 83,221 / 5,418,293 | 69s |
| [nondec.cfg](./nondec.cfg) | `dt >= 0` 下三线协同（`7.0 + 7.5 + 9.0 + rip + overload + Burnout + hitTimes` 序列）：含全部核心性质、`HitTimesNonDecreasing` 与 `EventsNonDecreasing` | 22,364 / 1,256,383 | 37s |

## 状态图（由 `chart.mjs` 从模型自动生成）

状态图由 [chart.mjs](./chart.mjs) 调用 TLC 导出 [chart.cfg](./chart.cfg)（3,916 个不同状态，67,582 个生成状态，18,736 条原始迁移）并经 [chart.view.mjs](./chart.view.mjs) 归并生成到 [chart.mmd](./chart.mmd) 与 [chart-report.md](./chart-report.md)。`npm run verify` 每次都会重新生成并与已提交文件进行 `cmp -s` 比对，防止模型变更后图文档失步。

```mermaid
flowchart TD
  %% Necro-Jockey 锁帧与判定状态图（applyDemoRotation / stepDemoRotation）
  START(( ))
  walk["绿区行走段（0–4 帧）"]
  START --> walk
  parry["蓝区弹反姿态（5–6 帧）"]
  red_ready["红区（7.0 / 7.5 判定就绪，>=7.8 嵌锯）"]
  red_cool["红区（7.0 / 7.5 50ms 锁帧冷却中）"]
  disch_ready["紫区卸力段（9–11 帧，9.0 过载/电弧就绪）"]
  disch_cool["紫区卸力段（9–11 帧，120ms 电弧冷却中）"]
  burnout["过热烧毁锁定（阻塞 7.0/7.5 与 Rip，保留 9.0 电弧）"]
  burnout -->|"烧毁期满恢复"| disch_cool
  burnout -->|"烧毁期满恢复"| disch_ready
  burnout -->|"烧毁期满恢复"| parry
  burnout -->|"烧毁期满恢复"| red_cool
  burnout -->|"烧毁期满恢复"| red_ready
  burnout -->|"烧毁期满恢复"| walk
  disch_cool -->|"红区积热满槽 -> Burnout"| burnout
  disch_cool -->|"搓盘旋转"| disch_ready
  disch_cool -->|"搓盘旋转"| red_ready
  disch_cool -->|"搓盘旋转"| walk
  disch_ready -->|"红区积热满槽 -> Burnout"| burnout
  disch_ready -->|"搓盘旋转"| red_ready
  disch_ready -->|"搓盘旋转"| walk
  parry -->|"红区积热满槽 -> Burnout"| burnout
  parry -->|"越过 7.0/7.5 进入 50ms 锁帧"| red_cool
  parry -->|"搓盘旋转"| red_ready
  parry -->|"搓盘旋转"| walk
  red_cool -->|"红区积热满槽 -> Burnout"| burnout
  red_cool -->|"回转入蓝区（可触发 Rip）"| parry
  red_cool -->|"50ms 锁帧期满"| red_ready
  red_cool -->|"搓盘旋转"| walk
  red_ready -->|"红区积热满槽 -> Burnout"| burnout
  red_ready -->|"越过 9.0 触发交界电弧"| disch_cool
  red_ready -->|"搓盘旋转"| disch_ready
  red_ready -->|"搓盘旋转"| parry
  red_ready -->|"越过 7.0/7.5 进入 50ms 锁帧"| red_cool
  red_ready -->|"搓盘旋转"| walk
  walk -->|"红区积热满槽 -> Burnout"| burnout
  walk -->|"搓盘旋转"| disch_ready
  walk -->|"搓盘旋转"| parry
  walk -->|"越过 7.0/7.5 进入 50ms 锁帧"| red_cool
  walk -->|"搓盘旋转"| red_ready
```

## 预期反例（`verification/lockframe/expected/`，只报告不失败）

| 配置 | 反例性质 | 原因与代码对照 |
|---|---|---|
| [NoLostHitWide.cfg](./expected/NoLostHitWide.cfg) | `NoLostHitWide` | 当采样间隔超过 `INTERP_MAX_GAP_MS`（`100ms`）时跳过插值、把越线记到当前 `nowMs`，会连带锁掉随后真正在 `lockMs` 后的越线。 |
| [HitTimesNotFuture.cfg](./expected/HitTimesNotFuture.cfg) | `HitTimesNotFuture` | 浏览器或系统时钟偶发倒退 `1ms` 时，`s.hitTimes` 内可保留一条略高于最新 `nowMs` 的记录；`pruneHitTimes` 仅裁剪 `<= nowMs - 1000`。 |
| [HitTimesOrdered.cfg](./expected/HitTimesOrdered.cfg) | `HitTimesOrdered` | **M5-T2-Q1 Option A**：`7.0`、`7.5` 与 `9.0 seam_arc` 各自冷却独立且 `rip` / `overload` 无锁，同一次调用或倒退时间戳会使 `s.hitTimes` 出现同值（如 `[200, 200]`）或逆序（`[200, 199]`）；生产统计函数 `hitsPerSecond` 与 `pruneHitTimes` 均只做遍历计数与窗口过滤，不依赖严格递增。 |

## 改坏版校验（`mutants/M1`–`M16`，双向命中）

全部 16 个改坏版均满足：`mutants/M*.cfg` 在 TLC 中精确违反其声明的性质（各耗时 0–1s），同时 `mutants/M*.patch` 能通过 `npm run check:mutants` 应用到真实 `src/`，并使 [conformance.test.ts](./conformance.test.ts) 在 `--mutate-code` 下失败：

| 编号 | 注入缺陷 | 目标性质 |
|---|---|---|
| `M1` | `crossingLines` 误用闭区间 | `OneHitPerCrossing` |
| `M2` | `7.0` 被锁跳过仍写 `lastBoundary7LockMs` | `NoLostHit` |
| `M3` | `frameIndexOf` 负数未正模回绕 | `FrameInRange` |
| `M4` | `stepDemoRotation` 全周位移替代 `walkOverlap` | `WalkOnlyMovesX` |
| `M5` | `stepDemoRotation` 省略 `clamp(x, xMin, xMax)` | `XInBounds` |
| `M6` | `stepDemoRotation` 省略 `pruneHitTimes` | `HitTimesWindowed` |
| `M7` | `7.0` 命中忘更新 `lastBoundary7LockMs`（Option A 同步） | `MinHitGap` |
| `M8` | 移除 `7.0` 50ms 锁判断 | `MinHitGap` |
| `M9` | `7.5` 被锁跳过仍写 `lastBoundary75LockMs` | `NoLostHit` |
| `M10` | 移除 `7.5` 50ms 锁判断 | `MinSecondSawGap` |
| `M11` | `9.0` Overload Burst 误置 `lastSeamArcMs = tc` | `NoLostHit` |
| `M12` | 移除 `9.0` `seam_arc` 120ms 冷却判断 | `MinSeamArcGap` |
| `M13` | 移除 `9.0` `!discharged` 互斥判断 | `SeamArcExcludesOverload` |
| `M14` | 移除 `7.0`/`7.5` 的 `!s.burnoutActive` 保护 | `BurnoutBlocksRed` |
| `M15` | 省略 `events.sort` | `EventsNonDecreasing` |
| `M16` | `s.hitTimes.unshift` 替代 `push` | `HitTimesNonDecreasing` |

## 真实代码一致性与重跑

- [conformance.test.ts](./conformance.test.ts)：对真实浮点实现运行 200 组 `dt >= 0` 随机长序列 + 200 组含 `-1ms` 倒退随机长序列 + 边界落地、`NoLostHit`、双线锁、冷却互斥、Burnout、`events` 排序及 Option A 同值/逆序核对场景（5/5 通过）。
- 全量校验：`npm run verify -- --only lockframe`
- 注入真实代码改坏版校验：`npm run verify -- --only lockframe --mutate-code`（需 `src/` 工作区干净）
- 重新生成状态图：`node verification/lockframe/chart.mjs`
