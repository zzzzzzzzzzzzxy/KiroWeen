# Design：Necro-Jockey 灰盒 Day 1

本文件给出全部数值、公式、数据结构和模块接口。执行方照抄即可，不需要自行决定任何数值。
所有常量集中在 `src/config.ts`（§9），代码中不得出现散落的魔法数字。

---

## 1. 架构总览

```
PointerEvent (canvas)
   │  input/turntable-input.ts   同步处理，逐个 coalesced 事件
   ▼
core/game-state.ts  applyRotation(dθ, timeStamp) ──► HitEvent[]
   │                     │                              │
   │ state.T 变化         │ audio.setTarget(T)           │ audio.playHit(crit) / damageNumbers.spawn()
   ▼                     ▼                              ▼
render/renderer.ts   audio/audio-engine.ts ──postMessage──► public/scratch-processor.js (AudioWorklet)
(requestAnimationFrame 每帧绘制当前 state)
```

- 输入事件里同步完成：转角计算 → 状态更新 → 命中判定 → 发音频消息 → 生成伤害数字。不等 rAF。
- rAF 只负责把当前状态画出来（以及伤害数字的上浮动画）。
- `core/` 下全部是纯函数/纯状态，不依赖 DOM、Canvas、Audio，可在 vitest（node 环境）中测试。

## 2. 黑胶扇区数据结构

文件：`src/record/sector.ts`

```ts
export interface KeyframeHitbox {
  /** 判定帧：命中时僵尸处于该帧（第 7 帧 = 劈中） */
  frame: number;
  /** 判定线在时间线上的位置（单位：帧）。T 越过 boundary + 12k 即为越线 */
  boundary: number;
  /** 判定帧扇区的唱片本地角度区间（度，从判定指针方向起逆时针量，θ=0 时），仅用于绘制红色楔形 */
  wedgeDeg: { start: number; end: number };
  /** 锁帧期：两次命中的最小间隔（毫秒） */
  lockMs: number;
}

export interface RecordSector {
  id: string;
  name: string;
  /** 所在圆环，取值为唱片半径 R 的比例 */
  ring: { innerR: number; outerR: number };
  /** 扇区覆盖的唱片本地角度区间（度，从判定指针方向起逆时针量，θ=0 时；与 §8.2 格子方向一致） */
  angleRange: { startDeg: number; endDeg: number };
  /** 每圈对应的动画帧数 */
  framesPerRevolution: number;
  keyframeHitboxes: KeyframeHitbox[];
  /** 正逆向伤害乘区 */
  damage: { base: number; forwardMult: number; reverseMult: number };
  /** 摩擦发热系数。Day 1 只定义数据，任何代码都不得读取或实现发热玩法 */
  frictionHeat: { perRadian: number; decayPerSec: number; max: number };
}

export const BONE_SAW_SECTOR: RecordSector = {
  id: 'bone-saw-heavy',
  name: '骨锯重劈轨',
  ring: { innerR: 0.50, outerR: 0.78 },
  angleRange: { startDeg: 0, endDeg: 360 },   // Day 1：中圈整圈就是这一个扇区
  framesPerRevolution: 12,
  keyframeHitboxes: [
    { frame: 7, boundary: 7, wedgeDeg: { start: 210, end: 240 }, lockMs: 50 },
  ],
  damage: { base: 10, forwardMult: 1, reverseMult: 2 },
  frictionHeat: { perRadian: 0.08, decayPerSec: 0.5, max: 1 },
};
```

只允许存在这一个扇区常量。内圈 `[0.28, 0.48]`、外圈 `[0.80, 1.00]` 只是绘制用的灰色环，不是扇区，不进数据结构。

## 3. 帧映射规则

### 3.1 转角 → 时间线

文件：`src/core/timeline.ts`（纯函数）

```ts
/** 把两个 atan2 角度之差归一到 (-π, π] */
export function normalizeDelta(d: number): number;
/** θ（弧度，累计）→ T（帧，连续值）：T = θ / (2π) × framesPerRevolution */
export function thetaToT(theta: number, fpr: number): number;
/** FrameIndex = floor(T) 的正模：((floor(T) % fpr) + fpr) % fpr */
export function frameIndexOf(T: number, fpr: number): number;
/** 区间 (a, b] 或 [b, a) 内 boundary + fpr·k 的越线次数及方向。
 *  返回数组，每个元素 +1（顺时针越线）或 -1（逆时针越线），按时间顺序。
 *  恰好落在线上：a < line ≤ b 计 +1；b < line ≤ a 计 -1。 */
export function crossings(a: number, b: number, boundary: number, fpr: number): Array<1 | -1>;
/** 区间 [a, b] 与行走段 ∪[fpr·k, fpr·k + walkFrames) 的有向重叠长度（b<a 时为负） */
export function walkOverlap(a: number, b: number, walkFrames: number, fpr: number): number;
```

- 方向约定：Canvas 坐标 y 向下，`atan2(dy, dx)` 增大 = 屏幕顺时针 = 正搓。
- `T = θ/(2π) × 12`。1 圈 = 12 帧；动画名义帧率 6 fps（`ANIM_FPS`），所以 1 圈 = 2 秒时间线，**半圈 = 1 秒**。
  「反搓倒带 1 秒」= 逆时针半圈让 T 减 6。
- `FrameIndex = floor(T) mod 12`（正模）。T 为负时同样成立，例如 T = -0.5 → FrameIndex = 11。
- 初始状态 θ = 0，T = 0，FrameIndex = 0。

### 3.2 游戏状态与命中

文件：`src/core/game-state.ts`

```ts
export interface HitEvent { crit: boolean; damage: number; time: number; }

export interface GameState {
  theta: number; T: number; frameIndex: number;
  x: number; xMin: number; xMax: number; stridePx: number;
  lastHitTime: number;        // 初始 -Infinity
  hitsNormal: number; hitsCrit: number;
  hitTimes: number[];         // 最近 1 秒内的命中时间戳，用于命中率
  lastSampleTime: number;     // 上一个输入样本的时间戳（毫秒），初始 NaN；用于越线时刻插值
  grabbing: boolean;
}

export function createGameState(bounds: { xMin: number; xMax: number; stridePx: number }): GameState;
/** 开始一次搓盘（pointerdown 抓取成功时调用，time = 该 pointerdown 的 timeStamp）：s.lastSampleTime = time */
export function beginGrab(s: GameState, time: number): void;
/** 更新可变边界（窗口 resize 时调用）。x 按比例重映射：
 *  ratio = oldMax > oldMin ? (x − oldMin) / (oldMax − oldMin) : 1；x = newMin + ratio × (newMax − newMin)，再 clamp */
export function setBounds(s: GameState, b: { xMin: number; xMax: number; stridePx: number }): void;
/** 每个输入样本调用一次。time 用 PointerEvent.timeStamp（毫秒）。返回本样本产生的命中 */
export function applyRotation(s: GameState, dTheta: number, time: number): HitEvent[];
export function hitsPerSecond(s: GameState, now: number): number;
```

`applyRotation` 的算法（顺序固定）：

1. `a = s.T`；`s.theta += dTheta`；`b = s.T = thetaToT(s.theta, 12)`；`s.frameIndex = frameIndexOf(b, 12)`。
2. 位移（棘轮离合）：`s.x = clamp(s.x + walkOverlap(a, b, WALK_FRAMES=6, 12) × s.stridePx, s.xMin, s.xMax)`。
   边界处被 clamp 吃掉的位移直接丢弃，不累计；反方向一搓立即生效。
3. 命中：对 `crossings(a, b, 7, 12)` 的每个方向 `dir`（按时间顺序），先求该次越线所在的线位置
   `line`（正向为 `a` 之后第 k 条 `7 + 12k`，反向为 `a` 之前第 k 条），再求**越线时刻**：
   - 若 `s.lastSampleTime` 是有限数且 `0 < time − s.lastSampleTime ≤ 100`（`INTERP_MAX_GAP_MS`）且 `b !== a`：
     `tc = s.lastSampleTime + (line − a) / (b − a) × (time − s.lastSampleTime)`；
   - 否则 `tc = time`。
   然后：
   - 若 `tc − s.lastHitTime < lockMs(50) − LOCK_EPS_MS`：跳过（锁帧期）。`LOCK_EPS_MS = 1e-6`，只用于吸收浮点误差，使间隔恰为 50ms 的越线算命中。
   - 否则：`crit = dir === -1`；`damage = base × (crit ? reverseMult : forwardMult)`；
     `s.lastHitTime = tc`；计数 +1；`hitTimes.push(tc)`；加入返回数组（`HitEvent.time = tc`）。
   理由：锁帧按「真实越线时刻」判定，与输入采样率（60/120/240Hz、定时器抖动）无关。
   第 3 步结束后 `s.lastSampleTime = time`。
   建议实现：`crossings` 之外新增纯函数 `crossingLines(a, b, boundary, fpr): Array<{ dir: 1 | -1; line: number }>`（timeline.ts），
   `crossings` 改为基于它实现，保证两者一致。
4. 清理 `hitTimes` 中 `≤ time − 1000` 的项。`hitsPerSecond(s, now)` 返回 `hitTimes` 中 `t > now − 1000` 的个数。
   （`tc ≤ time`，所以清理阈值仍用 `time`。）

命中不要求僵尸贴近受击桩（Day 1 简化：任何位置越线都算命中，数字始终在桩顶弹出）。

### 3.3 僵尸 12 帧姿态表

文件：`src/render/zombie-frames.ts`。僵尸面朝右。角度单位：度。

- `lean`：躯干相对竖直的前倾角（正 = 向右前倾）。
- `legF` / `legB`：前腿/后腿相对竖直的摆角（正 = 脚向右）。
- `arm`：持锯手臂从「竖直下垂」起算、向前（右）转的角度：0 = 下垂，90 = 水平向前，180 = 竖直向上，200 = 举过头顶偏后。
- 锯片沿手臂方向从手部延伸。

| 帧 | 段 | lean | legF | legB | arm |
|---|---|---|---|---|---|
| 0 | 行走 | 5 | 20 | -20 | -30 |
| 1 | 行走 | 5 | 10 | -10 | -25 |
| 2 | 行走 | 5 | 0 | 0 | -20 |
| 3 | 行走 | 5 | -20 | 20 | -30 |
| 4 | 行走 | 5 | -10 | 10 | -25 |
| 5 | 行走 | 5 | 0 | 0 | -20 |
| 6 | 举锯 | -5 | 15 | -15 | 200 |
| 7 | 劈中 | 20 | 25 | -10 | 70 |
| 8 | 嵌入 | 22 | 25 | -10 | 65 |
| 9 | 拔出 | 12 | 15 | -10 | 30 |
| 10 | 复位 | 8 | 5 | -5 | 0 |
| 11 | 复位 | 5 | 0 | 0 | -15 |

尺寸（`Hz` = 僵尸身高 = `0.55 × 战场高`，脚底锚点 `(x, groundY)`）：

| 部件 | 形状 | 尺寸 | 颜色 |
|---|---|---|---|
| 腿 ×2 | 线段，线宽 `0.07Hz`，圆端 | 长 `0.42Hz`，从髋部 `(x, groundY − 0.42Hz)` 出发 | `#6f7d63` |
| 躯干 | 矩形，底边中点在髋部，向上延伸；绕髋部 `ctx.rotate(+lean)`（向右前倾） | 宽 `0.22Hz`，高 `0.38Hz` | `#8a9a7a` |
| 头 | 圆，跟随躯干顶端 | 半径 `0.10Hz` | `#9fb08c` |
| 手臂 | 线段，线宽 `0.06Hz`，从肩部（躯干顶端下 `0.05Hz`）出发 | 长 `0.24Hz` | `#6f7d63` |
| 锯片 | 矩形，沿手臂方向从手部延伸 | 长 `0.32Hz`，宽 `0.07Hz` | `#c8c8c8`，第 7、8 帧为 `#e04848` |

腿部摆角 `legF` 实现：脚端坐标 = 髋部 + `(sin(legF°)·0.42Hz, cos(legF°)·0.42Hz)`。
手臂端点 = 肩部 + `(sin(arm°)·0.24Hz, cos(arm°)·0.24Hz)`（arm=0 时向下，arm=90 时向右，arm=180 时向上）。
躯干旋转后肩部位置随之旋转：肩部 = 髋部 + `(sin(lean°)·0.33Hz, −cos(lean°)·0.33Hz)`。头部圆心 = 髋部 + `(sin(lean°)·0.48Hz, −cos(lean°)·0.48Hz)`。

校验（执行方不需要实现，供复核）：僵尸在 xMax、第 7 帧时，锯片覆盖 `x + 0.34Hz … x + 0.64Hz`，桩左边在 `x + 0.35Hz`，锯片压在桩顶附近。

### 3.4 战场布局与棘轮边界

文件：`src/render/layout.ts`（纯函数 `computeLayout(W, H)`，W/H 为 CSS 像素）

| 量 | 公式 |
|---|---|
| 战场 | `y ∈ [0, bfH)`，`bfH = round(0.58 × H)` |
| 转盘区 | `y ∈ [bfH, H)`，`ttH = H − bfH` |
| 地面 | `groundY = 0.85 × bfH`，地面线以下填 `#3a3a3a`，以上背景 `#262626` |
| 僵尸身高 | `Hz = 0.55 × bfH` |
| 受击桩 | 左边 `stumpX = 0.78 × W`，宽 `0.06 × W`，高 `0.35 × bfH`，底边在 groundY，颜色 `#6b6b6b` |
| xMax | `stumpX − 0.35 × Hz` |
| xMin | `0.06 × W + 0.25 × Hz`（第 6 帧锯片向后伸出约 0.22Hz，保证不出屏） |
| 步长 stridePx | `0.025 × W`（每 1 帧行走段的位移） |
| 初始 x | `clamp(xMax − 6 × stridePx, xMin, xMax)` |
| 唱片圆心 | `(W/2, bfH + ttH/2)` |
| 唱片半径 R | `0.46 × min(W, ttH)` |

若 `xMin > xMax`（极窄窗口），令 `xMin = xMax`。

## 4. 音频方案

文件：`src/audio/audio-engine.ts`、`src/audio/sample-gen.ts`、`public/scratch-processor.js`

### 4.1 启动

- 首次在中圈 `pointerdown` 时，在事件处理函数里同步 `new AudioContext({ latencyHint: 'interactive' })`，然后异步 `audioWorklet.addModule('/scratch-processor.js')`。
- 模块加载完成前，`setTarget`/`release` 调用直接丢弃，不排队；`playHit` 照常用 AudioBufferSourceNode 播放。
- 第二次及以后按下：若 `ctx.state === 'suspended'` 则 `ctx.resume()`。
- AudioContext 未创建时（例如自动搓盘模式），`setTarget`、`release`、`playHit`、`toggleLoopMute` 全部静默 no-op，不报错；`driftFrames`/`baseLatency`/`outputLatency` 返回 null。
- worklet 加载完成后：`new AudioWorkletNode(ctx, 'scratch-processor', { numberOfInputs: 0, outputChannelCount: [1] })`，连接到 `ctx.destination`，
  然后 `port.postMessage({ type: 'buffer', data }, [data.buffer])`，`data = genScratch(ctx.sampleRate)`。
- `baseLatency` / `outputLatency` 取 `ctx.baseLatency` / `ctx.outputLatency`，浏览器不支持（undefined）时返回 null。

### 4.2 搓盘音效：采样指针与帧严格锁死

- 搓盘采样 `scratchBuffer`：单声道，时长恰好 `2.0s`（= 1 圈 = 12 帧），长度 `L = round(2.0 × ctx.sampleRate)`。
- 锁死关系（唯一来源是 T）：`targetPos = T / 12 × L`（单位：采样，不取模，可为负）。
  主线程每处理完一个输入样本就 `port.postMessage({ type: 'target', pos: targetPos })`；同一个 PointerEvent 的多个 coalesced 样本只发最后一个。
- `scratch-processor.js`（AudioWorkletProcessor，纯 JS，放在 `public/`，不经打包）：
  - 收到 `{ type: 'buffer', data: Float32Array }` 保存缓冲（主线程启动后发送一次，transfer）。
  - 状态：`readPos`、`targetPos`、`gate`。首次收到 target 时 `readPos = targetPos`（不从 0 滑过来）。
  - 每个采样：`prev = readPos`；`readPos += (targetPos − readPos) × kFollow`，`kFollow = 1 − exp(−1 / (0.010 × sampleRate))`（跟随时间常数 10ms）；
    `speed = readPos − prev`（每采样前进的采样数，负值即倒放）；
    `gateTarget = min(1, |speed| / 0.3)`；`gate += (gateTarget − gate) × kGate`，`kGate = 1 − exp(−1 / (0.003 × sampleRate))`；
    输出 = 线性插值读取 `buffer[wrap(readPos)] × gate × 0.8`，`wrap(p) = ((p % L) + L) % L`。
  - 收到 `{ type: 'release' }`：`targetPos = readPos`（指针原地停住，gate 随 speed 归零自然淡出，≤ 50ms 静音）。
  - 每 50ms 用 `port.postMessage({ type: 'pos', readPos, targetPos })` 回报一次，供 HUD 计算音画偏差：
    `driftFrames = |readPos − targetPos| / L × 12`。
- 倒放不使用 `playbackRate`（Web Audio 不支持负速率）；倒放是 worklet 读指针向后移动的自然结果。
- 保证：音频读指针是 T 的确定函数的一阶跟随，稳态误差为 0；手停 50ms（5 个时间常数）后误差 < 1%。

### 4.3 命中音效

- `chopBuffer`：0.12s。`noise(t) × exp(−t/0.025) × 0.6 + sin(2π·90·t) × exp(−t/0.040) × 0.8`。
- `chopReversed`：`chopBuffer` 数据反转后的新 AudioBuffer（在 JS 里反转数组，不用负速率）。这就是「倒带音效」。
- `playHit(crit)`：新建 AudioBufferSourceNode，`start(ctx.currentTime)`；普通用 `chopBuffer`、增益 0.7；暴击用 `chopReversed`、增益 1.0。
  在 `applyRotation` 返回命中后、同一个事件处理函数里立即调用。

### 4.4 伴奏占位

- `loopBuffer`：100 BPM，2 小节 4/4，时长 4.8s。底鼓在每拍 1、3（`sin(2π·f(t)·t)`，f 从 120Hz 指数降到 50Hz，衰减 τ=0.12s）；
  踩镲每 8 分音符（噪声 × `exp(−t/0.015)` × 0.3）。
- `AudioBufferSourceNode`，`loop = true`，经 GainNode（0.2）输出。音频启动后立即开始播放。
- 静音：键盘 `M`（`window` 的 keydown，`e.key` 为 `m` 或 `M`）或画面右上角按钮切换 GainNode 的 gain（0 ↔ 0.2）。按钮是 Canvas 上画的矩形（底色 `#333`，边框 `#666`），文字未静音时「伴奏：开」、静音时「伴奏：关」，点击判定在该矩形内。
- **不做倒放伴奏**，伴奏不随搓盘变速、不暂停。

### 4.5 程序化生成（`sample-gen.ts`，纯函数，返回 Float32Array）

```ts
export function mulberry32(seed: number): () => number;          // 确定性随机，seed 固定为 1
export function genScratch(sampleRate: number): Float32Array;     // 2.0s
export function genChop(sampleRate: number): Float32Array;        // 0.12s
export function genLoop(sampleRate: number): Float32Array;        // 4.8s
export function reversed(src: Float32Array): Float32Array;        // 新数组
```

`genScratch`：类人声「啊——」，便于听出正放/倒放与变速：
`f0(t) = 220 × (1 + 0.25 × sin(2π·0.5·t))`；相位累加生成锯齿波 `saw = 2·frac(phase) − 1`；
`amp(t) = 0.6 + 0.4 × sin(2π·3·t)²`；`noise` 幅度 0.05；样本 = `(saw × amp + noise) × 0.8`；
首尾各 5ms 线性淡入淡出，避免循环接缝爆音。

所有生成函数最后做峰值归一：若 `max|v| > 0.95`，整体乘以 `0.95 / max|v|`。
振荡器一律用相位累加（`phase += f/sampleRate`），不要用 `sin(2π·f(t)·t)` 直接乘时间。
底鼓幅度 1.0，踩镲幅度 0.3，叠加后再归一。

## 5. 输入

文件：`src/input/turntable-input.ts`

### 5.1 事件

- 画布 CSS：`touch-action: none; user-select: none;`；`html, body { margin:0; overflow:hidden; overscroll-behavior:none; }`。
- 监听 `pointerdown`、`pointermove`、`pointerup`、`pointercancel`、`lostpointercapture`（全部 `{ passive: true }`）。
- 同一时刻只跟踪一个 pointerId，其他指针忽略。
- `pointerdown` 命中中圈后 `canvas.setPointerCapture(id)`，用 try/catch 包住（合成事件可能抛错，失败不影响逻辑）。
- `pointermove`：对 `e.getCoalescedEvents?.()`（为空或不支持时用 `[e]`）逐个样本计算 `dθ` 并调用 `applyRotation(dθ, sample.timeStamp)`；
  若某个 coalesced 样本 timeStamp 为 0，则用 `e.timeStamp`。
- `pointerup` / `pointercancel` / `lostpointercapture`：结束搓盘，`audio.release()`。

### 5.2 抓取判定与转角

- 抓取：按下点到圆心距离 `r ∈ [0.45R, 0.83R]`（中圈 `[0.50R, 0.78R]` 外加触控容差）才开始搓盘。
- 转角：`φ = atan2(y − cy, x − cx)`；`dθ = normalizeDelta(φ − φ_last)`；`φ_last = φ`。
- 中心死区：若 `r < 0.12R`，该样本 `dθ = 0`，但更新 `φ_last`。
- 不做任何平滑、滤波、插值或预测；输入原样进入状态。

## 6. 延迟预算（手指 → 帧 < 50ms）

### 6.1 预算表

| 环节 | 预算 | 保证手段 |
|---|---|---|
| 触摸/鼠标 → 浏览器派发 pointermove | ≤ 8ms | 浏览器决定；`touch-action:none` 避免手势判定延迟；passive 监听 |
| 事件处理（转角→状态→命中→音频消息→数字） | ≤ 1ms | 同步执行；不 await；不读布局（圆心、R 在 resize 时缓存）；不分配大对象 |
| 等待下一个 rAF | ≤ 16.7ms | 状态在事件里已更新，rAF 读最新状态，不做二次排队 |
| 渲染 | ≤ 4ms（p95） | 单画布；`getContext('2d', { alpha: false, desynchronized: true })`；无阴影/滤镜/渐变；僵尸 ≤ 6 个图元 |
| 合成 + 扫描输出 | ≤ 17ms | 浏览器/显示器决定；desynchronized 在支持的平台上减少一帧 |
| **合计** | **≤ 46.7ms** | |

音频链：输入 → postMessage（≤ 3ms）→ worklet 跟随（τ = 10ms）→ 输出缓冲（`baseLatency + outputLatency`，HUD 显示）。音频不计入 50ms 红线，但 HUD 必须显示。

### 6.2 禁止事项

- 禁止在输入里使用 rAF 节流、防抖、`setTimeout`。
- 禁止把输入塞进队列等下一帧再处理。
- 禁止对 θ 做平滑或插值（会引入延迟）。
- 禁止每帧 `getBoundingClientRect()`（只在 resize 时读）。

### 6.3 测量方法（软件段）

文件：`src/debug/latency.ts`

- 输入处理时记录 `pendingInputTs = min(pendingInputTs, e.timeStamp)`（尚未渲染的最早输入时间；初值 `Infinity`）。
- rAF 回调中，绘制完成后若 `pendingInputTs !== Infinity`：`sample = performance.now() − pendingInputTs`，存入长度 120 的环形缓冲，然后 `pendingInputTs = Infinity`。
- 同时记录每帧绘制耗时 `drawMs`（绘制前后 `performance.now()` 之差），环形缓冲 120。
- HUD 显示 p50 / p95 / max（排序取分位）。
- 判定：p95 ≤ 33ms 通过（33 + 17 合成显示 = 50）。

### 6.4 测量方法（端到端，人工）

用手机 240fps 慢动作拍摄「手指 + 屏幕」，找手指开始移动的视频帧与僵尸帧号第一次变化的视频帧，差值 × 4.17ms。测 5 次取平均，记入 `acceptance-log.md`。执行方无法实测时写「待人工实测」。

## 7. 调试工具

### 7.1 HUD（`src/debug/hud.ts`）

`?debug=1` 时在战场左上角用等宽 12px 字体逐行绘制 requirements R8.1 列出的字段，半透明黑底。
命中率 = `hitsPerSecond(state, performance.now())`。

### 7.2 `window.__nj`（仅 `?debug=1`）

```ts
window.__nj = {
  snapshot(): {
    theta: number; T: number; frameIndex: number;
    x: number; xMin: number; xMax: number;
    hitsNormal: number; hitsCrit: number; hitsPerSec: number;
    latencyP50: number; latencyP95: number; latencyMax: number; drawP95: number;
    audioDriftFrames: number | null;   // 音频未启动时为 null
    grabbing: boolean;
  }
};
```

### 7.3 自动搓盘（`src/debug/autoscratch.ts`）

仅 `?debug=1&auto=<mode>` 时启用。页面加载 500ms 后开始，用 `canvas.dispatchEvent(new PointerEvent(...))` 派发合成事件，
`pointerId: 99, pointerType: 'mouse', isPrimary: true`，坐标为 clientX/clientY。
抓取点：唱片顶部中圈中线 `φ = −90°, r = 0.64R`，换算为 `clientX = rect.left + cx + r·cos φ`，`clientY = rect.top + cy + r·sin φ`。之后每 4ms（`setInterval`）派发一个 pointermove，指针角度 `φ(t)`，半径保持 0.64R。
`t = (performance.now() − 起始时刻) / 1000`（按真实时间算，不按 tick 计数），t 超过时长后派发最后一个 φ(时长) 再 pointerup：

| mode | φ(t)（度，相对 −90°） | 时长 | 预期结果 |
|---|---|---|---|
| `forward` | `360 × t` | 3.0s | 3 圈，3 次普通命中，僵尸前进至 xMax 后停在 xMax |
| `reverse` | `t ≤ 1.0`：`360 × t`；`1.0 < t ≤ 1.5`：`360 − 360 × (t − 1)` | 1.5s | 先 1 圈（1 次普通命中），再逆时针半圈：T 从 12 降到 6，1 次暴击 |
| `baby` | `t ≤ 0.7`：`210 × t / 0.7`；之后 `210 + 12 × sin(2π × 9.25 × (t − 0.7))` | 0.7 + 3.0s | 往复阶段每秒越线 18.5 次，间隔约 54ms（> 50ms 锁帧，留 4ms 采样抖动余量），命中率 18–20 次/秒，普通与暴击交替 |

（φ 相对 −90° 顺时针增加即 θ 增加；φ = 210° 时 T = 7，正好在判定线上。）结束时派发 pointerup。自动搓盘不启动音频（无用户手势），`audioDriftFrames` 为 null 属正常。
注意：`forward` 以 1 圈/秒驱动，`|dφ|` 每步 1.44°，远小于 180°，`normalizeDelta` 不会误判方向。

## 8. 渲染

文件：`src/render/renderer.ts`、`src/render/turntable-view.ts`、`src/render/damage-numbers.ts`

### 8.1 画布

- 一张全屏 canvas：CSS 尺寸 `100vw × 100dvh`；像素尺寸 = CSS 尺寸 × `devicePixelRatio`；`ctx.setTransform(dpr,0,0,dpr,0,0)`。
- `resize` 事件：重算 layout、缓存圆心和 R、调用 `setBounds`。

### 8.2 绘制顺序（每帧）

1. 战场背景、地面
2. 受击桩
3. 僵尸（当前 frameIndex 姿态，位置 x）
4. 伤害数字
5. 转盘区背景 `#1a1a1a`
6. 唱片（随 θ 旋转）：底盘圆 `#111`；内圈环 `[0.28R, 0.48R]` `#333`；中圈环 `[0.50R, 0.78R]` `#444`；外圈环 `[0.80R, 1.00R]` `#333`；
   中心标签圆 `0.25R` `#555`，标签上画一条白色径向线，便于看出旋转。
7. 中圈刻度：帧 k 的格子在唱片本地角度 `[k·30°, (k+1)·30°)`（从判定指针方向起逆时针排列，见下）；
   每格起始边画 1 条径向刻度线 `#888`，格中心写帧号 k（12px，`#bbb`）。第 7 格（210°–240°）填充 `#7a2020`，起始边（判定线）画 3px `#ff4040`。
8. 判定指针：固定在唱片正上方（屏幕角度 −90°），从 `0.46R` 到 `0.84R` 的 4px 白线，不随唱片旋转。
9. 伴奏按钮（右上角，战场内，`120 × 36` CSS px，距边 12px）
10. 提示文字（战场左下角，14px `#999`）：「按住中圈搓盘：顺时针=前进  逆时针=倒带暴击  判定线来回搓=连斩」
11. 调试 HUD（仅 debug）

**格子方向**：唱片以 θ 顺时针旋转时，指针下方的格子号要随 T 增大。所以帧 k 的格子画在唱片本地屏幕角度
`α ∈ [−90° − (k+1)·30°, −90° − k·30°)`，绘制时整体旋转 `+θ`。验证：θ = 0 时格 0 的起始边在指针处；
θ = 30° 时格 1 的起始边转到指针处，FrameIndex = 1。✓

### 8.3 伤害数字

- 对象池上限 32，超出时复用最旧的。
- 生成位置：`(stumpX + 0.03W + jitter, groundY − 0.35bfH)`，`jitter` 为 `[-12, 12]` px 均匀随机（`Math.random` 即可）。
- 绘制：`textAlign = 'center'`，`textBaseline = 'bottom'`；绘制时用 `measureText` 把中心 x clamp 到 `[半宽 + 4, W − 半宽 − 4]`，保证竖屏下不出屏。
- 600ms 内上浮 `0.08 × bfH`，透明度从 1 线性到 0。
- 普通：文本 `"10"`，白色，字号 `0.06 × bfH`，粗体。
- 暴击：文本 `"20 暴击!"`，`#ff3b3b`，字号 `0.096 × bfH`（1.6 倍），粗体。
- 数字在命中的事件处理函数里生成（spawn 记录 `performance.now()`），rAF 负责动画。

## 9. 常量表（`src/config.ts`）

```ts
export const BATTLEFIELD_RATIO = 0.58;
export const FRAMES_PER_REV = 12;
export const ANIM_FPS = 6;               // 1 圈 = 2s，半圈 = 1s
export const WALK_FRAMES = 6;            // 行走段 [0, 6)
export const HIT_BOUNDARY = 7;
export const LOCK_MS = 50;
export const GRAB_R_MIN = 0.45, GRAB_R_MAX = 0.83, DEADZONE_R = 0.12;
export const DISC_RADIUS_RATIO = 0.46;
export const STRIDE_RATIO = 0.025;
export const LATENCY_WINDOW = 120;
export const SCRATCH_SECONDS = 2.0;
export const FOLLOW_TAU_S = 0.010, GATE_TAU_S = 0.003, GATE_SPEED_FULL = 0.3;
export const DAMAGE_NUMBER_MS = 600, DAMAGE_POOL = 32;
export const LOOP_GAIN = 0.2;
export const INTERP_MAX_GAP_MS = 100;    // 相邻输入样本间隔超过此值视为停顿，不做越线时刻插值
export const LOCK_EPS_MS = 1e-6;         // 锁帧比较的浮点容差（Q1 裁定）
```

扇区相关数值（base、mult、lockMs、boundary）以 `BONE_SAW_SECTOR` 为唯一来源；`config.ts` 中同名常量用于非扇区逻辑，两处数值必须一致，
`game-state.ts` 读扇区对象。

## 10. 文件清单

```
package.json            scripts: dev / build / preview / test
tsconfig.json           strict, target ES2022, lib [ES2022, DOM, DOM.Iterable], moduleResolution bundler, noEmit
index.html              一个 <canvas id="game">，引入 /src/main.ts
public/scratch-processor.js
src/main.ts
src/config.ts
src/record/sector.ts
src/core/timeline.ts         + timeline.test.ts
src/core/game-state.ts       + game-state.test.ts
src/render/layout.ts         + layout.test.ts
src/render/zombie-frames.ts
src/render/turntable-view.ts
src/render/damage-numbers.ts
src/render/renderer.ts
src/input/turntable-input.ts
src/audio/sample-gen.ts      + sample-gen.test.ts
src/audio/audio-engine.ts
src/debug/latency.ts
src/debug/hud.ts
src/debug/autoscratch.ts
open-questions.md       执行方遇到模糊点时写
acceptance-log.md       执行方自测记录
DELIVERY.md             交付说明
```

不需要 `vite.config.ts`（默认配置即可）。vitest 使用默认 node 环境。
