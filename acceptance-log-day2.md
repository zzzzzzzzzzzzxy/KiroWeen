# Acceptance Log — Day 2

## 环境信息

- OS: macOS (Apple Silicon)
- Node: v24.16.0
- Browser: Google Chrome (headless CDP)
- Test / Build: Vitest v5.1.0, Vite v8.3.8, TypeScript (strict)
- 基线提交: `b2d4f74`（含 S00 `de446e3` 及 Q2/Q3 裁定）

## 逐任务验收记录

### S01 音乐加载和歌曲时钟

- `measuredDownbeatS`: `73.866`s（`EXCERPT_OFFSET_S = 73.860`，偏差 `+0.006`s ≤ `0.010`s）
- SHA-256 校验：一致时正常解码并输出 `[song] measuredDownbeatS 73.866`；改错 1 位时控制台输出 1 行 `[song] sha256 mismatch: ...` 且页面仍可正常搓盘。

### S02 音频图：音乐、闪避、搓盘音色

- CDP trusted 输入抓唱片搓 3 秒 + 按 `P` 试播：
  - 搓盘中 `audioDriftFrames`: `0.023` 帧（< `0.12` 帧），松手后 `0.000` 帧
  - `peakDbfs`: `-3.7 dBFS`（< `0` dBFS）

### S05 一局状态机，接入主循环

- 单元测试：57/57 通过（`roundGoodT` 在 4ms / 8.333ms / 16.667ms 均 22 Perfect、8 格挡、0 Miss、0 Early，总分在 3097–3117；`roundSpamT`、`roundLazyT`、`roundIdleT` 及边界均符合预期；连续 10 次完全一致）。
- CDP trusted 输入抓唱片 30 秒：
  - `clock: real`，3 秒时 `round: playing 3064ms | section: open`，30 秒后 `round: result 30000ms | section: null`
  - `songClockErrP95`: `0.10ms`（≤ `5ms`）

### S06 打击感和切片 HUD

- Day 1 自动模式回归：`auto=forward`（`T=36.0`、`hitsNormal=3`、`x=xMax`、`latencyP95=21.8ms`、`drawP95=0.60ms`）、`auto=reverse`（`T=6.0`、`hitsNormal=1`、`hitsCrit=1`、`drawP95=1.50ms`）、`auto=baby`（`drawP95=3.20ms` ≤ `4ms`）。
- 截图验收：已保存 `acceptance/day2/section-1.png`..`section-4.png`（1280×720）及 `portrait-section-1.png`..`portrait-section-4.png`（390×844），进度条、段落名、分数、连击、破坏值条及提示文字完整可见、无截断出屏。
- 抖动期间转盘静止检查：在 `perfect` 命中触发抖动后，连续两帧对转盘区 `ctx.getImageData(0, bfH, 1280, 720 - bfH)` 逐字节比对，1,546,240 字节中 `diffBytes = 0`。

### S07 结算浮层和重开

- 结算浮层截图：已保存 `acceptance/day2/result-win.png`、`result-lose.png`、`portrait-result-win.png`、`portrait-result-lose.png`；胜负标题、分数、最大连击、Perfect/Good/Miss、重开提示及 CC BY 4.0 署名完整可见。
- 重开验收：CDP trusted 输入在结算 1.2s 后抓唱片，成功重开新一局（`round: playing 121ms | section: open`, `score: 0`）。

### S08 调试和自动验收扩展

- `auto=round-good` 连续 5 次：全部 `outcome: "win"`、`roundPhase: "result"`、`roundMs: 17764.9–17765.1ms`（< `30000`）、`score: 1208`、`maxCombo: 67`、`judgeCounts: { perfect: 12, good: 0, early: 0, block: 8, chain: 55, miss: 0 }`（`endRoundMs` 前 12 个判拍点全部 Perfect、8 次格挡、0 Miss、0 Early）。
- `auto=round-idle` 连续 5 次：全部 `outcome: "lose"`、`roundPhase: "result"`、`score: 0`、`judgeCounts.miss: 22`。
- 无 `?debug=1` 时：`typeof window.__nj === "undefined"`。
- 结算重开锁：`result` 后 0.5s 内抓唱片保持 `roundPhase: "result"`，1.5s 后抓唱片重开（见 S07/S08 实测）。

---

## R10–R18 逐条自测记录

| 需求 | 检验方式 | 原始读数 | 结论 |
|---|---|---|---|
| R10 核心手感 | `git diff d24c71d` 检查核心文件；`npm test`、`npm run build`、`npm run verify`；Day 1 auto 回归 | 核心文件 diff 为空；57 tests pass；`verify: all checks as expected`；`forward` T=36.0 / 3 norm / x=xMax、`reverse` T=6.0 / 1 norm + 1 crit、`latencyP95=21.8ms`（≤33ms）、`drawP95=0.60ms`（≤4ms） | 通过 |
| R11 音乐 | `loadSong` + CDP trusted 抓盘 | `sha256` 一致（改错 1 位报 1 行 error 且仍可搓盘）；`measuredDownbeatS=73.866s`（与 `73.860` 差 `6ms ≤ 10ms`）；`songClockErrP95=0.10ms ≤ 5ms`；`peakDbfs=-3.7 dBFS < 0`（`round-good` 下 `-0.37 to -0.62 dBFS < 0`） | 通过（试听待人判） |
| R12 搓盘音效 | CDP 抓盘 3s 读 `audioDriftFrames` | 搓盘中 `audioDriftFrames=0.023` 帧（< `0.12`），`round-good` 下 `0.026` 帧 | 通过（音色/正反听感待人判） |
| R13 段落和判拍 | `chart.test.ts` + `scoring.test.ts` + `round.test.ts` + 截图 | 22 判拍点，4 段规则精确；`roundGoodT` 完整一局 22 Perfect / 8 格挡 / 125–140 连斩；`section-1..4.png` 清晰显示段落名/进度条/提示 | 通过 |
| R14 分数连击打击感 | `scoring.test.ts` + `onSample` 同回调代码审查 + `auto=baby` `drawP95` + 抖动像素比对 | `comboMult` 上限 2.0；`onSample` 同循环触发 `spawn`、`playHit`、`onRoundHit`、`styleLast`、`sliceHud.onHit`；`auto=baby` `drawP95=3.20ms ≤ 4ms`；抖动时转盘 `diffBytes=0` | 通过 |
| R15 一局和胜负结算 | `round.test.ts` + `auto=round-good`/`round-idle` 各 5 次 + CDP 重开 | `round-good` 5 次全胜（1208 分，17.76s）；`round-idle` 5 次全败（0 分，22 Miss）；1.2s 后抓唱片重开且 `score` 归 0 | 通过 |
| R16 调试和可验证性 | 检查 `?debug=1` snapshot 与无 debug `typeof window.__nj` | 无 `?debug=1` 时 `window.__nj === undefined`；有 `?debug=1` 时 §8.1 / §8.2 字段齐全 | 通过 |
| R17 工程约束 | `git status` / `git diff` / `package.json` 检查 | 无新增 npm 包；`.kiro/` 和 `verification/` 未修改；仅新增同源 `/audio/in-a-heartbeat.mp3` 请求 | 通过 |
| R18 布局 | 1280×720 与 390×844 截图人工核查 | `section-1..4.png`、`portrait-section-1..4.png`、`result-*.png`、`portrait-result-*.png` 均无截断、无出屏 | 通过 |

## B0–B4 汇总

| 编号 | 名称 | 结论 |
|---|---|---|
| B0 | 核心手感没被破坏 | 通过 |
| B1 | 音乐 | 通过（人工试听待确认） |
| B2 | 分数、连击、打击感 | 通过 |
| B3 | 一波内节奏变化 | 通过 |
| B4 | 胜负结算 | 通过 |

## 人工试听与试玩待确认项（B1 试听 / B5 试玩）

1. 搓盘音色是否为 `in-a-heartbeat.mp3` 选段开头的声音。
2. 正搓正放、反搓倒放、手停无声的听感是否自然无明显接缝杂音。
3. 抓盘时音乐闪避（-6dB）、松手恢复，以及「音乐：开/关」按钮和 `M` 键静音是否正常。
4. B5 人类 30 秒完整试玩：音乐踩拍、4 段节奏变化、打击感与胜负结算是否能看出最终效果。
