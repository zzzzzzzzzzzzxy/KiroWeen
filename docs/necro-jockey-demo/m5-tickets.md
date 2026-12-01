# Necro-Jockey M5 Ticket 拆解清单

> 规格见 [`m5-plan.md`](./m5-plan.md)，术语见根目录 `GLOSSARY.md`，Git 规矩见根目录 `AGENTS.md`。
>
> - 每张 ticket 对应一个 ops issue，以及一个经 Mac 桥 `dispatch` 开出的 fresh T3 thread，标题 `ops#N — <ticket 标题>`。
> - 首条消息只给 issue 链接、分支和停止点，验收条件以 ops issue 为准。
> - 非实现票（T2 verify、T10 review）dispatch 时必须写 `skill:`。
> - 依赖票推送后才 dispatch（G-74）。

## 1. 依赖与并行度总览

| Ticket | 一句话目标 | 触及文件 | 前置依赖 | 并行性 |
| :--- | :--- | :--- | :--- | :--- |
| T1 | CI verify 拆分、分片、缓存；`run.sh` 支持共享 jar | `.github/workflows/ci.yml`、`verification/run.sh`、`scripts/verify-shards.test.ts`（新）、`.kiro/skills/verify-lock-frame/SKILL.md` 与 `.kiro/skills/verify-enemy-fsm/SKILL.md`（只加新参数说明） | 无 | 起点，与 T3 并行 |
| T2 | 锁帧验证迁到 `applyDemoRotation`，删 `src/slice/` 与 `applyRotation`（`skill: verify`） | `verification/lockframe/LockFrame.tla`、`hits.cfg`、`moves.cfg`、`chart.cfg`、`chart.mmd`、`chart-report.md`、`chart.view.mjs`、`MAPPING.md`、`REPORT.md`、`conformance.test.ts`、`mutants/*`、`expected/*`、`verification/run.sh`（预期反例清单有变时）、`scripts/check-mutants.mjs`（补丁目标有变时）、`src/core/game-state.ts`（只删 `applyRotation` 及其独占辅助函数）、`src/core/game-state.test.ts`、`src/slice/`（整目录删除）、`.kiro/skills/verify-lock-frame/SKILL.md`、`GLOSSARY.md` | T1 推送后 | 顺序（`run.sh`、skill） |
| T3 | 限幅后削波兜底；零注释检查扩到 `scripts/` | `src/audio/audio-engine.ts`、`src/audio/audio-engine.test.ts`、`src/audio/audio-fake.ts`、`tests/e2e/clip_m5_t3.py`（新）、`acceptance/m5-t3/`（新）、`scripts/check-terms.mjs`、`scripts/check-terms.test.ts` | 无 | 起点，与 T1 并行 |
| T4 | 调色板，三种敌人与僵尸建模 | `src/render/palette.ts`（新）、`src/render/palette.test.ts`（新）、`src/render/battle-view.ts`、`src/render/zombie-frames.ts`、`src/render/renderer.ts`（只把颜色改为读 palette）、`src/tuning.ts`、`tests/e2e/model_m5_t4.py`（新）、`acceptance/m5-t4/`（新） | 无（G-54 已定） | 顺序链起点；与 T1～T3、T9 并行 |
| T5 | 三波布景、登场横幅、敌人名牌；转盘与 UI 样式 | `src/render/backdrop.ts`（新）、`src/render/backdrop.test.ts`（新）、`src/render/renderer.ts`、`src/render/battle-view.ts`、`src/render/turntable-view.ts`、`src/render/combat-hud.ts`、`src/render/combat-hud.test.ts`、`src/render/splice-picker.ts`、`src/render/splice-picker.test.ts`、`src/render/palette.ts`、`src/tuning.ts`、`src/main.ts`（波次切换时刻与快照字段）、`GLOSSARY.md`、`tests/e2e/backdrop_m5_t5.py`（新）、`acceptance/m5-t5/`（新） | T4 推送后 | 顺序（`render/*`、`tuning.ts`） |
| T6 | 敌人与僵尸动作姿态、标题屏、首局教学提示 | `src/render/poses.ts`（新）、`src/render/poses.test.ts`（新）、`src/tutorial.ts`（新）、`src/tutorial.test.ts`（新）、`src/render/title-view.ts`（新）、`src/render/title-view.test.ts`（新）、`src/main.ts`、`src/render/battle-view.ts`、`src/render/zombie-frames.ts`、`src/render/renderer.ts`、`src/tuning.ts`、`GLOSSARY.md`、`tests/e2e/harness.py`（从标题屏开局）、`tests/e2e/screenshots_m3_t3.py`、`sfx_m4_t4.py`、`vfx_m4_t5.py`、`restart_m4_t6.py`（只适配标题屏）、`tests/e2e/content_m5_t6.py`（新）、`acceptance/m5-t6/`（新） | T5 与 T9 都推送后 | 顺序（`render/*`、`main.ts`、`harness.py`） |
| T7 | 全量 E2E runner 与证据 | `tests/e2e/run_e2e.py`（新）、`tests/e2e/requirements.txt`（新）、`tests/e2e/harness.py`、`actions.py`、`assertions.py`、`tests/e2e/*_m*_t*.py`（并入 runner）、`acceptance/m5-e2e/`（新）、`TEST_INFRA.md` | T6 推送后 | 顺序 |
| T8 | 手感调优（需用户试玩） | `src/tuning.ts`、`acceptance/m5-t8/`（新，调优前后截图，可选） | T7 推送后 | 顺序 |
| T9 | Pages 构建与部署 workflow、`BASE_URL`、LICENSE、扫描脚本 | `vite.config.ts`（新）、`src/config.ts`（只改 `SONG_URL`）、`src/audio/audio-engine.ts`（只改 worklet 路径）、`src/audio/audio-engine.test.ts`、`package.json`（只加 scripts）、`.github/workflows/pages.yml`（新）、`tests/e2e/harness.py`（加 base 参数）、`tests/e2e/base_smoke_m5_t9.py`（新）、`acceptance/m5-t9/`（新）、`scripts/scan-history.mjs`（新）、`scripts/scan-history.test.ts`（新）、`LICENSE`（新）、`AGENTS.md`（只改网络约束一行） | T3 推送后 | 与 T4、T5 并行（不碰 `render/`） |
| T10 | 最终独立 review 与 `M5-fix`（`skill: review`） | `docs/reviews/m5-review.md`（新）；修复涉及的文件在 review 文档里逐条列出 | T8 与 T9 都推送后 | 顺序 |
| T11 | 提交材料：全历史扫描、README write-up、分镜与字幕、兜底录屏 | `docs/submission/secret-scan.md`（新）、`README.md`（新）、`docs/submission/demo-shotlist.md`（新）、`docs/submission/subtitles.srt`（新）、`tests/e2e/record_demo_m5_t11.py`（新）、`acceptance/m5-t11/`（新）、`.gitignore`（录屏超过 20 MB 时忽略） | T10 推送后 | 顺序 |
| T12 | 线上 URL 冒烟（合 main、转公开之后） | 不提交；证据贴 ops | 用户同意合 main → 合并 → 用户转公开 → Pages 部署成功 | 收尾 |

```mermaid
flowchart LR
    T1 --> T2
    T3 --> T9
    S[G-54 已定：A 哥特木刻] --> T4 --> T5 --> T6
    T9 --> T6
    T6 --> T7 --> T8 --> T10
    T2 --> T10
    T9 --> T10
    T10 --> T11 --> U[用户：试玩、合 main、转公开] --> T12
```

现在就能 dispatch 的：T1、T3、T4（风格已定为 A 哥特木刻，见 `m5-plan.md` §4.3）。T9 在 T3 推送后开。

每张 ticket 的通用门：

- [ ] `npm test`、`npm run build` 通过。触及 `AGENTS.md` 列出的 verify 门文件时，`npm run verify` 也要通过。
- [ ] 推送后在桥回报“门状态”里用 `gh run list` 写 CI 各 job 的 run id 与结论，还在跑就写 `pending <run id>`（G-70）。
- [ ] 代码文件无注释。新的类型字面量与名词都在 `GLOSSARY.md` 里，作废写法不出现。
- [ ] 提交签名，信息以 `M5-Tn:` 开头；按 `AGENTS.md` rebase 后推到 `exec/necro-jockey-day3` 一次。
- [ ] ops issue 写进度三栏、Review 栏和桥回报，桥回报带“纠正：”一行（没有写“无”）。范围外但必须改的直接后续文件，在 Review 栏列出（G-61 边界）。
- [ ] 截图、无头浏览器等取证：单步 60 s，单脚本 5 min（T7 runner 整体 15 min），超时按失败写进回报，不无限重试。
- [ ] 遇到 spec 模糊或矛盾：写进 `open-questions.md` 并停下。“现有代码违反性质 / 会卡死”类问题，要同时在 M5 里程碑 issue 和动同一文件的 ticket issue 下留言。手感与造型初值（`tuning.ts` / `palette.ts` 里的数）不算歧义，按合理值取并写进 ops issue。
- [ ] 不改冻结数值，不改 `src/combat/enemy.ts`、`combat-config.ts` 和 `layout.ts` 的 `attackRangePx` / `enemySpawnX`（G-50）。

所有 ticket 都是 two-way door。T12 之前的合 main、转公开都由用户操作。

## 2. 逐个 Ticket 草稿（供建 ops issue）

### T1：CI verify 拆分与共享 jar

- **目标**：verify 不再撞 30 分钟上限，每次 push 都有完整的 verify 结论（G-56、G-59）。
- **验收条件**：
  - [ ] `run.sh` 新增三个参数：
    - `--only lockframe|enemy`；
    - `--shard i/n`：只作用于敌人改坏版；敌人的 baseline、状态图和 conformance 只在 `i = 1` 时跑；
    - `--list`：只打印将要跑的 cfg，不运行 TLC。
    - 不带参数时，行为与现在完全一致。
  - [ ] `run.sh` 读 `TLA2TOOLS_JAR`，优先于 `verification/.tools/tla2tools.jar`，仍按 `tools.lock` 校验 sha256；校验不通过时退出码与现在一致。
  - [ ] `scripts/verify-shards.test.ts`：调用 `bash verification/run.sh --list ...`，断言以下两点：
    - `n = 3` 时，3 片的改坏版并集等于 `--only enemy --list` 的全集，且两两不重叠；
    - 只有第 1 片含 baseline。
  - [ ] `ci.yml` 改为以下 job，每个 `timeout-minutes: 45`：
    - `test`；
    - `verify-lockframe`；
    - `verify-enemy`：matrix 为 `shard: [1, 2, 3]`。
    - jar 用 `actions/cache` 缓存，键为 `hashFiles('verification/tools.lock')`，未命中才 curl。
    - 触发条件不变，不加 path 过滤。
  - [ ] 两份 verify skill 写明 `--only` / `--shard` / `--list` / `TLA2TOOLS_JAR` 的用法。
  - [ ] 本地完整跑 `npm run verify` 全绿，再跑 `--only lockframe` 和 `--only enemy --shard 2/3` 各一次，输出摘要附进 ops issue。
  - [ ] 推送后 CI 首跑每个 job 的耗时与结论附进 ops issue，任一 job 超过 30 分钟要写明。
- **依赖**：无。
- **涉及文件**：见总览。不改 `src/`。
- **停止点**：过完通用门并推送、写完 CI 首跑结果后停手。Actions 额度用尽或要求付费时，写 `needs-user` 停下，不改仓库设置。

### T2：锁帧验证迁到 `applyDemoRotation`（`skill: verify`）

- **目标**：锁帧形式化验证覆盖游戏实际运行的路径，死代码删干净（G-58、G-62；落实 G-25）。
- **验收条件**：
  - [ ] `LockFrame.tla` 与 `MAPPING.md` 对应 `applyDemoRotation` / `stepDemoRotation`，覆盖 7.5 第二判定线（双刃链锯片）与交界电弧冷却。原有性质继续成立，新增的每条性质各配一个改坏版（`mutants/M*.cfg` + `.patch`），并能被 `check:mutants` 应用。
  - [ ] `conformance.test.ts` 驱动 `applyDemoRotation`。预期反例（`expected/`）按新模型保留或改写，`run.sh` 的清单同步。
  - [ ] 删除 `src/slice/` 整个目录。`applyRotation` 及只被它用到的辅助函数从 `game-state.ts` 删除，`game-state.test.ts` 同步。删完后 `src/`、`verification/`、`scripts/` 里 `grep applyRotation` 为 0 命中。
  - [ ] `REPORT.md`、`verify-lock-frame/SKILL.md` 改写覆盖范围，去掉 `/statechart` 说法。`chart.cfg` 首行措辞同步；如果状态图因模型变化需要重画，用 `chart.view.mjs` 重新生成 `chart.mmd` 与 `chart-report.md`。
  - [ ] `npm run verify` 全绿，加 `--mutate-code` 也全绿，输出摘要附进 ops issue。
- **依赖**：T1 推送后。
- **涉及文件**：见总览。不改 `applyDemoRotation` 的行为。如果发现现有代码违反性质，按通用门广播并停下，不改代码。
- **停止点**：过完通用门（含 verify）并推送后停手。

### T3：削波兜底与 `scripts/` 零注释

- **目标**：极端叠音也不过 0 dBFS；`scripts/` 的注释有机器拦着（G-57、G-60）。
- **验收条件**：
  - [ ] `audio-engine.ts`：在 `limiter` 与 `muteGain` 之间加 `WaveShaperNode` 硬削波，阈值 ±0.97。
  - [ ] `audio-fake.ts` 支持 WaveShaper。单测断言两点：连接顺序为 `limiter → clipper → muteGain`；曲线端点绝对值 ≤ 0.97。
  - [ ] `tests/e2e/clip_m5_t3.py`：两个视口各跑两个场景，`peakDbfs < 0` 都要成立，结果写进 `acceptance/m5-t3/stress.json`：
    - G-31 规定场景；
    - 150 ms 内约 45 个并发音效。
  - [ ] `check-terms`：`scripts/*.mjs` 与 `scripts/*.ts` 纳入注释扫描，不纳入术语扫描。`check-terms.test.ts` 覆盖这一点。
  - [ ] 改坏版自证：临时在 `scripts/` 某个文件加一行注释，`npm test` 变红；撤掉后恢复全绿。
- **依赖**：无。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。

### T4：调色板与敌人、僵尸建模

- **目标**：三种敌人和僵尸一眼能认、风格统一，符合 G-54 选定的风格（G-51～G-53）。
- **验收条件**：
  - [ ] `src/render/palette.ts` 收拢 `battle-view.ts`、`zombie-frames.ts`、`renderer.ts` 的硬编码颜色与线宽，这三个文件里不再出现 `'#` 颜色字面量。`palette.test.ts` 断言两点：四个扇区颜色两两的色差足够区分；敌人主色与 G-54 背景主色的对比度 ≥ 3:1。
  - [ ] 三种敌人按 §4.3 风格重画。R-S4.2 的剪影要点（体型、头盔、巨盾、断头斧）都在，眩晕、虚弱、闪白按 §4.3 的叠加提示表现，一眼可辨，截图逐一展示。外框不超出现有 layout 区域。
  - [ ] 僵尸按同一风格重画，12 帧姿态表的帧数与语义不变。
  - [ ] 造型参数（描边宽度、阴影偏移等）放进 `tuning.ts`。
  - [ ] `tests/e2e/model_m5_t4.py`：两个视口各截一组改前（基线提交）/ 改后的成对图：三敌各一张，加上僵尸。另出 64 px 高灰度剪影拼图，并测 `drawP95 ≤ 8 ms`。产物放 `acceptance/m5-t4/`。
- **依赖**：无（G-54 已定为 A 哥特木刻，`m5-plan.md` §4.3 已回填）。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。rubric 打分放到 T8 试玩时一起做。

### T5：三波布景、登场横幅、名牌与 UI 样式

- **目标**：三波各有自己的场景，敌人出场有仪式感，转盘与 UI 和新风格统一（G-50 ②、G-52）。
- **验收条件**：
  - [ ] `src/render/backdrop.ts`：给出 Wave 1 教堂外廊、Wave 2 圣银城门、Wave 3 断头台刑场三套布景，按 `battle.wave` 选择，画在战场区内，不进转盘区。
  - [ ] 登场横幅：每波敌人出场时，在战场区显示敌人中文全名和波次（`Wave 1/3` / `Wave 2/3` / `BOSS`）。显示时长放进 `tuning.ts`，不挡 HUD 和声音开关，不影响战局。
  - [ ] 敌人名牌：敌人头顶 HUD 附近显示中文全名，与黄条、白盾条不重叠。
  - [ ] 转盘与唱片、选牌卡、贴片徽章、结算面板改用 palette，样式与 G-54 统一。四色扇区和 R-S4.2 要求的元素都保留。
  - [ ] 扇区显示色改由 `palette.ts` 按 `SectorId` 提供，转盘、选牌卡标签、贴片徽章都读这一份；`src/record/sector.ts` 的 `color` 字段不改（它是锁帧 verify 门文件）。
  - [ ] 矩形计算是纯函数并有单测，包括横幅、名牌和改样式后的选牌卡、徽章、结算面板。两个视口下都在各自区域内，互不重叠。
  - [ ] 调试快照新增 `backdrop`、`waveBanner`（可见性与矩形）。
  - [ ] `GLOSSARY.md`：`战场布景` / `登场横幅` / `敌人名牌` 按本次 grill 写下的写法使用。
  - [ ] `tests/e2e/backdrop_m5_t5.py`：两个视口下，三波各截一张，选牌浮层和结算面板各截一张，并测 `drawP95 ≤ 8 ms`。产物放 `acceptance/m5-t5/`。
- **依赖**：T4 推送后。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。

### T6：动作姿态、标题屏与首局教学提示

- **目标**：敌人和僵尸的每个状态都有看得出的动作；第一次打开页面能看懂怎么玩（G-50 ①③④）。
- **验收条件**：
  - [ ] `src/render/poses.ts`：纯函数，由 `EnemyPhase`、`phaseElapsedMs` 与最近的战斗反馈得出敌人姿态：待机、蓄力、出招、受击、眩晕、死亡，外加 0～1 的进度。僵尸姿态由 `GameState` 与反馈得出：受击、烧断、胜利、战败，其余时间沿用 12 帧行走。单测覆盖每个 `EnemyPhase` 与僵尸的四种姿态。姿态只读战局，不写入。
  - [ ] 新增 `RunPhase` `title`：页面加载后停在标题屏，显示游戏名、一句玩法和“按下开始”，`title` 期间不调用 `tickBattle`、唱片静止。在屏幕任意处按下，或按 Enter / 空格，就进入 `playing`（声音开关按钮与 `M` 键除外），同时启动音频与马达。一键重开回到 `playing`，不回标题屏（§4.1 第 2 条）。
  - [ ] `src/tutorial.ts`：只在首局 Wave 1 出现，分三步提示搓盘、弹反、逆向拔刀。每步由对应的动作事件或战斗反馈推进；任意一步可以点“跳过教学”结束。不暂停、不改写战局；统计照常累计。推进与跳过逻辑是纯函数并有单测。
  - [ ] 标题屏与提示的矩形在两个视口都无裁切、不挡 HUD 与声音开关；调试快照新增 `enemyPose`、`zombiePose`、`tutorialHint`、`uiRects.title`。
  - [ ] `GLOSSARY.md`：`title`（`RunPhase`）、`标题屏`、`教学提示`、`动作姿态` 与本次 grill 写下的写法一致。
  - [ ] `tests/e2e/harness.py` 开局时先经过标题屏；四个现有 e2e 脚本只做适配，仍然通过。
  - [ ] `tests/e2e/content_m5_t6.py`：两个视口各截以下画面，产物放 `acceptance/m5-t6/`：
    - 标题屏；
    - 三步教学提示，加跳过后的画面；
    - 三敌的蓄力与眩晕姿态；
    - 僵尸的胜利与战败姿态。
  - [ ] `content_m5_t6.py` 还要取一段快照序列，证明 `title` 期间战局不变、重开后不回 `title`。
- **依赖**：T5 与 T9 都推送后（`harness.py`）。
- **涉及文件**：见总览。
- **停止点**：过完通用门并推送后停手。

### T7：全量 E2E runner

- **目标**：一条命令跑完 M5 的核心流程，两个视口都留证据（G-63）。
- **验收条件**：
  - [ ] `tests/e2e/run_e2e.py`：两个视口各跑 G-63 的五类流程：
    - 主流程：开局 → 三波 → 两次选牌 → 胜利 → 结算 → 重开 → 再开一局；
    - 战败；
    - 全部静音；
    - 烧断与恢复；
    - 标题屏与教学跳过。
  - [ ] runner 再调用现有的票级脚本：M3～M5 的截图、音效、粒子、重开、削波、建模、布景、内容。
  - [ ] runner 的输出与超时：
    - 输出 `acceptance/m5-e2e/summary.json`：每条流程的结论、耗时，以及失败原因；
    - 关键帧截图放进同一目录；
    - 超时按 G-63：单步 60 s，单脚本 5 min，整体 15 min。
  - [ ] `tests/e2e/requirements.txt` 写 `playwright==1.62.0`。
  - [ ] `TEST_INFRA.md` 的 runner 段落与实际一致：删掉不存在的 360 例与 `test_*.py` 说法，写明安装与运行命令。
  - [ ] 主流程至少有一处从调试快照断言统计：五项统计都 > 0，`creditShown` 为真。
  - [ ] 全量跑一次全绿，`summary.json` 附进 ops issue。
- **依赖**：T6 推送后。
- **涉及文件**：见总览。不改 `src/`。runner 发现产品缺陷时，写进 ops issue 与 M5 里程碑 issue，不在本票修。
- **停止点**：过完通用门并推送后停手。

### T8：手感调优

- **目标**：按用户真机试玩的感受，把表现层手感调到位（G-64）。
- **验收条件**：
  - [ ] 用户在本票写下试玩感受，同时按 G-53 rubric 打分。
  - [ ] agent 把每条感受对应到 `src/tuning.ts` 的参数，回报“参数：旧值 → 新值”列表，只改 `tuning.ts`。
  - [ ] rubric 有任一项 < 4 时，在本票列出原因和对应的票，由用户决定是否另开 `M5-fix`。agent 不自行扩大范围。
  - [ ] 可选第 2 轮，用户说“够了”就停。
- **依赖**：T7 推送后；需要用户在场。
- **涉及文件**：见总览。
- **停止点**：用户确认手感后推送一次，停手。

### T9：Pages 构建、LICENSE 与扫描脚本

- **目标**：游戏在 `/KiroWeen/` 子路径下能完整加载；公开前的扫描工具与许可证就位（G-65～G-67）。
- **验收条件**：
  - [ ] 新增 `vite.config.ts`：`base` 读环境变量 `NJ_BASE`，缺省为 `/`。`package.json` 加 `build:pages`，以 `NJ_BASE=/KiroWeen/` 构建。
  - [ ] `SONG_URL` 与 worklet `addModule` 路径改用 `import.meta.env.BASE_URL` 拼接。`audio-engine.test.ts` 断言 worklet 路径带 base 前缀。
  - [ ] `.github/workflows/pages.yml`：push 到 `main`，或手动触发时，以 `build:pages` 构建并部署到 Pages；仓库为 private 时 job 跳过，不报失败。权限只给 `pages: write`、`id-token: write`、`contents: read`。
  - [ ] `tests/e2e/harness.py` 支持 base 参数。`tests/e2e/base_smoke_m5_t9.py` 对 `/KiroWeen/` 构建的 preview，在两个视口各跑一次开局冒烟，产物放 `acceptance/m5-t9/`：
    - 打完 Wave 1 进选牌；
    - 断言 mp3 与 worklet 响应 200，全程没有 404；
    - 两个视口各截一张图。
  - [ ] 同一脚本支持 `--url <线上地址>`，留给 T12 用。
  - [ ] 根目录 `LICENSE`：MIT，`Copyright (c) 2026 Zuxuan Zhou`。
  - [ ] `scripts/scan-history.mjs`：只用 Node 内置模块，扫 `git rev-list --all` 全部历史里的私钥头、`ghp_` / `gho_` / `github_pat_`、`sk-`、AWS key、`.env` / `*.pem` / `id_rsa` 等文件名，以及高熵的 `key=` / `token=` 赋值。命中时打印“提交 + 路径 + 行号 + 打码后的片段”，不打印原值。`scan-history.test.ts` 用合成文本覆盖每类模式和打码。`package.json` 加 `scan:history`。
  - [ ] `AGENTS.md` 的网络约束改为“除同源 `BASE_URL` 下的音频与 worklet 外不发网络请求”。
- **依赖**：T3 推送后（`audio-engine.ts`）。
- **涉及文件**：见总览。不在本票执行全历史扫描，不改仓库可见性，不启用 Pages 设置；需要用户操作时写 `needs-user`。
- **停止点**：过完通用门并推送后停手。

### T10：最终独立 review（`skill: review`）

- **目标**：提交前由一个干净上下文的 agent 把 M5 的行为改动全看一遍，发现的问题修掉（G-71）。
- **验收条件**：
  - [ ] fresh agent 对 `origin/main..origin/exec/necro-jockey-day3` 做行为 review，产出 `docs/reviews/m5-review.md`，每条发现写明严重度、位置与建议。
  - [ ] 阻塞级与重要级的发现用 `M5-fix:` 修掉，每条附测试。轻微级由用户决定修不修。
  - [ ] 复核 T1～T9 最后一次推送的 CI，每个 job 都是 `success`（G-70）。非 success 的修到 success 为止，或者写 `needs-user`。
  - [ ] 不做第二次 review。
- **依赖**：T8 与 T9 都推送后（T2 早于它们）。
- **涉及文件**：见总览。修复涉及的文件在 review 文档里逐条列出。
- **停止点**：修完并推送一次后停手。

### T11：提交材料

- **目标**：公开前的扫描报告、write-up、视频素材就绪，用户拿来就能录、就能交（G-67～G-69）。
- **验收条件**：
  - [ ] 在 T10 推送后的头提交上跑 `npm run scan:history`。报告写进 `docs/submission/secret-scan.md`：扫描范围（提交数、对象数）、命中数、每条命中的处理建议。有真实敏感命中时写 `needs-user` 停下，不改写历史。
  - [ ] 根目录 `README.md`（英文），内容按 G-69：
    - 玩法与操作；
    - Kiro 的用法，指向 `.kiro/` 与 `verification/`；
    - M1～M5 摘要；
    - credits：`public/audio/LICENSE.md` 的署名原文、工具链；
    - 在线 URL `https://zzzzzzzzzzzzxy.github.io/KiroWeen/`；
    - LICENSE 说明。
  - [ ] `docs/submission/demo-shotlist.md`：≤ 3 分钟的分镜，每段写时长、画面、要展示的机制。`docs/submission/subtitles.srt`：与分镜对齐的中英双语字幕。
  - [ ] `tests/e2e/record_demo_m5_t11.py`：用 `autoscratch` 无头录一段整局，作为兜底素材，放 `acceptance/m5-t11/`。超过 20 MB 时加进 `.gitignore`，只提交本地路径与时长说明。
- **依赖**：T10 推送后。
- **涉及文件**：见总览。
- **停止点**：推送一次后停手，在 ops 写 `needs-user`，等用户真机试玩、同意合 main、转公开。

### T12：线上 URL 冒烟

- **目标**：确认评审能打开的地址真能玩（G-65）。
- **验收条件**：
  - [ ] `pages.yml` 在 `main` 上的部署 run 为 `success`。
  - [ ] `python3 tests/e2e/base_smoke_m5_t9.py --url https://zzzzzzzzzzzzxy.github.io/KiroWeen/` 两个视口都通过，截图和结果贴 ops。
  - [ ] 不提交代码。发现问题时写进 ops，由用户决定是否另开修复票并再合一次 main。
- **依赖**：用户同意合 main → 合并 → 用户转公开 → Pages 部署成功。
- **停止点**：贴完证据后停手。

## 3. 交接看板

1. 风格样张（G-54）已由用户选定 A 哥特木刻，结论在 `m5-plan.md` §4.3。
2. suzy 按本清单在 ops 建 M5 里程碑 issue，以及 T1～T12 十二个 ticket issue，经 Mac 桥 `dispatch` 开 thread。T2 写 `skill: verify`，T10 写 `skill: review`。
3. 开跑顺序：
   - 现在开 T1、T3、T4；
   - T1 推送后开 T2；
   - T3 推送后开 T9；
   - T4 推送后开 T5；
   - T5 与 T9 都推送后开 T6；
   - 之后按依赖图依次开 T7 → T8 → T10 → T11。
4. 合 `main`：T11 推送、用户真机试玩通过，并在 ops 同意后再合（G-72）。之后用户转公开，再开 T12。
5. 用户另需处理：
   - T8 试玩与 rubric 打分；
   - 合 main 同意；
   - 转公开；
   - 视频录制与上传；
   - 提交平台登录与提交；
   - suzy 令牌的 Actions / Checks 读权限。
