# M4 计划：Stage 4 视听包装与完整闭环

- 状态：v1，grill 已结束（2026-11-29，一轮问完，ops#32），待 suzy 建 ops issue 开跑。
- 上游：`requirements.md` / `design.md` 冻结 v1（Stage 4 = R-S4.1～R-S4.2，数值不重议）；术语以根目录 `GLOSSARY.md` 为准；G-1～G-17 见 [`m2-plan.md`](./m2-plan.md)，G-18～G-28 见 [`m3-plan.md`](./m3-plan.md)，继续有效。
- 基线：`exec/necro-jockey-day3` 的 `db46e2e`（M3 已合并 main，`npm test` 179/179，`npm run build` 通过）。
- Ticket 草稿：[`m4-tickets.md`](./m4-tickets.md)。
- Git 与推送规矩只看根目录 `AGENTS.md`，本计划不重复。
- 排期：11-29 开工；M5（全量 E2E 与加固）压缩为 1 天；12-04 留给最终独立 review、仓库转公开与提交材料；截止 2026-12-05 06:00 CST。

## 1. 范围

### 做

- R-S4.1：5 种程序化战斗音效，接在 `AudioEngine` 的 `master` 上，峰值 `< 0 dBFS`（G-30、G-31）。
- 声音开关改为全部静音（G-32）。
- R-S4.2 转盘与战场特效：唱针火花、紫电折线闪电、破盾碎片；R-S1.4 一直没做的烧断黑烟一并补上（G-29、G-33、G-34）。
- R-S4.2 HUD：已装备贴片徽章（G-35）。
- R-S4.2 结算：结算面板、统计、署名、一键重开（G-36～G-39）。
- 调参面 `src/tuning.ts`（G-40）。
- M3 retro 带进来的护栏：`main.ts` 接线测试（第一张票）、状态图生成脚本、合并前 CI verify、术语表检查、零注释扩到 `.py` / `.mjs`、提交前缀、`CORRECTIONS.md` 回填（G-41～G-47）。

### 明确不做

- 调整任何冻结数值；改 `src/combat/enemy.ts`、`combat-config.ts`、`src/core/game-state.ts` 的规则。
- 新做敌人剪影、黄条、白盾条、绿光圈、地面红圈（M2 已完成）。
- 采样音效素材、新增 npm 包、外部图片或字体、网络请求（同源 `/audio/in-a-heartbeat.mp3` 除外）。
- 游戏内调参滑杆、`?tune=1` 面板（G-40）。
- 锁帧验证迁到 `applyDemoRotation`、全量 E2E runner（M5）。
- 删除 Day 2 遗留的 `src/slice/`（M5 加固时再定）；M4 只删 `src/render/slice-hud.ts`（G-48）。
- P1-6② 给 suzy 令牌加 Actions / Checks 读权限：权限变更，等用户在场处理。

## 2. Grill 定案

验收引用写 `G-x`，编号接 M3。下表“Q”为 ops#32 grill 评论里的题号。

| 编号 | 问题 | 定案 |
| :--- | :--- | :--- |
| G-29 | M4 范围（Q1、Q2） | 按 §1。R-S1.4 的烧断黑烟现有代码没有，并进粒子票。（2026-11-29 用户采纳推荐答案） |
| G-30 | 音效实现与触发（Q3～Q5） | 振荡器 + 噪声 + 包络程序化合成，新文件 `src/audio/combat-sfx.ts`。触发映射：完美弹反声 ← `perfect_parry`；弹刀声 ← `deflect`（替换现在的 `playHit`）；破盾碎裂声 ← `shatter`（替换 `playHit`）；紫电爆鸣声（电弧嘶鸣 + 低频爆破）← `hit` / `overload`，含带电铁处女的免费紫电，与完美弹反声同帧叠放；烧断泄压声 ← 动作事件 `burnout`，含马达路径触发。顺劈、鬼畜电锯、逆向拔刀命中继续用现有切片声。交界电弧 `seam_arc` 用紫电爆鸣声的轻量版：只留电弧嘶鸣、去掉低频爆破、音量约一半，不算第 6 种音效，也不计入 `sfxCounts.overload`。（2026-11-29 用户采纳推荐答案） |
| G-31 | 不破音（Q6） | 音效先进独立增益 `sfxBus` 再进 `master`，单个音效峰值增益不超过 0.5。`master` 之后加一级硬限幅（第二个压缩器：threshold -1 dB、ratio 20、attack 1 ms），再进 Analyser。验收：无头压测“完美弹反 + 免费紫电 + 逆向拔刀同一帧触发”，`peakDbfs < 0`。（2026-11-29 用户采纳推荐答案） |
| G-32 | 右上角声音开关（Q7） | 改为全部静音：音乐、战斗音效、搓盘声、切片声都关。静音点放在 Analyser 之前，静音时 `peakDbfs` 读到静音。按钮文案改为“声音：开 / 关”，`M` 键同一行为。调试快照字段 `musicMuted` 改名 `audioMuted`。（2026-11-29 用户裁定，未采纳“只关音乐”的推荐） |
| G-33 | 粒子实现与触发（Q8、Q9） | 新文件 `src/render/vfx.ts`：预分配粒子池，同时存活上限 160，满了覆盖最旧的；特效用自己的随机数源，不调用 `Math.random`（e2e 用固定种子替换 `Math.random`，抽牌也用它，特效不能改变抽牌结果）。触发：唱针火花 ← 每次 `slash` / `saw` / `rip` 动作事件，在 12 点唱针处喷一簇，空挥也喷；紫电折线闪电 ← `hit` / `overload`，从唱针方向劈到敌人头顶，`seam_arc` 画更细更短的一道；破盾碎片 ← `shatter`；烧断黑烟 ← 烧断期间从僵尸手臂持续冒出。（2026-11-29 用户采纳推荐答案） |
| G-34 | 特效性能验收（Q10） | 1280×720 与 390×844 各截图；无头压测（连续红区搓盘 + 紫电）下调试快照 `drawP95 ≤ 8 ms`、粒子数不超过上限。（2026-11-29 用户采纳推荐答案） |
| G-35 | HUD 贴片徽章（Q11） | 已装备贴片按装备顺序排在 Wave / HP 下面一行，`y + h ≤ bfH`，两个视口都不和声音开关重叠。每枚徽章用所属扇区颜色打底，写短名：双刃、倒钩、电弧、弹簧靴、铁处女、尸油。不显示层数（G-19：每张一局至多一次）。反冲弹簧靴的徽章在蓄势就绪时高亮。数据直接读 `battle.equipped` 与 `SPLICE_DEFS`，不新增状态源。（2026-11-29 用户采纳推荐答案） |
| G-36 | 结算面板内容与署名（Q12、Q14） | 画布内结算面板：标题“胜利 / 战败”；R-S4.2 五项（耗时、最高连斩、弹反次数、拔刀次数、紫电爆发次数）；附加两行：到达波次（`Wave n/3` / `BOSS`）与剩余 HP；底部署名行；重开按钮。署名用现有常量 `ATTRIBUTION`（带曲名，与 `public/audio/LICENSE.md` 一致）。ops#32 票面的面板推荐与冻结 R-S4.2 不一致，以 R-S4.2 为准。（2026-11-29 用户采纳推荐答案） |
| G-37 | 统计口径与模块（Q13、Q15） | 耗时：只算 `playing`，选牌不计，显示 `m:ss.s`。最高连斩：每个造成伤害的反馈计 1（任意动作的 `hit`、`deflect`、`shatter`），相邻两次间隔超过 1000 ms（按 `playing` 计时）或 `zombie_hit` 即断，空挥不断。弹反次数：`perfect_parry` 次数。拔刀次数：实际命中的逆向拔刀（`hit` / `rip` + `shatter`），空挥不算。紫电爆发次数：`hit` / `overload` 次数，含免费紫电（G-23），交界电弧不算。统计放新纯函数模块 `src/run-stats.ts`（输入战斗反馈、动作事件与 `playing` 计时），`main.ts` 只接线。（2026-11-29 用户采纳推荐答案） |
| G-38 | 一键重开的触发（Q16） | 原地重置，不刷新页面。胜负出现 1000 ms 后解锁（沿用 `RESULT_LOCK_MS`）；解锁后点重开按钮，或在下半屏转盘区按下，都会重开；触控板 `wheel` 不触发重开。（2026-11-29 用户采纳推荐答案） |
| G-39 | 重开的重置内容（Q17、Q18） | 战局用 `createBattle` 新建一个对象（Wave 1、已装备贴片清空、苦修者在出场位置、僵尸 100 HP、重新抽牌），不在旧 `BattleState` 上原地改写（见 §4 自检第 1 行）；`GameState` 用 `createGameState` 新建（唱片角度、位置、热量、烧断归零）；清空统计、粒子池、伤害飘字与受击闪烁追踪器；音乐不中断、继续循环；重开后回到 `playing`、马达立即转动。`RunPhase` 删掉未使用的 `ready`。（2026-11-29 用户采纳推荐答案） |
| G-40 | 手感调参面（Q19） | 新文件 `src/tuning.ts`，只放表现参数：M4 新增的（各音效音量 / 音高 / 时长、粒子数量与寿命、闪电粗细、屏震时长、徽章与面板尺寸、连斩断开间隔）与 `main.ts` 现有写死的闪白、屏震时长。改完靠 Vite 热更新立刻能试，不做游戏内滑杆。冻结的规则数值留在 `combat-config.ts` / `config.ts`，不搬。（2026-11-29 用户采纳推荐答案） |
| G-41 | retro P1-1：`main.ts` 接线测试（Q20） | M4 第一张票。新文件 `src/combat-wiring.ts`（不在两个 verify 门的文件清单里），导出 `zombieCombatView(state)`（`heat`、`burnoutActive` 必填）与 `applyParryHeat(state, feedback)`；`main.ts` 两处视图字面量与 `perfect_parry` 分支改用它们。单测：装带电铁处女且未烧断 → 热量 0.85；烧断中 → 热量不变；普通弹反 → 降 0.30；视图字段与 `GameState` 一致。（2026-11-29 用户采纳推荐答案） |
| G-42 | retro P1-3：状态图生成脚本（Q21） | 把 ops#28 的一次性脚本入库为 `verification/enemy/chart.mjs`（只用 Node 内置模块）；`run.sh` 重新生成 `chart.mmd` 并与库里版本比对，不一致 verify 失败；重新生成 `chart-report.md`；删掉 `EnemyFSM.tla` 里没人引用的 `ChartView`、`SeamArcKeepsPhaseLiteral`、`seamPhaseChanged`，同步 `MAPPING.md` 与 `verify-enemy-fsm` skill。（2026-11-29 用户采纳推荐答案） |
| G-43 | retro P1-6①：合并前 CI verify（Q22） | `ci.yml` 的 verify 任务加上 push 到 `exec/**` 时触发（每次约 12 分钟，M4 约 7 次推送）。P1-6② 令牌权限不进 M4 票。（2026-11-29 用户采纳推荐答案） |
| G-44 | retro P2-2：术语表检查（Q23、Q27） | `check-terms` 检查这些类型的每个字面量都在 `GLOSSARY.md` 出现：`BattleFeedback` 的 `type`、`EnemyPhase`、`RunPhase`、`BattleOutcome`、`ActionEventType`、`SpliceId`、`SectorId`。`BattleState` / `EnemyState` 字段名不查。同票补齐现在缺的词条（如 `hit`、`playing`、`ongoing`），并把 `TEST_INFRA.md` 第 36 行作废写法 `hudPatches[]` 改成 `hudSplices[]`。（2026-11-29 用户采纳推荐答案） |
| G-45 | retro P2-3：零注释扩展（Q24） | `check-terms` 加 `.py`（`#` 注释，跳过字符串与首行 shebang；docstring 也算注释）与 `.mjs`（复用现有词法器）。同票删掉现存注释：`tests/e2e` 44 行（`actions.py` 11、`data_tier1.py` 31、`assertions.py` 1、`harness.py` 1）与 e2e 的 docstring，`verification/lockframe/chart.view.mjs` 7 处。`.sh` 不纳入。（2026-11-29 用户采纳推荐答案） |
| G-46 | retro P3-1：提交前缀（Q25） | 规则写进 `AGENTS.md`（本次 grill 提交直接写）：执行票 `M4-T<n>:`，非执行票 `M4-grill:` / `M4-fix:` / `M4-retro:` / `M4-review:`。CI 加一步：本次 push 新增的提交都匹配 `^M\d+-(T\d+\|grill\|fix\|retro\|review): `。（2026-11-29 用户采纳推荐答案） |
| G-47 | `CORRECTIONS.md` 回填（Q26） | 本次 grill 提交直接补 M3 retro 5.1 表中属实的行，并在表头写明“纠正”的定义（retro P2-1）。（2026-11-29 用户采纳推荐答案） |
| G-48 | 拆票与形式化验证（Q28、Q29） | T1～T6，依赖与并行度见 [`m4-tickets.md`](./m4-tickets.md)；依赖票推送后才 dispatch。T6 删除不再被引用的 `src/render/slice-hud.ts`。不开形式化验证票：M4 不改敌人状态机与锁帧规则；任何票碰到 `AGENTS.md` 列出的 verify 门文件，照常跑 `npm run verify`。（2026-11-29 用户采纳推荐答案） |
| G-49 | 验收门与试玩门（Q30、Q31） | 每票 `npm test`、`npm run build` 通过（碰门文件加 `npm run verify`），CI 为绿。T4～T6 各附 1280×720 与 390×844 截图；T4 附无头 `peakDbfs` 压测输出；T6 附“打完一局 → 重开 → 再打”的无头录屏或快照序列。取证单步 60 s、整体 5 min，超时按失败处理。M4 全部推送后用户真机试玩一次（桌面 + 手机竖屏），作为合并 `main` 的前提；单票不等试玩。（2026-11-29 用户采纳推荐答案） |

## 3. 测试切面

### 3.1 主切面：表现层的纯函数

M4 的规则全部落在 `src/combat/` 之外的新纯函数上，用 vitest 直接测，不需要 DOM、Canvas 或 AudioContext。

| 入口 | 输入 | 输出 |
| :--- | :--- | :--- |
| `combat-wiring.ts`：`zombieCombatView(state)`、`applyParryHeat(state, fb)`（G-41） | `GameState`、`perfect_parry` 反馈 | `ZombieCombatView`；热量改动 |
| `combat-sfx.ts`：反馈 / 动作事件到音效的映射（G-30） | `BattleFeedback`、`ActionEvent` | 要播的音效 id 与是否轻量版；合成参数表（峰值增益 ≤ 0.5） |
| `vfx.ts`：粒子池的生成与推进（G-33） | 触发事件、`dt`、注入的随机数源 | 存活粒子数与分类计数，恒 ≤ 160 |
| `run-stats.ts`（G-37） | 战斗反馈、动作事件、`playing` 计时 | 耗时、最高连斩、弹反、拔刀、紫电次数 |
| HUD 与结算面板的矩形计算（G-35、G-36） | `Layout`、已装备贴片数 | 徽章、面板、重开按钮矩形 |

- `main.ts` 只做接线：把反馈和动作事件分发给上面几个模块，把重开按 G-38 / G-39 接上。
- 调试快照里 M4 预留的占位字段（`sfxCounts`、`vfxCounts`、`stats`、`uiRects.hudSplices` / `endModal` / `restartBtn`）改读真实值，供无头取证使用。

### 3.2 回归切面

- `npm test`：现有 179 个测试 + 上表模块的新用例 + T2 的检查脚本。
- `npm run verify`：M4 原则上不碰门文件；T3 改了验证目录，必须跑。
- CI：push 到 `exec/**` 跑 test、build、补丁检查、verify（T2 之后）和提交前缀检查。
- 无头取证：截图、`peakDbfs` 压测、重开序列，按 G-49 的超时。
- 人工试玩：M4 全部推送后一次（G-49）。

## 4. 状态约束与 G-x 自检

### 4.1 M4 新增约束（自查核对点）

1. 重开生成新的 `BattleState` 与 `GameState` 对象；旧 `BattleState` 在 `victory` / `defeat` 之后不再变化（M2 §4 第 8 条）。
2. 重开后 `RunPhase` 为 `playing`，Wave 1，已装备贴片为空，僵尸 HP 100，统计全部归零。
3. 统计只在 `playing` 累计；免费紫电计入紫电爆发次数（G-23、G-37）。
4. 同时存活粒子数恒 ≤ 160；特效代码不调用 `Math.random`。
5. 任何时刻 `peakDbfs < 0`；静音时战斗音效计数照常增加，但输出为静音。

### 4.2 改变 `phase` 或状态的定案对照 §4（逐条一行）

| 定案 | 对照 | 是否冲突 |
| :--- | :--- | :--- |
| G-38 / G-39 重开：`RunPhase` 从 `victory` / `defeat` 回到 `playing` | M2 §4 第 8 条“`outcome` 为 `victory` / `defeat` 后 `BattleState` 不再变化” | 不冲突，前提是新建对象；若在旧对象上 `Object.assign` 会违反，已写进 G-39 |
| G-39 重开后重新抽牌、贴片清空 | M3 §4 第 2 条“一局至多两次选牌、至多装备 2 张” | 不冲突，约束按每个 `BattleState` 计 |
| G-39 重开后 Wave 1 从 `approaching` 开始 | M3 §4 第 1 条“`drafting` 只在 Wave 1 / Wave 2 被击败后出现” | 不冲突 |
| G-32 全部静音 | §4 无音频性质；R-S4.1 `peakDbfs < 0` | 不冲突 |
| G-41 接线改用 `applyParryHeat` | G-23“烧断期间弹反不充能”、M3 §4 第 7 条 | 不冲突，行为与现有 `setHeat` / `reduceHeat` 一致 |

其余定案不改变 `phase` 或战局状态。`open-questions.md` 没有新增 M4 条目。

## 5. 验收编号对照

| 编号 | 落在哪张 ticket |
| :--- | :--- |
| G-41 | T1 |
| G-43、G-44、G-45、G-46（CI 检查部分） | T2 |
| G-42 | T3 |
| R-S4.1、G-30、G-31、G-32、G-40（建文件与音效参数） | T4 |
| R-S4.2 转盘与战场特效、R-S1.4 黑烟、G-29、G-33、G-34 | T5 |
| R-S4.2 HUD 与结算重开、G-35～G-39、G-48（删 `slice-hud.ts`） | T6 |
| G-46（`AGENTS.md` 规则）、G-47 | 本次 grill 提交 |
| G-49 试玩 | M4 全部推送后，用户 |

## 6. 遗留问题

- 无悬空问题。
- 需要用户做的：M4 全部推送后真机试玩（G-49）；P1-6② 令牌权限（权限变更，用户本人操作）。
