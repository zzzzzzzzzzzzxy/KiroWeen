# Tasks：Necro-Jockey 灰盒 Day 1

执行规则：
- 严格按编号顺序做。每个任务做完：运行「完成标准」里的命令全部通过 → 提交（`Txx: 标题`）→ 再做下一个。
- 所有数值、公式、接口签名以 `design.md` 为准，本文件引用章节号（如 §3.2）。
- 任务里没写的功能不做。遇到模糊点写进 `open-questions.md`（格式见文末）并停下。
- 分支：从 `plan/necro-jockey-day1` 切出 `exec/necro-jockey-day1`，全部提交在该分支。

---

## T01 工程骨架

- 依赖：无
- 输入：design.md §8.1、§10；steering 技术硬约束
- 输出文件：`package.json`、`package-lock.json`、`tsconfig.json`、`index.html`、`src/main.ts`
- 内容：
  - `npm install -D typescript vite vitest`（装当时最新稳定版，不装其他包）。
  - scripts：`"dev": "vite"`、`"build": "tsc --noEmit && vite build"`、`"preview": "vite preview"`、`"test": "vitest run"`。
  - `"type": "module"`。
  - tsconfig 按 §10：strict、ES2022、DOM 库、`moduleResolution: "bundler"`、`noEmit: true`、`include: ["src"]`。
  - `index.html`：`<canvas id="game">` + `<script type="module" src="/src/main.ts">`；内联 `<style>` 写 §5.1 的 CSS 和 §8.1 的画布尺寸。
  - `src/main.ts`：取 canvas，按 §8.1 设置 DPR 尺寸，填充上 58% `#262626`、下 42% `#1a1a1a`，监听 resize 重画。
- 完成标准：
  - `npm run build` 通过。
  - `npm run dev` 启动后打开页面看到上下两块不同灰色，比例 58/42。

## T02 常量与扇区数据

- 依赖：T01
- 输入：design.md §2、§9
- 输出文件：`src/config.ts`、`src/record/sector.ts`
- 内容：逐字照搬 §9 常量表与 §2 的接口和 `BONE_SAW_SECTOR`。
- 完成标准：`npm run build` 通过；`grep -r frictionHeat src` 只出现在 `sector.ts`。

## T03 时间线纯函数

- 依赖：T02
- 输入：design.md §3.1
- 输出文件：`src/core/timeline.ts`、`src/core/timeline.test.ts`
- 内容：实现 `normalizeDelta`、`thetaToT`、`frameIndexOf`、`crossings`、`walkOverlap`。
- 测试用例（必须全部写出并通过）：
  1. `normalizeDelta(3π/2) ≈ −π/2`；`normalizeDelta(−3π/2) ≈ π/2`；`normalizeDelta(π) === π`。
  2. `thetaToT(2π, 12) === 12`；`thetaToT(π, 12) === 6`。
  3. `frameIndexOf(0,12)=0`，`(11.99,12)=11`，`(12,12)=0`，`(−0.5,12)=11`，`(−12,12)=0`。
  4. `crossings(6.5, 7.5, 7, 12)` → `[1]`；`crossings(7.5, 6.5, 7, 12)` → `[-1]`；`crossings(6.5, 6.9, 7, 12)` → `[]`；
     `crossings(6, 7, 7, 12)` → `[1]`；`crossings(7, 7.5, 7, 12)` → `[]`；`crossings(7, 6.5, 7, 12)` → `[-1]`；
     `crossings(0, 24, 7, 12)` → `[1, 1]`；`crossings(-5.5, -4.5, 7, 12)` → `[1]`（越过 −5 = 7 − 12）。
  5. `walkOverlap(0, 12, 6, 12) === 6`；`walkOverlap(12, 0, 6, 12) === -6`；`walkOverlap(5, 8, 6, 12) === 1`；
     `walkOverlap(7, 11, 6, 12) === 0`；`walkOverlap(-1, 1, 6, 12) === 1`。
- 完成标准：`npm test` 全部通过；`npm run build` 通过。

## T04 游戏状态与命中判定

- 依赖：T03
- 输入：design.md §3.2
- 输出文件：`src/core/game-state.ts`、`src/core/game-state.test.ts`
- 内容：实现 `createGameState`、`setBounds`、`applyRotation`、`hitsPerSecond`，算法步骤严格按 §3.2 的 1–4。
  `createGameState` 初始 x 按 §3.4「初始 x」公式。读 `BONE_SAW_SECTOR` 取 base / mult / lockMs / boundary。
- 测试用例（bounds 用 `{ xMin: 0, xMax: 1000, stridePx: 10 }`，初始 x = 940）：
  1. 正搓 1 圈（分 360 步，每步 `2π/360`，time 每步 +5ms）：返回 1 次命中，`crit=false`，`damage=10`；`T ≈ 12`（±1e-9）；x = 1000（940+60）。
     （浮点累加可能使 T 略小于 12，所以不断言 frameIndex。）
  2. 接着反搓半圈（180 步，每步 `−2π/360`，time 继续每步 +5ms）：1 次命中，`crit=true`，`damage=20`；`T ≈ 6`；x 仍为 1000（区间 [6,12] 不含行走段）。
  3. 锁帧：新状态，先 `applyRotation` 到 T=6.9（time=−1000，不越线）；time=0 时 +0.2 帧（正向越线，命中）；time=30 时 −0.2 帧（反向越线，锁帧期不命中）；time=60 时 +0.2 帧（命中）→ 共 2 次，均为 `crit=false`。
  4. 棘轮（新状态）：正搓 1 圈 → x=1000；再正搓 1 圈（T 12→24）→ x 仍为 1000，T≈24，本圈 1 次命中；反搓 T 24→18 → x 仍为 1000（[18,24] 不含行走段）；再反搓 T 18→12 → x = 940（行走段 [12,18) 退回 6 帧）。
  5. 左边界：bounds `{ xMin: 900, xMax: 1000, stridePx: 10 }`，初始 x=940，反搓 2 圈，x === 900。
  6. 上限：新状态先到 T=6.9，然后每 10ms 交替 +0.2 / −0.2 帧共 200 次（time 0…1990，每次都越线）；总命中数 = 40；对每个起点 s，半开窗口 `[s, s+1000)` 内命中数 ≤ 20。
  7. `hitsPerSecond(s, now)` 只统计 `t > now − 1000` 的命中：time=0 和 time=500 各命中一次，`hitsPerSecond(s, 1000) === 1`。
  （「+N 帧」即 `dTheta = N / 12 × 2π`。）
- 完成标准：`npm test` 全部通过；`npm run build` 通过。

## T05 布局纯函数

- 依赖：T02
- 输入：design.md §3.4
- 输出文件：`src/render/layout.ts`、`src/render/layout.test.ts`
- 内容：`computeLayout(W, H)` 返回 §3.4 表格中的全部量（bfH、ttH、groundY、Hz、stump{x,y,w,h}、xMin、xMax、stridePx、initialX、disc{cx,cy,R}）。
- 测试用例：
  1. `computeLayout(1280, 720)`：bfH=418，ttH=302，R=0.46×302，disc.cy=418+151。
  2. `computeLayout(390, 844)`：R=0.46×min(390, 354)；xMin ≤ xMax。
  3. 极窄 `computeLayout(100, 800)`：xMin === xMax。
- 完成标准：`npm test`、`npm run build` 通过。

## T06 僵尸帧与战场绘制

- 依赖：T05
- 输入：design.md §3.3、§8.2 第 1–3 步
- 输出文件：`src/render/zombie-frames.ts`、`src/render/renderer.ts`（先只含战场部分）
- 内容：
  - `zombie-frames.ts` 导出 `ZOMBIE_POSES`（12 项，照抄 §3.3 姿态表）和 `drawZombie(ctx, frameIndex, x, groundY, Hz)`。
  - `renderer.ts` 导出 `drawBattlefield(ctx, layout, state)`：背景、地面、受击桩、僵尸。
  - `main.ts` 临时用 `?frame=N`（仅本任务调试，T13 删除）显示指定帧。
- 完成标准：
  - `npm run build` 通过。
  - 依次打开 `?frame=0` … `?frame=11`，肉眼确认：0–5 行走、6 举锯过头、7 锯片压在桩顶（僵尸位于 xMax 时；本任务临时把 x 设为 xMax 查看）、8 嵌入、9–11 拔出复位。截图存 `acceptance/frames/frame-00.png` … `frame-11.png`。
    截图命令（macOS，先 `npm run dev` 在后台运行，端口以 Vite 输出为准）：
    `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars --window-size=1280,720 --virtual-time-budget=2000 --screenshot=acceptance/frames/frame-00.png "http://localhost:5173/?frame=0"`
    T07、T14 截图同理。

## T07 转盘绘制

- 依赖：T05
- 输入：design.md §8.2 第 5–8 步及「格子方向」
- 输出文件：`src/render/turntable-view.ts`
- 内容：导出 `drawTurntable(ctx, layout, theta)`：转盘区背景、三环、标签与径向线、12 格刻度和帧号、红色第 7 格与判定线、固定判定指针。
- 完成标准：
  - `npm run build` 通过。
  - 临时在 main 里支持 `?theta=<度>`（仅本任务调试，T13 删除），以 θ = 0、30°、210° 绘制并截图（`acceptance/turntable-0.png`、`-30.png`、`-210.png`）：
    θ=0 时指针在格 0 起始边；θ=30° 时指针在格 1 起始边；θ=210° 时指针正对红色判定线。

## T08 伤害数字

- 依赖：T05
- 输入：design.md §8.3
- 输出文件：`src/render/damage-numbers.ts`
- 内容：导出 `class DamageNumbers { spawn(crit: boolean, damage: number, now: number): void; draw(ctx, layout, now): void }`，池上限 32。
- 完成标准：`npm run build` 通过。

## T09 输入

- 依赖：T04、T05
- 输入：design.md §5、§6.2
- 输出文件：`src/input/turntable-input.ts`
- 内容：导出 `attachTurntableInput(canvas, getLayout, handlers)`，
  `handlers = { onGrab(e: PointerEvent): void; onSample(dTheta: number, time: number): void; onSampleBatchEnd(time: number): void; onRelease(): void; onPointerDownElsewhere(x: number, y: number): void }`。
  - `onSampleBatchEnd` 在一个 PointerEvent 的所有 coalesced 样本处理完后调用一次（main 在这里发 audio target、记录延迟输入时间）。
  - `onPointerDownElsewhere` 用于伴奏按钮点击判定（按下点不在抓取环内时调用）。
  - 坐标用 `e.clientX/Y` 减去 resize 时缓存的 canvas `getBoundingClientRect()` 左上角。
  - 严格遵守 §6.2 禁止事项。
- 完成标准：`npm run build` 通过。

## T10 程序化音频生成

- 依赖：T02
- 输入：design.md §4.3、§4.4、§4.5
- 输出文件：`src/audio/sample-gen.ts`、`src/audio/sample-gen.test.ts`
- 测试用例：
  1. `genScratch(48000).length === 96000`；`genChop(48000).length === 5760`；`genLoop(48000).length === 230400`。
  2. 三个缓冲所有样本 `|v| ≤ 1` 且非 NaN。
  3. `genScratch` 首样本和末样本 `|v| < 0.01`（淡入淡出）。
  4. `reversed([1,2,3])` 返回 `[3,2,1]` 且不修改原数组。
  5. `mulberry32(1)` 连续两次创建得到相同序列。
- 完成标准：`npm test`、`npm run build` 通过。

## T11 搓盘 AudioWorklet

- 依赖：T10
- 输入：design.md §4.2
- 输出文件：`public/scratch-processor.js`
- 内容：纯 JS，`registerProcessor('scratch-processor', ...)`，消息协议 `buffer` / `target` / `release` / `pos` 严格按 §4.2；1 个输出、单声道。
- 完成标准：`node --check public/scratch-processor.js` 通过；文件中没有 `playbackRate`。

## T12 音频引擎

- 依赖：T10、T11
- 输入：design.md §4.1–§4.4
- 输出文件：`src/audio/audio-engine.ts`
- 内容：导出 `class AudioEngine`：
  - `start(): void`（在 pointerdown 事件中同步调用；重复调用只做 resume）
  - `setTarget(T: number): void`、`release(): void`
  - `playHit(crit: boolean): void`
  - `toggleLoopMute(): boolean`（返回切换后是否静音）、`get loopMuted(): boolean`
  - `get driftFrames(): number | null`、`get baseLatency(): number | null`、`get outputLatency(): number | null`
- 完成标准：`npm run build` 通过；`grep -n "playbackRate" src/audio` 无输出。

## T13 主循环集成

- 依赖：T06、T07、T08、T09、T12
- 输入：design.md §1、§8.2 全部步骤
- 输出文件：`src/main.ts`（重写）、`src/render/renderer.ts`（补全）
- 内容：
  - 删除 T06 的 `?frame=N` 与 T07 的 `?theta=` 临时代码。
  - 组装：layout + GameState + AudioEngine + DamageNumbers + input。
  - `onGrab`：`state.grabbing = true`；`audio.start()`。
  - `onSample`：`hits = applyRotation(state, dθ, time)`；对每个命中 `damageNumbers.spawn(...)` 和 `audio.playHit(crit)`。
  - `onSampleBatchEnd`：`audio.setTarget(state.T)`。
  - `onRelease`：`state.grabbing = false`；`audio.release()`。
  - `onPointerDownElsewhere` 和键盘 `M`：命中伴奏按钮时 `audio.toggleLoopMute()`。
  - rAF：`renderer.draw(ctx, layout, state, damageNumbers, audio, now)` 按 §8.2 顺序 1–10 绘制。
- 完成标准：
  - `npm run build`、`npm test` 通过。
  - 手动：按住中圈顺时针搓，僵尸前进、帧号跟随指针下格子；逆时针半圈出现红色「20 暴击!」；能听到搓碟声和命中声；按 M 伴奏静音/恢复。

## T14 调试工具

- 依赖：T13
- 输入：design.md §6.3、§7、requirements R8
- 输出文件：`src/debug/latency.ts`、`src/debug/hud.ts`、`src/debug/autoscratch.ts`；`src/main.ts`（接入）
- 内容：
  - `latency.ts`：`class LatencyMeter { markInput(ts: number): void; markFrameDrawn(drawMs: number): void; stats(): { p50; p95; max; drawP95 } }`，按 §6.3。
    `markInput` 在 `onSampleBatchEnd` 里用该 PointerEvent 的 `timeStamp` 调用；`markFrameDrawn` 在 rAF 绘制完成后调用。
  - `hud.ts`：§7.1。
  - `autoscratch.ts`：§7.3，三种模式。
  - `main.ts`：只有 `?debug=1` 时创建 HUD、挂 `window.__nj`（§7.2）、按 `auto` 参数启动自动搓盘。
- 完成标准：
  - `npm run build`、`npm test` 通过。
  - 无参数打开：无 HUD；控制台 `window.__nj` 为 `undefined`。
  - `?debug=1&auto=forward`：结束后 `snapshot()` 显示 `hitsNormal=3`、`hitsCrit=0`、`x === xMax`。
  - `?debug=1&auto=reverse`：结束后 `hitsNormal=1`、`hitsCrit=1`、`T ≈ 6`（±0.1）。
  - `?debug=1&auto=baby`：往复阶段第 0.5–2.5 秒每 250ms 读一次 `hitsPerSec`，全部在 18–20；`hitsNormal` 与 `hitsCrit` 差 ≤ 1。

## T15 自测记录与交付说明

- 依赖：T14
- 输入：requirements.md 全文（R1–R9、A1–A4）
- 输出文件：`acceptance-log.md`、`DELIVERY.md`
- `acceptance-log.md` 内容：
  - 环境：OS、浏览器及版本、屏幕刷新率、`npm ls --depth=0` 输出。
  - 对 R1–R9 每条验收标准逐条写：自测方法、结果（通过/不通过/待人工实测）、证据（数值、截图路径、命令输出）。
  - 延迟：`auto=forward` 跑 3 次，每次记录 p50/p95/max/drawP95；写清测量方法（§6.3）；端到端按 §6.4 写方法并标「待人工实测」（若无法实测）。
  - `auto=baby` 的 hitsPerSec 采样序列原始数据。
- `DELIVERY.md` 内容：
  - 改动文件清单（每个文件一句话用途）。
  - A1–A4 自测结果。
  - 未解决问题（引用 `open-questions.md` 条目，若无写「无」）。
- 完成标准：两个文件存在；R1–R9 每一条验收标准在 `acceptance-log.md` 中都有对应行。

---

## open-questions.md 格式

```md
## Q<编号>（任务 Txx）
- 位置：design.md §x.x / requirements.md Rx.x
- 问题：
- 我卡住的原因：
- 可选方案（不要自己选）：A / B
```

---

# Rework 轮次 1（来自 review-day1.md，2026-11-13）

T01–T15 已完成。本轮只做 T16–T17，按顺序。仍遵守全部执行规则。

## T16 锁帧按真实越线时刻判定

- 依赖：T15
- 输入：design.md §3.2（已修订：`lastSampleTime`、`beginGrab`、第 3 步越线时刻插值）；requirements R5.1、R5.7；review-day1.md「F1」
- 输出文件：`src/config.ts`、`src/core/timeline.ts`、`src/core/timeline.test.ts`、`src/core/game-state.ts`、`src/core/game-state.test.ts`、`src/main.ts`
- 内容：
  - `config.ts` 增加 `INTERP_MAX_GAP_MS = 100`、`LOCK_EPS_MS = 1e-6`（design.md §9）；锁帧判定改为 `tc − lastHitTime < lockMs − LOCK_EPS_MS`（Q1 裁定）。
  - `timeline.ts` 新增 `crossingLines(a, b, boundary, fpr): Array<{ dir: 1 | -1; line: number }>`，按时间顺序返回；`crossings` 改为 `crossingLines(...).map(c => c.dir)`，原有测试必须仍通过。
  - `game-state.ts`：`GameState` 增加 `lastSampleTime`（初始 `NaN`）；新增 `beginGrab(s, time)`；`applyRotation` 第 3 步按 design.md §3.2 用插值时刻 `tc` 做锁帧判定、写 `lastHitTime`、`hitTimes`、`HitEvent.time`；第 3 步后 `s.lastSampleTime = time`。
  - `main.ts`：`onGrab(e)` 中在 `audio.start()` 之前调用 `beginGrab(state, e.timeStamp)`。不改其他逻辑。
- 新增测试用例：
  1. `crossingLines(6.5, 19.5, 7, 12)` → `[{dir:1,line:7},{dir:1,line:19}]`；`crossingLines(19.5, 6.5, 7, 12)` → `[{dir:-1,line:19},{dir:-1,line:7}]`。
  2. 插值：新状态 `beginGrab(s, 0)`；`applyRotation(s, framesToRad(6.5), 0)`（不越线；间隔 0 不插值）；`applyRotation(s, framesToRad(1), 100)`（T 6.5→7.5，间隔 100 ≤ 100）→ 1 次命中，`time` ≈ 50（`toBeCloseTo(50, 6)`）。
  3. 采样率无关（对应 R5.7）：轨迹 `T(t) = 7 + 0.4 × sin(2π × 9.25 × t)`（t 秒，±12° = ±0.4 帧），时长 3s。
     准备：新状态，`applyRotation(s, framesToRad(7), −1000)`（这一步在 −1000 产生 1 次命中，不在统计窗口内），再 `beginGrab(s, 0)`。
     对采样间隔 `dt ∈ {4, 8.333, 16.667}` ms 各用一个新状态跑一次：t 从 dt 起每步 +dt，`applyRotation(s, framesToRad(T(t) − s.T), t×1000)`；
     收集全部 `HitEvent.time`；对 `now ∈ [1500, 2500]` 每 50ms 一个点，统计 `(now−1000, now]` 内命中数，全部在 18–20。
  4. T04 用例 3 改为：time=0 时 +0.2 帧（命中，`tc = 0`，因与上一步间隔 1000ms > 100ms 不插值）；time=30 时 −0.2 帧（`tc = 15`，锁帧不命中）；
     **time=80** 时 +0.2 帧（`tc = 55`，命中）→ 共 2 次，均 `crit=false`。这是本轮唯一允许改动的旧用例。
  5. 其余 T04 用例 1、2、4、5、6、7 不改，必须仍通过（Kiro 已按新规则手算过期望值不变）。若不通过，**停下写 open-questions.md**，不要改用例。
- 完成标准：`npm test`、`npm run build` 通过。

## T17 复测并更新交付记录

- 依赖：T16
- 输出文件：`acceptance-log.md`、`DELIVERY.md`
- 内容：
  - 重跑 `auto=forward/reverse/baby`。`auto=baby` **连续 5 次**，每次在往复阶段第 0.5–2.5 秒每 250ms 读 `hitsPerSec`，原始数据全部写入 §4。
  - R5.3、R5.7 按新标准逐条写结果。**任何一条不满足就写「不通过」**，不得写「部分说明」「附说明通过」之类的措辞。
  - DELIVERY.md 增加「Rework 1」一节：改了哪些文件、A3 复测结果。
- 完成标准：两个文件已更新；R5.3 的 5 次原始数据齐全。

### Q1 裁定（Kiro，2026-11-13）

采用方案 B 加一处断言放宽：
- 锁帧判定加浮点容差：`tc − s.lastHitTime < lockMs − LOCK_EPS_MS`（`LOCK_EPS_MS = 1e-6`，写进 `config.ts`）。T04 用例 6 不改，期望仍是 40。
- T16 新用例 2 改为 `toBeCloseTo(50, 6)`。
- 其他期望不变。处理完后在 `open-questions.md` 的 Q1 下追加一行「已由 Kiro 裁定：方案 B（见 tasks.md Q1 裁定）」，然后继续 T16、T17。
