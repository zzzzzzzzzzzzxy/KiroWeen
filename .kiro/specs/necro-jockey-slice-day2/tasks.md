# Tasks：Necro-Jockey 30 秒垂直切片（Day 2）

执行规则：

- 严格按编号顺序做 S01 → S09。每个任务做完：跑完「完成标准」和「回归门」→ 提交（`D2-Sxx: 标题`）→ 再做下一个。
- 所有数值、公式、接口签名以 `design.md` 为准，本文件引用章节号（如 §5.3）。
- 任务里没写的功能不做。遇到模糊点、矛盾点，或测试结果和 spec 给的期望值对不上，写进根目录 `open-questions.md`（格式见文末）并停下，不要自己调参数或猜实现。
- 分支：`exec/necro-jockey-day2`，已存在，在当前工作区直接工作。**不要 push、pull、fetch。**
- 本地提交一律不签名：`git -c commit.gpgsign=false commit -m "D2-Sxx: …"`。不改 git 全局配置。
- 不新增 npm 包。`npm ci` 以外不运行任何 npm 安装命令。
- `.kiro/` 和 `verification/` 只读。`npm run verify` 可以运行，但不改它的任何文件。
- 开发服务器、headless Chrome 等后台进程用完要关掉。

## 回归门（每个任务提交前都要过）

1. `npm test` 全部通过（Day 1 的 22 个 + 锁帧一致性测试 3 个 + 新增）。
2. `npm run build` 零错误。
3. `npm run verify` 最后一行是 `verify: all checks as expected`。
4. `git diff d24c71d --stat -- src/core src/record src/config.ts src/input src/render/layout.ts public/scratch-processor.js` 没有输出。
5. `git diff d24c71d -- src/main.ts` 里，`onGrab`、`onSample`、`onSampleBatchEnd`、`onRelease`、`resize` 已有的行一行都没被删或改，只有新增行（§1.1）。
6. 从 S06 起再加：浏览器里 Day 1 三种 auto 读数不变（requirements R10.4），`auto=forward` 下软件段 `latencyP95 ≤ 33`、`drawP95 ≤ 4`。

---

## S01 音乐加载和歌曲时钟

- 依赖：无
- 输入：design.md §2、§3.1、§3.2、§3.4、§3.5、§9
- 输出文件：`src/slice/slice-config.ts`、`src/slice/clock.ts`、`src/audio/song.ts`、`src/audio/song.test.ts`、`src/slice/clock.test.ts`；改 `src/main.ts`（页面加载时开始加载音乐）
- 内容：
  - 照抄 §9 常量表。
  - `clock.ts`：`RoundClock` 接口、`AudioRoundClock`、`FakeRoundClock`（§2.1、§2.2），以及计算 `songClockErrP95` 的 `ClockJitterMeter`（环形缓冲长度 `CLOCK_WINDOW`）。
  - `song.ts`：§3.2 的加载流程，§3.4 的三个纯函数。导出 `loadSong(): Promise<{ buffer: AudioBuffer; measuredDownbeatS: number } | null>`，失败（校验不过、解码失败）时返回 null 并 `console.error` 一行。
  - 这一步只加载、解码、测首拍，不播放（播放在 S05 开局时接入）。
- 测试用例（必须全部写出并通过）：
  1. `sliceMono`：双声道 `[1,1,…]` 和 `[−1,−1,…]` 平均为 0；44100 → 48000 重采样后长度 = `round(durS × 48000)`；在 `startS` 处的第一个值等于源数据对应位置。
  2. `findOnset`：合成 44100Hz 静音，在 1.2345s 处放一个 5ms 的方波脉冲，`findOnset(x, 44100, 1.2, 100)` 与 1.2345 相差 ≤ 0.003（Q2 裁定）。
  3. `sha256Hex(new TextEncoder().encode('abc').buffer)` === `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`。
  4. `FakeRoundClock`：`startPerf = 1000 + START_LEAD_MS`，`toRoundMs(1100) === 0`，`toRoundMs(2100) === 1000`。
  5. `ClockJitterMeter`：每帧 perf 与 round 都 +16.7 时 p95 = 0；其中一帧 round 多 +8 时 p95 ≥ 8（窗口 ≤ 20 帧时）。
- 完成标准：
  - 测试通过，回归门通过。
  - 浏览器打开 `?debug=1`，控制台除 design.md §3.2 的 `console.info` 外没有输出；把 `measuredDownbeatS` 写进 `acceptance-log-day2.md` 的 S01 小节，满足 `|measuredDownbeatS − 73.860| ≤ 0.010`（Q3 裁定）。不满足时停下写 open-questions.md。
  - 把 sha256 改错一位重新跑一次，确认控制台有 1 行错误、页面仍可搓盘，然后改回来（不提交改错的版本）。

## S02 音频图：音乐、闪避、搓盘音色

- 依赖：S01
- 输入：design.md §3.3
- 输出文件：改 `src/audio/audio-engine.ts`、`src/render/renderer.ts`（按钮文字）、`src/main.ts`（把 `loadSong` 的结果交给 audio engine）
- 内容：
  - 按 §3.3 搭音频图：去掉循环伴奏，加 `musicGain`、master 压缩器、analyser 和 `peakDbfs`。
  - `AudioEngine` 新增：`setSong(buffer)`、`playExcerpt(when): AudioBufferSourceNode`（`start(when, EXCERPT_OFFSET_S, ROUND_MS / 1000)`）、`stopExcerpt()`、`duck(on: boolean)`、`get peakDbfs(): number | null`、`get ctx(): AudioContext | null`。`toggleLoopMute` 改名为 `toggleMusicMute`，`loopMuted` 改名为 `musicMuted`，调用处一并改。
  - 搓盘音色按 §3.3 换成歌曲切片；首尾 10ms 交叉淡化、峰值归一 0.9。交叉淡化写成 `song.ts` 里的纯函数 `loopCrossfade(x, rate, fadeMs)` 并加测试。
  - `onGrab` 末尾追加 `audio.duck(true)`，`onRelease` 末尾追加 `audio.duck(false)`。
  - 这一步还不开局播放（S05）。为了验收，debug 模式下按 `P` 键调用 `playExcerpt(ctx.currentTime + 0.1)` 试播。这个 `P` 键只在 `?debug=1` 时存在。
- 测试用例：
  1. `loopCrossfade`：常数 1 的输入，输出首尾仍为 1（交叉淡化不改变常数信号）；长度不变。
  2. 一段 `[0, 1, 0, −1, …]` 的正弦输入，峰值归一后 `max(|x|) === 0.9`（±1e-6）。
- 完成标准：
  - 测试通过，回归门通过。
  - 用 CDP `Input.dispatchMouseEvent` 抓唱片搓 3 秒（会启动音频），再按 `P`：HUD 的 `audio drift` < 0.12 帧，`peakDbfs < 0`。读数写进 `acceptance-log-day2.md`。
  - 人工试听项（由用户确认，不阻塞提交）写进 acceptance-log：搓盘声是歌里的声音、正放倒放正确、抓盘时音乐变小。

## S03 节拍网格和段落

- 依赖：S01
- 输入：design.md §4
- 输出文件：`src/slice/chart.ts`、`src/slice/chart.test.ts`
- 内容：按 §4 导出 `SectionId`、`JudgePoint`、`JUDGE_POINTS`、`sectionAt`、`sectionProgress`。
- 测试用例：
  1. `JUDGE_POINTS.length === 22`；id 从 0 到 21 连续，`tMs` 严格递增。
  2. 各段数量：`open` 4、`rewind` 8、`chain` 0、`finale` 10。
  3. 第一个点 `tMs ≈ 923.077`，最后一个点 `tMs ≈ 15·BAR + 3·BEAT ≈ 29076.92`（±1e-6）。
  4. `sectionAt(−1) === null`；`sectionAt(0) === 'open'`；`sectionAt(4·BAR − 1e-6) === 'open'`；`sectionAt(4·BAR) === 'rewind'`；`sectionAt(8·BAR) === 'chain'`；`sectionAt(12·BAR) === 'finale'`；`sectionAt(29999.9) === 'finale'`；`sectionAt(30000) === null`。
  5. `sectionProgress(2·BAR) === 0.5`；`sectionProgress(12·BAR) === 0`；`finale` 段按 `[12·BAR, ROUND_MS)` 计算进度。
- 完成标准：测试通过，回归门通过。

## S04 判定、分数、连击

- 依赖：S03
- 输入：design.md §5.1–§5.3
- 输出文件：`src/slice/scoring.ts`、`src/slice/scoring.test.ts`
- 内容：按 §5 实现 `createScoreState`、`comboMult`、`advance`、`judgeHit`。纯函数，不读时钟。
- 测试用例（`P0 = JUDGE_POINTS[0].tMs`，`R0` = 第一个 `rewind` 点）：
  1. 在 `P0 + 40` 命中 → `perfect`；`P0 + 41` → `good`；`P0 + 90` → `good`；`P0 + 91` → `early`，`score` 为 −5。负方向同样（`P0 − 40` perfect，`P0 − 91` early）。
  2. 同一个判拍点只能被占用一次：`P0` 命中两次，第二次是 `early`。
  3. `perfect` 的分数 = `10 × 1.5 × 3 × comboMult(1)` = 45；暴击 `perfect` = 90。
  4. `comboMult(9) === 1`，`comboMult(10) === 1.1`，`comboMult(100) === 2`，`comboMult(500) === 2`。
  5. 在 `R0` 正搓命中 → `block`，`R0` 未被占用，分数和连击不变；随后在 `R0 + 30` 暴击命中 → `perfect`。
  6. `rewind` 段里离任何判拍点都远的正搓命中 → `block`；离判拍点远的暴击 → `early`。
  7. `chain` 段：第一次命中 combo +1（接上之前的连击）；间隔 120ms 的命中 combo +1；间隔 121ms 的命中 combo = 1；`points = damage × 0.25 × comboMult(combo)`。
  8. `advance(s, P0 + 91)` 把 `P0` 记为 Miss，combo 归零；`P0 + 90` 时不算 Miss。
  9. `judgeHit` 先 advance：combo 为 5 时，在 `JUDGE_POINTS[1].tMs`（中间漏掉了 `P0`）命中，结果 combo = 1。
- 完成标准：测试通过，回归门通过。

## S05 一局状态机，接入主循环

- 依赖：S02、S04
- 输入：design.md §2.3、§6、§8.3（`round-good` 路径）
- 输出文件：`src/slice/round.ts`、`src/slice/round.test.ts`、`src/slice/auto-paths.ts`；改 `src/main.ts`
- 内容：
  - 按 §6 实现 `RoundState` 和各函数。
  - `auto-paths.ts`：纯函数 `roundGoodT(u)`（§8.3 表格逐行实现），以及只给测试用的 `roundSpamT(u)`（`u < 1` 时 `7u`，否则 `7 − 0.4 sin(2π × 9.25 × (u − 1))`）、`roundLazyT(u) = 6u`、`roundIdleT() = 0`。
  - `main.ts`：
    - `onGrab` 末尾追加：`ready` 或可重开的 `result` 时开局，按 §2.3 选时钟，真实时钟时 `playExcerpt(when)`；
    - `onSample` 里，在已有的 `for` 循环中，`audio.playHit(hit.crit)` **之后**追加：`playing` 时 `onRoundHit(round, clock.toRoundMs(hit.time), hit.crit, hit.damage)`；
    - rAF 里每帧 `tickRound(round, clock.toRoundMs(performance.now()), performance.now())`。
  - 这一步 HUD 只用 debug HUD 显示 `round`、`score`、`combo`、`stake` 行（§8.1），正式 HUD 在 S06。
- 测试用例（用真实的 `createGameState` + `beginGrab` + `applyRotation` + `FakeRoundClock` 驱动一局：grab 在 perf 1000，之后每 `dt` 毫秒一个样本，`dTheta = (T(u) − T(u_prev)) / 12 × 2π`，每个返回的 hit 交给 `onRoundHit`，每个样本后 `tickRound`；跑到局内 30.2s）：
  1. `roundGoodT`，`dt` 分别为 4、8.333、16.667：结果 `win`；`perfect === 22`；`block === 8`；`miss === 0`；`early === 0`；`score` 在 3097–3117；`chain` 在 125–140；`maxCombo` 在 145–160。注意 `score ≥ 1200` 时就提前进入 `result`，所以这个测试要在**关掉提前胜利**的情况下统计总分：给 `onRoundHit` 加一个只在测试里用的参数 `{ earlyWin: false }`，默认 `true`。
  2. 同样驱动、开着提前胜利：结果 `win`，`endRoundMs < ROUND_MS`。
  3. `roundSpamT`：`lose`，`score` 在 600–720（关掉提前胜利统计；它本来也赢不了）。
  4. `roundLazyT`：`lose`，`score` 在 0–100。
  5. `roundIdleT`：`lose`，`score === 0`，`miss === 22`。
  6. 边界：在 `roundMs = 29999.9` 交一个命中会计分，`30000` 不计分；`roundMs = −1` 不计分。
  7. 结算后 999ms 再开局不生效，1000ms 生效；新局分数、连击、`claimed`、`missed` 全部重置。
  8. 用例 1 重复跑 10 次，每次结果的 `score` 和 `counts` 完全相同。
- 完成标准：
  - 测试通过，回归门通过。上面的期望值来自 design.md §5.4 的离线模拟，测试结果对不上时**不要改参数**，写进 open-questions.md 并停下。
  - CDP trusted 输入抓唱片：音乐从第 41 小节开始，30 秒后 debug HUD 显示 `round: result`；`songClockErrP95 ≤ 5`。读数写进 acceptance-log。

## S06 打击感和切片 HUD

- 依赖：S05
- 输入：design.md §7.1–§7.4
- 输出文件：`src/render/slice-hud.ts`；改 `src/render/renderer.ts`、`src/render/damage-numbers.ts`、`src/main.ts`
- 内容：
  - 按 §7.1 改绘制顺序，战场层套 `save/translate/restore`。
  - §7.2 的进度条、段落名、提示文字、横幅、分数、连击、破坏值条、判定文字。
  - §7.3 的伤害数字放大回弹、Perfect 金色、受击桩闪白、屏幕抖动。
  - `main.ts`：在 S05 追加的 `onRoundHit` 之后继续追加：`damageNumbers.styleLast(result?.judgement ?? null)`，并把结果交给 HUD；`tickRound` 期间 `advance` 返回的 Miss 交给 HUD。原有的 `damageNumbers.spawn(hit.crit, hit.damage, performance.now())` 一行不动。
- 完成标准：
  - 回归门全部 6 条通过（从这一步起包括浏览器读数）。
  - `auto=round-good` 跑一局，截图 4 张（每段中间各 1 张，1280×720）存到 `acceptance/day2/section-1.png` … `section-4.png`：能看到段落名、进度条、分数、连击、破坏值条。
  - 390×844 下同样 4 张截图，存 `acceptance/day2/portrait-section-1.png` …：所有新增文字不截断、不出屏。
  - 抖动期间转盘不动：抖动中连续两帧截图，转盘区域像素逐一相同（写一句检查方法和结果进 acceptance-log）。
  - `auto=baby` 下 `drawP95 ≤ 4`（此时伤害数字最多）。

## S07 结算浮层和重开

- 依赖：S06
- 输入：design.md §6、§7.5
- 输出文件：改 `src/render/slice-hud.ts`、`src/main.ts`
- 内容：§7.5 的结算浮层和署名；结算 1 秒后提示「按住唱片再来一局」；按 §6 重开。
- 完成标准：
  - 回归门通过。
  - `auto=round-good` 截图结算画面 `acceptance/day2/result-win.png`，`auto=round-idle` 截图 `acceptance/day2/result-lose.png`；390×844 下各一张 `portrait-result-*.png`，署名完整可见。
  - CDP trusted 输入：一局结束后 0.5s 抓唱片不开局，1.5s 抓唱片开新一局，`score` 归 0。读数写进 acceptance-log。

## S08 调试和自动验收扩展

- 依赖：S07
- 输入：design.md §8
- 输出文件：改 `src/debug/hud.ts`、`src/debug/autoscratch.ts`、`src/main.ts`
- 内容：
  - §8.1 HUD 行、§8.2 snapshot 字段。
  - `autoscratch.ts` 新增 `round-good`（用 `roundGoodT`，`φ = 30 × T`）和 `round-idle`；时长按 §8.3。
  - S02 的调试 `P` 键保留（仅 debug）。
- 完成标准：
  - 回归门通过。
  - `auto=round-good` 连续 5 次：每次 `outcome === 'win'`、`roundMs` 停在 `endRoundMs < 30000`；`judgeCounts.perfect` = `JUDGE_POINTS` 里 `tMs < endRoundMs` 的个数；`judgeCounts.block === 8`；`miss === 0`；`early === 0`（design.md §8.3）。
  - `auto=round-idle` 连续 5 次：每次 `outcome === 'lose'`、`score === 0`。
  - 无 `?debug=1` 时 `window.__nj === undefined`。
  - 原始读数写进 acceptance-log。

## S09 自测和交付

- 依赖：S08
- 输出文件：`acceptance-log-day2.md`、`DELIVERY-day2.md`
- 内容：
  - `acceptance-log-day2.md`：环境信息；R10–R18 逐条自测记录（怎么测、原始读数、结论）；B0–B4 汇总；人工试听项列表（等用户确认）。
  - `DELIVERY-day2.md`：
    1. 改动文件清单（每个文件一行说明）；
    2. B0–B4 自测结果表，每项写「通过」或「不通过」，附依据；
    3. 未解决问题（open-questions.md 里的条目和状态）；
    4. 需要人工确认的项（试听、B5 试玩）。
  - 结论措辞：任何读数不在标准内，就写「不通过」，不要写「通过（附说明）」。
- 完成标准：回归门全部通过；两个文件齐全；`git status` 干净。

---

## 裁定记录

### Q2 裁定（S01，findOnset 测试容差）：方案 A

- 原因：spec 的问题。10ms 窗口、1ms 步长下，5ms 脉冲的起音最多只能定位到约 2.5ms，原来的 ≤ 0.002 定得过紧。
- 改动：design.md §3.4 写明窗口是居中的 `[t − 5ms, t + 5ms)`、并列时取较早的；S01 用例 2 容差改为 ≤ 0.003。agy 现有的居中窗口实现符合，不用改算法。

### Q3 裁定（S01，浏览器首拍偏差 21ms）：方案 A 的变体，常量由 Kiro 改

- 原因：spec 的问题。Kiro 最初的 73.845 用的是前向窗口的离线测量，口径与 `findOnset` 不同。Kiro 已在 Chrome 里复测：解码长度与 afconvert 相同，没有额外延迟；单点起音 73.866s，64 拍网格拟合 73.860s。
- 改动：`EXCERPT_OFFSET_S = 73.860`（design.md §3.5、§9）；S01 验收改为 `|measuredDownbeatS − 73.860| ≤ 0.010`；requirements R11.2、B1 同步。
- agy：把 `slice-config.ts` 里的常量按 §9 改成 73.860，在 open-questions.md 的 Q2、Q3 末尾各加一行「已由 Kiro 裁定：见 tasks.md」，然后继续 S01。

## open-questions.md 格式

```
## Q<n>（任务 Sxx）
- 位置：design.md §x.y / tasks.md Sxx 第 n 点
- 问题：<一句话>
- 我卡住的原因：<为什么不能自己决定>
- 可选方案（不要自己选）：A … / B …
```

写完就停在该任务，不做后面的任务。
