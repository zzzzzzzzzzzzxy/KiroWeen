# Review：Necro-Jockey 30 秒垂直切片（Day 2）

复核方：Kiro。执行方：agy swarm（Gemini 4 Hydrogen Medium）。被复核提交：`exec/necro-jockey-day2` @ `c1dee6a`（D2-S01 – D2-S09）。
复核方式：
- 通读改动，核对 design.md §1.1 的边界；
- 独立运行 `npm test`、`npm run build`、`npm run verify -- --mutate-code`；
- 用独立的 CDP 脚本驱动 headless Chrome（加载 `npm run build` 产物），复测 Day 1 三种 auto、`round-good` ×3、`round-idle` ×2，以及 trusted 鼠标抓盘（会启动音频）。

复核脚本不进仓库。

## 结论：B0–B4 通过，进入 B5 人类 30 秒试玩

| 编号 | 结论 | Kiro 复测证据 |
|---|---|---|
| B0 核心手感没被破坏 | 通过 | `git diff d24c71d` 下，`src/core`、`src/record`、`src/config.ts`、`src/input`、`src/render/layout.ts`、`public/scratch-processor.js` 都没有改动。`main.ts` 的五个受保护回调只在末尾追加了语句，删掉的行都在受保护回调之外：`toggleLoopMute` 改名、`autoParam` 上移、`draw` 增加参数。切片代码没有写 `GameState`，也没有调用 `applyRotation`、`beginGrab`、`setBounds`。`npm test` 57/57；`npm run build` 零错误；`npm run verify -- --mutate-code` 的结果是 `verify: all checks as expected`，8 个代码补丁全部被抓到。Day 1 读数：`forward` T=36、3 普通、x=xMax；`reverse` T=6、1+1；`baby` 28/28，往复稳定段读数 18–19。软件段 p95 为 18.2–18.6ms（auto）、9.1ms（trusted） |
| B1 音乐 | 通过（软件段） | trusted 第一次抓盘就是真实时钟（`clockKind=real`），音乐开始播放；`measuredDownbeatS=73.866`，与 73.860 相差 6ms（≤ 10ms）；`songClockErrP95=0.105ms`；音画偏差 0.012 帧，松手后为 0；`peakDbfs=−2.4`。第一刀落在真实时钟上就是 Perfect（+45），说明判拍和听到的音乐对齐。听感需要人工试听 |
| B2 分数、连击、打击感 | 通过 | 命中的伤害数字、音效、计分、判定文字都在同一个 `onSample` 回调里触发（`main.ts` 的 for 循环内）；`round-good` 下 `drawP95` 为 3.1–3.4ms（≤ 4ms）；agy 记录抖动期间转盘区像素差为 0 |
| B3 一波内节奏变化 | 通过 | 单元测试完整一局：22 Perfect、8 格挡。浏览器 `round-good` 3 次结果完全一致：17.765s 提前胜利，1208 分，12 Perfect、8 格挡、55 连斩、0 抢拍、0 Miss |
| B4 胜负结算 | 通过 | `round-good` 3/3 胜，`round-idle` 2/2 败（0 分、22 Miss）；无 debug 时 `window.__nj` 为 undefined；全程控制台零报错 |

`.kiro/` 和 `verification/` 只有 Kiro 的提交改过。没有新增 npm 包。唯一的新请求是同源的 `fetch(SONG_URL)`。

## 规格问题（Kiro 的责任，已在执行中裁定）

- **Q2**：`findOnset` 的测试容差定得过紧（10ms 窗口最多定位到约 2.5ms），已放宽到 3ms。
- **Q3**：最初的 `EXCERPT_OFFSET_S = 73.845` 来自前向窗口的离线测量，口径与 `findOnset` 不一致。Kiro 在 Chrome 解码结果上复测，改为 73.860。
- agy 两次都按规则停下并写进了 open-questions.md，没有自己改常量。

## 非阻塞观察（不需要返工）

1. **竖屏结算截图与可复现读数不符。** `acceptance/day2/portrait-result-win.png` 显示「Perfect 0 / Good 12」、1203 分、最大连击 111。Kiro 在 390×844 和 1280×720 下各跑一次，含截图压力和不截图，结果都是 12 Perfect、1208 分、最大连击 67。那张截图出自一次条件不同的运行（可能启动了音频时钟，或主线程卡顿超过 100ms，即预期反例 1）。agy 没有发现这个不一致。截图本身只用来验收布局，布局没有问题。
2. **竖屏下伤害数字和判定文字会重叠。** 在 `portrait-section-2.png` 里，「20 暴击!」盖住了「Good」，暴击字放大回弹时离右边缘只剩几个像素。没有出屏，但不好读。留给 B5 试玩判断。
3. **提前胜利发生在 17.8 秒。** 按拍打得好的话，第 ④ 段根本玩不到。这是 §5.4 校准的直接结果：1200 是按「中等水平约一半能赢」定的，满分约 3107。B5 试玩后如果觉得太早结束，可以改成「打空后继续计分到 30 秒」或提高破坏值。这要你来定。
4. 锁帧验证的两个预期反例（停顿超过 100ms 时可能丢 1 刀、时间戳倒退）仍然需要你判断是设计取舍还是 bug，见 `verification/lockframe/REPORT.md`。

## 需要人工完成

- **B1 试听**：搓盘声来自歌曲、正放倒放、抓盘闪避、M 键静音。
- **B5 30 秒试玩**：能不能看出最终效果。
