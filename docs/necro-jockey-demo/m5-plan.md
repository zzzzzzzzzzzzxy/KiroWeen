# M5 计划：建模、内容、加固与提交收尾

- 状态：v1。grill 已结束：2026-12-02 一轮问完（ops#44），用户答复“全部 yes”，Q1–Q31 都按推荐默认值；风格样张已由用户选定 A 哥特木刻（G-54，§4.3）。
- 上游：
  - `requirements.md` / `design.md` 冻结 v1，数值不重议，规则层不解冻（G-50）。
  - 术语以根目录 `GLOSSARY.md` 为准。
  - G-1～G-17 见 [`m2-plan.md`](./m2-plan.md)，G-18～G-28 见 [`m3-plan.md`](./m3-plan.md)，G-29～G-49 见 [`m4-plan.md`](./m4-plan.md)，都继续有效。
- 基线：`exec/necro-jockey-day3` 的 `7318054`。`main` 为 `525aa55`。`npm test` 318/318，`npm run build` 通过。
- Ticket 草稿：[`m5-tickets.md`](./m5-tickets.md)。
- Git 与推送规矩只看根目录 `AGENTS.md`，本计划不重复。
- 截止：2026-12-05 06:00 CST。目标是 12-04 晚提交，清晨只留作缓冲。

## 1. 范围

### 做

- **建模（G-51～G-55）**：
  - Canvas 程序化绘制升级，用统一调色板 `src/render/palette.ts`。
  - 范围：三种敌人、僵尸、三波背景、转盘与唱片、UI 字体样式。
- **内容（G-50）**：全部做在规则层之外：
  - 敌人动作姿态；
  - 三波战场布景、登场横幅与敌人名牌；
  - 标题屏与首局教学提示；
  - 僵尸状态姿态。
- **加固**：
  - CI verify 拆分、分片、缓存（G-56）；
  - 限幅后削波兜底（G-57）；
  - 锁帧验证迁到 `applyDemoRotation`，删 `src/slice/` 与 `applyRotation`（G-58）；
  - `run.sh` 共享 jar（G-59）；
  - 零注释检查扩到 `scripts/`（G-60）；
  - `/statechart` 措辞清理（G-58、G-62）。
- **全量 E2E runner 与证据（G-63）。**
- **一轮手感调优**，可选第二轮（G-64）。
- **提交收尾**：
  - GitHub Pages 在线 URL 与子路径修复（G-65）；
  - MIT `LICENSE`（G-66）；
  - 全历史敏感信息扫描（G-67）；
  - demo 视频素材（G-68）；
  - 英文 `README.md` write-up（G-69）。
- **最终独立 review（G-71）。**

### 明确不做

- 解冻 v1 规则层。不新增敌人、波次、贴片、扇区、模式。不改 `combat-config.ts`、`config.ts` 里的冻结数值。不改 `layout.ts` 的 `attackRangePx` / `enemySpawnX`（G-50、G-52）。
- 引入图片、字体、骨骼动画资产或任何新的运行时依赖（G-51）。
- 标题屏和教学提示改变战局规则，或者暂停战局（G-50、§4.1）。
- 文档类提交跳过 verify（G-56）。
- E2E 进 CI（G-63）。
- agent 安装 `gitleaks` 等新工具（G-67）。
- 用 agent 的身份登录视频平台、Devpost 或任何第三方账号（G-68）。
- 第二次独立 review（G-71）。

## 2. Grill 定案

验收引用 `G-x`，编号接着 M4。下表的“Q”是 ops#44 grill 评论里的题号。

| 编号 | 问题 | 定案 |
| :--- | :--- | :--- |
| G-50 | 内容路线与清单（Q1、Q2） | v1 规则层不解冻：3 波、3 种敌人、6 张贴片和所有数值都不动，不碰 `enemy.ts`、`combat-config.ts`、`EnemyFSM.tla`。内容全部做在规则层之外，按以下优先级排；时间不够时从末尾往前砍：<br>① 敌人动作姿态：待机、蓄力、出招、受击、眩晕、死亡，由现有 `phase` 与战斗反馈驱动，不新增状态。<br>② 三波各一套战场布景：Wave 1 教堂外廊、Wave 2 圣银城门、Wave 3 断头台刑场。外加波次登场横幅和敌人名牌。<br>③ 标题屏，加首局教学提示：在 Wave 1 屏上分步提示搓盘、弹反、逆向拔刀，可以跳过，不暂停、不改战局。<br>④ 僵尸的受击、烧断、胜利、战败姿态。<br>（2026-12-02 用户采纳推荐答案） |
| G-51 | 建模做法（Q3） | 用 Canvas 程序化绘制，升级为路径、渐变、描边、阴影与分层。新增 `src/render/palette.ts` 统一配色与线宽，把 `src/render` 里散落的硬编码颜色收进去。不引入任何图片。（2026-12-02 用户采纳推荐答案） |
| G-52 | 建模范围与优先级（Q4） | 优先级从高到低：三种敌人 > 僵尸 > 三波背景 > 转盘与唱片 > 选牌卡、徽章、结算面板的字体样式。硬约束如下：<br>- R-S4.2 的“体型 / 头盔 / 巨盾 / 断头斧剪影可区分”和四色扇区不能退化。<br>- 敌人外框不超出 `layout` 现有区域。<br>- `attackRangePx` / `enemySpawnX` 不动。<br>（2026-12-02 用户采纳推荐答案） |
| G-53 | 视觉验收 rubric（Q5） | rubric 四项，每项 1～5 分：<br>① 剪影可读性：缩成 64 px 高的灰度图，仍能认出是哪种敌人；<br>② 扇区可区分度；<br>③ 角色与背景对比；<br>④ 三敌一僵尸风格一致。<br>证据与通过线：<br>- 每张建模票交两个视口的“改前 / 改后”成对截图，外加 64 px 灰度剪影拼图。<br>- 用户真机试玩后按 rubric 打分，每项 ≥ 4 为过。<br>- 客观门：`drawP95 ≤ 8 ms`（沿用 G-34），两个视口无裁切、无遮挡。<br>（2026-12-02 用户采纳推荐答案） |
| G-54 | 风格 A/B/C 原型（Q6） | 先出原型：本 grill 会话做 3 张静态风格样张，都画 Wave 3 场景，候选为“哥特木刻 / 霓虹黑胶 / 皮影剪纸”，每张出两个视口的截图贴到 ops#44。用户选定或混搭后，结论回填本行与 §4.3，T4 才 dispatch。原型代码放在 `prototypes/m5-style/`，不进 `src/`，正式实现重写，不复制原型代码。（2026-12-02 用户采纳推荐答案）。结论：用户选 **A 哥特木刻**，不混搭，规则见 §4.3（2026-12-02 用户裁定） |
| G-55 | 建模与内容的顺序（Q7） | 顺序：风格定稿与 `palette.ts` → 敌人与僵尸建模 → 背景布景 → G-50 其余内容。`battle-view.ts`、`renderer.ts`、`zombie-frames.ts` 被 T4～T6 连续修改，所以这三张票顺序执行。加固票不碰这几个文件，和它们并行。（2026-12-02 用户采纳推荐答案） |
| G-56 | CI verify 超时（Q8） | 改法：<br>- `verify` 拆成 `verify-lockframe` 和 `verify-enemy`。敌人的改坏版按 matrix 分 3 片跑：`run.sh` 新增 `--only lockframe\|enemy` 与 `--shard i/n`，分片只作用于改坏版，baseline、状态图与 conformance 只在第 1 片跑。<br>- 每个 job `timeout-minutes: 45`。<br>- jar 用 `actions/cache` 缓存，键取 `tools.lock` 的哈希，未命中时才 curl。<br>- 不做“只改文档就跳过 verify”。理由是已定输入 8 要求合 main 时 verify 为 success，跳过会让头提交没有 verify 记录。<br>（2026-12-02 用户采纳推荐答案） |
| G-57 | 限幅后的削波兜底（Q9） | 在 `limiter` 和 `muteGain` 之间加一级 `WaveShaperNode`，在 ±0.97（约 -0.26 dBFS）硬削波。验收是两个无头压测场景，都要 `peakDbfs < 0`：<br>① 规定场景：完美弹反 + 免费紫电 + 逆向拔刀，同一帧触发；<br>② 极端叠音：150 ms 内约 45 个并发音效。<br>（2026-12-02 用户采纳推荐答案） |
| G-58 | 锁帧迁到 `applyDemoRotation`（Q10、Q11；落实 G-25） | `LockFrame.tla`、`hits.cfg` / `moves.cfg`、改坏版、预期反例、`conformance.test.ts`、`MAPPING.md` 改为针对 `applyDemoRotation`，覆盖 7.5 第二判定线与交界电弧冷却。`REPORT.md` 与 `verify-lock-frame` skill 同步改写，去掉 `/statechart` 说法。同一张票删除 `src/slice/`（无外部引用，约 24 个测试）；删完后 `applyRotation` 没有调用者，一并从 `game-state.ts` 删除。这张票是形式化验证票，交给 `skills/verify`。（2026-12-02 用户采纳推荐答案） |
| G-59 | `run.sh` 共享 jar（Q12） | 支持环境变量 `TLA2TOOLS_JAR`，优先级高于 `verification/.tools/tla2tools.jar`。仍按 `tools.lock` 校验 sha256，仍不联网。（2026-12-02 用户采纳推荐答案） |
| G-60 | 零注释检查扩到 `scripts/`（Q13） | `check-terms` 对 `scripts/*.mjs` 与 `scripts/*.ts` 只做注释扫描，不做术语扫描。原因是 `check-terms.test.ts` 里有 17 处故意写的作废词，属于测试用例。实测 `scripts/` 现在 0 注释。（2026-12-02 用户采纳推荐答案） |
| G-61 | `AGENTS.md` 与 `CORRECTIONS.md` 表头（Q14） | 本次 grill 提交直接改：<br>- `AGENTS.md`：阶段与指针改到 M5，把 G-29～G-49 补进“继续有效”，零注释规则后注明 check-terms 会拦。<br>- `CORRECTIONS.md` 表头按 M4 retro P0-2 写明边界：本票验收要求、且已在 Review 栏披露的直系测试与取证文件，不算纠正，也不挡关票；真正需要补记的纠正不阻塞已过门的票关单，在同里程碑后续票或收尾时合批补记。<br>（2026-12-02 用户采纳推荐答案） |
| G-62 | “`/.kiro` 原样保留”的含义（Q15） | 不删、不 gitignore、不挪位置，但允许修改内容。具体是两处：`verify-lock-frame/SKILL.md` 清理 `/statechart`，锁帧迁移后同步这份 skill。（2026-12-02 用户采纳推荐答案） |
| G-63 | 全量 E2E（Q16～Q18） | 新建 `tests/e2e/run_e2e.py`，两个视口都跑，覆盖：<br>① 主流程：开局 → Wave 1 胜 → 选牌 → Wave 2 胜 → 选牌 → Boss 胜 → 结算 → 重开 → 再开一局；<br>② 战败流程；<br>③ 全部静音；<br>④ 烧断与恢复；<br>⑤ 标题屏与教学跳过。<br>现有 4 个票级脚本并入 runner。证据放 `acceptance/m5-e2e/`，内容为 `summary.json` 加关键帧截图。<br>超时：单步 60 s，单脚本 5 min，runner 整体 15 min，超时按失败处理。<br>新增 `tests/e2e/requirements.txt`，内容 `playwright==1.62.0`。<br>E2E 不进 CI，本地跑并提交证据。<br>`TEST_INFRA.md` 里描述了一套不存在的 360 例 runner，同票改成与实际一致。<br>（2026-12-02 用户采纳推荐答案） |
| G-64 | 手感调优（Q19、Q20） | 内容与建模都推送、E2E 过后，调优 1 轮，可选第 2 轮，排在 12-04 上午。流程：用户真机试玩，在 ops 调优票里用自由文字写感受；agent 把每条感受对应到参数，以“参数：旧值 → 新值”列表回报。agent 只能改 `src/tuning.ts`，包括 M5 建模新增、同样放进 `tuning.ts` 的表现参数。`combat-config.ts`、`config.ts` 的冻结数值不动。（2026-12-02 用户采纳推荐答案） |
| G-65 | 在线 URL 与子路径（Q21、Q22） | 走 GitHub Pages，由 Actions 从 `main` 部署。前提是仓库转公开：私有仓库开 Pages 要付费，转公开由用户操作。改法：<br>- 新增 `vite.config.ts`，`base` 从环境变量读：Pages 构建为 `/KiroWeen/`，本地为 `/`。<br>- `SONG_URL` 与 worklet 路径改用 `import.meta.env.BASE_URL` 拼接。<br>- `AGENTS.md` 的网络约束改为“同源 `BASE_URL` 下的音频与 worklet”。<br>- Pages workflow 只在仓库为 public 时部署，私有时跳过、不报错。<br>验收：<br>① 本地用 `/KiroWeen/` base 构建并 preview，跑 E2E 主流程冒烟，mp3 与 worklet 都返回 200，没有 404；<br>② 部署后对线上 URL 再跑一次冒烟，两个视口，截图存证。<br>（2026-12-02 用户采纳推荐答案） |
| G-66 | LICENSE（Q23） | 根目录 `LICENSE` 用 MIT，`Copyright (c) 2026 Zuxuan Zhou`，只覆盖代码；音频仍按 `public/audio/LICENSE.md`（CC BY 4.0）。（2026-12-02 用户采纳推荐答案） |
| G-67 | 敏感信息扫描与转公开（Q24） | 流程：<br>- 不装新工具。用仓库脚本 `scripts/scan-history.mjs`（只用 Node 内置模块）对 `git rev-list --all` 的全部历史做模式扫描，并检查敏感文件名。<br>- 报告写进 `docs/submission/secret-scan.md`，同时贴到 ops。<br>- 用户看完报告、在最终 review 和合 main 之后自己转公开，再部署 Pages。<br>（2026-12-02 用户采纳推荐答案） |
| G-68 | demo 视频（Q25） | 时长 ≤ 3 分钟，字幕版。agent 交以下内容：<br>- 分镜表 `docs/submission/demo-shotlist.md`；<br>- 中英双语字幕草稿 `docs/submission/subtitles.srt`；<br>- 一段用 `autoscratch` 无头录制的整局兜底素材。<br>正片由用户 12-04 晚用桌面真机录制、上传；登录平台属于用户关卡。（2026-12-02 用户采纳推荐答案） |
| G-69 | write-up（Q26） | 根目录新建英文 `README.md` 作为 write-up，内容：<br>- 玩法与操作；<br>- 怎样用 Kiro：specs、steering、skills、hooks、形式化验证；<br>- M1～M5 里程碑摘要；<br>- 最终 credits：Kevin MacLeod，CC BY 4.0，以及工具链；<br>- 在线 URL。<br>视频链接只放在提交平台上，不为它再合一次 main。<br>（2026-12-02 用户采纳推荐答案） |
| G-70 | suzy 读不了 CI 时的核验（Q27） | 执行 agent 在桥回报“门状态”里用本机 `gh` 查，写 verify 的 run id 与结论；还在跑就写 `pending <run id>`。普通票按已定输入 8 可以先关。里程碑关闭与合 main 前，由 T10 统一复核，必须看到 `success`。（2026-12-02 用户采纳推荐答案） |
| G-71 | 最终独立 review（Q28） | M5 除提交材料外全部推送后，开 fresh agent 用 `skills/review` 对 `origin/main..exec/necro-jockey-day3` 全量 diff 做行为 review。发现的问题用 `M5-fix:` 修，不做第二次 review。（2026-12-02 用户采纳推荐答案） |
| G-72 | 合 main 时点（Q29） | 只合一次，在 T10 修完、T11 推送、用户真机试玩通过之后（12-04 下午）。之后转公开、部署 Pages。合 main 前在 ops 写 needs-user，等用户同意。（2026-12-02 用户采纳推荐答案） |
| G-73 | 排期与砍单（Q30） | 排期：<br>- 12-02：风格原型，与加固票并行；<br>- 12-02 晚～12-03：建模票、内容票，顺序执行；<br>- 12-03 晚：全量 E2E；<br>- 12-04 上午：调优、敏感扫描；<br>- 12-04 下午：review、合 main、公开、Pages；<br>- 12-04 晚：视频、提交。<br>排期紧张时的砍单顺序：先从 G-50 清单末尾往前砍，再砍 G-52 末尾的 UI 字体样式。E2E 主流程、最小调优、最终 review 与提交材料不砍（已定输入 9）。<br>（2026-12-02 用户采纳推荐答案） |
| G-74 | 拆票与形式化验证（Q31） | 拆成 T1～T12，依赖与并行度见 [`m5-tickets.md`](./m5-tickets.md)，依赖票推送后才 dispatch。T2 是形式化验证票（`skills/verify`）。其余票碰到 `AGENTS.md` 列出的 verify 门文件时，照常跑 `npm run verify`。（2026-12-02 用户采纳推荐答案） |

## 3. 测试切面

### 3.1 主切面：表现层纯函数与调试快照

M5 不改规则层。新代码分两部分验收：

- 新增的纯函数，用 vitest 直接测。
- 表现结果从调试快照（`window.__nj` 一类现有快照）读出，供无头取证。

| 入口 | 输入 | 输出 |
| :--- | :--- | :--- |
| `palette.ts`（G-51） | — | 颜色与线宽常量；单测检查四个扇区颜色两两可区分、关键前景与背景的对比度 |
| 敌人与僵尸姿态选择（G-50 ①④） | `EnemyState.phase`、`phaseElapsedMs`、战斗反馈、`GameState` | 姿态 id，以及 0～1 的动作进度；纯函数，单测覆盖每个 `EnemyPhase` |
| 布景与横幅（G-50 ②） | `wave`、波次切换时刻、`Layout` | 布景 id、横幅可见性与矩形；矩形在战场区内 |
| 标题屏与教学提示（G-50 ③） | `RunPhase`、战斗反馈 / 动作事件序列 | 当前提示 id，或无提示；提示推进与跳过是纯函数 |
| 削波（G-57） | 音频图（`audio-fake.ts`） | `limiter → clipper → muteGain` 连接顺序；削波曲线端点 ≤ 0.97 |
| `run.sh --only/--shard`（G-56） | 参数 | 跑哪些 cfg；分片并集等于全集，且互不重叠 |
| `scan-history.mjs`（G-67） | git 对象文本 | 命中列表；单测用合成文本覆盖每类模式 |

调试快照新增字段，按需添加：`enemyPose`、`zombiePose`、`backdrop`、`waveBanner`、`tutorialHint`、`uiRects.title`。

### 3.2 回归切面

- `npm test`：现有 318 个测试，减去 `src/slice/` 的约 24 个，加上新用例。
- `npm run verify`：T1、T2 必跑；其余票碰到门文件时跑。
- CI：`test` + `verify-lockframe` + `verify-enemy` 三个分片（T1 之后）。
- 无头取证：每张建模 / 内容票交两个视口的截图与快照；T7 交全量 runner 的 `summary.json`。超时规则见 G-63。
- 人工：风格挑选（G-54）、rubric 打分（G-53）、调优试玩（G-64）、合 main 前真机试玩（G-72）。

## 4. 状态约束与 G-x 自检

### 4.1 M5 新增约束（自查核对点）

1. 标题屏与教学提示期间，`BattleState` 只由现有 `tickBattle` / `applyPlayerActions` 改变。标题屏处于 `title` 时不调用 `tickBattle`，战局停在初始状态。教学提示不暂停、不跳过、不改写战局。
2. 新增的 `RunPhase` `title` 只在页面加载时出现一次。一键重开仍回到 `playing`（G-38），不回标题屏。
3. 姿态、布景、横幅只读战局与 `GameState`，不写入。
4. 任何时刻 `peakDbfs < 0`，包括 G-57 的极端叠音场景。
5. 锁帧性质对 `applyDemoRotation` 成立，包括 7.5 第二判定线与交界电弧冷却；`applyRotation` 删除后，`src/` 与 `verification/` 里不再出现这个名字，历史文档除外。

### 4.2 改变 `phase` 或状态的定案对照 §4（逐条一行）

| 定案 | 对照 | 是否冲突 |
| :--- | :--- | :--- |
| G-50 ③ 新增 `RunPhase` `title`，开局前停在标题屏 | M2 §4 第 8 条“`victory` / `defeat` 后 `BattleState` 不再变化”；M3 §4 第 1 条“`drafting` 只在 Wave 1 / 2 被击败后出现” | 不冲突。`title` 只在首局前出现，期间不推进战局；`drafting` 的出现条件不变 |
| G-50 ③ 首局教学提示 | G-37 统计“只在 `playing` 累计” | 不冲突。提示不改 `RunPhase`，统计照常累计 |
| G-50 ③ 标题屏期间马达 | G-39“重开后马达立即转动”；R-S1.1 恒速马达 | 不冲突。G-39 只管重开；首局在离开 `title` 时启动马达，`title` 期间唱片静止。写进 T6 验收 |
| G-50 ①④ 姿态由 `phase` 驱动 | M2 §4 全部性质 | 不冲突。只读，不新增 `EnemyPhase` |
| G-58 锁帧迁移、删 `applyRotation` | M3 G-25；锁帧性质 | 不冲突。这正是 G-25 留到 M5 的部分；性质改为对 `applyDemoRotation` 成立 |
| G-38 / G-39 重开 + 新的 `title` | M4 §4.1 第 2 条“重开后 `RunPhase` 为 `playing`” | 不冲突。重开不经过 `title` |

其余定案不改变 `phase` 或战局状态。`open-questions.md` 没有新增 M5 条目。

### 4.3 风格结论（G-54：A 哥特木刻）

- 来源：样张见 ops#44，截图在 `acceptance/m5-grill/woodcut-*.png`。用户 2026-12-02 选 A，不混搭。原型代码 `prototypes/m5-style/` 只作参考，正式实现重写。
- **配色基调**：
  - 战场是骨白到旧羊皮纸的竖向渐变天空，配深褐泥土地面。
  - 角色与道具以墨黑描边为骨架，主色限于以下几种：血红（教廷袍）、苔绿（僵尸）、旧铁灰（金属）、暗金（腰带、温度环）。
  - 转盘区是深褐底配斜向排线。
  - 四色扇区改用压暗的苔绿、石板蓝、血红、淤紫，仍按 `move` / `parry` / `attack` / `discharge` 对应，彼此可区分（G-53 ②）显示色放在 `palette.ts`，不改 `src/record/sector.ts`。
- **线条与明暗**：
  - 所有实体都用统一粗细的墨黑外描边，宽度进 `tuning.ts`。
  - 暗面用 45° 斜线排线表现，亮面留底色，不用柔和渐变去塑造体积。
  - 排线限定在形体轮廓内，不画到形体外。
  - 高光只用于金属刃口，是一道细亮边或细血红边。
  - 不用 `shadowBlur` 发光。
- **字体**：HUD、名牌、横幅、选牌卡、结算面板用系统衬线体（`"Songti SC", "STSong", serif`），不加载任何外部字体。HUD 框用骨白底配墨黑粗边。
- **造型要点**：
  - 教廷苦修者：瘦高，粗麻长袍，兜帽，单手长柄重锤，身形比重盾卫明显更窄。
  - 圣银重盾卫：方肩重甲，带面甲的头盔，左手一面高过半身的巨盾，盾面画十字排线和银边，白盾值仍由头顶白盾条表示。
  - 断头台处刑官：最高最宽，尖顶刽子手头罩配一对眼缝，血红长袍加暗金腰带，双手握长柄断头斧，斧刃是新月形，刃口细血红边。
  - 僵尸：佝偻前倾，苔绿皮肤，破烂外衣上有缝合线，戴一副 DJ 耳机，红色独眼，前伸的手臂指向唱片。12 帧行走姿态的语义不变。
  - 三波布景：Wave 1 是哥特拱廊加彩窗剪影，Wave 2 是城门、吊闸加城垛，Wave 3 是断头台、围观人群剪影加满月。全部画成远景，对比度低于角色（G-53 ③）。
- **状态色**：眩晕、虚弱、闪白的提示改为在墨线风格里叠加，不再整身换色。具体是：
  - 眩晕：头顶冷蓝色的木刻星环；
  - 虚弱：暗金色的裂纹排线；
  - 闪白：整块骨白剪影闪一下。
  - 三种提示都要求一眼可辨，T4 截图里逐一展示。

## 5. 验收编号对照

| 编号 | 落在哪张 ticket |
| :--- | :--- |
| G-56、G-59 | T1 |
| G-58、G-62 | T2 |
| G-57、G-60 | T3 |
| G-51、G-52、G-53（敌人与僵尸）、G-54 结论 | T4 |
| G-50 ②、G-52（背景、转盘、UI 样式） | T5 |
| G-50 ①③④ | T6 |
| G-63 | T7 |
| G-64 | T8 |
| G-65（构建与 workflow）、G-66、G-67（脚本） | T9 |
| G-70（统一复核）、G-71 | T10 |
| G-67（执行扫描）、G-68、G-69 | T11 |
| G-65（线上冒烟） | T12 |
| G-54 原型、G-61 | 本次 grill |
| G-53 打分、G-72 试玩与合 main、转公开、视频正片、提交 | 用户 |

## 6. 遗留问题

- 风格挑选（G-54）：已定为 A 哥特木刻（§4.3），无悬空问题。
- 需要用户做的：
  - rubric 打分；
  - 调优试玩；
  - 合 main 同意；
  - 转公开；
  - 视频录制与上传；
  - 提交平台登录与提交；
  - suzy 令牌的 Actions / Checks 读权限（权限变更）。
