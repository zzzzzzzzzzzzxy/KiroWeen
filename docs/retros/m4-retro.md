# Milestone M4 Retro 复盘报告

- **项目 / 分支**：`KiroWeen` / `exec/necro-jockey-day3`（头 `525aa55`）与 `main`（合并提交 `525aa55385cb2f3903de6fb4bf5d816105daddd8`）
- **主持 Agent**：T3 fresh agent（Antigravity / Gemini 4 Hydrogen，非 `suzy`），thread `[M4 视听包装复盘]`
- **复盘范围**：`ops#32`（grill）、`ops#33`（里程碑）、`ops#34–#39`（T1–T6）、`ops#40`（收尾补记），提交链 `3bcaa52 → bd3642f → 8594bba → 9e76a06 → 7e817e8 → 71a4b6a → 7e821e2 → bf1685d → 525aa55`
- **时间**：下文时间均为 CST（UTC+8）。ops 评论链接写成 `#N/评论号`，完整地址为 `https://github.com/zzzzzzzzzzzzxy/ops/issues/N#issuecomment-评论号`。

只提议，不动手。本报告是本次 retro 唯一改动的文件。

---

## 1. 证据来源与护栏现状审计

### 1.1 参考输入

- `suzy` 输入包：`m4-retro-input-pack-20261129.md`（由用户转贴原文，含 M4 事实清单、纠正与摩擦线索、两条待决状态、2026-12-01 真机试玩结论与合 `main` 后核查）。
- ops：`#33`（M4 里程碑）、`#32`（grill）、`#34–#39`（T1–T6）、`#40`（M4 收尾）、`#17`（Mac 桥收件箱，M4 期间全量 `/bridge` 指令与状态回写）、`#29`/`#30`（M3 retro 与 `agent-workflow` 落地对照）。
- T3 threads：`ops#32`（`mcp:3b384e31...`）、`ops#34`（`mcp:b82f66f4...`）、`ops#35`（`mcp:9f0f04ab...`）、`ops#36`（`mcp:158a9d69...`）、`ops#37`（`mcp:f7b83bfd...`）、`ops#38`（`mcp:a06d95c0...`）、`ops#39`（`mcp:dd0d33c3...`）、`ops#40`（`mcp:549dd3b9...`）。
- KiroWeen：`AGENTS.md`、`GLOSSARY.md`、`CORRECTIONS.md`、`open-questions.md`、`m4-plan.md`、`m4-tickets.md`、`docs/retros/m3-retro.md`、`.github/workflows/ci.yml`、`package.json`、`scripts/`、`verification/`、`.kiro/`、GitHub Actions 运行记录（`46170384255`–`46594019451`）。
- agent-workflow & ops：`skills/retro/`、`skills/grill-and-plan/`、`skills/implement/`、`skills/review/`、`skills/suzy/`、`shared/standing-rules.md`、`setup/mac-bridge/`（`main` 为 `1680119`）、`ops/CORRECTIONS_INDEX.md`（`5938cb4`）。

### 1.2 当前仓库自动化护栏现状

| 检查项 | 当前状态 | 缺口与 M4 实证 |
| :--- | :--- | :--- |
| Pre-commit / pre-push hook | 无（无 `.husky`，无 `core.hooksPath`） | CI `test` 约 16–25 秒兜底。M4-T4 首推 `7e817e8` 误带 `tests/e2e/__pycache__/`（当时 `.gitignore` 未忽略），同轮追加 `71a4b6a` 清理 |
| CI `test` 任务 | 有（push 到 `exec/**`、`main` 全跑） | M4 全程 10 次运行全部 `success`，覆盖 `npm test`（179→318 条）、`npm run build`、`check:mutants`（29 个补丁）与 `check-commit-prefix.mjs`（M4-T2 `8594bba` 起） |
| CI `verify` 任务 | 有，T2（`8594bba`）起提前到每次 `exec/**` push 都跑 | **7 次运行仅 4 次 `success`（20m20s–28m32s）、3 次超时 `cancelled`（30m16s–30m19s）**：分别为 T4 首推 `7e817e8`（`46173563271`）、T5 `7e821e2`（`46176458691`）及 12-01 合 `main` `525aa55`（`46594019451`）。纯改 `CORRECTIONS.md` 的 `525aa55` 也会跑满 20–30+ 分钟 |
| 零注释检查（`check-terms.mjs`） | 有，T2 扩到 `.ts` / `.tsx` / `.mjs` / `.py` | `SCAN_ROOTS` 为 `['src', 'tests', 'verification']`，不含 `scripts/`（实测 `scripts/*.mjs` 目前 0 注释，但无机器守门；`.sh` 按 G-45 排除） |
| 术语检查（`check-terms.mjs`） | 有，T2 扩到 7 个类型字面量须以反引号进 `GLOSSARY.md` | 运行正常（T6 删 `RunPhase` 的 `ready` 同步删词条并过门）。只扫 `src`/`tests`/`verification`，文档与快照新增字段名不查 |
| 提交前缀检查（`check-commit-prefix.mjs`） | 有（T2 落地，`exec/**` 新提交须匹配 `^M\d+-(T\d+\|grill\|fix\|retro\|review): `） | M4 提交 `8594bba`～`525aa55` 全合规。仅在 CI `push` 事件触发，依赖远端 CI 结果反馈 |
| 敌人状态图检查（`chart.mjs` + `run.sh`） | 有（T3 `9e76a06` 入库，比对 `chart.mmd` 与 `chart-report.md`） | `verification/lockframe/` 仍无生成脚本，`.kiro/skills/verify-lock-frame/SKILL.md:51,59` 与 `verification/lockframe/REPORT.md:108` 仍写 `/statechart`（#36 要点 4 已披露） |
| 无头 E2E（`tests/e2e/*.py`） | 仅按票本地运行 | `sfx_m4_t4.py`、`vfx_m4_t5.py`、`restart_m4_t6.py` 已入库且在双视口有证据，但未接进 `npm test` 或 CI（规划如此，留 M5 统一建全量 runner） |
| `suzy` 独立核对 CI | 不可用（P1-6② 未授权） | `suzy` 令牌仍对 Actions / Checks 返回 403，且 T4–T6 交活均未等 CI 跑完，导致 **T5 `7e821e2` 与合 `main` `525aa55` 两次 `verify` 超时被取消均无人发现** |

### 1.3 合 `main` 后仓库现状核查（来自输入包 §六与 `#33/7303419413`）

- 2026-12-01 真机试玩（桌面 + 手机竖屏）通过，用户评价设计不错，同时指出**游戏建模太糙、游戏内容太少**，不阻塞 M4，记入 M5 重点。
- `main` 已快进到 `525aa55385cb2f3903de6fb4bf5d816105daddd8`（合并前为 `dffcc0bc77305bcb102bdc76fbb8f5c2a1618047`）。
- 合入时核查：`/.kiro` 在 `main` 上存在，含 `specs/`、`steering/`、`skills/`、`handoff/` 共 22 个路径，`.gitignore` 未提及 `.kiro`；根目录 `LICENSE` 仍缺失，待用户选定许可证后补入。

---

## 2. 重点复盘三件事

### 2.1 T4（及 T5 / T6→`ops#40`）关票等纠正补记的流程成本

**实测时间线（11-29 CST）**：

1. **T4（`ops#37`）**：02:02:31 交活；02:15:58 `suzy` 核对核心功能与证据全过，但认定总览未列 `audio-engine.test.ts`、`audio-fake.ts`、`tests/e2e/sfx_m4_t4.py`、`acceptance/m4-t4/`、`.gitignore` 属「涉及文件漏列」，挂起关票并交 T5 顺带补写 `CORRECTIONS.md`（次数 4）。直到 **02:44:38** T5 推完才关票——**额外等了 28 分 40 秒**（距 T4 交活 42 分钟）。
2. **T5（`ops#38`）**：02:33:55 交活；02:44:42 `suzy` 核对全过，再次因总览未列 `tests/e2e/vfx_m4_t5.py` 与 `acceptance/m4-t5/` 挂起关票，交 T6 补写 `CORRECTIONS.md`（次数 5）。直到 **03:45:06** T6 推完才关票——**额外等了 1 小时 0 分**（距 T5 交活 1 小时 11 分钟）。
3. **T6（`ops#39`）→ 收尾票 `ops#40`**：03:21:27 交活；03:45:05 `suzy` 核对全过，但 T6 本身也新增了 `tests/e2e/restart_m4_t6.py` 与 `acceptance/m4-t6/`（次数 6）。因已是最后一张票无下游可搭车，`suzy` 专门新建 `ops#40`、发桥指令 `20261129-m4wrap-01`、开出新 worktree 与 T3 thread（`mcp:549dd3b9...`）只改 `CORRECTIONS.md` **+1 行**。agent 实际干活仅约 1 分钟（03:47:25 → 03:48:25），但关单与复核拖到 **04:14:06**（**额外等了 29 分钟**，距 T6 交活 53 分钟），并额外触发一次 **20 分 20 秒的 CI `verify`**。

**三层根因**：

1. **规则内部打架（最核心）**：
   - `m4-tickets.md` 第 28 行（及 `skills/grill-and-plan` 第 58 行，源自 M3 retro P1-5）规定：**「范围外但必须改的直接后续文件，在 Review 栏列出。」**T4、T5、T6 三个 agent 全都在交活评论里如实披露了这些新增文件。
   - 但 `CORRECTIONS.md` 第 5 行（M4 grill 按 M3 retro P2-1 写入）同时把**「ticket 范围外但必须改的直接后续文件」**定义为「算作纠正的」，并要求**「`suzy` 关票时若看到『纠正：无』而本票有这几类，补一行再关」**。
   - 结果同样按规矩披露：M4-T3 在 `run.sh` 多比对 `chart-report.md`，`suzy` 判定「已披露，属同一文件内的直接后续，接受，纠正：无」直接关票（`#36/7243657660`）；到 T4–T6 仅因是新文件（且本来就是验收条件要求写的 e2e 与截图），就被迫逐级跨票补记甚至单开 `ops#40`。
2. **拆票自检漏了「验收驱动的固定产物」**：`T4`、`T5`、`T6` 验收条件里都明确写了无头压测/重开脚本与双视口截图（`m4-tickets.md:90-91,104,121`），总览「触及文件」却只列产品模块和核心单测，把 `tests/e2e/*.py`、`acceptance/m4-*/`、`audio-engine.test.ts`、`audio-fake.ts` 全漏掉——直接把「涉及文件漏列」的累计次数从 3 次推到 6 次。
3. **「记账」绑定「关单」**：当票面功能、测试、证据全部核对通过时，仅为了往 `CORRECTIONS.md` 追加一行纯事实流水账而阻塞已通过的 issue 关单，并引发跨票搭车或单开收尾票，流程成本明显高于收益。

**结论**：① 区分「已由验收条件隐含且已在 Review 栏披露的直系测试/取证产物」与「真正的范围漏列/漏报」——前者不记纠正、不挡关单；② 从拆票端强制把验收配套文件（单测、fake、`tests/e2e/`、`acceptance/`）写进总览；③ 真正需要补记 `CORRECTIONS.md` 时，不阻塞已通过验证的 ticket 关单，允许在同一里程碑后续票或收尾窗口合批记账。

### 2.2 grill dispatch 的技能点名

**经过与事实**：

- M3 retro P1-2 已在 `ops#30`（`11152cf`）落地：Mac 桥 `dispatch`/`send` 支持可选 `skill:` 字段（白名单 `implement`, `grill-and-plan`, `review`, `verify`, `retro`，缺省 `implement`）。`setup/mac-bridge/README.md:108` 明确写了「任务不是实现 ticket（比如 retro、grill）时必须写，否则 agent 会按 implement 做」。
- 但 `20261129-m4grill-02`（`ops#17#7242748717`）派发 `ops#32` 时，`suzy` **仍未写 `skill: grill-and-plan`**。`bridge.py:551` 静默套用 `DEFAULT_SKILL = "implement"`，在门铃消息里要求 agent「按 agent-workflow 的 `skills/implement` 执行」。
- `ops#32` 由 Opus 5.5 承接，agent 自己从标题与正文识别这是 grill，主动按 `skills/grill-and-plan` 提问、仅借用 `implement` 的桥回报格式，并在第 1 轮汇报（`#32/7242909807`）提醒了门铃错指。

**为何 `ops#30` 修完后立刻复发**：

1. **只改了桥文档，漏改 `skills/suzy/SKILL.md`**：`git show --stat 11152cf` 显示 `ops#30` 改了 7 个文件，**没有修改 `skills/suzy/SKILL.md`**。`skills/suzy/SKILL.md:72` 至今没有提及 `skill:` 或 `supersede:`，suzy 在独立会话里仅靠自己的 skill 指引干活，必然遗漏 `skill:`。
2. **桥对非实现任务仍无确定性检查**：`bridge.py` 既不校验缺省 `skill`，也不对明显不是实现的票做拦截。正如输入包引用的 11 月 28 日晚报结论（点名才稳定触发 skill），这次靠 Opus 5.5 自行纠偏才未走偏；若换较低档模型或标题更模糊的票，按 `implement` 直接改代码的风险仍在。

**结论**：按分类原则，这是**跨里程碑第 2 次机械/流程遗漏**（M3 retro `20261127-retro-m3-02` 为第 1 次，`20261129-m4grill-02` 为第 2 次），不能只靠文字提醒，需同时补齐 `skills/suzy/SKILL.md` 指针和 `bridge.py` 的确定性关键词拦截（见 P0-3）。

### 2.3 一轮 grill 是否定为默认形式

**M4 实证**：

- `ops#32`（`mcp:3b384e31...`）于 01:02 开票、01:06 进线，agent 用约 11 分钟自行查清基线代码与冻结文档冲突（发现票面待定问题 4 与冻结 `R-S4.2` 不一致），于 01:17 一次抛出 `Q1–Q31` 并附推荐默认值和「全部 yes / `Qn: 答案`」模板；用户 01:20 用 3 行作答（改 Q7、确认 Q31、其余全部 yes）；01:26 定案 `G-29–G-49` 提交 `3bcaa52`（全程约 19 分钟、2 个 turn）。
- 后续执行（T1–T6）：01:30 开跑至 03:21 全部写完推送（约 111 分钟），**0 次 `open-questions.md` 阻塞、0 次计划内部矛盾、0 次返工**，最终真机试玩一次性过关。
- 对照 M3：传统多轮交互 `ops#21` 跑了 12 轮（`ordinal: 12`），且 M2/M3 均出现后期矛盾。

**适用边界与结论**：

- M4 能一轮高效收敛，前提是**上游已有冻结需求或清晰边界（对应 `grill-and-plan` 模式 B / C），且不涉及会改写后续问题树的前置架构分叉或需先做 A/B/C feel 原型才能判断的问题**。
- **建议定为模式 B / C 的默认形式**：在 `skills/grill-and-plan/SKILL.md` 中将「先自行查代码核对现状与冲突 → 一轮列全全部可独立决定问题 + 推荐默认值 + 批量作答模板（仅当答案间产生新实质冲突时追问）」设为已有基准项目新 Milestone 的默认方式；仅在**模式 A（新项目冷启动对齐 *why*）**、**存在改变后续问题树的前置分叉**、或**需做 A/B/C feel 原型筛选**时保留多轮推进。

---

## 3. 两条待决事项（只记录状态，不替用户决定）

1. **CI `verify` 30 分钟超时上限放宽**：
   - 输入包原记状态：M4-T2 跑了 27 分 27 秒、上限 30 分钟、余量约 2.5 分钟；建议放宽上限并入 M5 护栏，待用户回复。
   - 本次 retro 补录实测证据：T2 之后 7 次触发 `verify` 的运行里，实际已有 **3 次因 30 分钟超时被系统 `cancelled`**——`7e817e8`（T4 首推，`46173563271`，30m16s）、`7e821e2`（T5，`46176458691`，30m17s）以及 12-01 合 `main` `525aa55`（`46594019451`，30m19s，运行至 `enemy/baseline.cfg` 超 10m37s 时超时）。其余 4 次成功耗时 20m20s–28m32s（`lockframe/hits.cfg` 约 10–18.7 分钟、`enemy/baseline.cfg` 约 7.5–10.6+ 分钟）。**当前状态：待用户决定是否放宽上限（或顺带优化触发条件/拆分 job）并入 M5。**
2. **音频限幅器后端硬削波兜底**：
   - 事实状态：T4 按 G-31 在 `src/audio/audio-engine.ts` 接入 `sfxBus` → `master` → 硬限幅压缩器（-1 dB, 20:1, attack 1 ms）；规定同帧叠音场景实测 `peakDbfs` 为 -1.35 / -1.27 dBFS（< 0）；但第二个压缩器非砖墙限幅，T4 自行做的极端实验（150 ms 内约 45 个并发音效，真实对局达不到）峰值冲到约 +0.07 ～ +0.15 dBFS。**当前状态：待用户决定是否在 M5 增加限幅后削波兜底。**

---

## 4. 分档改进候选（只提议，待用户挑选后再落地）

| 优先级 | 候选标题 | 问题分类 | 证据追溯 | 拟定落地方案 |
| :--- | :--- | :--- | :--- | :--- |
| **P0-1** | 补齐 `suzy` CI 只读权限，并将“合 `main`/关单核对 CI `verify` 绿灯”设为硬门 | 权限 + 盲区 | `#35`/`#37`–`#39` suzy 仍 403 无法读 CI；T4–T6 不等 CI 停手；Actions `46173563271`、`46176458691`、`46594019451`（T5 与 `main`）超时 `cancelled` 均未察觉 | ① 用户本人为 suzy token 授权 KiroWeen `Actions: read`、`Checks: read`（M3 P1-6②）；② `skills/suzy` 推后核对与合 `main` 检查单写明：必须核实对应提交的 CI `verify` job 为 `success`（不能只看 `test` 或忽略未完成 run） |
| **P0-2** | 消除“Review 栏披露直系后续文件”与“强制补记 `CORRECTIONS.md` 才能关票”的冲突 | 流程 + 规则矛盾 | `m4-tickets.md:28` 允许 Review 栏列直接后续文件；`CORRECTIONS.md:5` 又将其计作纠正并阻断关票，导致 T4 多等 29 分钟、T5 多等 1 小时、T6 多开 `ops#40`（`525aa55`）+ 20m20s CI `verify` | ① `CORRECTIONS.md` 与 `skills/suzy` 改口：已由本票验收条件要求且已在 Review 栏主动披露的直系测试/取证文件，不记入 `CORRECTIONS.md`、不挡关票；② 真正漏改或纠偏需补记 `CORRECTIONS.md` 时，不阻塞前序已过门的票关单，改在同一里程碑下一票或收尾窗口统一合批记账 |
| **P0-3** | 修补 `grill` / 非实现票派发漏写 `skill:` 的双端缺口 | 机械（跨里程碑 2 次） | `ops#30`（`11152cf`）漏改 `skills/suzy/SKILL.md`；`20261129-m4grill-02`（`#17/7242748717`）仍缺 `skill:`，`bridge.py:551` 静默套用 `implement` | ① `agent-workflow/setup/mac-bridge/bridge.py` 加确定性拦截：当 `dispatch`/`send` 未传 `skill`，若 issue 标题或 `note` 含 `grill`/`retro`/`review`/`verify`/对应中文词，直接 `rejected` 要求显式写 `skill:`（配 `test_bridge.py` 单测）；② `skills/suzy/SKILL.md` 第 5 步显式指针 `skill:` 与 `supersede:` |
| **P1-1** | 拆票总览强制核对“验收驱动的测试与取证文件” | 判断 / 流程（累计 6 次） | `m4-tickets.md` T4 漏列 5 项、T5 漏列 2 项、T6 漏列 2 项（均在各票验收条件里写了无头脚本/截图/单测），`CORRECTIONS.md` 第 21–23 行 | 更新 `agent-workflow/skills/grill-and-plan/SKILL.md` 第 4 步与 `templates/ticket-breakdown.md`：凡验收含单测、无头压测或截图，总览涉及文件必须显式列出 `*.test.ts`、测试替身（fake）、`tests/e2e/<脚本>` 与 `acceptance/<目录>/` |
| **P1-2** | 将一轮 grill 定为模式 B / C 的默认形式 | 流程 | `ops#32`（`mcp:3b384e31...`）1 轮 31 题 19 分钟定案 `G-29–G-49`，当晚 T1–T6 零阻塞零返工完成；对照 M3 `ops#21` 12 轮 | 更新 `agent-workflow/skills/grill-and-plan/SKILL.md` 第 2 步：已有上游规格或明确边界的 Milestone（模式 B/C）默认「先自查代码与冲突 → 一轮列全问题 + 推荐默认值 + 批量答复模板」；模式 A、前置分叉或 feel 原型探索保留多轮 |
| **P1-3** | 桥 `project` 别名大小写容错 | 机械（1 次） | `20261129-m4grill-01`（`#17/7242708711`）传 `project: KiroWeen` 被拒，换小写重发浪费 1 个指令 ID | `bridge.py` `project_path` 支持大小写无关匹配已配置别名（先精确匹配，否则按小写匹配），并在 `test_bridge.py` 加单测 |
| **P2-1** | M5 转公开前仓库收尾清点（`LICENSE` 与 `/.kiro`） | 流程 / 合规 | 输入包 §六、`#33/7303419413`：根目录 `LICENSE` 缺失；`/.kiro`（22 路径含 `handoff/agy-execution-prompt.md` 与 Day 1/2 文档）在 `main` 上未忽略 | 并入 M5 收尾/提交材料票：由用户选定许可证写入根目录 `LICENSE`，并决定 `/.kiro` 是只保留 `skills/verify-*` 还是原样保留 |
| **P2-2** | 清理 `verification/lockframe/` 残留的 `/statechart` 说法与 worktree 共享 `tla2tools.jar` | 工具 + 文档过期 | `#36` 要点 4 指出 `verify-lock-frame/SKILL.md:51,59`、`lockframe/REPORT.md:108` 仍写 `/statechart`；本机 11 个 worktree 各存一份 `tla2tools.jar` 而 T4/T5 新 worktree 找不到 | ① M5 迁锁帧到 `applyDemoRotation` 时一并脚本化状态图并清掉 `/statechart` 引用；② `verification/run.sh` 支持读环境变量 `TLA2TOOLS_JAR` 或共享只读路径（仍做 `tools.lock` sha256 校验，不联网） |
| **P2-3** | `scripts/` 零注释纳入 `check-terms` 扫描范围 | 机械（护栏缺口） | `scripts/check-terms.mjs` `SCAN_ROOTS` 不含 `scripts/`；`scripts/*.mjs` 目前 0 注释但无自动检查守着（`*.test.ts` 含故意作废词字符串，不扫作废词） | `check-terms.mjs` 对 `scripts/*.mjs` 启用零注释检查（只加注释扫描不加术语扫描，避免误伤 `check-terms.test.ts` 的测试字面量） |

**建议不做的方向**：

- 仍不恢复可逆 ticket 的独立评审线程：M4 六张业务票均由测试/构建/无头取证/CI+suzy 核对+用户试玩把关，真机试玩未发现 M4 阻塞 bug。
- 不替用户决定「CI 超时放宽」与「限幅后削波」两条待决事项，按第 3 节等待拍板。

---

## 5. `AGENTS.md` 瘦身审计

逐行审视 KiroWeen [`AGENTS.md`](../../AGENTS.md)（共 26 行）：

- **过期指针（M5 grill 时改）**：第 3 行「`M4（Stage 4：视听包装与完整闭环）。M3 已合并 main`」与第 9 行指向 `m4-plan.md` / `m4-tickets.md`——M4 已合并 `main`，进入 M5 时改为 M5 指针，并把 `G-29～G-49 在 m4-plan.md` 补进继续有效列表。
- **可精准化**：第 15 行「`代码文件不写注释`」现在 `npm test` 里的 `check-terms` 已覆盖 `.ts`/`.tsx`/`.mjs`/`.py`，可改为「`代码文件不写注释（check-terms 会拦）`」（M3 retro 曾提过需等 `.py`/`.mjs` 纳入后再改，现已就绪）。
- **需随 P0-2 联动核对**：第 16 行「被用户或评审纠正的问题，当场记进 `CORRECTIONS.md`……」本身精炼，若采纳 P0-2，保持 `AGENTS.md` 这句不变、只修 `CORRECTIONS.md` 表头对「直接后续文件」的界定即可。
- **保留不动**：第 6–10 行核心索引、第 14 行 `open-questions.md` 歧义停手规则、第 17–18 行技术约束与 `verify` 门文件清单、第 22–26 行 Git 分支/签名/提交前缀/合并守则均简洁有效，无 no-op 废话行。

---

## 6. `CORRECTIONS.md` 统计与跨项目索引更新草案

### 6.1 本轮统计汇总

[`CORRECTIONS.md`](../../CORRECTIONS.md) 在 M4 grill（`3bcaa52`）按 M3 retro 回填了 10 行（第 11–20 行），M4 执行期间实记新增 **3 行**（第 21–23 行）。连同未入表但经事实核实的流程摩擦汇总如下：

| 类别 | 分类 | M4 新增次数 | 跨里程碑累计 | 出处 | 处理 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 涉及文件漏列（实记 3 行） | 判断 | 3 | **6**（4→6） | M4-T4（`7e821e2` 补）、M4-T5（`bf1685d` 补）、M4-T6（`525aa55` 补） | 根治：P0-2（界定边界）+ P1-1（拆票列全 e2e 与截图目录） |
| 桥派发非实现票漏写 `skill:` | 机械 | 1 | **2**（跨 M3/M4） | M3 retro `20261127-retro-m3-02`；M4 grill `20261129-m4grill-02` | 升格：P0-3（`bridge.py` 关键词拦截 + `skills/suzy` 指针） |
| 桥 `project` 别名大小写写错 | 机械 | 1 | 1 | `20261129-m4grill-01`（`#17/7242708711`） | P1-3（`bridge.py` 大小写无关匹配） |
| `tests/e2e/__pycache__/` 误提交 | 机械 | 1（自纠） | 1 | M4-T4 `7e817e8` → `71a4b6a` | 已当场变成检查：`.gitignore` 加 `__pycache__/` |
| CI `verify` 超时未察觉 | 护栏 / 权限 | 3 次运行 | 3 | `46173563271`、`46176458691`、`46594019451`（`main`） | 待决项（超时放宽）；P0-1 解决盲区与核验门 |

### 6.2 建议同步到 `ops/CORRECTIONS_INDEX.md`（表 2）的新条目（待用户批准）

表 1 KiroWeen 一行「最近 Retro」建议更新为 `M4（2026-12-01）`。表 2 建议新增 3 行：

```markdown
| 非实现任务桥派发技能点名 | 桥默认 `skill` 为 `implement` 且只写在说明文档时，调度侧仍漏传 `skill: grill-and-plan` / `retro` | 调度侧 skill 显式写出 `skill:`；桥对 `grill` / `retro` / `review` / `verify` 等非实现票缺省 `skill` 直接拒绝 | KiroWeen |
| 拆票清单与证据产物 | 验收写了单测/无头脚本/截图，总览只列业务文件，导致「范围外文件」连续记作纠正并卡住关票 | 拆票总览必列验收对应的单测、fake、`tests/e2e/` 与 `acceptance/`；已按规矩披露的直系取证产物不挡关单 | KiroWeen |
| 长耗时 CI 验证与权限盲区 | TLA+ `verify` 跑近 30 分钟超时取消，但盯工账号 403 且合入不复查，导致 `main` 合并 CI 实为 `cancelled` | 盯工账号配 CI 只读权限；合入 `main` 与关单复核须确认最近一次完整 CI（含 `verify`）为 `success` | KiroWeen |
```

---

## 7. 待用户挑选（勾选后转入下轮 `ops` issues / M5 票）

### 改进提案分档

- [ ] **P0-1**：为用户端办理 `suzy` token 的 KiroWeen `Actions: read` / `Checks: read` 权限（**权限变更，用户本人操作**）；`skills/suzy` 与合 `main` 清单补「必核 `verify` `success`」
- [ ] **P0-2**：理顺 `CORRECTIONS.md` 与 Review 栏披露边界，已按验收写出并披露的直系测试/取证文件不再记纠正、不阻塞关票；真实补记不挡前序票关闭
- [ ] **P0-3**：`bridge.py` 对 `grill`/`retro`/`review`/`verify` 缺省 `skill:` 加确定性拦截并补单测，同时把 `skill:` 与 `supersede:` 指针补进 `skills/suzy/SKILL.md`
- [ ] **P1-1**：`skills/grill-and-plan` 与拆票模板强制「验收写到的单测、fake、`tests/e2e/`、`acceptance/` 必须进总览涉及文件」
- [ ] **P1-2**：`skills/grill-and-plan` 将「一轮列全 + 推荐默认值 + 批量作答模板」设为模式 B / C 的默认 grill 形式
- [ ] **P1-3**：`bridge.py` 支持 `project` 别名大小写无关匹配并补单测
- [ ] **P2-1**：M5 转公开前收尾项：选定 `LICENSE` 并确认 `/.kiro`（22 路径）保留/清理口径
- [ ] **P2-2**：M5 顺带清理 `verification/lockframe/` 残留 `/statechart` 说法，并让 `run.sh` 支持 `TLA2TOOLS_JAR` / 本地缓存复用
- [ ] **P2-3**：`scripts/check-terms.mjs` 对 `scripts/*.mjs` 启用零注释检查
- [ ] **跨项目索引**：6.2 节三行写进 `ops/CORRECTIONS_INDEX.md` 表 2，并更新表 1 最近 Retro

### 两条待决（请用户拍板去向，本报告未代选）

- [ ] **待决 1（CI `verify` 超时）**：是否放宽 `ci.yml` 的 `verify` `timeout-minutes`（实测已发生 3 次 30m 超时 `cancelled`，含 `main` `525aa55`）及如何并入 M5
- [ ] **待决 2（限幅器后硬削波）**：是否要在 M5 在 `audio-engine.ts` 硬限幅压缩器后再加一级削波兜底（规定场景 -1.35 dBFS 已过，极端 ~45 并发约 +0.1 dBFS）
