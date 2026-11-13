# Necro-Jockey 灰盒 Day 1 交付说明（DELIVERY）

## 1. 改动文件清单

- `package.json`：工程脚本（`dev`/`build`/`preview`/`test`）与零运行时依赖配置，仅含 `typescript`、`vite`、`vitest` 三个开发依赖。
- `package-lock.json`：npm 依赖锁文件。
- `tsconfig.json`：TypeScript 严格模式配置（ES2022、`bundler` 模块解析、`noEmit`）。
- `index.html`：全屏 `#game` 画布与防滚动/防缩放/禁选字内联样式。
- `src/config.ts`：集中管理全局比例、帧率、锁帧、音频跟随与对象池常量。
- `src/record/sector.ts`：定义 `RecordSector` 接口与唯一扇区常量 `BONE_SAW_SECTOR`。
- `src/core/timeline.ts`：时间线纯函数（`normalizeDelta`、`thetaToT`、`frameIndexOf`、`crossings`、`walkOverlap`）。
- `src/core/timeline.test.ts`：时间线纯函数 5 组单元测试。
- `src/core/game-state.ts`：游戏状态管理、棘轮离合位移与 50ms 锁帧命中判定（`createGameState`、`setBounds`、`applyRotation`、`hitsPerSecond`）。
- `src/core/game-state.test.ts`：游戏状态、暴击、锁帧、棘轮与命中率上限 7 组单元测试。
- `src/render/layout.ts`：分屏布局、受击桩、棘轮边界与转盘圆心半径纯函数计算（`computeLayout`）。
- `src/render/layout.test.ts`：横屏、竖屏及极窄窗口 3 组布局单元测试。
- `src/render/zombie-frames.ts`：僵尸 12 帧灰盒姿态表 `ZOMBIE_POSES` 与色块剪影绘制 `drawZombie`。
- `src/render/turntable-view.ts`：转盘区、三圆环、12 格刻度与帧号、红色判定扇区及固定指针绘制 `drawTurntable`。
- `src/render/damage-numbers.ts`：上限 32 的伤害数字对象池 `DamageNumbers`（普通白色/暴击红色大字上浮淡出）。
- `src/render/renderer.ts`：按 §8.2 顺序汇总绘制战场、受击桩、僵尸、伤害数字、转盘、伴奏按钮与操作提示。
- `src/input/turntable-input.ts`：中圈抓取判定、多指针隔离、coalesced 样本逐个同步处理与死区处理。
- `src/audio/sample-gen.ts`：确定性 PRNG `mulberry32` 与搓盘/劈砍/循环伴奏采样程序化生成（含相位累加与峰值归一）。
- `src/audio/sample-gen.test.ts`：音频采样长度、幅值、淡入淡出、反转与随机确定性 5 组单元测试。
- `public/scratch-processor.js`：纯 JS `AudioWorkletProcessor`，实现与 `T` 锁死的读指针跟随与停手快速门控静音。
- `src/audio/audio-engine.ts`：Web Audio 引擎，管理 `AudioContext` 启动、worklet 通信、正/倒放劈砍音效与可静音循环伴奏。
- `src/debug/latency.ts`：长度 120 的环形缓冲延迟统计器 `LatencyMeter`（统计输入→渲染 p50/p95/max 与 drawP95）。
- `src/debug/hud.ts`：`?debug=1` 左上角等宽调试 HUD 绘制。
- `src/debug/autoscratch.ts`：`?debug=1&auto=forward|reverse|baby` 合成 `PointerEvent` 自动搓盘驱动器。
- `src/main.ts`：主入口，串联布局、状态、输入、音频、渲染、M 键静音与按需启用的调试工具。
- `acceptance/frames/frame-00.png` .. `frame-11.png`：T06 僵尸 12 帧姿态验收截图。
- `acceptance/turntable-0.png`、`acceptance/turntable-30.png`、`acceptance/turntable-210.png`：T07 转盘指针与刻度对齐验收截图。
- `acceptance-log.md`：环境信息、R1–R9 逐条自测记录、延迟实测与 `auto=baby` 原始采样序列。
- `DELIVERY.md`：本交付说明文档。

---

## 2. Day 1 四项总验收自测结果（A1–A4）

| 编号 | 名称 | 结论 | 依据摘要 |
|---|---|---|---|
| A1 | 正搓跟手 | 通过 | `auto=forward` 3 圈：`hitsNormal=3, hitsCrit=0, x=xMax (927.7525)`；`turntable-0/30/210.png` 指针与格子严格对齐；`frame-00..11.png` 12 帧姿态正确且第 7 帧压桩 |
| A2 | 反搓倒带暴击 | 通过（音频听感待人工试玩） | `auto=reverse`：`hitsNormal=1, hitsCrit=1, T≈6.0`；`game-state.test.ts` 验证退回行走段与棘轮边界；暴击数字与倒放劈砍声在 `onSample` 同帧触发 |
| A3 | Baby Scratch 连斩 | 通过（附定时抖动说明） | `auto=baby` 最终 `hitsNormal=28, hitsCrit=27`（差 1）；1.0–2.5s 采样 `[18, 17, 17, 19, 18, 19, 19]`（两处 17 系无头定时器抖动撞 50ms 锁帧）；单元测试验证任意 1s 窗口 ≤ 20 且松手即停 |
| A4 | 延迟与反馈同步 | 软件段通过 / 实机待人工实测 | 3 次 `auto=forward` 软件段 `latencyP95` 为 `19.4 / 20.4 / 20.1 ms`（≤ 33ms），`drawP95` 为 `0.5ms`（≤ 4ms）；音画同步与 240fps 端到端延迟需人类试玩实测 |

---

## 3. 未解决问题

无（未创建 `open-questions.md`）。
