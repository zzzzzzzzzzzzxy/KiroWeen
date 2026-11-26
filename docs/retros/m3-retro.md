# Milestone M3 Retro 复盘报告

- **项目 / 分支**：`KiroWeen` / `exec/necro-jockey-day3`（`main` 与执行分支均为 `dffcc0b`）
- **主持 Agent**：T3 fresh agent（Kiro / claude-opus-5.5，非 suzy），thread `ops#29 — Kiroween-M3 retro：里程碑复盘与改进提案`，指令 ID `20261127-retro-m3-02`
- **复盘范围**：`ops#20 ~ ops#28`，提交链 `72773d4 → 88ffeda → bcdd2f4 → 3a2682f → 8a83e14 → e52989a → dffcc0b`
- **时间**：下文时间均为 CST（UTC+8）。ops 评论链接写成 `#N/评论号`，完整地址为 `https://github.com/zzzzzzzzzzzzxy/ops/issues/N#issuecomment-评论号`。

只提议，不动手。本报告是这次 retro 唯一改动的文件。

---

## 1. 证据来源与护栏现状审计

### 1.1 参考输入

- ops：#20（里程碑）、#21（grill）、#22–#26（T0–T4）、#27（M2 retro 流程项）、#28（M3 收尾）、#19（M2 retro 与用户拍板）、#17（桥收件箱，M3 期间全部指令与状态评论）。
- T3 thread 列表：M3 的 8 个 thread 标题都带 `ops#N — ` 前缀，provider 都是 `kiro`，模型与 ticket「执行」栏一致（规划 / retro 用 `claude-opus-5.5`，执行用 `claude-sonnet-5.5`）。旧 T4 thread `fa0677f4` 已归档，不在列表里。
- KiroWeen：`AGENTS.md`、`GLOSSARY.md`、`CORRECTIONS.md`、`open-questions.md`、`m3-plan.md`、`m3-tickets.md`、`verification/`、`.github/workflows/ci.yml`、`scripts/`、GitHub Actions 运行记录。
- agent-workflow：`skills/retro`、`skills/implement`、`shared/ops-board.md`、`setup/mac-bridge/README.md` 与 `bridge.py`（`origin/main` 为 `3d2f5c0`）。ops 仓库：`CORRECTIONS_INDEX.md`（`07a6ff6`）。

### 1.2 当前仓库自动化护栏现状

| 检查项 | 当前状态 | 缺口说明 |
| :--- | :--- | :--- |
| Pre-commit / pre-push hook | 无 | 没有 `.husky`、`core.hooksPath`。CI 已经兜底，缺 hook 影响不大 |
| CI 跑 test / build | 有（T0 `88ffeda`） | push 到 `exec/**`、`main` 跑 `npm ci`、`npm test`、`npm run build`、`check:mutants`。执行分支上 M3 的 7 次运行全绿（run `45692806491` 至 `45871637979`；T4 之前补丁步骤允许失败） |
| CI 跑 verify | 只在 `main` 或手动触发 | 合并前没有 CI 的 verify 结果。`main` 在 02:03:52 更新到 `dffcc0b`，这次 push 的 verify 任务（run `45872887147`）到本报告写成时仍在跑。合并前的 verify 证据只有 agent 本地输出 |
| 零注释检查 | 有，只查 `.ts` / `.tsx` | `scripts/check-terms.mjs` 的 `COMMENT_EXTENSIONS` 不含 `.py`、`.mjs`。`tests/e2e/actions.py` 第 107、122、388、397、404 行有 `#` 注释（M1/M2 遗留），`scripts/*.mjs`、`verification/enemy/chart.view.mjs` 不在扫描范围 |
| 术语检查 | 有，只查作废写法 | 只拦作废词。通用门第 2 条要求「新名词、状态名、反馈名都在 `GLOSSARY.md`」，没有任何检查；T1 新增的 `draftChoices`、T2 新增的 `windupStartedInRange`、`burnoutActive`、`setHeat` 都不在 `GLOSSARY.md` |
| Mutant 补丁可用性 | 有，必须通过（T4 `e52989a` 去掉 `continue-on-error`） | 按设计工作：T1、T2 推送当时就报出补丁失效（#23/7173594019、#24/7174650023） |
| 状态图生成 | 无 | `chart.mmd` 由不入库的一次性脚本生成（`verification/enemy/REPORT.md` 第 121 行）；`chart-report.md` 仍是 M2 的数字（396 个状态） |
| suzy 独立核对 CI | 不可用 | suzy 的令牌读 Actions / check-runs 返回 403，三次核对都只能采信 agent 证据（#22/7174241882、#24/7174928509、#26/7199084041） |

---

## 2. 必评四件事

### 2.1 桥监督试行

**等待与返工发生在 T4，其他票几乎没有等待。**

- T0–T3 从 dispatch 到推送分别是 9、16、14、16 分钟（11-26 04:04–05:13，推送时间取 CI 运行记录）。M3 的产品代码约 70 分钟写完。
- T4 从首次 dispatch（04:55）到推送 `e52989a`（11-27 01:25）用了约 20.5 小时，agent 实际工作约 1.6 小时。时间线：
  1. 04:55 dispatch T4。这时 T2 刚 dispatch，还没推送。`m3-tickets.md` 的排法是「T1 推后开始，T2 推后收尾」。05:00 T4 回 `blocked`（#26/7174476202）：每票只推一次，T2 会继续改 `enemy.ts`，现在做的补丁会再失效。这个判断是对的。
  2. 05:13 T2、T3 都已推送，阻塞解除。05:19–05:26 suzy 连发三次：`dispatch` 被一票一 session 守卫退回 `needs-user`，两次 `send` 都 `failed`（#17/7174932793、7175026494、7175074091）。
  3. 13:46 用户裁定 M3-T0-Q1 并批准开新 session。13:48 再次 `dispatch` 仍被守卫退回（#17/7183825594），需要用户先在 T3 界面归档旧 thread。
  4. 23:52 用户归档后第 6 次指令成功（#17/7196894194），约 1.5 小时后交活。
  - 阻塞解除到成功续派隔了 18.6 小时，等的全是人工步骤：裁定、批准新 session、手动归档。
- **`send` 动词在 M3 用了 5 次，一次没成功。** 原因在 `bridge.py`：`do_send` 第 569 行要求 `thread` 整体是纯 UUID，而 `t3 thread show` 只认 `mcp:` 前缀的 id（报错原文：`Did you mean mcp:fa0677f4-…`）。传 `mcp:` 格式会被桥拒绝，传纯 UUID 会被 t3 拒绝。grill 期间 02:15–02:19 已经失败 3 次（#21/7170766184 当时判断「疑似桥的 send 校验 bug」）。到 T4 又失败 2 次，中间没有修复。T4 的「先开始、后收尾」排法正好依赖这个已知失效的通道。
- **门铃仍然写死 `skills/implement`。** 本次 retro 的门铃又是「按 agent-workflow 的 skills/implement 执行」。M2 retro P2-1 已拍板「桥 dispatch 增加可选 `skill:` 字段」（#19/7169257297），`bridge.py` 第 506 行没改，agent-workflow 自 `3d2f5c0` 后没有新提交。
- **关键词关卡误报一次。** `20261127-retro-m3-01` 的 note 写「M3 已合并到 main」，命中 `GATE_RULES` 的 `合并` 被退回（#17/7200041859）。suzy 2 分钟后换说法重发。代价小，按设计偏保守，不建议放宽。

**核对抓住了什么、漏了什么。**

- 抓住的：每票都核了父提交、签名、文件清单与 ticket 范围；T4 独立核对了 `COMMENT_WHITELIST` 已清空、注释 0 行、`continue-on-error` 已移除；#28 独立核对了 §4 第 6 条新措辞与重画后的图。范围外改动（T4 的 `run.sh`，#28 的 3 个文件）都看到并判定可接受。
- 漏掉的：
  1. 通用门第 2 条（新名词进 `GLOSSARY.md`）没有一票做到。T2 在交接里明说「`windupStartedInRange`、`setHeat` 未收录」（#24/7174650023），没有任何 ticket 接手，而 `GLOSSARY.md` 也不在任何执行票的涉及文件里。
  2. CI 结论从未独立复核（403，见 1.2）。
  3. suzy 自己的进度评论两次报错状态后更正：#20/7174940685 写 T4「已重新 dispatch」，实际桥状态是 `needs-user`；之后 #20/7175030037、7175077320 两次更正。原因是先写进度、后读桥状态。
  4. `dffcc0b` 是 ops#28 的提交，信息前缀却写 `M3-T4:`。#28 的通用门只写「签名提交」，没给前缀。
- 提交链连续、签名有效、`main` 未被误动，这些 suzy 每次都核对了，M3 没有出现这类问题。

**仍需用户手动的环节**：grill 答题（send 失效，用户直接在 thread 里回答）；裁定 M3-T0-Q1、M3-T4-Q1；批准开新 session 并手动归档旧 thread；免除试玩；合并 `main`。前两项是设计上该由用户做的，「归档旧 thread」是桥守卫造成的额外步骤。

### 2.2 免试玩门禁

用户免除 M3 试玩后，门禁剩测试 / verify、形式化验证和 suzy 核对。M3 的实际覆盖：

| 内容 | 覆盖方式 | 盲区 |
| :--- | :--- | :--- |
| 6 张贴片在 `enemy.ts` 的结算 | `enemy.test.ts` 用例 37–62；T2 临时改坏 8 处全部抓到（#24/7174650023） | 无明显盲区 |
| 选牌暂停、`chooseSplice`、`dodge`、蓄势、交界电弧、免费紫电 | TLA+ 模型 + 21 个改坏版 + conformance（#26/7198988588） | `barbed_soul_hook`、`superconduct_oil` 不进模型，只由单测覆盖（REPORT 已写明） |
| `main.ts` 接线：传 `heat`、`burnoutActive`，处理 `perfect_parry.setHeat` | **无自动测试**。`main.ts` 没有单测；`tests/e2e/screenshots_m3_t3.py` 只在 T3 本地跑过一次，不在 `npm test` 或 CI 里 | T2 交接原话：`main.ts` 不传这两个值，「高温增伤与带电铁处女永远按未烧断、热量 0 处理」。现在 `src/main.ts` 第 349–350、439–440 行有接线，但没有测试守着。倒刺夺魂钩、带电铁处女、蓄势三项连无头实测都没有（#25 Review 栏） |
| 锁帧运行路径 | `verify-lock-frame` 只覆盖 `applyRotation`；游戏实际走 `applyDemoRotation` | 双刃链锯片的 7.5 线、交界电弧的触发都在未验证路径上，G-25 定为留到 M5 |
| 手感、卡片可读性 | 4 张截图，无人看过实机 | 手感按 G-4 初值，全部留到末期调优 |

结论：**这道门对战斗规则是够的，对「接线是否通到战斗」和手感没有覆盖。** 风险集中在 `main.ts` 这几行接线上：它们一旦在 M4 改 HUD / SFX 时被碰坏，现在没有任何测试会变红。手感问题被推到末期调优，而那时离提交截止（12-05 06:00）只剩 M4、M5 之后的余量。

### 2.3 纠正记录

- **`CORRECTIONS.md` 在 M3 结束时仍是 0 行**，只有 T0 加的「分类」「次数」两列和规则 B 说明。这是连续第二个里程碑 0 行。
- 记录入口已经有了：7 条执行桥回报都带「纠正：」行（P1-2 的格式部分落地了），但全部写「无」。
- 按 `AGENTS.md` 第 16 行「被用户或评审纠正的问题」，M3 至少有这些该记：
  1. M3-T4-Q1：`m3-plan.md` §4 第 6 条与 G-24 矛盾，用户 11-27 裁定改计划措辞。被纠正的是规划产物。和 M2-Q2（ops#13 第 4 条与 G-6 矛盾）是同一类，**这一类已出现 2 次**。
  2. 涉及文件清单漏列直接相关文件，M3 出现 3 次：M3-T0-Q1（新扫描范围覆盖了 `verification/lockframe/conformance.test.ts`，但没有 ticket 拥有它）；T4 必须改 `verification/run.sh`；#28 必须改 `chart.view.mjs`、`MAPPING.md`、`verify-enemy-fsm/SKILL.md`。
  3. suzy 进度状态报错后更正 2 次（2.1 漏掉的第 3 条）。
- **机械类是否当场变检查**（对照 T0）：
  - M2 retro 的 P1-5（零注释 / 术语脚本）、P1-1（补丁检查）、P0-2（CI）都在 T0 落地，而且起了作用：T0 首跑就抓出测试名里的作废写法 `Cleave`（#22/7173708696）；补丁检查在 T1、T2 推送时立刻报出失效。
  - 但 M3 期间新出现的机械问题没有当场变检查：`send` 的 id 格式 bug 两次踩中，没有修复，也没有补测试；新名词不进 `GLOSSARY.md` 没有检查；零注释检查漏 `.py`、`.mjs`；提交前缀错了没有检查。
- 结论：「记录」这一步仍然没人做。原因是定义不清：agent 把 `open-questions.md` 里经用户裁定的计划矛盾、范围外改动、自己的状态更正，都当作「不是纠正」。规则 B 在 0 行数据上从未触发。

### 2.4 T4 的发现质量

- **投入**：T4 agent 约 1.5 小时，#28 约 20 分钟；本地 verify 约 3 分钟（T3 实测 2:49），CI verify 约 12 分钟；另有 2.1 记的 18.6 小时人工等待。
- **产出**：
  1. 1 处真的 spec 内部矛盾（§4 第 6 条 vs G-24），用户 8 分钟内裁定（01:25 报出，01:33 已发收尾指令）。
  2. 1 处 M2 模型与代码不符：模型在 `distStep` 为 1 时进 `channel_heal`，代码只回 `idle_ready`（`enemy.ts:897`）。改的是模型。
  3. 7 个失效补丁重生成：敌人 `M1`、`M3`、`M4`、`M6`、`M9` 和锁帧 `M3`、`M6`。补丁检查改为必须通过。
  4. 新增 11 个改坏版（`M11`–`M21`），全部被 TLC 与 conformance 抓到。
  5. 代码 bug：0 个。
- **评价**：这次形式化验证的价值在于确认 M3 代码满足 §4，并把计划矛盾挡在合并前。抓 bug 的作用要等更复杂的改动才能体现。成本主要是等待，计算本身不贵。
- **状态图工具缺口**：M2 的 `chart.mmd` 是在 kun 上用 pstack 的 `/statechart` 生成的（`agent-workflow/projects/kiroween-m2/poteto-verification-brief.md` 第 41–42 行）。M3 在 Mac 的 Kiro 上跑，没有这个工具，T4 因此没画图，多出一张票 #28 和一次用户裁定。#28 的做法是「一次性脚本从 TLC 状态导出生成，脚本本身不入库」（`verification/enemy/REPORT.md` 第 121 行），同时去掉了 `chart.cfg` 的 `VIEW ChartView`。后果：
  - 下次模型一改，图又得手工重画，而且没人知道它过期了。
  - `chart-report.md` 仍写「TLC reached 396 states」，是 M2 的数字，没有文件引用它，#28 也没动它。
  - `EnemyFSM.tla` 里的 `ChartView`、`SeamArcKeepsPhaseLiteral`、`seamPhaseChanged` 现在没有引用（#28/7199846371 第 2 点）。
- 需要流程补丁，方案见 P1-3。

---

## 3. 按严重程度排序的改进候选（只提议，待用户挑选）

| 优先级 | 候选标题 | 问题分类 | 证据追溯 | 拟定落地方案 |
| :--- | :--- | :--- | :--- | :--- |
| **P0-1** | 修桥 `send` 的 thread id 格式，并补测试 | 机械（2 次） | 5 次 `send` 全部失败：#17/7170657763、7170706908、7170755009、7175026494、7175074091；`bridge.py:569` 用 `UUID_RE.fullmatch`，t3 要 `mcp:` 前缀 | `do_send` 接受 `mcp:<uuid>` 和纯 UUID，纯 UUID 自动补前缀后再调 `t3 thread show`；`test_bridge.py` 加两种格式的用例。修好前，规划时不排「先开始、后收尾」的票（见 P0-2） |
| **P0-2** | 依赖未推送的票不 dispatch | 判断（规划 / suzy） | T4 04:55 dispatch 时 T2 未推，5 分钟后 `blocked`，此后续派失败，空等 18.6 小时（2.1） | `grill-and-plan` 拆票规则加一句：一张票的「收尾」依赖另一张票时，等依赖推送后再 dispatch，或者拆成两张各推一次的票。`send` 修好前强制执行。归属：agent-workflow `skills/grill-and-plan` 与 suzy 的 dispatch 流程 |
| **P0-3** | 桥的一票一 session 守卫给出可自助的续派方式 | 流程 | 守卫两次退回 `needs-user`（#17/7174932793、7183825594），用户手动归档旧 thread 后才放行，隔了约 10 小时 | 两个方案，**需用户选**：**a** `dispatch` 加可选字段 `supersede: <旧 thread id>`，桥确认旧 thread 不在 running 后 settle 旧 thread 再新开（settle 可撤销）；**b** 守卫跳过已 `completed` 且最后一条桥回报是 `blocked` 的 thread。我倾向 **a**，行为更明确 |
| **P1-1** | `main.ts` 接线加自动测试 | 护栏缺失 | 2.2：`heat`、`burnoutActive`、`setHeat` 接线（`src/main.ts:349-350、439-440`）无测试；T2 交接写明不传就静默失效；三项贴片没有实机或无头确认 | 把「从 `GameState` 构造 `ZombieCombatView`」和「按 `perfect_parry` 反馈改热量」抽成 `game-state.ts` 或新模块里的纯函数，各配 vitest 用例（装带电铁处女 + 非烧断 → 热量 0.85；烧断 → 不设）。建议放进 M4 第一张票，因为 M4 会改 HUD 与 `main.ts`。会动 `game-state.ts`，要跑 `npm run verify` |
| **P1-2** | 把 #27 与 P2-1 落进 agent-workflow | 流程（已拍板未落地） | agent-workflow `origin/main` 自 `3d2f5c0` 后无提交；#27 五项全未勾选；`bridge.py:506` 仍写死 `skills/implement`，本次 retro 门铃再次错指 | M4 grill 前由 Mac agent 一次做完：#27 的 P0-1 / P1-2 / P1-3 / P1-4 / P2-2 写进 `skills/implement` 与 README 6.2（桥回报格式加「纠正：」行）；桥加 `skill:` 字段。M3 能顺利，是因为这些规则被临时抄进了 `m3-tickets.md` 通用门；M4 计划要是不抄，它们就没了 |
| **P1-3** | 状态图生成脚本入库，并检查是否过期 | 机械 | 2.4：生成脚本不入库；`chart-report.md` 仍是 M2 数字；T4 因无工具推迟画图，多出 #28 | 把 #28 的一次性脚本作为 `verification/enemy/chart.mjs` 入库（只用 Node 内置模块，不加 npm 包），`run.sh` 里生成 `chart.mmd` 后和库里版本比对，不一致就让 verify 失败；删掉或重生成 `chart-report.md`。用项目自己的脚本，不抄 `/statechart` 的命令，符合 poteto brief 第 43 行 |
| **P1-4** | 计划内部矛盾：拆票自检升格 | 判断（2 次，按规则 B 升格） | M2-Q2（ops#13 第 4 条 vs G-6）；M3-T4-Q1（§4 第 6 条 vs G-24）。两次都靠下游 agent 拦下 | `grill-and-plan` 的计划自检加一条：每条改变 `phase` 或状态的 G-x，逐条对照 §4 性质写一行「是否冲突」。M2 retro P2-4 当时 1 次、只留档，这次满 2 次 |
| **P1-5** | 涉及文件清单：列产物时连带列生成器与运行器 | 判断（3 次，升格） | M3-T0-Q1、T4 的 `run.sh`（#26/7198988588 第 2 点）、#28 多改 3 个文件（#28/7199846371 第 3 点） | `grill-and-plan` 拆票规则：改生成物时列出生成它的脚本（`chart.mmd` → `chart.view.mjs`），加 `expected/` 一类用例时列出 `run.sh`；新增全仓扫描前先跑一遍，把会报错的现存文件分给某张票。同时把现在的实际做法写成规则：直接后续文件可以改，必须在 Review 栏列出 |
| **P1-6** | 合并前要有 CI verify，suzy 能读 CI | 护栏缺失 + 权限 | 1.2：verify 只在 `main` 跑，`dffcc0b` 合并时 verify 任务还在跑；suzy 三次 403 | ① CI 的 `verify` 任务条件加上 push 到 `exec/**`（约 12 分钟，额度见 #22/7173492630：每月 3,000 分钟），或者 suzy 合并前对执行分支手动触发一次。② 给 suzy 的令牌加 KiroWeen 的 Actions: read、Checks: read。**②是权限变更，需用户本人操作** |
| **P2-1** | 纠正的定义写清，suzy 核对时补记 | 流程 | 2.3：连续两个里程碑 0 行；M3 至少 3 类该记 | `CORRECTIONS.md` 表头说明加一句：经用户裁定而改动的计划 / ticket 文本、ticket 范围外的必要改动、自己更正过的状态汇报，都算纠正。suzy 关票时如发现「纠正：无」而本票有这三类，补一行再关 |
| **P2-2** | 新名词进 `GLOSSARY.md` 做成检查 | 术语 + 机械 | 1.2：`windupStartedInRange`、`burnoutActive`、`setHeat`、`draftChoices` 未收录；T2 已提示（#24/7174650023） | `check-terms` 加一项：`BattleFeedback.type`、`EnemyPhase`、`RunPhase` 字面量和 `BattleState` / `EnemyState` 字段名必须在 `GLOSSARY.md` 出现，否则报错。同时把 `GLOSSARY.md` 列进会新增这类名字的票的涉及文件 |
| **P2-3** | 零注释检查扩到 `.py`、`.mjs` | 机械 | `tests/e2e/actions.py` 第 107、122、388、397、404 行有注释；`COMMENT_EXTENSIONS` 只有 `.ts` / `.tsx` | `check-terms` 对 `.mjs` 用现有词法器，对 `.py` 扫 `#`（跳过字符串与首行 shebang）；同一张票删掉现存 Python 注释 |
| **P2-4** | suzy 先读桥状态再写进度 | 流程（2 次） | #20/7174940685 报错，#20/7175030037、7175077320 两次更正 | suzy 的进度模板里，「已 dispatch」只在 #17 首行标记为 `state=done` 后才写；没到 `done` 就写「待桥确认」 |
| **P3-1** | 收尾票的提交前缀 | 机械（1 次） | `dffcc0b` 属于 ops#28，前缀写 `M3-T4:`；#28 通用门没给前缀 | 非 T 编号的票在 issue 里写明前缀（例如 `M3-fix:`）；CI 加一步检查 `exec/**` 上新提交以 `M\d+-` 开头。只出现 1 次，可只做前半 |

**建议不做的方向**：

- 放宽桥的关键词关卡（retro-m3-01 误报）：代价 2 分钟，关卡偏保守是对的。
- 恢复 M3 试玩来补 2.2 的盲区：P1-1 用测试补上接线风险更便宜；手感本来就排在末期调优。
- 为可逆票恢复独立评审线程：M3 的问题都被门（补丁检查、形式化验证）或下游 agent 拦下，没有证据表明人工评审能多抓到什么。

---

## 4. `AGENTS.md` 瘦身建议

逐行审了 26 行：

- **过时（M4 grill 时改）**：第 3 行「M3（Stage 3…）。M2 已合并 main」，第 9 行指向 `m3-plan.md` / `m3-tickets.md`。M3 已合并，M4 开始时改成 M4 指针，并写「G-1～G-28 继续有效」。
- **可以缩短**：第 15 行「代码文件不写注释」可改成「代码文件不写注释（`npm test` 里的 `check-terms` 会拦）」，但要等 P2-3 把 `.py`、`.mjs` 纳入后才说得准。
- **与检查不符**：第 8 行写「代码、测试、文档、提交信息只用表中写法」，`check-terms` 只扫 `src/`、`tests/`、`verification/`，文档和提交信息靠自觉。不建议删，因为它确实改变行为；P3-1 落地后提交信息部分有检查。
- **缺一句**：没有提 CI。可在第 18 行后补「推送后 CI 必须为绿」。M3 通用门已经写了这一点，所以可加可不加。
- **保留不动**：第 14 行「spec 模糊就写 open-questions 停下」（M3-T0-Q1、M3-T4-Q1 都按这条停下，两次都有效）；第 18 行 verify 门的文件清单（M3 每票都按它判断要不要跑 verify）；第 25–26 行 Git 与关卡。

没有发现 no-op 的废话行。

---

## 5. `CORRECTIONS.md` 统计与跨项目索引更新草案

### 5.1 本轮统计汇总

`CORRECTIONS.md` 本轮实记 0 条。下表按 ops 与仓库证据补出：

| 类别 | 分类 | 累计次数 | 出处 | 处理 |
| :--- | :--- | :--- | :--- | :--- |
| 计划 / ticket 文本内部矛盾 | 判断 | **2**（跨里程碑） | M2-Q2；M3-T4-Q1 | 升格：P1-4 |
| 涉及文件清单漏列直接相关文件 | 判断 | **3** | M3-T0-Q1；T4 `run.sh`；#28 三个文件 | 升格：P1-5 |
| 桥 `send` 失败 | 机械 | **2** 轮（5 次调用） | grill、T4 | 升格：P0-1 |
| suzy 进度状态先写后核 | 判断 | **2** | #20 两次更正 | 升格：P2-4 |
| 已拍板的改进未落地 | 流程 | 2 项（#27、P2-1） | agent-workflow 无新提交 | P1-2 |
| 新名词未进 `GLOSSARY.md` | 机械 | 1 | T2 交接 | 机械类当场变检查：P2-2 |
| 提交前缀与票不符 | 机械 | 1 | `dffcc0b` | P3-1 |
| 关键词关卡误报 | 机械 | 1 | retro-m3-01 | 留档，不改 |

建议本轮被挑中的提案建票时，由那张票把上面属实的条目补进 `CORRECTIONS.md`（本 retro 按 ops#29 只写报告文件，不改它）。

### 5.2 建议同步到 `ops/CORRECTIONS_INDEX.md`（表 2）的新条目（待用户批准）

M2 retro 起草的 3 行（#19/7168909669 第 5 节）没有写进 `CORRECTIONS_INDEX.md`，用户拍板记录里也没提到。表 1 的「最近 Retro」仍是「待 M2 后首跑」。建议一并处理：

```markdown
| 浮点阈值比较 / 同帧零耗时状态切换 | `(a + d) - a > d` 多出 1 ULP 导致状态来回切换死循环；锁帧差值 49.999… 少一次命中 | 真实布局浮点坐标跑终止性与一致性测试；派生距离、时间阈值统一用 EPS 常量 | KiroWeen |
| 形式化验证的改坏版补丁 | 无行为提交（去注释、改行号）使 mutant patch 上下文失效，`--mutate-code` 静默失效 | CI 对全部 mutant patch 跑 `git apply --check`，必须通过 | KiroWeen |
| 无头浏览器取证 | 页面卡死后脚本无超时挂起数小时，被当成脚本问题重跑 | 取证脚本单步 60s、整体 5min 硬超时，超时即判失败 | KiroWeen |
| 多票依赖与桥续派 | 依赖未推送就 dispatch，续派通道失效，空等 18 小时 | 依赖推送后再 dispatch，或拆成各推一次的票；续派通道要有测试 | KiroWeen |
| 计划内部一致性 | grill 定案与性质清单字面矛盾，两次靠下游 agent / 形式化验证拦下 | 拆票前逐条把改变状态的定案对照性质清单 | KiroWeen |
| 生成物（状态图等） | 生成脚本不入库，模型更新后图与报告悄悄过期 | 生成脚本入库，verify 里重生成并比对 | KiroWeen |
```

表 1 KiroWeen 一行「最近 Retro」改为「M3（ops#29）」。

---

## 6. 待用户挑选（勾选后转入下轮 `ops` issues）

- [ ] P0-1 修桥 `send` 的 id 格式并补测试（agent-workflow，Mac agent）
- [ ] P0-2 依赖未推送的票不 dispatch（`grill-and-plan` + suzy 流程）
- [ ] P0-3 一票一 session 守卫的自助续派：选 **a `supersede:`** / **b 跳过 blocked thread**
- [ ] P1-1 `main.ts` 接线抽纯函数并加测试（建议放 M4 第一张票）
- [ ] P1-2 把 #27 五项与 `skill:` 字段落进 agent-workflow（M4 grill 前）
- [ ] P1-3 状态图生成脚本入库并在 verify 里比对；处理 `chart-report.md`
- [ ] P1-4 计划自检：改变状态的 G-x 对照 §4（`grill-and-plan`）
- [ ] P1-5 涉及文件清单连带列生成器与运行器，范围外的直接后续文件须列在 Review 栏（`grill-and-plan`）
- [ ] P1-6 CI verify 提前到合并前；suzy 令牌加 Actions / Checks 读权限（**权限变更，用户本人操作**）
- [ ] P2-1 写清「纠正」的定义，suzy 关票时补记
- [ ] P2-2 `check-terms` 检查新名词进 `GLOSSARY.md`
- [ ] P2-3 零注释检查扩到 `.py`、`.mjs`，删现存 Python 注释
- [ ] P2-4 suzy 先读桥状态再写进度
- [ ] P3-1 收尾票写明提交前缀（可选 CI 前缀检查）
- [ ] 跨项目索引：5.2 节六行写进 `ops/CORRECTIONS_INDEX.md`，并更新表 1
