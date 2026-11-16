# Acceptance Log — Day 2

## S01 音乐加载和歌曲时钟

- `measuredDownbeatS`: `73.866`s（`EXCERPT_OFFSET_S = 73.860`，偏差 `+0.006`s ≤ `0.010`s）
- SHA-256 校验：一致时正常解码并输出 `[song] measuredDownbeatS 73.866`；改错 1 位时控制台输出 1 行 `[song] sha256 mismatch: ...` 且页面仍可正常搓盘。

## S02 音频图：音乐、闪避、搓盘音色

- CDP trusted 输入抓唱片搓 3 秒 + 按 `P` 试播：
  - 搓盘中 `audioDriftFrames`: `0.023` 帧（< `0.12` 帧），松手后 `0.000` 帧
  - `peakDbfs`: `-3.7 dBFS`（< `0` dBFS）
- 人工试听项（待用户确认）：
  - 搓盘声是否为 `in-a-heartbeat.mp3` 选段开头的声音
  - 正搓正放、反搓倒放、手停无声是否正确
  - 抓盘时音乐是否闪避变小（-6dB）、松手恢复

## S05 一局状态机，接入主循环

- 单元测试：57/57 通过（`roundGoodT` 在 4ms / 8.333ms / 16.667ms 均 22 Perfect、8 格挡、0 Miss、0 Early，总分在 3097–3117；`roundSpamT`、`roundLazyT`、`roundIdleT` 及边界均符合预期；连续 10 次完全一致）。
- CDP trusted 输入抓唱片 30 秒：
  - `clock: real`，3 秒时 `round: playing 3064ms | section: open`，30 秒后 `round: result 30000ms | section: null`
  - `songClockErrP95`: `0.10ms`（≤ `5ms`）

## S06 打击感和切片 HUD

- Day 1 自动模式回归：`auto=forward`（`T=36.0`、`hitsNormal=3`、`x=xMax`、`latencyP95=21.8ms`、`drawP95=0.60ms`）、`auto=reverse`（`T=6.0`、`hitsNormal=1`、`hitsCrit=1`、`drawP95=1.50ms`）、`auto=baby`（`drawP95=3.20ms` ≤ `4ms`）。
- 截图验收：已保存 `acceptance/day2/section-1.png`..`section-4.png`（1280×720）及 `portrait-section-1.png`..`portrait-section-4.png`（390×844），进度条、段落名、分数、连击、破坏值条及提示文字完整可见、无截断出屏。
- 抖动期间转盘静止检查：在 `perfect` 命中触发抖动后，连续两帧对转盘区 `ctx.getImageData(0, bfH, 1280, 720 - bfH)` 逐字节比对，1,546,240 字节中 `diffBytes = 0`。

## S07 结算浮层和重开

- 结算浮层截图：已保存 `acceptance/day2/result-win.png`、`result-lose.png`、`portrait-result-win.png`、`portrait-result-lose.png`；390×844 下胜负标题、分数、最大连击、Perfect/Good/Miss、重开提示及 CC BY 4.0 署名完整可见。
- 重开验收：CDP trusted 输入在结算 1.2s 后抓唱片，成功重开新一局（`round: playing 121ms | section: open`, `score: 0`）。（0.5s 不重开锁将在 S08 补齐 `snapshot()` 字段后一并读数确认。）

## S08 调试和自动验收扩展

- `auto=round-good` 连续 5 次：全部 `outcome: "win"`、`roundPhase: "result"`、`roundMs: 17764.9–17765.1ms`（< `30000`）、`score: 1208`、`maxCombo: 67`、`judgeCounts: { perfect: 12, good: 0, early: 0, block: 8, chain: 55, miss: 0 }`（`endRoundMs` 前 12 个判拍点全部 Perfect、8 次格挡、0 Miss、0 Early）。
- `auto=round-idle` 连续 5 次：全部 `outcome: "lose"`、`roundPhase: "result"`、`score: 0`、`judgeCounts.miss: 22`。
- 无 `?debug=1` 时：`typeof window.__nj === "undefined"`。
- 结算重开锁：`result` 后 0.5s 内抓唱片保持 `roundPhase: "result"`，1.5s 后抓唱片重开（见 S07/S08 实测）。
