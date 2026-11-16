# Delivery — Necro-Jockey Day 2（30 秒垂直切片）

分支：`exec/necro-jockey-day2`（基线 `b2d4f74`）

## 1. 改动文件清单

- `src/slice/slice-config.ts`：Day 2 常量表（`EXCERPT_OFFSET_S = 73.860`、判定窗口、倍率、HP、动效时长等）。
- `src/slice/clock.ts`：定义 `RoundClock` 接口，实现 `AudioRoundClock`、`FakeRoundClock` 与 `ClockJitterMeter`。
- `src/slice/clock.test.ts`：`FakeRoundClock` 与 `ClockJitterMeter` 单元测试。
- `src/slice/chart.ts`：4 段节奏网格（① 开路、② 倒带、③ 连斩、④ 收尾）、22 个 `JUDGE_POINTS`、`sectionAt`、`sectionProgress`。
- `src/slice/chart.test.ts`：节拍网格与段落边界单元测试。
- `src/slice/scoring.ts`：纯函数计分系统（`createScoreState`、`comboMult`、`advance`、`judgeHit`）。
- `src/slice/scoring.test.ts`：判定窗口、格挡、连斩、漏拍与连击倍率单元测试。
- `src/slice/round.ts`：一局状态机（`ready` / `playing` / `result`，提前胜利、30s 收尾漏拍、1000ms 重开锁）。
- `src/slice/auto-paths.ts`：`roundGoodT`、`roundSpamT`、`roundLazyT`、`roundIdleT` 确定性测试路径。
- `src/slice/round.test.ts`：完整一局离线模拟与边界/重开/确定性单元测试。
- `src/audio/song.ts`：歌曲加载、SHA-256 校验、离线解码与纯函数 `sliceMono`、`findOnset`、`loopCrossfade`、`normalizePeak`、`sha256Hex`。
- `src/audio/song.test.ts`：音频纯函数单元测试（含 Q2 裁定后的 `findOnset` ≤ 0.003s 容差）。
- `src/audio/audio-engine.ts`：移除 Day 1 循环伴奏，接入 `musicGain`、master `DynamicsCompressorNode`、`AnalyserNode`（`peakDbfs`）、抓盘闪避（-6dB）与歌曲切片搓盘缓冲。
- `src/render/slice-hud.ts`：切片 HUD（进度条、段落名、分数、连击、破坏值条、判定文字、段落横幅、加载提示）与画布内结算浮层（含 CC BY 4.0 署名）。
- `src/render/damage-numbers.ts`：新增 `styleLast(judgement)`，支持生成回弹、Perfect 金色与抢拍/格挡半透明。
- `src/render/renderer.ts`：按 §7.1 顺序渲染，战场层裁剪并应用屏幕抖动（转盘层不动），按钮文字改为「音乐：开/关」，集成切片 HUD 与结算浮层。
- `src/debug/hud.ts`：新增 `round`、`score`、`clock`、`peak` 调试行。
- `src/debug/autoscratch.ts`：新增 `round-good` 与 `round-idle` 自动搓盘模式。
- `src/main.ts`：在原有回调末尾追加音乐加载、时钟选择、一局状态机与打击感联动（核心语句未删改）。
- `open-questions.md`：记录 Q2、Q3 并标注已由 Kiro 裁定。
- `acceptance/day2/*.png`：1280×720 与 390×844 各段落及胜负结算截图（12 张）。
- `acceptance-log-day2.md`：Day 2 逐任务及 R10–R18 自测原始读数记录。

## 2. B0–B4 自测结果

| 编号 | 名称 | 结果 | 依据 |
|---|---|---|---|
| B0 | 核心手感没被破坏 | 通过 | `git diff d24c71d -- src/core src/record src/config.ts src/input src/render/layout.ts public/scratch-processor.js` 为空；`npm test`（57 tests）、`npm run build`、`npm run verify`（`verify: all checks as expected`）全过；Day 1 `auto=forward/reverse/baby` 读数不变，`latencyP95=21.8ms ≤ 33ms`。 |
| B1 | 音乐 | 通过 | `sha256` 一致（改错 1 位报 1 行 error 且仍可搓盘）；`measuredDownbeatS=73.866s`（与 `73.860` 相差 `6ms ≤ 10ms`）；`songClockErrP95=0.10ms ≤ 5ms`；`audioDriftFrames=0.023 < 0.12`；`peakDbfs=-3.7 dBFS < 0`。（人工试听待确认） |
| B2 | 分数、连击、打击感 | 通过 | `scoring.test.ts` 9 个用例通过；`onSample` 同回调触发伤害数字、音效、计分与判定文字；`auto=baby` 下 `drawP95=3.20ms ≤ 4ms`；抖动时转盘区像素 `diffBytes=0`。 |
| B3 | 一波内节奏变化 | 通过 | `round.test.ts` 完整一局 `roundGoodT` 22 Perfect / 8 格挡 / 125–140 连斩；浏览器 `auto=round-good` 提前胜利前 12 个判拍点全 Perfect；1280×720 与 390×844 截图清晰可见段落名、进度条与提示。 |
| B4 | 胜负结算 | 通过 | `auto=round-good` 连续 5 次全胜（1208 分，17.76s）、`auto=round-idle` 连续 5 次全败（0 分，22 Miss）；结算 1.2s 后抓唱片重开且 `score` 归 0；`round.test.ts` 覆盖边界与 1000ms 重开锁。 |

## 3. 未解决问题

无。`open-questions.md` 中的 Q1、Q2、Q3 均已由 Kiro 裁定并按裁定落实。

## 4. 需要人工确认的项

1. **B1 人工试听**：确认搓盘音色来自 `in-a-heartbeat.mp3` 选段开头、正搓正放/反搓倒放/手停无声自然、抓盘时音乐闪避（-6dB）与 `M` 键/按钮静音正常。
2. **B5 人类 30 秒试玩**：实际游玩一局，确认音乐踩拍、4 段节奏变化、打击感反馈与胜负结算浮层是否达到评估最终效果的目标。
