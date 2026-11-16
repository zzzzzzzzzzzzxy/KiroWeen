# Design：Necro-Jockey 30 秒垂直切片（Day 2）

所有数值、公式、接口以本文件为准。Day 1 的 `.kiro/specs/necro-jockey-greybox-day1/design.md` 仍然有效，本文件只写新增和改动的部分。
时间单位：带 `Ms` 后缀的是毫秒，带 `S` 后缀的是秒。

## 1. 架构和核心边界

```
PointerEvent → turntable-input → main.onSample → applyRotation（核心，不改）→ HitEvent[]
                                                                  │
                                       ┌──────────────────────────┴───────────────┐
                                       ▼                                          ▼
                       src/slice/round.ts（一局状态机 + 计分）          Day 1 反馈：伤害数字 + 命中音效
                                       │
                         src/render/slice-hud.ts（分数、连击、段落、破坏值、结算浮层）
```

### 1.1 不能改的核心

下面这些文件和函数受锁帧形式化验证覆盖（`.kiro/skills/verify-lock-frame/SKILL.md`），Day 2 一律不改：

- `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts`、`src/config.ts`、`src/input/turntable-input.ts`、`src/render/layout.ts`：一个字节都不改。
- `public/scratch-processor.js`：不改。搓盘音色只换送进去的缓冲（§3.3）。
- `src/main.ts` 的 `onGrab`、`onSample`、`onSampleBatchEnd`、`onRelease`、`resize`：已有语句保持原样、原顺序。只能在已有语句**之后**追加新语句；`onSample` 里只能在 `applyRotation` 返回之后读 `hits`。
- 切片代码不得写入 `GameState` 的任何字段，也不得调用 `applyRotation`、`beginGrab`、`setBounds`（这三个只由 `main.ts` 原有语句调用）。切片只读 `applyRotation` 返回的 `HitEvent[]`，以及 `state.theta`、`state.T`、`state.frameIndex`、`state.x` 这类只读值。
- Day 2 的新常量放在 `src/slice/slice-config.ts`，不放进 `src/config.ts`。

### 1.2 新增文件

| 文件 | 内容 | 纯函数？ |
|---|---|---|
| `src/slice/slice-config.ts` | §9 常量表 | 是 |
| `src/slice/chart.ts` | 节拍网格、段落、判拍点（§4） | 是 |
| `src/slice/scoring.ts` | 判定、分数、连击（§5） | 是 |
| `src/slice/round.ts` | 一局状态机（§6） | 是 |
| `src/slice/clock.ts` | 歌曲时钟接口和两种实现（§2） | 接口 + 假时钟是纯的 |
| `src/slice/auto-paths.ts` | 自动搓盘路径 `roundGoodT` 等（§8.3），调试和测试共用 | 是 |
| `src/audio/song.ts` | 加载、校验、解码、截取音乐（§3） | `sliceMono`、`findOnset`、`sha256Hex` 以外有副作用 |
| `src/render/slice-hud.ts` | 切片 HUD 和结算浮层（§7） | 否 |
| `src/slice/*.test.ts`、`src/audio/song.test.ts` | 单元测试 | — |

### 1.3 允许改动的已有文件

`src/main.ts`（只按 §1.1 的方式追加）、`src/audio/audio-engine.ts`、`src/render/renderer.ts`、`src/render/damage-numbers.ts`、`src/debug/hud.ts`、`src/debug/autoscratch.ts`。其他已有文件不改。

## 2. 时钟

一局的时间轴叫 **局内时间** `roundMs`：0 = 选段第 41 小节第 1 拍被听到的时刻，30000 = 一局结束。

```ts
export interface RoundClock {
  /** 把 performance.now() 时间域的时刻 perfMs 换算成局内时间（毫秒） */
  toRoundMs(perfMs: number): number;
}
```

`HitEvent.time`（`tc`）和 `PointerEvent.timeStamp` 都在 `performance.now()` 时间域，所以命中的局内时间 = `clock.toRoundMs(hit.time)`。

### 2.1 真实时钟 `AudioRoundClock`（有音频时用）

- 一局开始时调用 `src.start(when, EXCERPT_OFFSET_S, ROUND_MS / 1000)`，`when = ctx.currentTime + START_LEAD_MS / 1000`。记录 `startCtx = when`。
- 换算：
  ```
  ts = ctx.getOutputTimestamp()
  若 ts.performanceTime > 0 且 ts.contextTime > 0：
      ctxAt(p) = ts.contextTime + (p − ts.performanceTime) / 1000
  否则（刚启动、还没有有效时间戳）：
      ctxAt(p) = ctx.currentTime − (ctx.outputLatency || ctx.baseLatency || 0) + (p − performance.now()) / 1000
  toRoundMs(p) = (ctxAt(p) − startCtx) × 1000 − JUDGE_OFFSET_MS
  ```
- `getOutputTimestamp` 的 `contextTime` 已经扣掉了输出延迟（它表示此刻扬声器正在放的位置），所以 `JUDGE_OFFSET_MS = 0`。保留这个常量，只用于以后人工微调，Day 2 不做校准界面。
- 抖动指标 `songClockErrP95`：每个 rAF 记录 `(perf_i, round_i = toRoundMs(perf_i))`，取最近 120 帧的 `|(round_i − round_{i−1}) − (perf_i − perf_{i−1})|` 的 p95。要求 ≤ 5ms。

### 2.2 假时钟 `FakeRoundClock`（单元测试、`auto` 模式、音频没启动时用）

`toRoundMs(p) = p − startPerf`，`startPerf = 开局那次 pointerdown 的 e.timeStamp + START_LEAD_MS`。

### 2.3 用哪个时钟

开局时（§6）：如果 `AudioContext` 已创建、`state === 'running'`、音乐已解码完成，用真实时钟并开始播放音乐；否则用假时钟，不放音乐。`?debug=1&auto=...` 下永远没有音频，所以永远是假时钟。

## 3. 音乐和音频

### 3.1 文件

- `public/audio/in-a-heartbeat.mp3`（已在仓库，提交 `fb83205`，不得修改、替换或转码）和 `public/audio/LICENSE.md`（不得修改）。
- sha256：`0e39d5aea608dea7b3ca041c1999d33db98f0747b9062eac1757bb299b95b7e9`。
- 署名文字（结算浮层底部，§7.5）：`Music: "In a Heartbeat" Kevin MacLeod (incompetech.com) · CC BY 4.0`。

### 3.2 加载（`src/audio/song.ts`）

1. 页面加载时 `fetch('/audio/in-a-heartbeat.mp3')` 取 `ArrayBuffer`。这是唯一允许的新增请求：同源静态文件，和 Day 1 的 `addModule('/scratch-processor.js')` 一样。
2. `sha256Hex(buf)`（`crypto.subtle.digest('SHA-256', buf)`）与上面的值比较。不一致：控制台 `console.error` 一行说明，音乐功能整体关闭，游戏用假时钟照常可玩。
3. 用 `new OfflineAudioContext(2, 44100, 44100).decodeAudioData(buf)` 解码。这样不需要用户手势，页面一加载就能解码。解码得到的 `AudioBuffer` 可以直接在真实的 `AudioContext` 里播放。
4. 解码完成后：
   - `songBuffer` = 解码结果；
   - `measuredDownbeatS = findOnset(mono(songBuffer), 44100, EXCERPT_OFFSET_S, 30)`（§3.4），只用于 debug HUD 和验收，不改变 `EXCERPT_OFFSET_S`；
   - 搓盘音色在 §3.3 里由 `sliceMono([songBuffer 的各声道], 44100, EXCERPT_OFFSET_S + SCRATCH_SLICE_START_S, SCRATCH_SECONDS, ctx.sampleRate)` 得到。
   - `?debug=1` 时 `console.info('[song] measuredDownbeatS', measuredDownbeatS)`。
5. 加载或解码没完成时，HUD 中央显示「音乐加载中…」，此时开局用假时钟（§2.3）。

### 3.3 音频图（改 `audio-engine.ts`）

```
musicSrc ─→ musicGain ─┐
scratch worklet ────────┼─→ master(DynamicsCompressor) ─→ analyser ─→ destination
chop / chopReversed ────┘
```

- **去掉** Day 1 的程序化循环伴奏 `loopBuffer`、`loopGain` 和 `LOOP_GAIN` 的使用（`genLoop` 函数和它的测试保留不动）。
- 静音按钮和 M 键改为切换 `musicGain`：`MUSIC_GAIN ↔ 0`。按钮文字「音乐：开」/「音乐：关」。
- 抓住唱片时 `musicGain.gain.setTargetAtTime(MUSIC_GAIN × DUCK_RATIO, ctx.currentTime, 0.02)`，松手恢复到 `MUSIC_GAIN`。静音时保持 0。
- master：`DynamicsCompressorNode`，`threshold −6`、`knee 0`、`ratio 12`、`attack 0.003`、`release 0.1`。
- `analyser`：`fftSize 2048`。每个 rAF 读 `getFloatTimeDomainData`，取绝对值最大值，换算 dBFS，保留最近 1 秒的最大值 `peakDbfs`，供 HUD 和验收。
- **搓盘音色**：worklet 的缓冲改为 §3.2 第 4 步的 `sliceMono(…)` 结果，首尾各做 10ms 线性交叉淡化（尾部 10ms 与头部 10ms 混合，消除循环接缝），峰值归一到 0.9。音乐还没解码完时，用 Day 1 的 `genScratch(ctx.sampleRate)`。缓冲长度仍然是 `round(SCRATCH_SECONDS × ctx.sampleRate)`，所以 `targetPos = T / 12 × L` 的锁死关系不变。worklet 已经在用 `genScratch` 时，音乐解码完成后再发一次 `{ type: 'buffer', data }` 替换即可（worklet 已支持重复接收 buffer）。
- `playHit` 不变，输出改接 master。

### 3.4 纯函数（`song.ts`，要有单元测试）

```ts
/** 多声道平均成单声道，[startS, startS + durS) 截取，线性插值重采样到 dstRate */
export function sliceMono(channels: Float32Array[], srcRate: number, startS: number, durS: number, dstRate: number): Float32Array;

/** 在 [aroundS − searchMs, aroundS + searchMs] 内找最强的起音时刻（秒）。
 *  能量包络：1ms 步长；env(t) = 居中窗口 [t − 5ms, t + 5ms) 的 RMS；
 *  起音强度 = max(0, env(t) − env(t − 3ms))；返回强度最大的 t（相同取较早的）。 */
export function findOnset(mono: Float32Array, rate: number, aroundS: number, searchMs: number): number;

export function sha256Hex(buf: ArrayBuffer): Promise<string>;
```

### 3.5 选段和首拍

- 选段：第 41 小节起 30 秒。名义值 `40 × 240 / 130 = 73.846s`。
- Kiro 用 Chrome 的 `OfflineAudioContext.decodeAudioData` 实测（Q3 裁定）。解码长度 9,607,006 采样，与 macOS `afconvert` 相同，没有额外的编码器延迟：
  - 名义值 ±100ms 内单点最强起音（`findOnset`）在 73.866s；
  - 用 130 BPM 网格对 64 拍的起音强度做拟合，最优偏移在名义值 +13 ～ +17ms，取 +14ms。
- 所以 `EXCERPT_OFFSET_S = 73.860`（网格拟合比单点起音稳）。最初写的 73.845 来自前向窗口的离线测量，口径与 `findOnset` 不同，作废。
- S01 在浏览器里用 `findOnset` 测一次，写进验收记录：`|measuredDownbeatS − 73.860| ≤ 0.010`。容差 10ms 是因为单点起音和网格拟合在 Chrome 里差 6ms；它远小于 Perfect 窗口 ±40ms。超出时**不要**自己改常量，写进 `open-questions.md` 并停下。

## 4. 节拍网格和段落（`src/slice/chart.ts`）

`BEAT_MS = 60000 / 130 = 461.538…`，`BAR_MS = 4 × BEAT_MS = 1846.153…`。局内时间 0 = 第 1 小节第 1 拍（全曲第 41 小节）。

| 段落 id | 名称 | 小节 | 局内时间 | 规则（§5） | 判拍点 |
|---|---|---|---|---|---|
| `open` | ① 开路 | 1–4 | `[0, 4·BAR)` | 正搓、反搓都判拍 | 每小节第 3 拍：`2·BEAT + k·BAR`，k = 0..3（4 个） |
| `rewind` | ② 倒带 | 5–8 | `[4·BAR, 8·BAR)` | 只有暴击（反向越线）能拿判拍点，正搓命中是「格挡」 | 每小节第 1、3 拍：`4·BAR + k·2·BEAT`，k = 0..7（8 个） |
| `chain` | ③ 连斩 | 9–12 | `[8·BAR, 12·BAR)` | 不判拍，连斩链 | 无 |
| `finale` | ④ 收尾 | 13–16 | `[12·BAR, ROUND_MS)` | 正反都判拍 | 第 13–15 小节第 1、3 拍：`12·BAR + k·2·BEAT`，k = 0..5；第 16 小节每拍：`15·BAR + k·BEAT`，k = 0..3（共 10 个） |

- 共 22 个判拍点。第 16 小节在 `16·BAR = 29538.5ms` 结束，之后到 30000ms 是收尾余量，不判拍。
- 第 ① 段用第 3 拍而不是第 1 拍：局内时间 0 就是开局时刻，第 1 小节第 1 拍不可能赶上。这是对 DAY2_PLAN.md §5 S03 的修正。
- 导出：
  ```ts
  export type SectionId = 'open' | 'rewind' | 'chain' | 'finale';
  export interface JudgePoint { id: number; section: SectionId; tMs: number }   // id 从 0 起按时间递增
  export const JUDGE_POINTS: readonly JudgePoint[];
  export function sectionAt(roundMs: number): SectionId | null;              // roundMs < 0 或 ≥ ROUND_MS 时为 null
  export function sectionProgress(roundMs: number): number;                   // 当前段落内进度 [0, 1]
  ```

## 5. 判定、分数、连击（`src/slice/scoring.ts`）

### 5.1 状态

```ts
export type Judgement = 'perfect' | 'good' | 'early' | 'block' | 'chain' | 'miss';
export interface ScoreState {
  score: number;          // 可以为负
  combo: number;
  maxCombo: number;
  claimed: boolean[];     // 长度 = JUDGE_POINTS.length
  missed: boolean[];
  lastHitMs: number;      // 上一次被计分的命中（局内时间），初始 −Infinity
  chainStarted: boolean;  // 第 ③ 段是否已经有过命中
  counts: Record<Judgement, number>;
}
export function createScoreState(): ScoreState;
export function comboMult(combo: number): number;   // min(COMBO_MULT_MAX, 1 + COMBO_STEP × floor(combo / 10))
```

### 5.2 `advance(s, roundMs)`：处理漏拍

对每个 `!claimed && !missed` 且 `tMs + GOOD_MS < roundMs` 的判拍点：`missed = true`，`counts.miss += 1`，`combo = 0`。按 id 顺序处理。返回本次新增的漏拍 id 列表（HUD 用来显示「Miss」）。

### 5.3 `judgeHit(s, roundMs, crit, damage)`：处理一次命中

先调用 `advance(s, roundMs)`，再按顺序判断，**第一个成立的分支生效**：

1. 找 `!claimed && !missed` 且 `|roundMs − tMs| ≤ GOOD_MS` 的判拍点里 `|roundMs − tMs|` 最小的一个 `j`（相等取 id 小的）。
2. 若 `j` 存在且 `j.section === 'rewind'` 且 `!crit`：**格挡** `block`。不占用 `j`，分数、连击都不变。
3. 若 `j` 存在：占用 `j`（`claimed = true`），`combo += 1`；`d = |roundMs − tMs|`，`d ≤ PERFECT_MS` 为 `perfect`，否则 `good`；
   `points = damage × (perfect ? PERFECT_MULT : GOOD_MULT) × SECTION_MULT[j.section] × comboMult(combo)`（combo 用加 1 之后的值）。
4. 若 `sectionAt(roundMs) === 'chain'`：**连斩** `chain`。若 `!chainStarted` 或 `roundMs − lastHitMs ≤ CHAIN_GAP_MS`，`combo += 1`，否则 `combo = 1`；`chainStarted = true`；
   `points = damage × SECTION_MULT.chain × comboMult(combo)`。
5. 若 `sectionAt(roundMs) === 'rewind'` 且 `!crit`：**格挡** `block`，同第 2 条。
6. 否则：**抢拍** `early`。`combo = 0`，`points = −EARLY_PENALTY`。

除格挡外，都执行：`score += points`，`lastHitMs = roundMs`，`maxCombo = max(maxCombo, combo)`，`counts[判定] += 1`。格挡只做 `counts.block += 1`。
返回 `{ judgement, points, combo }`。`roundMs < 0` 或 `≥ ROUND_MS` 时不计分，返回 `null`（调用方保证不会出现，见 §6）。

### 5.4 为什么这样定（校准依据）

Kiro 用真实的 `applyRotation` 加上这套规则离线模拟了一局（采样 4 / 8.33 / 16.67ms 结果相同）：

| 输入 | 分数 | 说明 |
|---|---|---|
| `auto=round-good`（§8.2） | 3107 | 22 个判拍点全部 Perfect |
| 整局 Baby Scratch 乱搓 | 644–674 | 每个判拍点都能蹭到，但约 310 次抢拍各扣 5 分 |
| 自然速度一直正搓、不看拍 | 40 | |
| 不动 | 0 | |
| 模拟真人：判拍误差 σ = 45ms、漏 15%、连斩 12 次/秒 | 20 次中位数 1743（最低 1295） | 熟练 |
| 模拟真人：σ = 60ms、漏 25%、10 次/秒 | 中位数 1285（最低 868） | 中等，大约一半能赢 |
| 模拟真人：σ = 90ms、漏 40%、8 次/秒 | 中位数 693 | 不看拍，输 |

据此 `STAKE_HP = 1200`。抢拍扣分是为了防乱搓：判定窗口 ±90ms 比锁帧间隔 50ms 宽，不扣分的话乱搓能拿到每一个判拍点。
这些数字是 S04/S05 单元测试的期望值来源（tasks.md）。实现后如果测试结果与上表不符，**不要调参数**，写进 `open-questions.md`。

## 6. 一局的状态机（`src/slice/round.ts`）

```ts
export type RoundPhase = 'ready' | 'playing' | 'result';
export interface RoundState {
  phase: RoundPhase;
  startPerf: number;         // 开局 pointerdown 的 e.timeStamp
  score: ScoreState;
  outcome: 'win' | 'lose' | null;
  endRoundMs: number;        // 结束时的局内时间（提前胜利时 < ROUND_MS）
  resultSincePerf: number;   // 进入 result 的 performance.now()
}
export function createRound(): RoundState;
export function startRound(r: RoundState, grabPerf: number): void;     // 重置 score，phase = 'playing'
export function onRoundHit(r: RoundState, roundMs: number, crit: boolean, damage: number,
  opts?: { earlyWin?: boolean }): ReturnType<typeof judgeHit>;   // earlyWin 默认 true，只有单元测试传 false
export function tickRound(r: RoundState, roundMs: number, nowPerf: number): void;
export function stakeHp(r: RoundState): number;                         // clamp(STAKE_HP − score, 0, STAKE_HP)
```

转换：

| 当前 | 事件 | 条件 | 动作 |
|---|---|---|---|
| `ready` | 抓住唱片（`onGrab`） | — | `startRound(r, e.timeStamp)`；选时钟（§2.3）；用真实时钟时开始放音乐 |
| `playing` | 命中（`onSample` 里每个 hit） | `0 ≤ roundMs < ROUND_MS` | `onRoundHit`；若 `earlyWin` 且 `score ≥ STAKE_HP`：`phase = 'result'`、`outcome = 'win'`、`endRoundMs = roundMs` |
| `playing` | 命中 | `roundMs < 0`（开局前导 100ms 内） | 忽略，不计分 |
| `playing` | `tickRound`（每个 rAF） | — | `advance(score, roundMs)`；若 `roundMs ≥ ROUND_MS`：`advance(score, ROUND_MS + GOOD_MS + 1)` 收完漏拍，`phase = 'result'`、`outcome = score ≥ STAKE_HP ? 'win' : 'lose'`、`endRoundMs = ROUND_MS` |
| `result` | 抓住唱片 | `nowPerf − resultSincePerf ≥ RESULT_LOCK_MS` | 同 `ready` 开局 |
| `result` | 抓住唱片 | `< RESULT_LOCK_MS` | 不开局 |
| `result` | 命中 | — | 不计分 |

- 胜负只在 `onRoundHit` 和 `tickRound` 里判，计时只用 `clock.toRoundMs`，不用 `setTimeout` / `setInterval`。
- 提前胜利时音乐继续放完 30 秒（不突然停）。新开一局时，若上一局音乐还在放，`stop()` 后再开新的 `AudioBufferSourceNode`。
- 30.000 秒边界：`roundMs = 29999.9` 的命中计分；`roundMs = 30000` 的命中不计分。
- **不重置核心状态**：开新局不改 `GameState`（`theta`、`x`、`hitTimes` 等保持原样）。僵尸位置和唱片角度跨局延续。

## 7. 画面（`src/render/slice-hud.ts`、`renderer.ts`、`damage-numbers.ts`）

通用：所有文字用 `sans-serif`；字号 `fs(k) = max(12, round(k × min(W, bfH)))`。每段文字绘制前用 `measureText` 检查宽度，超过可用宽度时按比例缩小字号（不换行、不截断）。

### 7.1 绘制顺序（替换 Day 1 §8.2）

1. 战场层：`ctx.save()`；若抖动中，`ctx.translate(shakeX, shakeY)`；画 Day 1 的 1–3（背景、受击桩、僵尸）；受击桩闪白（§7.3）；伤害数字；`ctx.restore()`
2. 转盘层：Day 1 的 5–8，不受抖动影响
3. 音乐按钮（Day 1 §8.2 第 9 项的位置和样式，文字改为「音乐：开/关」）
4. 切片 HUD（§7.2）
5. 提示文字：Day 1 第 10 项，文字改为当前段落的提示（§7.2），只在 `phase !== 'result'` 时画
6. 结算浮层（§7.5），只在 `phase === 'result'` 时画
7. 调试 HUD（仅 debug）

### 7.2 切片 HUD

- **段落进度条**：战场顶部，`x = 12`，`y = 12 + 36 + 8`（音乐按钮下方），宽 `W − 24`，高 6；4 段等宽分格，已过的段 `#555`，当前段 `#c33` 按 `sectionProgress` 填充，未到的 `#2a2a2a`。`ready` 时全空。
- **段落名**：进度条下方左对齐，`fs(0.045)`，`#ddd`：「① 开路」「② 倒带」「③ 连斩」「④ 收尾」；`ready` 时显示「按住唱片开始」。
- **提示文字**（左下角，Day 1 位置）：
  - `open`：「正搓越过红线，踩在每小节第 3 拍」
  - `rewind`：「受击桩上甲：只有反搓暴击能破甲」
  - `chain`：「在红线上来回搓，连斩不断」
  - `finale`：「正反都行，跟着拍子砍」
  - `ready`：「按住中圈开始，30 秒内打爆受击桩」
- **段落切换横幅**：进入新段落时，战场中央显示段落名，`fs(0.09)` 粗体 `#fff`，持续 `BANNER_MS`，最后 200ms 淡出。
- **分数**：战场右上，音乐按钮下方右对齐，`fs(0.06)` 粗体 `#fff`。
- **连击**：分数下方右对齐，`combo ≥ 2` 时显示「{combo} 连击」，`fs(0.05)`，`#ffcc33`；连击数增加时字号放大到 1.3 倍，`POP_MS` 内回到 1.0。
- **破坏值条**：受击桩正上方，宽 = 桩宽 × 2，高 8，居中于桩；底 `#333`，填充 `#c33`，比例 = `stakeHp / STAKE_HP`。
- **判定文字**：每次判定（含 Miss）在受击桩左上方显示「Perfect」「Good」「抢拍」「格挡」「Miss」，`fs(0.05)` 粗体，颜色依次 `#ffe14d`、`#7fd7ff`、`#999`、`#aaa`、`#ff5a5a`，`JUDGE_TEXT_MS` 内上浮 `0.04 × bfH` 并淡出。连斩不显示判定文字。最多同屏 1 个，新的替换旧的。

### 7.3 打击感

- **伤害数字**（改 `damage-numbers.ts`）：`spawn(crit, damage, now)` 签名不变，`main.ts` 里原有的调用不动。新增方法 `styleLast(judgement: Judgement | null)`，设置最近一次 spawn 的数字的判定样式，在 `onRoundHit` 之后调用。Day 1 的位置、上浮、淡出、jitter 都不变。新增：
  - 生成后前 `POP_MS` 字号从 1.4 倍线性回到 1.0 倍；
  - `judgement === 'perfect'` 时颜色 `#ffe14d`（暴击仍用 `#ff3b3b`），`'early'` 和 `'block'` 时透明度上限 0.5。
- **受击桩闪白**：每次 `perfect`、`good`、`chain` 判定后 `STAKE_FLASH_MS` 内，受击桩改用 `#ffffff` 绘制。
- **屏幕抖动**：每次 `perfect` 或暴击的 `good` 后，抖动 `SHAKE_MS`：`shakeX = A·sin(2π·t/25ms)`，`shakeY = A·cos(2π·t/31ms)`，`A = SHAKE_PX × (1 − t / SHAKE_MS)`，`t` 为抖动开始后的毫秒数。只作用于战场层。
- **禁止**：hit-stop、慢动作、任何推迟或跳过僵尸帧绘制的效果。僵尸永远按当前 `state.frameIndex` 和 `state.x` 绘制。

### 7.4 同帧要求

一次命中的伤害数字、命中音效、分数和连击更新、判定文字，必须在 `onSample` 同一个回调里触发（在 `applyRotation` 返回之后按 `hits` 顺序逐个处理）。动画由 rAF 负责。

### 7.5 结算浮层

- 整个战场区域覆盖 `rgba(0,0,0,0.72)`，转盘区不覆盖。
- 居中自上而下：
  - 「胜！受击桩已粉碎」（`#ffcc33`）或「败…受击桩还剩 {stakeHp}」（`#ff5a5a`），`fs(0.09)` 粗体；
  - 「分数 {score}」；
  - 「最大连击 {maxCombo}」；
  - 「Perfect {perfect} / Good {good} / Miss {miss}（判拍点 22）」；
  - 结算 1 秒后显示「按住唱片再来一局」，结算未满 1 秒时不显示。
  - 以上 `fs(0.05)`。
- 底部 8px 处：署名文字（§3.1），`fs(0.028)`，`#888`，宽度超出时缩小字号。

## 8. 调试

### 8.1 debug HUD 新增行

`round: {phase} {roundMs.toFixed(0)}ms | section: {id}`、`score: {score} combo: {combo} stake: {stakeHp}`、
`clock: {real|fake} jitterP95: {songClockErrP95}ms | downbeat: {measuredDownbeatS}s`、`peak: {peakDbfs} dBFS`。

### 8.2 `window.__nj.snapshot()` 新增字段

```ts
score: number; combo: number; maxCombo: number;
section: SectionId | null; stakeHp: number;
roundPhase: RoundPhase; outcome: 'win' | 'lose' | null; roundMs: number;
judgeCounts: Record<Judgement, number>;
clockKind: 'real' | 'fake'; songClockErrP95: number | null;
measuredDownbeatS: number | null; peakDbfs: number | null;
```

### 8.3 新的自动搓盘模式

Day 1 的 `forward`、`reverse`、`baby` 不改。新增两种，同样 4ms 派发、合成 PointerEvent、从唱片顶部中圈抓取。它们的角度用 `T` 写，`φ = 30 × T`（度，相对 −90°）。
`t` = 自 pointerdown 起的秒数，`u = t − START_LEAD_MS / 1000` 为局内秒数。下面 `q = BEAT_MS / 1000`，`b = BAR_MS / 1000`，`L = 43`（第 4 条判定线 7 + 12·3）。

**`round-good`**（时长 `u` 到 30.2s，然后 pointerup）：

| 区间（u，秒） | T(u) |
|---|---|
| `u < 0` | `0` |
| `[0, 2q]` | `7u / (2q)` |
| `(2q, e1]`，`e1 = 2q + 3b + 0.5` | `7 + 12(u − 2q) / b` |
| `(e1, 4b]` | `top + (L − top)(u − e1) / (4b − e1)`，`top = 7 + 12(e1 − 2q)/b` |
| `(4b, 8b − q/2]` | `L − 3 sin(2π(u − 4b) / (2q))` |
| `(8b − q/2, c0 − 0.05]`，`c0 = 8b + 0.05` | `L + 3` |
| `(c0 − 0.05, c0]` | `L + 3 − 2.6(u − c0 + 0.05) / 0.05` |
| `(c0, c1]`，`c1 = c0 + floor((12b − 0.15 − c0) × 9.25) / 9.25` | `L + 0.4 cos(2π × 9.25 × (u − c0))` |
| `(c1, 12b − 0.1]` | `L + 0.4` |
| `(12b − 0.1, 12b]` | `L + 0.4 − 0.4(u − 12b + 0.1) / 0.1` |
| `(12b, 15b]` | `L − 3 sin(π(u − 12b) / (2q))` |
| `(15b, 16b − q/2]` | `L − 3 sin(π(u − 15b) / q)` |
| `u > 16b − q/2` | 保持上一行在 `16b − q/2` 处的值 |

预期：胜。浏览器里开着提前胜利，分数在第 ③ 段中途超过 1200 就进入结算，这时 `endRoundMs` 之前的判拍点全部 Perfect（12 个）、8 次格挡、0 Miss、0 抢拍。单元测试关掉提前胜利跑完整局：22 个全部 Perfect，分数约 3107，最大连击约 154（§5.4）。

**`round-idle`**：pointerdown 后 `φ` 恒为 0，局内 30.2s 时 pointerup。预期：败，分数 0，22 个 Miss。

## 9. 常量表（`src/slice/slice-config.ts`）

```ts
export const BPM = 130;
export const BEAT_MS = 60000 / BPM;
export const BAR_MS = 4 * BEAT_MS;
export const ROUND_MS = 30000;
export const START_LEAD_MS = 100;
export const EXCERPT_OFFSET_S = 73.860;
export const SONG_SHA256 = '0e39d5aea608dea7b3ca041c1999d33db98f0747b9062eac1757bb299b95b7e9';
export const SONG_URL = '/audio/in-a-heartbeat.mp3';
export const ATTRIBUTION = 'Music: "In a Heartbeat" Kevin MacLeod (incompetech.com) · CC BY 4.0';
export const JUDGE_OFFSET_MS = 0;
export const PERFECT_MS = 40, GOOD_MS = 90;
export const PERFECT_MULT = 1.5, GOOD_MULT = 1.0;
export const SECTION_MULT = { open: 3, rewind: 3, chain: 0.25, finale: 3 } as const;
export const EARLY_PENALTY = 5;
export const CHAIN_GAP_MS = 120;
export const COMBO_STEP = 0.1, COMBO_MULT_MAX = 2.0;
export const STAKE_HP = 1200;
export const RESULT_LOCK_MS = 1000;
export const MUSIC_GAIN = 0.5, DUCK_RATIO = 0.5;            // 抓盘时 −6dB
export const SCRATCH_SLICE_START_S = 0;                      // 搓盘音色取选段开头 2 秒
export const BANNER_MS = 900, POP_MS = 120, JUDGE_TEXT_MS = 500;
export const STAKE_FLASH_MS = 60, SHAKE_MS = 80, SHAKE_PX = 4;
export const CLOCK_WINDOW = 120;
```

## 10. 验证方法

- 单元测试：vitest，纯函数全覆盖（tasks.md 每个任务列出了必写用例）。
- 自动：`?debug=1&auto=round-good` / `round-idle`，以及 Day 1 的三种模式，读 `window.__nj.snapshot()`。
- trusted 输入（会启动音频）：用 headless Chrome 的 CDP `Input.dispatchMouseEvent` 抓唱片并搓，读 `songClockErrP95`、`measuredDownbeatS`、`peakDbfs`、`audioDriftFrames`。脚本不进仓库，和 Day 1 的做法一样。
- 锁帧回归：`npm run verify`。
