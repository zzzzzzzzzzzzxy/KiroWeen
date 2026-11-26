# 锁帧规则形式化验证报告（V 阶段）

验证对象：`src/core/game-state.ts` 的 `applyRotation` 命中判定，以及 `src/core/timeline.ts` 的 `crossingLines`、`frameIndexOf`、`walkOverlap`。
代码版本：同步到提交 `8a83e14`（M3-T3）。`applyRotation`、`crossingLines`、`frameIndexOf`、`walkOverlap`、`setBounds` 的语义与 `d24c71d`（T16）相同，只有两处文字变化：`applyRotation` 里的剪枝循环抽成了 `pruneHitTimes`，`timeline.ts` 与 `sector.ts` 删掉了注释。
**覆盖边界**：只覆盖 `applyRotation`。游戏实际运行路径是 `src/main.ts:608` 调用的 `applyDemoRotation`（`src/core/game-state.ts:534`），含 7.5 第二条判定线、交界电弧冷却、热量与肌腱烧断，这些都不在模型和一致性测试内。把锁帧验证迁到 `applyDemoRotation` 留到 M5（`m3-plan.md` G-25）。
重跑：`npm run verify`（约 2 分钟）；`npm run verify -- --mutate-code` 会再把每个突变补丁打到真实代码上验证一遍。

## 结论

**没有发现意料之外的违反。** 6 条正式性质在模型和真实代码上都成立。8 个故意改坏的变体，在模型和真实代码上都被抓到。
两个预期反例都出现了，下面写清楚了怎么复现。它们是设计取舍还是 bug，由你判断。产品代码没有改。

## 性质和结果

| 编号 | 大白话 | 坏了的后果 | 模型 | 真实代码 |
|---|---|---|---|---|
| P1 `OneHitPerCrossing` | 同一次越线最多算一刀；同一条判定线不会连续两次被算成同方向越线 | 手指停在线上再继续搓，一刀被算成两刀 | 成立 | 成立 |
| P2 `NoLostHit` | 能插值的样本里，离上一刀 ≥ 50ms 的越线一定出刀 | 连斩被吞，也就是 Day 1 F1 那种问题 | 成立 | 成立 |
| P3 `FrameInRange` | `frameIndex` 永远在 0–11 之间（按 D2 修正，不是 0–5） | 画错帧，或者数组越界 | 成立 | 成立 |
| P3 `WalkOnlyMovesX` | 只有搓过行走段（第 0–5 帧）时僵尸才移动，挥砍时不滑步 | 挥砍时僵尸滑动 | 成立 | 成立 |
| P4 `XInBounds` | 包括窗口缩放之后，僵尸始终在 `[xMin, xMax]` 内 | 僵尸出屏，棘轮离合失效 | 成立 | 成立 |
| P5 `HitTimesOrdered` | `hitTimes` 严格递增 | 命中率读数错 | 成立 | 成立 |
| P5 `HitTimesWindowed` | 每次 `applyRotation` 返回后，`hitTimes` 里没有超过 1 秒的旧记录 | 命中率读数偏高，Baby Scratch 验收失真 | 成立 | 成立 |
| P6 `MinHitGap` | 相邻两刀至少相隔 50ms（新增的这条就是锁帧规则本身） | 锁帧失效，命中率超过约 20 次/秒 | 成立 | 成立 |
| P2 宽版本 `NoLostHitWide` | 按真实越线时刻算，离上一刀 ≥ 50ms 的越线都出刀，包括停顿超过 100ms 的样本 | — | **预期反例 1** | — |
| P5 上界 `HitTimesNotFuture` | `hitTimes` 里没有比当前时间还晚的记录 | — | **预期反例 2** | — |

真实代码的数值有一点浮点误差，测试按下面「范围」一节说明的容差判定。

## 两个预期反例（需要你判断）

### 反例 1：停顿超过 100ms 之后，下一刀可能被吞

模型的 4 步（时间按 50ms = 2 个单位缩小，这里换算回真实值）：

1. 你按住唱片，时间 0ms。
2. 一个样本，`T` 从 0 到 −4（还没碰到判定线 −5），时间仍是 0ms。
3. 停了 >100ms 之后来了一个样本：`T` 从 −4 到 −9，反向越过判定线 −5。因为间隔超过 `INTERP_MAX_GAP_MS`，代码不插值，`tc = time`，记为一次暴击，`lastHitTime` = 这个样本的时间。真实的越线可能发生在这次停顿里更早的时候。
4. 同一时间戳的下一个样本：`T` 从 −9 回到 −5，正向越过 −5。`tc − lastHitTime = 0 < 50ms`，被锁帧跳过。按真实时刻算，这两次越线可能已经相隔超过 50ms。

- 代码位置：`game-state.ts:101–111`（`canInterp` 为假时 `tc = time`）。这是 design.md §3.2 的写法。
- 实际影响很小。浏览器只在手指移动时发 `pointermove`，所以间隔超过 100ms 的样本，通常是手指先停住，越线发生在快到 `time` 的时候，`tc = time` 和真实时刻相差不大。模型假设真实越线可以发生在停顿里任意时刻，比实际悲观。
- 最坏情况：停顿后的第一刀记晚了，紧跟着的那一次越线丢掉。每次停顿最多丢一刀。
- 配置：`expected/NoLostHitWide.cfg`。这个配置把每个样本限制在 ≤ 6 帧（与 `normalizeDelta` 的真实上限一致），时间不倒退。

### 反例 2：时间戳倒退时，`hitTimes` 里出现“未来”的记录

1. 你按住唱片，时间 2。
2. 一个样本的时间戳是 1，比按下时早 1ms。`T` 从 0 到 −13，反向越过 −5。`dt < 0`，不插值，`tc = 1`，暴击。
3. 下一个样本的时间戳是 0，又早了 1ms。`hitTimes = [1]`，比当前时间 0 还晚。

- 代码位置：`game-state.ts:128–135` 只剪下界（`> time − 1000`），不检查上界。
- 实际影响：只有 `PointerEvent.timeStamp` 倒退才会发生。浏览器一般保证同一指针的时间戳不减，`turntable-input.ts:74` 用的就是它。`hitsPerSecond(s, now)` 读的是 `performance.now()`，未来的记录最多让命中率读数在 1 秒窗口边缘多算 1 次。
- 下界性质 `HitTimesWindowed` 在时间倒退时仍然成立，基线配置里打开了时间倒退。
- 配置：`expected/HitTimesNotFuture.cfg`。

## 能失败才算数：突变体

每个变体在模型里是一个 `MUTANT` 开关（`mutants/M*.cfg`），在真实代码上是一个补丁（`mutants/M*.patch`）。

| 变体 | 改坏的地方 | 模型里违反的性质 | 一致性测试报出的性质 |
|---|---|---|---|
| M1 | `crossingLines` 区间两端闭合（`Math.ceil` 代替 `floor + 1`） | P1 | P1 |
| M2 | 被锁帧跳过的越线也更新 `lastHitTime` | P2 | P2 |
| M3 | `frameIndexOf` 去掉正模（`((Math.floor(T) % fpr) + fpr) % fpr` 改成 `Math.floor(T) % fpr`） | P3 `FrameInRange` | P3 `FrameInRange` |
| M4 | x 按 `(b − a)` 移动，不用 `walkOverlap` | P3 `WalkOnlyMovesX` | P3 `WalkOnlyMovesX` |
| M5 | `applyRotation` 不再 clamp x | P4 | P4 |
| M6 | 删掉 `applyRotation` 里对 `pruneHitTimes(s, time)` 的调用（剪枝不生效） | P5 `HitTimesWindowed` | P5 `HitTimesOrdered`（残留的旧尾巴先破坏了顺序） |
| M7 | 命中时不更新 `lastHitTime` | P5 `HitTimesOrdered` | P2、P6（测试里的独立重放先发现命中过多） |
| M8 | 删掉锁帧的 `continue` | P6 | P2、P6 |

每个变体都让它的目标性质在模型里失败。在真实代码上，M6、M7、M8 先被别的性质抓到，这三个都会让测试失败。

## 工具和为什么选它

- **TLA+ / TLC v1.7.4**（`tla2tools.jar`，sha256 记在 `verification/tools.lock`），Java 21。问题是「任意顺序、任意时间间隔的输入样本下，锁帧会不会多算或漏算」，用模型检查器穷举一个小模型最合适。
- **一致性测试** `conformance.test.ts`（vitest）。模型不读代码，所以另外用 400 段带种子的随机输入、每段 400 步，在真实浮点代码上检查同样的性质，并检查模型对插值时刻的假设。测试里的判定函数是按 spec 公式独立写的，不调用被测函数。生成器会覆盖：停在线上、Baby Scratch 往复、120/60Hz 采样、抖动、超过 100ms 的停顿、窗口缩放、松手再按。另有一个测试确认这些情况都真的出现了足够次数。

## 范围：验证了什么，没验证什么

**模型的边界**（基线分两个配置，原因是 `applyRotation` 里 x 的更新和命中判定互不读取对方的变量）：

| 配置 | 检查的性质 | 角度 | 时间 | 状态数 | 用时（10 核） |
|---|---|---|---|---|---|
| `hits.cfg` | P1、P2、P3 帧范围、P5、P6 | 整数帧，|θ| ≤ 20 帧，每样本 ≤ 13 帧（可跨两条判定线） | 0–6，步长 0/1/2/4，可倒退 1 | 118,668，深度 15 | 约 1 分 50 秒 |
| `moves.cfg` | P1、P3、P4 | 半帧，|θ| ≤ 20 帧，每样本 ≤ 12.5 帧 | 固定 | 10,521，深度 8 | 约 2 秒 |

**抽象和假设：**

- 时间按比例缩小：`lockMs` 50 → 2，`INTERP_MAX_GAP_MS` 100 → 3，窗口 1000 → 4。规则只比较时间的大小（`tc − lastHitTime` 和 `lockMs` 比，`dt` 和间隔上限比，记录和窗口下界比），所以保留「间隔上限 > 锁帧、窗口 ≥ 间隔上限」的顺序就够了，不需要保留 1 : 2 : 20 的比例。
- 插值时刻 `tc` 不在模型里算。能插值时，模型让 `tc` 取 `[lastSampleTime, time]` 内任意整数，同一样本内不递减。这个范围比真实公式宽。
- 浮点误差靠一致性测试覆盖，实测：
  - 在离判定线不到 3.6e-15 帧的地方，`Math.floor` 的舍入会改变“在线的哪一边”，共 490 次。测试确认代码对这些情况仍然自洽（越线次数等于舍入后的边差），只是和精确算术差一个 ULP。
  - 插值得到的 `tc` 落在 `[lastSampleTime, time]` 外 29 次，最大偏出 2.5e-11ms。远小于 `LOCK_EPS_MS = 1e-6`，测试按这个容差判定。
- `setBounds` 的比例重映射抽象成「任意值再 clamp」。`xMin ≤ xMax` 由 `layout.ts:49` 保证。
- `hitsNormal`、`hitsCrit`、`damage` 不在模型里，没有任何规则读它们。「暴击当且仅当反向越线」由一致性测试检查。

**不覆盖：**

- `turntable-input.ts` 的角度计算、死区、多指针隔离（只用了它保证的「一个样本 ≤ π」和「只在抓取时发样本」）。
- `hitsPerSecond` 在另一个 `now` 下的读数。
- `applyDemoRotation`（实际运行路径）及其 7.5 判定线、交界电弧冷却，迁移留到 M5。
- 渲染、音频、`main.ts` 里命中之后做的事。
- 超出上表边界的状态。模型检查只对边界内负责。

## 状态图

`chart.mmd` 由 `/statechart` 生成，用的是专门的小配置 `chart.cfg`（267 个状态，图的预算是 500）。视图 `chart.view.mjs` 隐藏了 `SetBounds`，因为窗口缩放不改变图上的任何状态。这个小配置时间太短，两个预期反例都触发不了，所以图上没有违反标记。

```mermaid
---
title: "Necro-Jockey 锁帧规则 搓盘 越线 命中"
---
stateDiagram-v2
  s0: 手没碰唱片
  state "手按在唱片上" as s1 {
    state "行走段#65288;第 0#8211;5 帧#65289;" as s2 {
      s3: 可以出刀
      s4: 刚出刀#65292;冷却中#65288;< 50ms#65289;
    }
    state "劈下#65292;判定线后#65288;第 7#8211;11 帧#65289;" as s5 {
      s6: 可以出刀
      s7: 刚出刀#65292;冷却中#65288;< 50ms#65289;
    }
    state "举锯#65292;判定线前#65288;第 6 帧#65289;" as s8 {
      s9: 刚出刀#65292;冷却中#65288;< 50ms#65289;
      s10: 可以出刀
    }
    [*] --> s3: 你按住唱片
    [*] --> s6: 你按住唱片
    [*] --> s10: 你按住唱片
    [*] --> s9: 你按住唱片
  }
  [*] --> s0
  s0 --> s1
  s3 --> s6: 你往回搓
  s6 --> s3: 你往前搓
  s3 --> s10: 你往前搓
  s6 --> s9: 你反搓越过判定线 #8594; 暴击
  s3 --> s7: 你正搓越过判定线 #8594; 普通命中
  s9 --> s10: 你往前搓
  s9 --> s6: 你越过判定线#65292;但还在冷却 #8594; 不算
  s9 --> s4: 你往回搓
  s9 --> s7: 你越过判定线#65292;但还在冷却 #8594; 不算
  s6 --> s4: 你反搓越过判定线 #8594; 暴击
  s1 --> s0: 你松手
  s8 --> s3: 你往回搓
  s8 --> s7: 你正搓越过判定线 #8594; 普通命中
```

怎么读这张图：

- 从「行走段」往回搓会进入「劈下」，因为 `T` 变成负数后帧号按 12 取模，回到第 11 帧。这是正模的设计（P3）。
- 「冷却中」的状态里越过判定线，走的是「不算」那条箭头。
- 「冷却中」表示刚出刀不到 50ms。

## 重跑

```sh
npm run verify                  # 全部检查，约 2 分钟
npm run verify -- --quick       # 跳过 hits.cfg，约 30 秒
npm run verify -- --mutate-code # 另外把 M1–M8 补丁打到真实代码上，要求 src/ 干净
```

第一次运行前需要 Java 11+ 和 `verification/.tools/tla2tools.jar`。脚本不会联网，缺什么会打印安装方法。
