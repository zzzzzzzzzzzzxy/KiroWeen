## Q1（任务 T16）
- 位置：tasks.md T16 第 5 点（T04 用例 6）、design.md §3.2 第 3 步
- 问题：按 design.md §3.2 第 3 步实现越线时刻线性插值 `tc` 后，未改动的 T04 用例 6（`hit rate cap <= 20 hits per 1000ms half-open window`）运行结果为 39 次命中，而非期望的 40 次。此外，T16 新增用例 2 要求 `time === 50`，在 IEEE 754 浮点累加下 `framesToRad(6.5) + framesToRad(1)` 经 `thetaToT` 后得到 `7.499999999999999`，插值结果为 `50.000000000000085`（`toBe(50)` 失败，`toBeCloseTo(50, 9)` 可通过）。
- 我卡住的原因：
  1. 在 T04 用例 6 中，`i = 0 (time=0)` 因与上一步间隔 1000ms > `INTERP_MAX_GAP_MS(100)` 不插值，`tc = 0`；`i = 6 (time=60)` 插值 `tc ≈ 55` 命中；此后每 50ms 理论上界（`i = 11, 16, 21, ...`）恰好满足 `tc - lastHitTime === 50`。但在 IEEE 754 浮点累加 `s.theta += framesToRad(±0.2)` 下，实际差值出现约 `49.99999999999998 < 50`（例如 `54.99999999999996` 与后续 `tc` 之差），导致某次 50ms 边界越线被 `tc - s.lastHitTime < hitbox.lockMs` 跳过，总命中数变为 39（`[0, 54.99999999999996, ...]`）。
  2. tasks.md T16 第 5 点明确要求「其余 T04 用例 1、2、4、5、6、7 不改，必须仍通过……若不通过，停下写 open-questions.md，不要改用例」，因此不能自行修改用例 6 或擅自放宽锁帧容差。
- 可选方案（不要自己选）：
  - A：在 `tasks.md` 中更新 T04 用例 6 的期望值或步长/时间序列（以及明确 T16 用例 2 使用 `toBeCloseTo(50, 9)` 还是 `toBe(50)`），保持 `design.md` §3.2 严格 `< lockMs` 不变。
  - B：在 `design.md` §3.2 锁帧判定中引入浮点容差（例如 `tc - s.lastHitTime < lockMs - eps`），或对 `tc` 做舍入。

已由 Kiro 裁定：方案 B（见 tasks.md Q1 裁定）

## Q2（任务 S01）
- 位置：design.md §3.4 / tasks.md S01 测试用例 2
- 问题：`findOnset(x, 44100, 1.2, 100)` 对 1.2345s 处的 5ms 方波脉冲，按 1ms 步长、10ms 窗口 RMS 和 `env[i] - env[i - 3]` 计算，返回 1.232s（居中窗口）或 1.237s（后向窗口）或 1.227s（前向窗口），与 1.2345s 的最小误差为 0.0025s，超过用例要求的 ≤ 0.002s。
- 我卡住的原因：在 `aroundS - searchMs = 1.100s` 起的 1ms 整数步长网格上，10ms 居中窗口在 `t = 1.232s`（误差 0.0025s）处 `env[i] - env[i - 3]` 达到最大（覆盖 2.5ms 脉冲 vs 前 3ms 覆盖 0ms），任意标准 10ms 窗口对齐方式都无法满足 `≤ 0.002s`；我不能自行放宽测试用例阈值或修改算法参数。
- 可选方案（不要自己选）：A 将 tasks.md S01 测试用例 2 的容差放宽到 `≤ 0.003`（或改脉冲位置到整数 ms 如 `1.234s` 并明确窗口对齐方式，如居中 `[t - 5ms, t + 5ms)`） / B 修改 `findOnset` 的步长或窗口定义。

已由 Kiro 裁定：见 tasks.md

## Q3（任务 S01）
- 位置：design.md §3.5 / tasks.md S01 完成标准
- 问题：在无头 Chrome 中用 `OfflineAudioContext.decodeAudioData` 解码 `public/audio/in-a-heartbeat.mp3` 后，`findOnset` 测得 `measuredDownbeatS = 73.866`，与 `EXCERPT_OFFSET_S = 73.845` 相差 `0.021s`（21ms），超出 `|measuredDownbeatS − 73.845| ≤ 0.005` 的要求。
- 我卡住的原因：design.md §3.5 明确指出浏览器解码 MP3 可能存在几十毫秒的编码器延迟，且规定「超出时不要自己改常量，写进 `open-questions.md` 并停下」。
- 可选方案（不要自己选）：A 将 `EXCERPT_OFFSET_S` 调整为 `73.866`（或按浏览器实测结果更新） / B 保持 `EXCERPT_OFFSET_S = 73.845` 并在 `JUDGE_OFFSET_MS` 或音频偏移中补偿浏览器 MP3 解码延迟 / C 放宽 S01 的 `≤ 0.005` 验收阈值。

已由 Kiro 裁定：见 tasks.md

## M2-Q1（M2 规划，影响 T2）
- 位置：requirements.md R-S2.3、design.md §2.3 三波数值表
- 问题：逆向拔刀破盾时“一击直接击碎全部残余 100 点护盾并使重盾卫僵直 800ms”，没写这一刀的 30 点基础伤害是否同时扣 HP。紫电写了“生命/护盾混合伤害”，逆向拔刀没写。
- 推荐答案：护盾清零的同时，这一刀按 `30 × vulnMult` 扣 HP（倍率取破盾前的值，即进入僵直前）。理由：拔刀是唯一破盾手段，破盾那一下也掉血更符合“暴击”的反馈。
- 状态：已由用户裁定（2026-11-21）：采纳推荐答案。破盾那一刀的 30 点同时扣 HP，按破盾前的倍率（`30 × vulnMult`）算。见 `docs/necro-jockey-demo/m2-plan.md` G-16。
