# Necro-Jockey M4 Ticket 拆解清单

> 规格见 [`m4-plan.md`](./m4-plan.md)，术语见根目录 `GLOSSARY.md`，Git 规矩见根目录 `AGENTS.md`。每张 ticket 一个 ops issue、一个经 Mac 桥 `dispatch` 开出的 fresh T3 thread（标题 `ops#N — <ticket 标题>`）。首条消息只给 issue 链接、分支和停止点，验收条件以 ops issue 为准。依赖票推送后才 dispatch（G-48）。

## 1. 依赖与并行度总览

| Ticket | 一句话目标 | 触及文件 | 前置依赖 | 并行性 |
| :--- | :--- | :--- | :--- | :--- |
| T1 | `main.ts` 接线测试 | `src/combat-wiring.ts`（新）、`src/combat-wiring.test.ts`（新）、`src/main.ts` | 无 | 起点 |
| T2 | 护栏：CI verify、术语表检查、零注释扩展、提交前缀检查 | `scripts/check-terms.mjs`、`scripts/check-terms.test.ts`、`.github/workflows/ci.yml`、`scripts/`（如新增前缀检查脚本）、`tests/e2e/*.py`（只删注释）、`verification/lockframe/chart.view.mjs`（只删注释）、`GLOSSARY.md`、`TEST_INFRA.md` | 无 | 与 T1、T3 并行（文件不重叠） |
| T3 | 状态图生成脚本入库 | `verification/enemy/chart.mjs`（新）、`chart.mmd`、`chart-report.md`、`chart.cfg`、`EnemyFSM.tla`（只删未引用定义）、`MAPPING.md`、`REPORT.md`、`verification/run.sh`、`.kiro/skills/verify-enemy-fsm/SKILL.md` | 无 | 与 T1、T2 并行 |
| T4 | 战斗音效、全部静音与调参面 | `src/audio/combat-sfx.ts`（新）、`combat-sfx.test.ts`（新）、`src/audio/audio-engine.ts`、`src/tuning.ts`（新）、`src/render/renderer.ts`（只改开关文案）、`src/main.ts` | T1 推送后 | 顺序（`main.ts`） |
| T5 | 粒子特效与烧断黑烟 | `src/render/vfx.ts`（新）、`vfx.test.ts`（新）、`src/render/renderer.ts`、`turntable-view.ts`、`zombie-frames.ts`、`src/tuning.ts`、`src/main.ts` | T4 推送后 | 顺序（`main.ts`、`tuning.ts`、`renderer.ts`） |
| T6 | 贴片徽章、统计、结算面板与一键重开 | `src/run-stats.ts`（新）、`run-stats.test.ts`（新）、`src/render/combat-hud.ts`（新）、`combat-hud.test.ts`（新）、`src/render/battle-view.ts`、`src/render/renderer.ts`、`src/tuning.ts`、`src/main.ts`、`GLOSSARY.md`；删除 `src/render/slice-hud.ts` | T5 与 T2 都推送后 | 顺序（`main.ts`；`GLOSSARY.md` 与 T2 重叠） |

```mermaid
flowchart LR
    T1 --> T4 --> T5 --> T6
    T2 --> T6
    T3
```

每张 ticket 的通用门：

- [ ] `npm test`、`npm run build` 通过；触及 `AGENTS.md` 列出的 verify 门文件时 `npm run verify` 也通过。推送后 CI 在 `exec/necro-jockey-day3` 上为绿。
- [ ] 代码文件无注释；新的类型字面量与名词都在 `GLOSSARY.md` 里，作废写法不出现。
- [ ] 提交签名，信息以 `M4-Tn:` 开头；按 `AGENTS.md` rebase 后推到 `exec/necro-jockey-day3` 一次。
- [ ] ops issue 写进度三栏、Review 栏和桥回报，桥回报带“纠正：”一行（没有写“无”）。范围外但必须改的直接后续文件，在 Review 栏列出。
- [ ] 截图、无头浏览器等取证：单步 60 s、整体 5 min，超时按失败写进回报，不无限重试。
- [ ] 遇到 spec 模糊或矛盾：写进 `open-questions.md` 停下；“现有代码违反性质 / 会卡死”类问题，同时在 M4 里程碑 issue 和动同一文件的 ticket issue 下留言。手感初值（G-40 调参面里的数）不算歧义，按合理值取并写进 ops issue。
- [ ] 不改冻结数值，不改 `src/combat/enemy.ts`、`combat-config.ts`、`src/core/game-state.ts` 的规则。

所有 ticket 都是 two-way door。

## 2. 逐个 Ticket 草稿（供建 ops issue）

### T1：`main.ts` 接线测试

- **目标**：热量与烧断从 `GameState` 接进战斗、弹反后热量回写这两段接线有测试守着，M4 后面改 `main.ts` 时碰坏会变红（G-41）。
- **验收条件**：
  - [ ] `src/combat-wiring.ts` 导出 `zombieCombatView(state)`，返回的 `x`、`isParrying`、`heat`、`burnoutActive` 都来自 `GameState`，返回类型里 `heat`、`burnoutActive` 必填。
  - [ ] 导出 `applyParryHeat(state, feedback)`：`perfect_parry` 带设定热量时调 `setHeat`，否则按 `heatDelta` 调 `reduceHeat`。
  - [ ] `main.ts` 的 `handleActions` 与 `frame()` 两处视图字面量、`handleBattleFeedback` 的 `perfect_parry` 分支改用这两个函数，行为不变。
  - [ ] `src/combat-wiring.test.ts`：装带电铁处女且未烧断，弹反后热量为 0.85；烧断中弹反，热量不变；普通弹反降 0.30（不低于 0）；视图字段与 `GameState` 一致。至少一个用例走 `createBattle` + `tickBattle` 产生真实的 `perfect_parry` 反馈，而不是手写反馈。
  - [ ] 改坏版自证：临时让 `zombieCombatView` 不传 `heat`，测试变红；撤掉恢复全绿，输出附进 ops issue。
- **依赖**：无。
- **涉及文件**：见总览。不改 `game-state.ts`、`enemy.ts`。
- **停止点**：过完通用门并推送后停手。

### T2：护栏

- **目标**：合并前就有 CI verify；术语表漏收、`.py` / `.mjs` 注释和错误的提交前缀都由机器拦下（G-43～G-46）。
- **验收条件**：
  - [ ] `ci.yml`：verify 任务在 push 到 `exec/**` 时也跑（`main`、`workflow_dispatch` 保留）。
  - [ ] `ci.yml`：新增一步，检查本次 push 新增的提交信息都匹配 `^M\d+-(T\d+|grill|fix|retro|review): `；`main` 上的 merge 提交与 push 前已存在的提交不查。首次 push 或 `before` 为全 0 时只查本次 push 的提交。
  - [ ] `check-terms`：`BattleFeedback` 的 `type`、`EnemyPhase`、`RunPhase`、`BattleOutcome`、`ActionEventType`、`SpliceId`、`SectorId` 的每个字面量都必须以反引号形式出现在 `GLOSSARY.md`，否则报错。字面量从源码读，不在脚本里写死清单。
  - [ ] `GLOSSARY.md` 补齐上一条现在缺的词条（至少 `hit`、`playing`、`ongoing`、`ready`；如 T6 尚未删 `ready`，照收，T6 删时一并删词条）。
  - [ ] `check-terms` 零注释扩到 `.py`（`#` 注释，跳过字符串与首行 shebang；模块、类、函数 docstring 也算）与 `.mjs`（复用现有词法器）。
  - [ ] 删掉现存注释：`tests/e2e/actions.py` 11 行、`data_tier1.py` 31 行、`assertions.py` 1 行、`harness.py` 1 行，e2e 文件的 docstring，`verification/lockframe/chart.view.mjs` 7 处。只删注释，不改逻辑。
  - [ ] `TEST_INFRA.md` 第 36 行 `hudPatches[]` 改为 `hudSplices[]`。
  - [ ] `check-terms.test.ts` 覆盖新增的三项检查；改坏版自证：临时加一行 Python 注释、一个 GLOSSARY 未收的 `RunPhase` 字面量，`npm test` 变红；撤掉恢复全绿。
  - [ ] CI 首跑（含 verify）结果附进 ops issue。
- **依赖**：无。
- **涉及文件**：见总览。不改 `src/` 行为。
- **停止点**：过完通用门、CI 首跑结果附进 issue 后停手。Actions 额度用尽或要求付费：写 `needs-user` 停下，不改仓库设置。

### T3：状态图生成脚本入库

- **目标**：敌人状态图由库里的脚本生成，模型一改、图没跟上，verify 就失败（G-42）。
- **验收条件**：
  - [ ] `verification/enemy/chart.mjs`：只用 Node 内置模块，从 TLC 对 `chart.cfg` 的状态导出生成 `chart.mmd`，复用 `chart.view.mjs` 的映射。不新增 npm 包。
  - [ ] `run.sh`：enemy 段重新生成 `chart.mmd` 到临时位置并与库里版本比对，不一致报 `FAIL`；`--quick` 是否跳过这一步写进 skill。
  - [ ] 用脚本重新生成库里的 `chart.mmd` 与 `chart-report.md`（数字与当前模型一致）。
  - [ ] 删掉 `EnemyFSM.tla` 里没人引用的 `ChartView`、`SeamArcKeepsPhaseLiteral`、`seamPhaseChanged`（含初始化与更新），同步 `MAPPING.md`、`REPORT.md`；不动任何被 cfg 引用的性质。
  - [ ] `.kiro/skills/verify-enemy-fsm/SKILL.md` 改为用 `chart.mjs` 重画状态图，去掉 `/statechart` 的说法。
  - [ ] 改坏版自证：临时改动模型里一条会影响状态图的转移，verify 报状态图不一致；撤掉恢复。`npm run verify` 全绿输出附进 ops issue。
- **依赖**：无。
- **涉及文件**：见总览。不改 `src/`。
- **停止点**：过完通用门（含 `npm run verify`）并推送后停手。

### T4：战斗音效、全部静音与调参面

- **目标**：5 类战斗事件各有一听就能分清的声音，叠在一起也不破音；右上角开关一键全部静音（R-S4.1、G-30～G-32、G-40）。
- **验收条件**：
  - [ ] `src/audio/combat-sfx.ts`：完美弹反声、弹刀声、破盾碎裂声、紫电爆鸣声、烧断泄压声 5 种合成，外加紫电爆鸣声的轻量版给交界电弧（G-30）。反馈 / 动作事件到音效的映射是纯函数，带单测。
  - [ ] `audio-engine.ts`：音效走 `sfxBus` 再进 `master`；`master` 后加硬限幅再进 Analyser（G-31）。单个音效峰值增益 ≤ 0.5，单测检查参数表。
  - [ ] 全部静音（G-32）：静音点在 Analyser 之前，音乐、音效、搓盘声、切片声都关；按钮文案“声音：开 / 关”；`M` 键同一行为；调试快照 `musicMuted` 改名 `audioMuted`（`tests/e2e` 目前没有引用它）。
  - [ ] `main.ts` 按 G-30 分发；调试快照 `sfxCounts` 五项读真实值（`overload` 含免费紫电、不含交界电弧）。
  - [ ] `src/tuning.ts`：音效参数，以及 `main.ts` 现有写死的闪白、屏震时长搬进来（G-40）；规则数值不搬。
  - [ ] 无头压测：完美弹反 + 免费紫电 + 逆向拔刀同一帧，快照 `peakDbfs < 0`；5 类事件各触发一次，`sfxCounts` 各 ≥ 1。输出附进 ops issue。
  - [ ] 1280×720 与 390×844 各截一张（开关文案可见）。
- **依赖**：T1 推送后。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。

### T5：粒子特效与烧断黑烟

- **目标**：搓盘有火星、紫电有劈向敌人的闪电、破盾有碎片、烧断冒黑烟，两个视口都不掉帧（R-S4.2、R-S1.4、G-29、G-33、G-34）。
- **验收条件**：
  - [ ] `src/render/vfx.ts`：预分配粒子池，上限 160，满了覆盖最旧的；随机数源由构造参数注入，代码里不出现 `Math.random`。单测：上限、覆盖顺序、推进后寿命到期清除、同一种子结果可复现。
  - [ ] 触发按 G-33：唱针火花（`slash` / `saw` / `rip` 动作事件，含空挥）、紫电折线闪电（`hit` / `overload` 从唱针方向到敌人头顶，`seam_arc` 细短版）、破盾碎片（`shatter`）、烧断黑烟（烧断期间从僵尸手臂冒出）。
  - [ ] 调试快照 `vfxCounts` 四项读真实值。
  - [ ] 粒子参数进 `src/tuning.ts`。
  - [ ] 无头压测（连续红区搓盘 + 紫电）：`drawP95 ≤ 8 ms`，粒子数不超过 160（G-34）。1280×720 与 390×844 各截一张火花、一张闪电、一张黑烟。
  - [ ] 选牌浮层与胜负画面出现时，新粒子不再生成，已有的自然消散。
- **依赖**：T4 推送后。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。

### T6：贴片徽章、统计、结算面板与一键重开

- **目标**：顶部看得到装了哪些贴片；打完一局弹出带统计和署名的结算面板，1 秒后点一下就能不刷新地再打一局（R-S4.2、G-35～G-39）。
- **验收条件**：
  - [ ] 贴片徽章按 G-35：Wave / HP 下一行，扇区颜色底 + 短名，反冲弹簧靴蓄势就绪时高亮；调试快照 `uiRects.hudSplices` 读真实矩形。两个视口都在 `bfH` 以内、互不重叠、不压声音开关。
  - [ ] `src/run-stats.ts` 按 G-37 口径计算 5 项统计，单测逐条覆盖口径（连斩的 1000 ms 断开与 `zombie_hit` 断开、空挥不断、选牌时间不计、免费紫电计入、交界电弧不计、拔刀空挥不计）。调试快照 `stats` 读真实值，`creditShown`、`restartUnlocked` 读真实状态。
  - [ ] `src/render/combat-hud.ts`：结算面板按 G-36（标题、五项统计、到达波次、剩余 HP、`ATTRIBUTION` 署名行、重开按钮）；矩形计算是纯函数并有单测；调试快照 `uiRects.endModal`、`restartBtn` 读真实矩形，重开按钮在面板内、不小于 100×36。
  - [ ] 一键重开按 G-38：胜负 1000 ms 后解锁；点重开按钮或在下半屏转盘区按下都重开；`wheel` 不重开。
  - [ ] 重置按 G-39：新建 `BattleState` 与 `GameState` 对象（不在旧对象上原地改写），统计、粒子池、伤害飘字、受击闪烁追踪器清空，音乐不中断，回到 `playing`。`RunPhase` 删掉 `ready`，`GLOSSARY.md` 同步。
  - [ ] 新名词（结算面板、一键重开、最高连斩等）与 `GLOSSARY.md` 本次 grill 写下的写法一致，缺的补上。
  - [ ] 删除 `src/render/slice-hud.ts`（无引用）。
  - [ ] 无头取证：一局胜利（或战败）→ 1050 ms 后点重开 → 快照显示 Wave 1、HP 100、贴片为空、`runPhase` 为 `playing` → 再进入 Wave 1 战斗；录屏或快照序列附进 ops issue。1280×720 与 390×844 各截一张带贴片徽章的战斗图和一张结算面板图，无裁切无遮挡。
- **依赖**：T5 与 T2 都推送后。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手，等 M4 真机试玩（G-49）。

## 3. 交接看板

1. `open-questions.md` 无 M4 阻塞项。
2. suzy 按本清单在 ops 建 M4 里程碑 issue 与 T1～T6 六个 ticket issue，经 Mac 桥 `dispatch` 开 thread（provider `kiro`）。
3. 开跑顺序：T1、T2、T3 同时开；T1 推送后开 T4；T4 推送后开 T5；T5 与 T2 都推送后开 T6。
4. 合并 `main`：M4 全部推送、门全绿、suzy 核对后，用户真机试玩一次（桌面 + 手机竖屏）点头再合（G-49）。
5. 用户另需处理：P1-6② 给 suzy 令牌加 KiroWeen 的 Actions / Checks 读权限（权限变更）。
