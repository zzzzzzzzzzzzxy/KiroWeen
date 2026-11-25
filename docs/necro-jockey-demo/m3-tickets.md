# Necro-Jockey M3 Ticket 拆解清单

> 规格见 [`m3-plan.md`](./m3-plan.md)，术语见根目录 `GLOSSARY.md`，Git 规矩见根目录 `AGENTS.md`。每张 ticket 一个 ops issue、一个经 Mac 桥 `dispatch` 开出的 fresh T3 thread（标题 `ops#N — <ticket 标题>`）。首条消息只给 issue 链接、分支和停止点，验收条件以 ops issue 为准（retro P2-2）。执行按 ops#20：Kiro，Sonnet 5.5 High。

## 1. 依赖与并行度总览

| Ticket | 一句话目标 | 触及核心文件 | 前置依赖 | 并行性 |
| :--- | :--- | :--- | :--- | :--- |
| T0 | 护栏：CI、检查脚本、作废写法改名 | `.github/workflows/ci.yml`、`scripts/`、`package.json`、`src/main.ts`（只改名）、`src/core/game-state.test.ts`（只改测试名）、`CORRECTIONS.md` | 无 | 起点，与 T1 并行（文件不重叠） |
| T1 | 选牌底座：战局暂停、抽牌、选中后进下一波 | `src/combat/roguelike.ts`（新）、`roguelike.test.ts`（新）、`enemy.ts`、`combat-config.ts`、`enemy.test.ts`、`verification/enemy/conformance.test.ts`（只改重放代码） | 无 | 起点 |
| T2 | 6 张贴片的战斗侧效果 | `src/combat/enemy.ts`、`combat-config.ts`、`enemy.test.ts`、`roguelike.ts`（如需补修正器字段）、`verification/enemy/conformance.test.ts`（只改重放代码） | T1 | 顺序（同文件） |
| T3 | 接线、选牌浮层与转盘贴片标记 | `src/main.ts`、`src/core/game-state.ts`、`game-state.test.ts`、`src/render/splice-picker.ts`（新）、`turntable-view.ts`、`renderer.ts` | T0、T1 推送后开始；T2 推送后收尾 | 半并行（与 T2 文件不重叠） |
| T4 | 形式化验证同步 | `verification/enemy/`、`verification/lockframe/mutants/M3.patch`、`M6.patch`、`verification/lockframe/REPORT.md`、`.kiro/skills/verify-enemy-fsm/SKILL.md`、`.kiro/skills/verify-lock-frame/SKILL.md` | T1 推送后开始；T2 推送后收尾 | 半并行（不碰 `src/`） |

```mermaid
flowchart LR
    T0 --> T3
    T1 --> T2
    T1 --> T3
    T2 -. 收尾 .-> T3
    T1 --> T4
    T2 -. 收尾 .-> T4
```

每张 ticket 的通用门：

- [ ] `npm test`、`npm run build` 通过；触及 `AGENTS.md` 列出的验证覆盖文件时 `npm run verify` 也通过。T0 推送后 CI 在 `exec/necro-jockey-day3` 上为绿。
- [ ] 代码文件无注释；新名词、状态名、反馈名都在 `GLOSSARY.md` 里，作废写法不出现（T0 之后由 `npm test` 里的检查拦）。
- [ ] 提交签名，信息以 `M3-Tn:` 开头；按 `AGENTS.md` rebase 后推到 `exec/necro-jockey-day3` 一次。
- [ ] ops issue 写进度三栏、Review 栏和桥回报，桥回报带一行“纠正：无 / 已记 `CORRECTIONS.md` 第 N 行”。
- [ ] 遇到 spec 模糊或矛盾：写进 `open-questions.md` 停下；如果是“现有代码违反性质 / 会卡死”，同时在 M3 里程碑 issue（ops#20）和动同一文件的 ticket issue 下留言（retro P0-1）。G-4 类手感初值不算。

所有 ticket 都是 two-way door。

## 2. 逐个 Ticket 草稿（供建 ops issue）

### T0：护栏

- **目标**：推到执行分支就有机器替人检查测试、构建、零注释、术语和改坏版补丁。
- **验收条件**：
  - [ ] `.github/workflows/ci.yml`：push 到 `exec/**` 与 `main` 时跑 `npm ci`、`npm test`、`npm run build`；`npm run verify` 只在 push 到 `main` 或 `workflow_dispatch` 时跑（装 Java，jar 按 `verification/tools.lock` 取）。不新增 npm 包。
  - [ ] `scripts/check-terms.mjs`：扫 `src/`、`tests/`、`verification/**/*.ts`，报零注释违例（`//`、`/* */`，`// @ts-expect-error` 类编译指令与字符串里的 URL 除外）和 `GLOSSARY.md` 作废写法栏里的词；带白名单（至少 `SectorId` `'discharge'`）。接进 `npm test`（例如作为一个 vitest 用例或 `pretest`）。
  - [ ] 作废写法改名：`main.ts` 调试快照 `equippedPatches` → `equippedSplices`、`uiRects.hudPatches` → `uiRects.hudSplices`；`game-state.test.ts` 里 4 个 `Patch #N` 测试名改成对应贴片中文全名或 `SpliceId`。只改名，不改行为。`tests/e2e/` 里如有引用同步改。
  - [ ] `scripts/check-mutants.mjs`（或同类）：对 `verification/*/mutants/*.patch` 逐个 `git apply --check`。CI 里单独一步；在 T4 推送前这一步允许失败（`continue-on-error`），T4 负责改成必须通过。
  - [ ] `CORRECTIONS.md` 表头加“分类”（机械 / 判断）与“次数”两列，现有说明同步一句规则 B：机械类纠正当场变检查，判断类 ≥2 次升格。
  - [ ] 改坏版自证：临时加一行注释和一个作废写法，`npm test` 变红；撤掉恢复全绿。输出附进 ops issue。
- **依赖**：无。
- **涉及文件**：见总览。不改其他 `src/` 行为。
- **停止点**：过完通用门、CI 首跑结果附进 issue 后停手。私有仓库 Actions 额度如果用尽或要求付费：写 `needs-user` 停下，不改仓库设置。

### T1：选牌底座

- **目标**：打死 Wave 1 / Wave 2 后战局停在选牌，给出 3 张候选，选中后回血并刷出下一波；全部能用纯函数测试。
- **验收条件**：
  - [ ] `src/combat/roguelike.ts`：6 个 `SpliceId` 与中文全名、所属扇区（G-28）、卡片效果文案；`drawSpliceChoices(equipped, rng)` 从未装备的贴片里抽 3 张互不重复（G-19）；`computeModifiers(equipped)` 按 design.md §2.4 返回 `SpliceModifiers`，未装备时是默认值。
  - [ ] `createBattle(arena, rng?)`，缺省 `Math.random`。
  - [ ] G-18（战局侧）：Wave 1 / Wave 2 HP 归零后发 `wave_cleared`，不刷出下一名敌人，战局进入选牌并给出候选；同一次 `applyPlayerActions` 里剩余事件不打到任何敌人，同一次 `tickBattle` 剩余时间不推进。Wave 3 归零照旧 `victory`。
  - [ ] 选牌期间 `applyPlayerActions` / `tickBattle` 不改变 `BattleState`。
  - [ ] `chooseSplice(battle, spliceId)`：只接受当前候选；装备、僵尸 HP `min(100, hp + 30)`、在出场位置刷出下一名敌人（`approaching`），清空候选；非选牌时或不在候选里的 id 不改变状态。
  - [ ] `roguelike.test.ts`：固定随机序列下抽牌结果可复现、3 张互不重复、不含已装备；6 张各自的 `computeModifiers` 值。`enemy.test.ts`：上面每一条，以及三波连打到 `victory` 的整局用例改成中间两次选牌。
  - [ ] `verification/enemy/conformance.test.ts` 若因波次暂停变红，只改重放代码（波次间调用 `chooseSplice`），不动 TLA+ 模型；改动写进 ops issue 交给 T4。
- **依赖**：无。
- **涉及文件**：见总览。不改 `main.ts`、`game-state.ts`、渲染。
- **停止点**：过完通用门（含 `npm run verify`）并推送后停手，不做贴片效果。

### T2：贴片战斗效果

- **目标**：6 张贴片里落在战斗结算上的效果全部按 G-21～G-24 生效。
- **验收条件**：
  - [ ] 战斗结算读 `computeModifiers(battle 的已装备贴片)`；`applyPlayerActions` 的 `zombie` 视图带 `heat`。
  - [ ] G-21：伤害 `baseDamage × ripDamageMult × 蓄势倍率 × highHeatDamageMult × vulnMult`；高温 +50% 只作用于顺劈、鬼畜电锯、逆向拔刀，以动作发生时 `heat >= 0.5` 判定；弹刀固定 1 点；破盾那一刀乘全部倍率；倒刺夺魂钩逆向拔刀实际造成伤害（含破盾）回 12 HP，上限 100，空挥不回。
  - [ ] G-22：敌人记 `windupStartedInRange`；蓄力重锤满条落空且开始蓄力时在射程内、或红圈爆燃时僵尸在圈外，发 `dodge`；完美弹反不算。装备反冲弹簧靴时 `dodge` 置蓄势（单层）；下一次实际命中的顺劈或逆向拔刀 ×3 并消耗；鬼畜电锯与空挥不消耗；进入选牌时清掉。
  - [ ] G-23：装备带电铁处女时 `perfect_parry` 反馈带“设定热量 0.85”（非烧断期间）而不是降 0.30，随后同一次结算里按普通紫电规则对敌人结算一次 `overload`：先扣盾、打断吟唱、在弹反 `stunned` 上不叠加不刷新。烧断期间不带热量设定，紫电照放。
  - [ ] G-24：装备交界电弧贴片时 `seam_arc` 造成 `15 × vulnMult`，无射程限制，不吃高温增伤；白盾先扣盾、余量扣 HP，打到 0 开始回血循环但不僵直；不改变 `phase`；对吟唱只计入伤害累计。未装备时 `seam_arc` 仍不造成伤害。
  - [ ] `enemy.test.ts` 覆盖以上每一条，含两两组合各一例（例如倒刺夺魂钩 + 蓄势、超导尸油 + 倒刺夺魂钩）。M2 里“seam_arc 不造成伤害”的用例改成“未装备时不造成伤害”。
  - [ ] `conformance.test.ts` 规则同 T1。
- **依赖**：T1（同文件递进）。
- **涉及文件**：见总览。不改 `main.ts`、`game-state.ts`、渲染。
- **停止点**：过完通用门（含 `npm run verify`）并推送后停手。

### T3：接线、选牌浮层与转盘贴片标记

- **目标**：真机上打完 Wave 1 弹出 3 张看得清的卡片，点一张就生效进 Wave 2；装上的贴片在转盘上看得见、手感上摸得到。
- **验收条件**：
  - [ ] G-18（`main.ts` / `game-state.ts` 侧）：收到进入选牌的结果后 `RunPhase` 进入 `drafting`，强制松手、马达停、唱片角度不变；`game-state.ts` 新增选牌清理函数（热量清零、结束烧断、清已深入第 8 格标记）；`drafting` 期间唱片不可抓、`wheel` 不生效，只有点卡片有效；选中调用 `chooseSplice`，回到 `playing`、马达恢复。
  - [ ] `src/render/splice-picker.ts`：Canvas 内 3 张卡片，每张显示中文全名、所属扇区颜色标签（G-28）、机制效果；点击 / 触摸命中检测；布局与文案按 G-4 取初值。
  - [ ] 修正器接线：`computeModifiers` 结果传给 `applyDemoRotation` / `tickMotor`（`hasSecondSawLine`、`backstepMult`、`seamArcEnabled`、`maxHeat`）和转盘视图。
  - [ ] G-23 热量侧：`game-state.ts` 新增设定热量函数（烧断期间不生效）；`main.ts` 按 `perfect_parry` 反馈降热或设定热量。
  - [ ] 转盘标记：已装备贴片在所属扇区边缘的亮色标识点（交界电弧贴片画在 9.0 线上）；双刃链锯片显示 7.5 第二条红线；温度环甜点刻度画到 `maxHeat`（G-20）。
  - [ ] 调试快照：`draftChoices`、`equippedSplices`、`uiRects.draftCards`、`zombie.dodgeCritReady`、`actionCounts.evadeBuff` 改读真实值。
  - [ ] `game-state.test.ts` 覆盖新增的两个函数。
  - [ ] 1280×720 与 390×844 各截一张选牌浮层图和一张装备 2 张贴片后的战斗图，附进 ops issue，无裁切无遮挡。截图脚本单步 60s、整体 5min 硬超时，超时即判失败、停下写 issue，不当作脚本问题重跑绕过（retro P1-3）。
  - [ ] 不做 HUD 贴片徽章、音效、粒子、结算面板（M4）。
- **依赖**：T0（`main.ts` 改名）与 T1 推送后开始；T2 推送后按 `AGENTS.md` rebase、实机确认 6 张效果再收尾。
- **涉及文件**：见总览。需要的战斗数据 T1 / T2 没给出时写 `open-questions.md` 停下，不改 `src/combat/`。
- **停止点**：过完通用门（含 `npm run verify`，因为改了 `game-state.ts`）并推送后停手，等用户试玩。

### T4：形式化验证同步

- **目标**：`npm run verify` 重新对 M3 的敌人代码说真话，锁帧验证的覆盖边界写清楚。
- **验收条件**：
  - [ ] 敌人模型同步到 T2 推送后的 `src/combat/enemy.ts`：加入选牌暂停、`chooseSplice`、`dodge`、`windupStartedInRange`、蓄势、交界电弧伤害、带电铁处女的免费紫电；变量名用仓库真名。模型与代码对不上写 `open-questions.md` 停下。
  - [ ] 性质覆盖 `m3-plan.md` §4 新增的 1～7（不适合离散建模的写明由哪个测试覆盖），M2 的性质继续通过。
  - [ ] 每条新性质一个改坏版，TLC 抓到；`npm run verify` 一条命令重跑；conformance 测试按新模型重放（接手 T1 / T2 对重放代码的改动）。
  - [ ] 锁帧 mutant `M3.patch`、`M6.patch` 按当前代码重新生成，`git apply --check` 全部通过；T0 的 CI 补丁检查改成必须通过。
  - [ ] `verify-lock-frame` skill 与 `verification/lockframe/REPORT.md` 写明：只覆盖 `applyRotation`，实际运行路径 `applyDemoRotation` 不在覆盖内，迁移留到 M5；同步到的提交更新。
  - [ ] `verify-enemy-fsm` skill 与 `verification/enemy/REPORT.md` 更新覆盖函数、同步提交、新性质；交接前按 skill 自证一遍：临时改坏能抓到，撤掉恢复全绿。
  - [ ] 发现现有代码违反性质：反例用代码里的词写进报告与 `open-questions.md`，按通用门第 5 条广播，不放宽性质、不改 `src/`。
- **依赖**：T1 推送后开始建模，T2 推送后收尾。
- **涉及文件**：见总览。不改 `src/`；改 CI 补丁检查那一步是 T0 文件里的一行，例外允许。
- **停止点**：过完通用门并推送后停手。

## 3. 交接看板

1. `open-questions.md` 无 M3 阻塞项；用户需在 GitHub 设置确认 Actions 额度（T0 首跑前）。
2. suzy 按本清单在 ops 建 T0～T4 五个 ticket issue，挂到里程碑 ops#20；经 Mac 桥 `dispatch` 开 thread（provider `kiro`）。
3. 开跑顺序：T0 与 T1 同时开；T1 推送后开 T2、T4；T0 与 T1 都推送后开 T3；T2 推送后 T3、T4 收尾。
4. 里程碑合并 main 按 ops#19 拍板：用户试玩确认 + 门全绿 + suzy 核对，不另做独立评审。
5. retro 流程类项（P0-1、P1-2 规则部分、P1-3、P1-4、P2-2）由 suzy 在 agent-workflow / ops 另开 issue（G-26）。
