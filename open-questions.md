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
