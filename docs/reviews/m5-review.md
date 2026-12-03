# M5 最终独立 Review 报告

## 1. 评审范围与独立性说明

- **评审基线与范围**：`origin/main..HEAD`（`525aa55..090b6e7`，覆盖 `M4-retro`、`M5-grill`、T1–T9 全部实现提交共 17 个，以及本次发现并提交的 `M5-fix:` 修复提交 `090b6e7`）。
- **门与范围裁定对照**：对照 `docs/necro-jockey-demo/requirements.md`、`design.md`、`GLOSSARY.md`、`m5-plan.md`、`m5-tickets.md`、`open-questions.md`、`CORRECTIONS.md` 与 `AGENTS.md` 执行。
- **独立性与局限**：
  - 本次评审在全新对话上下文中独立执行，未继承 T1–T9 任一开发子任务的对话历史，仅直接读取仓库文件、提交 diff、GitHub Actions 记录及本地测试/验证输出。
  - 模型同源披露：按 `ops#45` 的路由分配，T1–T9 实现与本次 T10 评审均使用同一模型家族（`antigravity_xue / gemini-4-hydrogen`）；已在结构与上下文上隔离，但无法提供跨厂商/异构模型视角的独立性，特此如实说明。

---

## 2. T1–T9 末次推送 CI 逐票复核（G-70）

通过 `gh api` 与 `gh run view` 核对 M5 各执行票（T1–T9）最后一次推送至 `exec/necro-jockey-day3` 触发的 CI workflow：

| 票据 | 末次推送提交 | Run ID | Jobs 结论 | 备注 |
| :--- | :--- | :--- | :--- | :--- |
| M5-T1 | `20a51f4` | `46737615083` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |
| M5-T2 | `35f2284` | `46813879449` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | T2 曾立停并获用户裁定 `M5-T2-Q1` |
| M5-T3 | `65fdec4` | `46736971639` | `test` / `verify` 全 2 个 job `completed / success` | 提交时早于 T1 拆分 `verify` 矩阵，由单 job `verify` 覆盖全量 |
| M5-T4 | `83dcb90` | `46753955368` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |
| M5-T5 | `2e9fde7` | `46770138536` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |
| M5-T6 | `d77f664` | `46814932814` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |
| M5-T7 | `ceb6ef4` | `46829478056` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |
| M5-T8 | `710391e` | `46950972649` | Workflow `completed / success`；5 个 job 的 `conclusion` 均为 `success` | `verify-enemy (2)`（job `143711783396`）有 `completedAt: 2026-12-02T19:22:56Z` 与全 17 步 `completed/success`，但 GitHub REST API `status` 字段滞留 `in_progress`（已本地重跑 `--only enemy --shard 2/3` 通过，详见 `[NOTE-CI]`） |
| M5-T9 | `6af9852` | `46751714749` | `test` / `verify-lockframe` / `verify-enemy (1..3)` 全 5 个 job `completed / success` | — |

---

## 3. 分维度行为与规范审查结论

1. **核心锁帧与形式化验证（T1–T2）**：
   - `verification/run.sh` 正确支持 `--only`、`--shard`、`--list` 及 `TLA2TOOLS_JAR` 优先检校 `verification/tools.lock`；`.github/workflows/ci.yml` 与脚本行为一致。
   - `LockFrame.tla` 与 `conformance.test.ts` 已对准 `applyDemoRotation` 与 `stepDemoRotation`，7.5h 二连锯、`seam_arc`、`Burnout`、事件时间戳单调与排序性质及 M1–M16 突变体均自洽；`M5-T2-Q1` 按用户裁定转为 `expected_HitTimesOrdered.out` 并清理死目录与作废函数词条，零残留命中。
2. **音频削波与安全扫描（T3、T9）**：
   - `src/audio/audio-engine.ts` 的硬削波节点与工作线程音频链路、`src/audio/audio-fake.ts` 零依赖假实现、`vite.config.ts` 的 `NJ_BASE`、`LICENSE`（MIT）、`.github/workflows/pages.yml` 与 `scripts/scan-history.mjs` 均符合冻结计划与“除同源 `BASE_URL` 外无外网请求”约束。
   - `scripts/check-terms.mjs` 已按 T3/T9 覆盖 `scripts/`（零注释与术语检查通过）。
3. **敌兵机制、视觉建模、布景与手感调优（T4–T6、T8）**：
   - `src/render/palette.ts`、`poses.ts`、`backdrop.ts`、`title-view.ts`、`combat-hud.ts`、`splice-picker.ts`、`turntable-view.ts`、`battle-view.ts`、`zombie-frames.ts`、`renderer.ts` 实现了哥特木刻画风、三波场景、波次横幅、敌人名牌、全实体姿态与标题页冻结（`runPhase === 'title'` 时马达停止、战斗时间与波次均零推进）。
   - `M5-T8` 在 `open-questions.md` 记录 `M5-T8-Q1` 并获用户放行后调优了 `config.ts` / `combat-config.ts` / `turntable-input.ts`，未修改 `attackRangePx` 或 `enemySpawnX` 与锁帧离散网格（仅调整触发窗口容错与数值平衡），并发出通过全量 `run_e2e.py` 的 `acceptance/m5-e2e/summary.json`（10/10 flows + 9/9 scripts）。
   - **唯一发现的行为回归漏洞**：在 `src/main.ts` 与 `src/tutorial.ts` 的首局波次 1 教学联动链路上，唱机马达空转触发的 `slash` 反馈未经 `fromPlayer` 过滤，导致开局不动约 `1.08s` 即自动跳过「1/3 搓盘」（见第 4 节 `[F-01]`，已修复）。
4. **E2E 与仓库守卫（T7、全局）**：
   - `tests/e2e/run_e2e.py`、`harness.py`、`actions.py`、`assertions.py` 与各票独立验证脚本结构完整，支持桌面/移动双视口与分段超时控制。
   - 规范红线核查：`src/`、`tests/`、`verification/`、`scripts/` 全部代码文件零注释（`check-terms` 放行）；全量术语符合 `GLOSSARY.md`；提交前缀符合 `M5-*:` 约定；无 `merge main` 或 `force push` 等越界行为。

---

## 4. 分级发现清单与修复记录

### 阻塞级

无。

### 重要级（本次已修复）

- **`[F-01]` 唱机马达自转在无玩家操作时自动跳过教学第一步（`1/3 搓盘`）**
  - **位置**：
    - `src/tutorial.ts:46-52`（`TutorialSignal` 接口）、`167-196`（`advanceTutorial` 函数）
    - `src/main.ts:475-485`（`handleBattleFeedback`）、`668-683`（`handleActions`）、`814-822`（`window.__nj.inject`）、`966-980`（`frame` 主循环）
  - **现象与根因**：
    - 玩家从标题页进入 `playing`（Wave 1）后若暂未触碰唱机，`frame` 循环中的 `tickMotor(state, dt, now, false, modifiers)` 会以基准角速度 `OMEGA_0` 自动顺时针旋转，在约 `1.08s` 越过 7 点指针发出 `slash` 动作事件。
    - `handleActions(motorEvents, now)` 默认以 `fromPlayer = false` 调用：`reactToActions` 内部有 `if (fromPlayer)` 守卫阻止了动作事件直接推进教学，但紧接着 `applyPlayerActions` 产生 `{ type: 'whiff', actionType: 'slash' }`（或近身命中 `hit` / 弹刀 `deflect`）反馈后，原 `handleActions` 调用 `handleBattleFeedback(feedbacks, nowMs)` 未传递 `fromPlayer`，`handleBattleFeedback` 又将 `feedbacks` 无条件传入 `advanceTutorial`。
    - 由于 `hasScratchAdvance` 对 `'whiff'` / `'hit'` / `'deflect'` 返回 `true`，首局玩家还没搓过一次盘，教学提示就自动从 `1/3 搓盘` 跳到了 `2/3 招架反击`。原有 `tests/e2e/content_m5_t6.py` 在离标题后仅推进 `220ms` 采样，因此漏检。
  - **修复方案与提交（`M5-fix:` `090b6e7`）**：
    - `src/tutorial.ts`：`TutorialSignal` 新增可选字段 `readonly fromPlayer?: boolean`（缺省视同 `true` 以保持既有纯函数调用兼容）；`advanceTutorial` 在 `fromPlayer === false` 时禁止累加 `scratchRad` 且不推进 `'scratch'` 与 `'rip'` 步骤；保留 `'parry'` 步骤对 `perfect_parry` 的响应，因为完美弹反仅在玩家按住 `5..6h` 招架窗时由 `tickBattle`（本身 `fromPlayer = false`）结算产生。
    - `src/main.ts`：`handleBattleFeedback(feedbacks, nowMs, fromPlayer = false)` 接收并透传 `fromPlayer` 给 `advanceTutorial`；`handleActions` 将自身 `fromPlayer` 传给 `handleBattleFeedback`；`window.__nj.inject` 调用 `handleBattleFeedback(..., true)` 保留测试注入能力。
  - **修复涉及文件与测试验证**：
    - 涉及文件：`src/tutorial.ts`、`src/main.ts`、`src/tutorial.test.ts`。
    - 对应测试：`src/tutorial.test.ts` 新增 `tutorial: idle motor guard (M5-fix)` 用例，覆盖 `fromPlayer: false` 下的 `whiff`、`deflect` 不推进 `'scratch'`、`perfect_parry` 仍推进 `'parry'`、`rip`/`shatter` 需 `fromPlayer: true`；同时实测 Playwright 浏览器从标题开局后空等 `1500ms` 教学仍停留在 `'scratch'`，实际搓盘后才切至 `'parry'`，并跑通 `content_m5_t6` 全流程。
  - **建议**：已修复关闭。

### 轻微级（留给用户决定是否处理）

- **`[F-02]` 圣盾骑士咏唱回血打断阈值文案硬编码**
  - **位置**：`src/render/battle-view.ts:1836-1838`
  - **现状**：阶段标签使用 `${PHASE_LABEL_CN[enemy.phase]} ${Math.round(enemy.healInterruptAccDmg)}/40`，直接写死字面量 `40` 而未引用 `src/combat/combat-config.ts` 中的 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG`。目前数值同为 `40`，画面与逻辑一致。
  - **建议**：若后续微调 `SHIELD_KNIGHT_HEAL_INTERRUPT_DMG`，建议一并改为模板插值。

- **`[F-03]` 处刑官名牌与波次横幅在特定阶段下的纵坐标区间接近**
  - **位置**：`src/render/backdrop.ts:62-74`、`src/render/battle-view.ts:1695-1725`
  - **现状**：`1280×720` 下 `处刑官` 进入 `windup_aoe` 时 `phaseBadge`/`hpBar` 占用纵向 `75..107px`，与顶部波次横幅 `waveBanner`（`x: 470..810, y: 72..108`）纵坐标区间相邻。实际战斗中 `waveBanner` 仅前 `2.6s` 显示，而 `处刑官` 须先完成两轮近战攻击才进 `windup_aoe`（耗时显著高于 `2.6s`），正常游玩不会同时出现。
  - **建议**：无需阻塞当前交付；如后续需要调试截图无遮挡可再微调。

- **`[F-04]` 首局教学 E2E 用例未包含 >1.1s 静置窗口断言**
  - **位置**：`tests/e2e/content_m5_t6.py:479`
  - **现状**：原 E2E 在进入战斗后 `220ms` 即采样，短于唱机马达空转触发首次 `slash`（约 `1077ms`）的时间，从而未能捕获 `[F-01]`。本次已补充 `src/tutorial.test.ts` 单元测试并实跑 Playwright `1500ms` 静置检查。
  - **建议**：如后续维护 E2E 套件，可酌情在 `content_m5_t6.py` 中追加静置等待断言。

- **`[NOTE-CI]` GitHub API 单 job 状态滞留备注**
  - **位置**：CI Run `46950972649`（提交 `710391e`）中 job `verify-enemy (2)`（`143711783396`）
  - **现状**：Workflow 状态为 `completed / success`，该 job 具备 `completedAt: 2026-12-02T19:22:56Z`、`conclusion: "success"` 及全 17 步 `completed/success`，仅 GitHub REST API `status` 字段返回 `in_progress`。已在本地重跑 `TLA2TOOLS_JAR=... npm run verify -- --only enemy --shard 2/3` 验证全数预期突变体通过，随本次推送亦将触发最新一轮完整 CI。

---

## 5. 本地门与验证证据汇总（基于最新代码 `090b6e7`）

- `npm test`：26 个测试文件、343 条测试全部通过（含新增 `src/tutorial.test.ts` 回归用例）。
- `npm run build`：`tsc --noEmit && vite build` 通过（37 modules）。
- `npm run build:pages`：`NJ_BASE=/KiroWeen/ npm run build` 通过（37 modules）。
- `npm run check:mutants`：37/37 突变补丁可干净应用。
- `node scripts/check-terms.mjs`：`check-terms: ok`（后续提交报告后将再次执行最终校验）。
- `node scripts/scan-history.mjs`：`scan-history: scanned 240 commit(s), 876 object(s), 0 finding(s)`。
- `npm run verify -- --only enemy --shard 2/3`（使用缓存 `tla2tools.jar`）：`M10`、`M13`、`M16`、`M19`、`M21`、`M5`、`M8` 全部按预期打破对应性质，`verify: all checks as expected`。
- `npm run verify -- --only lockframe --quick`（使用缓存 `tla2tools.jar`）：`moves.cfg`、状态图重生成校对、M1–M16 突变体、3 个预期反例及 `lockframe/conformance.test.ts` 全部通过，`verify: all checks as expected`。
- 浏览器端到端回归：
  - `python3 -m tests.e2e.content_m5_t6 /tmp/m5t10-e2e/t6`：双视口全步骤通过（`PASS all content_m5_t6 checks`）。
  - Playwright 静置回归：从标题页启动后静置 `1500ms` 确认 `tutorialHint.step === 'scratch'` 不自动跳过，实际搓盘后推进至 `'parry'`。
