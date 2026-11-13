# Necro-Jockey Day 1 自测记录（acceptance-log）

## 1. 测试环境

- **OS**：macOS 26.6.2 (Build 25G83)
- **浏览器**：Google Chrome 157.0.8103.78（`--headless=new` 无头验证，视口 `1280×720`）
- **屏幕刷新率**：无头模式按默认 60Hz rAF 节拍；端到端实机刷新率待人工实测
- **`npm ls --depth=0`**：
```
necro-jockey@ /Users/zhouzuxuan/Desktop/learn/KiroWeen
├── typescript@7.0.2
├── vite@8.3.8
└── vitest@5.1.0
```
（运行时依赖 0 个）

---

## 2. 需求逐条验收记录（R1–R9）

### R1 分屏布局

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R1.1 | 上方 58% 战场、下方 42% 转盘区（误差 ≤ 1px） | 单元测试 + 截图目视 | 通过 | `src/render/layout.test.ts`：`computeLayout(1280, 720)` 得 `bfH=418`、`ttH=302`；`acceptance/frames/frame-00.png` |
| R1.2 | 转盘半径 `0.46 × min(W, ttH)`，圆心在转盘区正中 | 单元测试 + 截图目视 | 通过 | `layout.test.ts`：`R=0.46×302=138.92`、`disc.cy=418+151=569`；`390×844` 用例通过；`acceptance/turntable-0.png` |
| R1.3 | 唱片 3 圆环：内/外圈不可交互灰，中圈 12 刻度、帧号、红色判定帧扇区 | 截图目视 + 代码核验 | 通过 | `acceptance/turntable-0.png`、`turntable-30.png`、`turntable-210.png`；`turntable-input.ts` 仅 `r ∈ [0.45R, 0.83R]` 触发抓取 |
| R1.4 | 正上方固定指针，中圈当前下方格子即 FrameIndex | 截图目视 | 通过 | `turntable-0.png`（θ=0 对准格 0 起始边）、`turntable-30.png`（θ=30° 对准格 1 起始边）、`turntable-210.png`（θ=210° 对准红色判定线） |
| R1.5 | resize 后下一帧重布局，按 DPR 渲染不模糊 | 代码核验 | 通过 | `src/main.ts` `resize()` 更新 `canvas.width/height = round(w/h * dpr)`、`ctx.setTransform(dpr,0,0,dpr,0,0)`、`setBounds(state, layout)` |
| R1.6 | 无滚动条，触摸/拖动不滚动缩放选字 | CSS 核验 | 通过 | `index.html`：`html, body { margin:0; overflow:hidden; overscroll-behavior:none }`；`#game { touch-action:none; user-select:none }` |

### R2 灰盒僵尸与受击桩

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R2.1 | 仅 1 只僵尸、1 根受击桩，纯色块，不加载图片 | 代码核验 + 截图 | 通过 | `src/render/zombie-frames.ts`、`src/render/renderer.ts` 仅用 `fillRect`/`arc`/`lineTo`；`acceptance/frames/frame-00.png..11.png` |
| R2.2 | 12 帧姿态严格按 design.md §3.3 | 12 帧截图逐帧目视 | 通过 | `acceptance/frames/frame-00.png`..`frame-11.png`：0–5 行走、6 举锯、7 劈中、8 嵌入、9–11 拔出复位 |
| R2.3 | 相邻两帧肉眼可区分（部件角度差 ≥ 5°） | 姿态表数值 + 截图 | 通过 | `ZOMBIE_POSES` 相邻帧至少一个关节角度差 ≥ 5°（如 0→1 腿差 10°、6→7 臂差 130°、7→8 臂差 5°） |
| R2.4 | 第 7 帧锯片明显压在受击桩上（僵尸位于 xMax） | 截图目视 | 通过 | `acceptance/frames/frame-07.png`（x=xMax 时红色锯片压在受击桩顶部） |
| R2.5 | 受击桩固定不动，无血量、无受击动画、不可摧毁 | 代码核验 | 通过 | `renderer.ts` 按 `layout.stump` 静态绘制 `#6b6b6b` 矩形，无血量/受击状态字段 |

### R3 正搓前进

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R3.1 | 仅中圈（含触控容差 `[0.45R, 0.83R]`）按下才搓盘 | 代码核验 | 通过 | `src/input/turntable-input.ts` 判断 `r < GRAB_R_MIN * R \|\| r > GRAB_R_MAX * R` 时转调 `onPointerDownElsewhere` |
| R3.2 | 按住后指针移出唱片仍持续控制直到松手/cancel | 代码核验 | 通过 | `turntable-input.ts` 使用 `setPointerCapture` 并跟踪 `activePointerId` 直到 `pointerup`/`pointercancel`/`lostpointercapture` |
| R3.3 | 顺时针 Δθ 使 T 增加 `Δθ/(2π)×12`，FrameIndex=`floor(T) mod 12` | 单元测试 + `auto=forward` | 通过 | `timeline.test.ts`（5/5 通过）；`auto=forward` 3 圈后 `T=36.0` |
| R3.4 | 僵尸仅在行走段 `[12k, 12k+6)` 向右移动 | 单元测试 | 通过 | `timeline.test.ts` `walkOverlap`；`game-state.test.ts` 用例 1、4 |
| R3.5 | 顺时针越判定线触发 1 次普通命中（×1，白色数字） | 单元测试 + `auto=forward` | 通过 | `game-state.test.ts` 用例 1（`crit=false, damage=10`）；`auto=forward` 3 圈得 `hitsNormal=3, hitsCrit=0` |
| R3.6 | 手停下一帧停止变化；松手无惯性无自转 | 代码核验 + `auto=forward` | 通过 | `game-state.ts` 仅在 `applyRotation` 更新 `theta/T/x`；rAF 无惯性/马达步进逻辑；`auto=forward` 结束后 `grabbing=false` |
| R3.7 | 唱片随 θ 旋转，判定指针不转 | 截图目视 | 通过 | `turntable-view.ts` 在 `ctx.rotate(theta)` 内绘制盘面，在 `ctx.restore()` 后绘制固定白线指针；`acceptance/turntable-0/30/210.png` |

### R4 反搓倒带双倍暴击 + 棘轮离合

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R4.1 | 逆时针 T 减少，半圈（180°）T 减 6 | 单元测试 + `auto=reverse` | 通过 | `game-state.test.ts` 用例 2；`auto=reverse`（先 +1 圈再 −0.5 圈）结束 `T=6.000000000000012` |
| R4.2 | 逆时针越线触发暴击（×2 红色「暴击!」数字） | 单元测试 + `auto=reverse` + 代码核验 | 通过 | `game-state.test.ts` 用例 2（`crit=true, damage=20`）；`auto=reverse` 得 `hitsNormal=1, hitsCrit=1`；`damage-numbers.ts` 暴击绘制 `"20 暴击!"` `#ff3b3b` |
| R4.3 | 暴击数字与倒放劈砍声在同一次输入处理同步触发 | 代码核验 | 通过 | `src/main.ts` `onSample` 内 `for (hit of hits)` 同步紧邻调用 `damageNumbers.spawn(...)` 和 `audio.playHit(hit.crit)` |
| R4.4 | 行走段内倒搓僵尸向左后退 | 单元测试 | 通过 | `game-state.test.ts` 用例 4：`T 18→12` 后 `x` 从 `1000` 退回 `940` |
| R4.5 | 棘轮离合：`x ∈ [xMin, xMax]`，到边界继续搓帧/命中照常 | 单元测试 + `auto=forward` | 通过 | `game-state.test.ts` 用例 4、5；`auto=forward` 3 圈（行走 18 帧）后 `x=927.7525 === xMax`，`hitsNormal=3` |
| R4.6 | 离开边界方向一搓，x 立即恢复跟随 | 单元测试 | 通过 | `game-state.test.ts` 用例 4（`T 12→24` 在 `xMax` 吞掉位移，再 `18→12` 立即退回 `940`） |

### R5 Baby Scratch 锁帧连斩

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R5.1 | 越线且距上次命中 ≥ 50ms 计 1 次命中，顺普通逆暴击 | 单元测试 | 通过 | `game-state.test.ts` 用例 3（0ms 命中，30ms 跳过，60ms 命中） |
| R5.2 | 锁帧期（<50ms）越线不计，上限 20 次/秒 | 单元测试 | 通过 | `game-state.test.ts` 用例 6（每 10ms 越线共 200 次，总命中 40，任意 `[s, s+1000)` 窗口 ≤ 20） |
| R5.3 | `auto=baby` 往复阶段第 0.5–2.5s 命中率稳定 18–20 次/秒（连续 5 次） | Headless Chrome `auto=baby` 连续 5 次 | 不通过 | 连续 5 次在 1.0–2.5s（`elapsedMs ≈ 2200–3700ms`）全部 35 个读数均在 `18–19` 次/秒，最终 `hitsNormal=28, hitsCrit=28`（差 0）；但 0.5s（`~1702ms`）读数为 `9`、0.75s（`~1952ms`）读数为 `14`（因 1 秒滑动窗口在往复开始后前 1 秒未满），不满足「0.5–2.5s 全部读数在 18–20」（详见 §4） |
| R5.4 | 任意输入下任意 1s 窗口命中 ≤ 20 | 单元测试 | 通过 | `game-state.test.ts` 用例 6 对全部命中起点验证 `inWindow.length <= 20` |
| R5.5 | 松手后不再产生命中；搓盘音效 50ms 内静音 | 代码核验 | 通过 | `turntable-input.ts` 松手后置 `activePointerId=null` 并调 `audio.release()`；`scratch-processor.js` 置 `targetPos=readPos` 令 `gate` 随 `GATE_TAU_S=3ms` 归零 |
| R5.6 | 锁帧只影响命中，不冻结画面帧 | 代码核验 | 通过 | `game-state.ts` `applyRotation` 第 1 步先更新 `T` 与 `frameIndex`，第 3 步才判断 `lockMs` |
| R5.7 | 命中率与输入采样率无关（4ms / 8.33ms / 16.67ms 在 0.5–2.5s 滑窗 18–20 次/秒） | 单元测试 | 通过 | `game-state.test.ts` 用例 9：对 `dt ∈ {4, 8.333, 16.667}` ms 跑 `9.25Hz ±12°` 轨迹，`now ∈ [1500, 2500]` 每 50ms 统计 `(now-1000, now]` 命中数全部在 `18–20` |

### R6 反馈三件套

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R6.1 | 搓盘音效由与 FrameIndex 相同的 T 驱动，正反变速与停手静音 | 代码核验 + 待人工试听 | 待人工实测（代码通过） | `main.ts` `onSampleBatchEnd` 调 `audio.setTarget(state.T)`；`audio-engine.ts` `targetPos = T / 12 * L`；`scratch-processor.js` 线性插值 + `gate` 门控；无 `playbackRate` |
| R6.2 | 手停 50ms 后音画偏差 < 1% 缓冲（< 0.12 帧） | 代码核验 + 理论 τ=10ms（5τ=50ms→<0.7%）+ 待人工实测 | 待人工实测（代码通过） | `scratch-processor.js` `kFollow = 1 - exp(-1/(0.010*sr))`；`driftFrames = |readPos - targetPos| / L * 12` |
| R6.3 | 每次命中同时触发伤害数字 + 命中音效 | 代码核验 + 待人工试听 | 待人工实测（代码通过） | `main.ts` `onSample` 内同步调 `damageNumbers.spawn` + `audio.playHit`；`sample-gen.test.ts` 5/5 通过 |
| R6.4 | 伤害数字桩顶弹出、600ms 上浮淡出、水平抖动防遮挡 | 代码核验 | 通过 | `damage-numbers.ts`：`DAMAGE_POOL=32`、`DAMAGE_NUMBER_MS=600`、生成位置含 `[-12, 12]` jitter、绘制 `measureText` clamp |
| R6.5 | 伴奏循环占位，右上角按钮或 M 键静音/取消静音，无倒放伴奏 | 代码核验 + 待人工试听 | 待人工实测（代码通过） | `sample-gen.ts` `genLoop` 4.8s 100BPM；`renderer.ts` 绘制「伴奏：开/关」按钮；`main.ts` 监听 `M` 键与按钮点击 |
| R6.6 | 首次按下转盘启动音频，此前不报错 | Headless Chrome + 代码核验 | 通过 | `auto=forward/reverse/baby`（无真实手势不创建 AudioContext）零异常；`audio-engine.ts` `start()` 在 `onGrab` 同步 `new AudioContext` |

### R7 延迟红线

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R7.1 | 调试 HUD 显示最近 120 次输入→渲染提交延迟 p50/p95/max | 代码核验 + `auto=forward` | 通过 | `latency.ts` `LATENCY_WINDOW=120`；`hud.ts` 绘制 `lat p50/p95/max` |
| R7.2 | 开发机 Chrome `auto=forward` 运行 3 秒，p95 ≤ 33ms | Headless Chrome 实测 3 次 | 通过 | 3 次运行 `latencyP95` 分别为 `19.4ms`、`20.4ms`、`20.1ms`（均 ≤ 33ms） |
| R7.3 | 输入不 await/不分配大数组/不触发布局读取；渲染 p95 ≤ 4ms | 代码核验 + Headless Chrome | 通过 | `turntable-input.ts` 仅 resize 时 `getBoundingClientRect()`；3 次 `auto=forward` `drawP95` 均为 `0.5ms`（≤ 4ms） |
| R7.4 | 端到端（手指→屏幕）240fps 慢动作视频实测 < 50ms | 见 §3 测量方法 | 待人工实测 | 需真机/手机 240fps 慢动作拍摄实测 |

### R8 调试与可验证性

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R8.1 | `?debug=1` HUD 显示全部指定字段 | 代码核验 | 通过 | `src/debug/hud.ts` 绘制 fps、theta、T、frameIndex、x/xMin/xMax、hitsNormal/hitsCrit、rate、lat p50/p95/max、drawP95、audioDriftFrames、baseLatency/outputLatency |
| R8.2 | `?debug=1` 时 `window.__nj.snapshot()` 返回指定对象 | Headless Chrome 验证 | 通过 | `verify_t14.mjs` 调用 `window.__nj.snapshot()` 返回全部 15 个字段 |
| R8.3 | `?debug=1&auto=forward\|reverse\|baby` 按 §7.3 驱动真实 PointerEvent | Headless Chrome 验证 | 通过 | `autoscratch.ts` `canvas.dispatchEvent(new PointerEvent(...))`；3 种模式全部执行并产出预期状态 |
| R8.4 | 无 `debug` 参数不显示 HUD、不挂 `window.__nj`、不运行自动搓盘 | Headless Chrome 验证 | 通过 | 访问 `/` 时 `typeof window.__nj === 'undefined'` |
| R8.5 | `npm test` 全过；`npm run build` 零 TypeScript 错误 | CLI 执行 | 通过 | `npm test`：4 files, 22/22 passed；`npm run build`：`tsc --noEmit && vite build` 零错误通过 |

### R9 工程约束

| 编号 | 验收标准 | 自测方法 | 结果 | 证据 |
|---|---|---|---|---|
| R9.1 | `npm install && npm run dev` 打开页面即可玩 | CLI 验证 | 通过 | `vite` 启动监听端口，HTTP 200 返回 `<canvas id="game">` |
| R9.2 | 运行时依赖 0 个；devDependencies 仅 `typescript`、`vite`、`vitest` | `npm ls --depth=0` + `package.json` | 通过 | 无 `dependencies` 字段；`devDependencies` 仅此 3 包 |
| R9.3 | 无网络请求、无外部 API、无密钥 | 代码审计 | 通过 | 全仓无 `fetch`/`XMLHttpRequest`/`WebSocket`/外链 |
| R9.4 | 不修改 `.kiro/` 下任何文件 | `git diff --stat -- .kiro` | 通过 | 输出为空 |

---

## 3. 延迟测量记录（§6.3 & §6.4）

### 3.1 软件段测量方法（design.md §6.3）
- 在 `onSampleBatchEnd(time)` 调用 `latency.markInput(time)`，记录尚未渲染的最早输入时间戳 `pendingInputTs = min(pendingInputTs, time)`。
- 在每帧 rAF 绘制完成（含 HUD）后，记录 `drawMs = performance.now() - t0`，并若 `pendingInputTs !== Infinity`，以 `performance.now() - pendingInputTs` 写入长度 120 的环形缓冲，然后重置 `pendingInputTs = Infinity`。

### 3.2 `auto=forward`（3.0s）连续 3 次实测数据（Chrome 157 Headless, 1280×720）

| 运行次数 | p50 (ms) | p95 (ms) | max (ms) | drawP95 (ms) | 判定（p95 ≤ 33ms, drawP95 ≤ 4ms） |
|---|---|---|---|---|---|
| Run 1 | 14.5 | 19.4 | 22.6 | 0.5 | 通过 |
| Run 2 | 14.3 | 20.4 | 22.1 | 0.5 | 通过 |
| Run 3 | 14.2 | 20.1 | 22.2 | 0.5 | 通过 |

### 3.3 端到端测量方法（design.md §6.4）
- **方法**：用手机 240fps 慢动作视频同时拍摄「手指与屏幕」，定位手指开始移动的视频帧与僵尸帧号第一次变化的视频帧，帧差 × 4.17ms，测 5 次取平均（目标 < 50ms，即 < 12 视频帧）。
- **结果**：**待人工实测**。

---

## 4. `auto=baby` `hitsPerSec` 采样原始序列（Rework 1 复测，连续 5 次）

页面加载后 500ms 开始，0–700ms 推至 210°（`500–1200ms`），700–3700ms（`1200–4200ms`）以 9.25Hz ±12° 往复。以下为往复阶段第 0.5–2.5 秒（即页面加载后 `1700–3700ms`）每 250ms 采样一次 `window.__nj.snapshot().hitsPerSec` 的连续 5 次原始数据：

```json
{
  "autoForward": {
    "T": 36.00000000000002,
    "frameIndex": 0,
    "x": 927.7525,
    "xMax": 927.7525,
    "hitsNormal": 3,
    "hitsCrit": 0,
    "latencyP50": 14.8,
    "latencyP95": 18.4,
    "latencyMax": 19.9,
    "drawP95": 0.5,
    "grabbing": false
  },
  "autoReverse": {
    "T": 5.999999999999993,
    "frameIndex": 5,
    "x": 927.7524999999998,
    "hitsNormal": 1,
    "hitsCrit": 1,
    "grabbing": false
  },
  "autoBabyRuns": [
    {
      "run": 1,
      "samples": [
        { "elapsedMs": 1702, "hitsPerSec": 9 },
        { "elapsedMs": 1953, "hitsPerSec": 14 },
        { "elapsedMs": 2204, "hitsPerSec": 19 },
        { "elapsedMs": 2451, "hitsPerSec": 18 },
        { "elapsedMs": 2701, "hitsPerSec": 19 },
        { "elapsedMs": 2952, "hitsPerSec": 18 },
        { "elapsedMs": 3202, "hitsPerSec": 18 },
        { "elapsedMs": 3453, "hitsPerSec": 19 },
        { "elapsedMs": 3701, "hitsPerSec": 18 }
      ],
      "hitsNormal": 28,
      "hitsCrit": 28,
      "grabbing": false
    },
    {
      "run": 2,
      "samples": [
        { "elapsedMs": 1701, "hitsPerSec": 9 },
        { "elapsedMs": 1951, "hitsPerSec": 14 },
        { "elapsedMs": 2202, "hitsPerSec": 19 },
        { "elapsedMs": 2451, "hitsPerSec": 18 },
        { "elapsedMs": 2702, "hitsPerSec": 19 },
        { "elapsedMs": 2953, "hitsPerSec": 18 },
        { "elapsedMs": 3202, "hitsPerSec": 18 },
        { "elapsedMs": 3453, "hitsPerSec": 19 },
        { "elapsedMs": 3703, "hitsPerSec": 18 }
      ],
      "hitsNormal": 28,
      "hitsCrit": 28,
      "grabbing": false
    },
    {
      "run": 3,
      "samples": [
        { "elapsedMs": 1701, "hitsPerSec": 9 },
        { "elapsedMs": 1952, "hitsPerSec": 14 },
        { "elapsedMs": 2201, "hitsPerSec": 18 },
        { "elapsedMs": 2451, "hitsPerSec": 18 },
        { "elapsedMs": 2702, "hitsPerSec": 19 },
        { "elapsedMs": 2952, "hitsPerSec": 18 },
        { "elapsedMs": 3202, "hitsPerSec": 18 },
        { "elapsedMs": 3451, "hitsPerSec": 19 },
        { "elapsedMs": 3700, "hitsPerSec": 18 }
      ],
      "hitsNormal": 28,
      "hitsCrit": 28,
      "grabbing": false
    },
    {
      "run": 4,
      "samples": [
        { "elapsedMs": 1701, "hitsPerSec": 9 },
        { "elapsedMs": 1953, "hitsPerSec": 14 },
        { "elapsedMs": 2202, "hitsPerSec": 18 },
        { "elapsedMs": 2452, "hitsPerSec": 18 },
        { "elapsedMs": 2701, "hitsPerSec": 19 },
        { "elapsedMs": 2952, "hitsPerSec": 18 },
        { "elapsedMs": 3202, "hitsPerSec": 18 },
        { "elapsedMs": 3452, "hitsPerSec": 19 },
        { "elapsedMs": 3702, "hitsPerSec": 18 }
      ],
      "hitsNormal": 28,
      "hitsCrit": 28,
      "grabbing": false
    },
    {
      "run": 5,
      "samples": [
        { "elapsedMs": 1703, "hitsPerSec": 9 },
        { "elapsedMs": 1952, "hitsPerSec": 14 },
        { "elapsedMs": 2202, "hitsPerSec": 19 },
        { "elapsedMs": 2451, "hitsPerSec": 18 },
        { "elapsedMs": 2701, "hitsPerSec": 19 },
        { "elapsedMs": 2952, "hitsPerSec": 18 },
        { "elapsedMs": 3202, "hitsPerSec": 18 },
        { "elapsedMs": 3451, "hitsPerSec": 19 },
        { "elapsedMs": 3702, "hitsPerSec": 18 }
      ],
      "hitsNormal": 28,
      "hitsCrit": 28,
      "grabbing": false
    }
  ]
}
```

- 5 次最终计数均为 `hitsNormal = 28`、`hitsCrit = 28`（差值 `0 ≤ 1`）。
- 在往复第 1.0–2.5 秒（`elapsedMs ≈ 2200–3700ms`），全部 5 次共 35 个读数均为 `18` 或 `19`（0 次出现 `17`）。
- 在往复第 0.5 秒（`~1702ms`）与 0.75 秒（`~1952ms`），因 `hitsPerSec` 统计 `(now - 1000, now]` 的 1 秒滑动窗口而往复仅开始了 0.5s / 0.75s，读数分别为 `9` 与 `14`，未落入 `18–20`；故按 R5.3 字面「第 0.5–2.5 秒内全部读数都在 18–20」判定为 **不通过**。
