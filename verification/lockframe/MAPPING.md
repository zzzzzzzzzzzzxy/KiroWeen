# 模型与代码对照表（V01）

模型 `LockFrame.tla` 的每一部分都对应一个可以打开的代码位置。行号以提交 `d24c71d`（T16）为准。到 `8a83e14`（M3-T3）为止这些函数的语义没变，只有行号移动：`game-state.ts` 里剪枝循环抽成 `pruneHitTimes`（`:217`），`applyRotation` 现在在 `:228`；`timeline.ts` 删掉了注释。只覆盖 `applyRotation`，不覆盖 `applyDemoRotation`（`game-state.ts:534`）。

## 原子步骤

| 模型动作 | 代码 | 为什么是一个不可分的步骤 |
|---|---|---|
| `ApplyRotation` | `src/main.ts:114` `onSample` → `src/core/game-state.ts:79` `applyRotation(state, dTheta, time)` | `applyRotation` 是同步 JS，中间没有 `await`，其他事件插不进来 |
| `BeginGrab` | `src/main.ts:109` `onGrab`：`state.grabbing = true`，再 `beginGrab(state, e.timeStamp)`（`game-state.ts:59`） | 同一个 pointerdown 回调里的两行同步代码 |
| `Release` | `src/main.ts:126` `onRelease`：`state.grabbing = false` | 一行赋值。`lastSampleTime` 不变，与代码一致 |
| `SetBounds` | `src/main.ts:92` `resize` → `game-state.ts:66` `setBounds` | 同步函数 |

`ApplyRotation` 只在 `grabbing` 为真时发生，因为 `src/input/turntable-input.ts:57` 只给当前抓住唱片的那个指针发样本。

## `applyRotation` 内部顺序（`game-state.ts:79–138`）

| 代码 | 模型（`ApplyRotation` 内） |
|---|---|
| `:88` `const a = s.T` | `a == T` |
| `:89–90` `s.theta += dTheta; b = s.T = thetaToT(s.theta)` | `b == theta + dTheta`；`theta' = b`、`T' = b`（同一单位 tick，`thetaToT` 在模型里是恒等） |
| `:91` `s.frameIndex = frameIndexOf(b, fpr)` | `frameIndex' = FrameIndexOf(b)` |
| `:93–97` `s.x = clamp(s.x + walkOverlap(a, b, …) * stridePx, xMin, xMax)` | `newX == Clamp(x + WalkOverlap(a, b) * STRIDE, xMin, xMax)` |
| `:100–106` `dt`、`canInterp` 四个条件 | `gap`、`canInterp`，四个条件逐一对应 |
| `:108` `for (… of crossingLines(a, b, boundary, fpr))` | `Loop(cs, …)`，`cs == CrossingLines(a, b)`，按顺序逐个处理 |
| `:109–111` `tc = canInterp ? 插值 : time` | `tcs == IF canInterp THEN ttcs ELSE time`；插值结果抽象为 `[lastSampleTime, time]` 内的不递减整数 |
| `:112` `if (tc - s.lastHitTime < lockMs - LOCK_EPS_MS) continue` | `locked == tc - st.lastHitTime < lockMs`（整数时间下 `LOCK_EPS_MS` 不起作用） |
| `:117` `s.lastHitTime = tc` | `newLastHitTime == tc`（命中时） |
| `:123` `s.hitTimes.push(tc)` | `pushed == Append(st.pushed, tc)` |
| `:126` `s.lastSampleTime = time` | `lastSampleTime' = time`（在循环之后） |
| `:128–135`（现为 `pruneHitTimes(s, time)`，`:217`）剪掉 `≤ time − 1000` 的 `hitTimes` | `hitTimes' = Prune(st.pushed, time - WINDOW_MS)` |
| `hitsNormal`、`hitsCrit`、`damage`、`crit` | 不建模：规则里没有任何地方读它们。`crit = dir === −1` 由一致性测试检查 |

## 纯函数（`src/core/timeline.ts`）

| 代码 | 模型 |
|---|---|
| `:16` `frameIndexOf`：`((Math.floor(T) % fpr) + fpr) % fpr` | `FrameIndexOf`：`JSMod(JSMod(FloorDiv(t, Q), FPR) + FPR, FPR)`，`JSMod` 保留 JS `%` 的符号 |
| `:22` `crossingLines`：`kStart = floor((a − boundary)/fpr) + 1`，`kEnd = floor((b − boundary)/fpr)`，正向升序、反向降序 | `CrossingLines`：同一组公式，`FloorDiv` 就是 `Math.floor` 的整数版 |
| `:58–72` `walkPrefix`、`walkOverlap` | `WalkPrefix`、`WalkOverlap`：同一组公式 |

## 变量和常量

| 模型 | 代码 | 备注 |
|---|---|---|
| `theta`、`T`、`frameIndex`、`x`、`xMin`、`xMax`、`lastHitTime`、`lastSampleTime`、`hitTimes`、`grabbing` | `GameState` 同名字段（`game-state.ts:11`） | `stridePx` 换成常量 `STRIDE`（每 tick 的像素） |
| `NegInf`、`NaN` | `createGameState` 里的 `-Infinity`、`NaN`（`:49`、`:53`） | 哨兵整数，比任何可达时间都小 |
| `FPR = 12`、`BOUNDARY = 7` | `BONE_SAW_SECTOR.framesPerRevolution`、`keyframeHitboxes[0].boundary`（`src/record/sector.ts:33`、`:35`） | 原值 |
| `WALK_FRAMES = 6` | `src/config.ts:4` | 原值 |
| `lockMs`、`INTERP_MAX_GAP_MS`、`WINDOW_MS` | `lockMs = 50`（`sector.ts:35`）、`INTERP_MAX_GAP_MS = 100`（`config.ts:15`）、`1000`（`game-state.ts:128`） | 缩小为 2 / 3 / 4，见 REPORT.md「范围」 |
| `Init` 里 `x = Clamp(XHi − W·STRIDE, XLo, XHi)` | `createGameState` 的 `initialX`（`:36–40`） | |
| `SetBounds` 只选 `lo ≤ hi` | `src/render/layout.ts:49–51`：`xMin > xMax` 时取 `xMin = xMax` | 前提有代码保证 |
| 每个样本 `|dTheta|` 的上限 | `turntable-input.ts:72` `normalizeDelta` 把一个样本限制在 (−π, π]，也就是 6 帧以内 | 基线配置故意放宽到 13 帧，覆盖更多情况；预期反例配置用真实上限 |

## 只在模型里的幽灵变量

| 变量 | 用途 |
|---|---|
| `net[L]` | 每条判定线被报告的越线方向之和，P1 用 |
| `lastHitTc`、`lastHitTrue` | 上一次真正发出的命中的 `tc` 和真实越线时刻，不受突变体影响，P2、P6 用 |
| `step` | 上一个动作做了什么，以及这一步是否丢命中、命中过近、挥砍段滑动，P2、P3、P5、P6 用 |
