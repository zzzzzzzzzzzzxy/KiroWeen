# M3 计划：Stage 3 波间黑胶采样贴片 3 选 1

- 状态：v1，grill 已结束（2026-11-26），待 suzy 建 ops issue 开跑。
- 上游：`requirements.md` / `design.md` 冻结 v1（Stage 3 = R-S3.1～R-S3.2，数值不重议）；术语以根目录 `GLOSSARY.md` 为准；M2 定案 G-1～G-17 见 [`m2-plan.md`](./m2-plan.md)，除 G-2 被 G-18 修改外继续有效。
- 基线：`exec/necro-jockey-day3` 的 `0e26ba1`（M2，已合并 main）。
- Ticket 草稿：[`m3-tickets.md`](./m3-tickets.md)。
- Git 与推送规矩只看根目录 `AGENTS.md`，本计划不重复。
- 截止：2026-12-05 06:00 CST 提交；M3 之后还有 M4（音效 / 特效 / HUD / 结算）、M5（E2E 与加固）、手感调优与提交材料。

## 1. 范围

### 做

- R-S3.1：Wave 1 / Wave 2 被击败后进入 `drafting`，弹出 3 张互不重复的贴片卡片（名称、所属扇区颜色标签、机制效果），点选后挂载、回 30 HP（上限 100）、进入下一波（G-18、G-19）。
- R-S3.2：6 张贴片的机制全部生效（G-20～G-24、G-28）。
- 转盘上的贴片视觉标记：已装备贴片在所属扇区边缘的亮色标识点；双刃链锯片的 7.5 第二条红线；甜点刻度随 `maxHeat` 延伸（G-20）。
- 战斗反馈新增 `dodge`（G-22）。
- 敌人状态机形式化验证同步到 M3 代码，修复锁帧 mutant M3、M6（G-25）。
- 护栏：CI、`check-terms` 脚本、mutant 补丁可用性检查、作废写法改名、`CORRECTIONS.md` 加列（G-26）。

### 明确不做

- HUD 上的已装备贴片小徽章、程序化战斗音效、唱针火花与紫电链粒子、结算统计面板与一键重开（M4）。
- 锁帧验证迁到 `applyDemoRotation`（M5，G-25）。
- 贴片叠加、重复装备、卸下贴片、保底抽牌、URL 指定贴片（G-19）。
- 调整任何冻结数值；修改 `src/core/timeline.ts`、`src/audio/`、`public/scratch-processor.js`、`src/input/` 的行为。
- 新增 npm 包、外部图片或字体、网络请求（同源 `/audio/in-a-heartbeat.mp3` 除外）。
- agent-workflow / ops 的流程类 retro 项（P0-1、P1-2 规则部分、P1-3、P1-4、P2-2），由 suzy 另开 issue（G-26）。

## 2. Grill 定案

验收引用写 `G-x`，编号接 M2。

| 编号 | 问题 | 定案 |
| :--- | :--- | :--- |
| G-18 | 波间选牌期间战斗怎么停（R-S3.1 只写“战斗暂停、马达停止”） | 敌人 HP 归零（Wave 1 / Wave 2）后下一名敌人不立即出场，`RunPhase` 进入 `drafting`。进入时强制松手、马达停住、唱片角度保持；热量清零、结束肌腱烧断、清掉逆向拔刀的已深入第 8 格标记。`drafting` 期间唱片不可抓，只有点卡片有效。选中后僵尸回 30 HP（上限 100），下一名敌人按 G-2 从出场位置以 `approaching` 刷出，回到 `playing`、马达恢复。G-2 的“立即刷出下一波”在 M3 改为“选完牌后刷出”。（2026-11-26 用户采纳推荐答案） |
| G-19 | 两次选牌各出哪 3 张 | 每次从尚未装备的贴片中随机抽 3 张、互不重复（第一次 6 抽 3，第二次剩余 5 抽 3）；同一张贴片一局至多装备一次，一局最多 2 张。抽牌函数接收随机数源参数，游戏传 `Math.random`，测试传固定序列。无保底、无扇区配比，等概率。不做 URL 指定贴片的 debug 入口。（2026-11-26 用户采纳推荐答案） |
| G-20 | 甜点区上限（requirements R-S1.3 写 `[0.75, 0.99]`，design §2.2 写 `< heatMax`） | 甜点区为 `0.75 <= heat < maxHeat`，以 design 与现有代码为准；requirements 的 0.99 视为上限 1.0 时的写法。装备超导尸油后甜点区延伸到 1.2 之前，温度环甜点刻度随 `maxHeat` 一起画。（2026-11-26 用户采纳推荐答案） |
| G-21 | 贴片伤害倍率怎么叠、管哪些动作 | 全部相乘：`baseDamage × ripDamageMult × 蓄势倍率 × highHeatDamageMult × vulnMult`。超导尸油的 +50% 只作用于顺劈、鬼畜电锯、逆向拔刀，紫电与交界电弧不吃；以该次动作发生时的 `heat >= 0.5` 判定。弹刀固定 1 点不吃任何倍率（G-8）。破盾那一刀按 G-16 扣 HP 时乘全部倍率。倒刺夺魂钩：逆向拔刀每次实际造成伤害（含破盾那一刀）恢复僵尸 12 HP，上限 100；空挥不回。（2026-11-26 用户采纳推荐答案） |
| G-22 | 反冲弹簧靴的躲开判定与蓄势消耗 | 躲开蓄力重锤：开始蓄力时僵尸在射程内（敌人记 `windupStartedInRange`）且满条瞬间不在射程内；开始蓄力时就不在射程内的不算。躲开地面圣火红圈：爆燃瞬间僵尸在圈外，不论走出方向。完美弹反不算躲开。新增战斗反馈 `dodge`，不论是否装备都发出；只有装备反冲弹簧靴时 `dodge` 才给蓄势（`dodgeCritReady`）。蓄势只存 1 层、不叠加、不过期，由下一次实际命中的顺劈或逆向拔刀（含破盾那一刀）消耗并 ×3；鬼畜电锯不吃也不消耗，空挥不消耗。进入 `drafting` 时清掉。（2026-11-26 用户采纳推荐答案） |
| G-23 | 带电铁处女：弹反后的免费紫电与热量 | 完美弹反时不降热，`heat` 设为 0.85 并保持（免费紫电不清零热量），随后自动结算一次 `overload`（45 伤）。敌人此时已在弹反 `stunned`，按 G-6 不叠加、不刷新，只造成伤害（`× vulnMult` 1.5）。免费紫电与普通紫电规则相同：先扣盾、打断吟唱、计入紫电次数。肌腱烧断期间弹反：热量不充能、烧断继续，免费紫电照放。（2026-11-26 用户采纳推荐答案） |
| G-24 | 交界电弧的伤害规则 | 按闪电类处理：不受射程限制，`15 × vulnMult`，不吃高温增伤（G-21）。白盾在时先扣盾、余量扣 HP（同 G-8 紫电）；打到盾为 0 算已破盾、开始回血循环，不触发 800ms 僵直。不麻痹、不改变敌人状态。对吟唱回血只计入伤害累计（满 40 打断），不像紫电那样立即打断。肌腱烧断期间照常触发。正反向越过 9.0 都算，沿用现有 120ms 冷却；同一次越线触发了紫电则不另算交界电弧。（2026-11-26 用户采纳推荐答案） |
| G-25 | M3 的形式化验证范围 | 单开一张半并行验证 ticket：敌人状态机模型同步到 M3 代码，新增性质（`drafting` 期间战局不变、每次蓄力至多一次结算且只有命中 / 弹反 / 躲开三种结果、蓄势至多 1 层等），每条新性质配改坏版。同一 ticket 修复锁帧 mutant M3、M6 补丁，并在 `verify-lock-frame` skill 与锁帧报告里写明只覆盖 `applyRotation`、实际运行路径 `applyDemoRotation` 不在覆盖内。锁帧验证迁到 `applyDemoRotation`（含 7.5 判定线与交界电弧冷却）留到 M5。（2026-11-26 用户采纳推荐答案） |
| G-26 | M2 retro 准备项（ops#19 / ops#20）的去向 | 进 KiroWeen M3-T0 护栏 ticket：P0-2 CI（push `exec/**` 与 `main` 跑 `npm ci`、`npm test`、`npm run build` 与检查脚本；`verify` 只在 `main` 或手动触发；Actions 额度由用户在 GitHub 设置确认）、P1-5 `scripts/check-terms.mjs`（零注释 + GLOSSARY 作废写法，带白名单，进 `npm test`；同 ticket 把 `equippedPatches` / `hudPatches` 与 4 个 `Patch #N` 测试名改掉）、P1-1 mutant 补丁 `git apply --check` 检查（锁帧 M3、M6 由验证 ticket 重生成，在那之前该检查在 CI 里允许失败）、P1-2 的仓库部分（`CORRECTIONS.md` 补分类列与次数列）。本次 grill 直接做：P1-6 `AGENTS.md` 指针更新到 M3 并补 `verify-enemy-fsm` 门。交 suzy 在 agent-workflow / ops 另开 issue、不进 M3 ticket：P0-1 阻塞广播、P1-2 的规则部分（交活模板“纠正：”一行，规则 B）、P1-3 取证硬超时写进 `skills/implement`（M3 涉及截图的 ticket 在验收里写明单步 60s、整体 5min 超时即报红停下）、P1-4 执行记录核对、P2-2 首条消息不抄验收条件。（2026-11-26 用户采纳推荐答案） |
| G-27 | M3 的 ticket 拆分 | T0 护栏、T1 选牌底座、T2 贴片战斗效果、T3 接线与选牌浮层、T4 验证同步，依赖与并行度见 [`m3-tickets.md`](./m3-tickets.md)。T1、T2 改变敌人行为时，可以只改 `verification/enemy/conformance.test.ts` 里重放迹的代码让 `npm test` 保持全绿（例如波次之间插入选牌），TLA+ 模型留给 T4，改动写进各自 ops issue。HUD 贴片徽章仍属 M4，M3 只做转盘上的贴片标记；卡片排版、文案与选牌后进入下一波的过渡时长按 G-4 作手感初值。（2026-11-26 用户采纳推荐答案） |
| G-28 | 每张贴片的所属扇区（卡片颜色标签与转盘标记位置） | 双刃链锯片、倒刺夺魂钩、超导尸油归 `attack`；反冲弹簧靴归 `move`；带电铁处女归 `parry`；交界电弧贴片归 `discharge`，转盘标记点画在 9.0 线上。（2026-11-26 用户采纳推荐答案） |

## 3. 测试切面

### 3.1 主切面：`src/combat/` 的纯函数接口

M3 的规则验收全部在 `src/combat/` 的纯函数上完成，沿用 M2 的三个入口，并新增两个模块级入口。`src/combat/` 仍不引用 DOM、Canvas、音频或 `main.ts`。

| 入口 | 输入 | 输出 |
| :--- | :--- | :--- |
| `createBattle(arena, rng?)` | M2 的 `arena`；`rng` 是 `() => number`，缺省 `Math.random`（G-19） | `BattleState`，新增已装备贴片列表、当前选牌候选（非选牌时为空）、蓄势 `dodgeCritReady` |
| `applyPlayerActions(battle, events, zombie, nowMs)` | M2 输入；`zombie` 只读视图新增 `heat`（G-21 高温判定） | `BattleFeedback[]` |
| `tickBattle(battle, dtMs, zombie, nowMs)` | 同上 | `BattleFeedback[]` |
| `chooseSplice(battle, spliceId)`（新增） | 当前候选中的一个 `SpliceId` | `BattleFeedback[]`；装备、回 30 HP、刷出下一名敌人（G-18） |
| `roguelike.ts`：`drawSpliceChoices(equipped, rng)`、`computeModifiers(equipped)`（新增） | 已装备列表与随机数源 | 3 个候选 `SpliceId`；`SpliceModifiers` |

- `SpliceModifiers` 字段照 design.md §2.4。`game-state.ts` 现有的 `DemoModifiers` 保留为转盘需要的字段子集，`SpliceModifiers` 在结构上必须能直接传给它。
- 选牌期间 `applyPlayerActions` 与 `tickBattle` 不改变 `BattleState`（G-18）。
- 战斗规则只写在 `src/combat/`。`main.ts` 只做接线：收到 `perfect_parry` 后按反馈里的数值降热或设定热量（带电铁处女，G-23），把 `computeModifiers` 的结果交给转盘，进入 `drafting` 时调用 `game-state.ts` 的选牌清理函数（强制松手、热量清零、结束烧断、清已深入第 8 格标记）。
- 新增常量放 `src/combat/combat-config.ts` 或 `src/config.ts`（转盘侧）。

### 3.2 回归切面

- `npm test`：现有 100 个测试 + 新增 `roguelike.test.ts` 与 `enemy.test.ts` 的 M3 用例 + T0 的检查脚本。
- `npm run verify`：锁帧与敌人模型。改到 `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts`、`src/config.ts` 锁帧常量，或 `src/combat/enemy.ts`、`combat-config.ts`、`layout.ts` 的 `attackRangePx` / `enemySpawnX` 时必须跑。
- CI（T0 之后）：push 到 `exec/**` 自动跑 `npm test` 与 `npm run build`。
- 人工试玩：用户真机 feel review，不阻塞下一个 ticket。

## 4. 状态约束（T4 的性质候选，也是自查核对点）

M2 `m2-plan.md` §4 的 8 条继续成立，新增：

1. `drafting` 只在 Wave 1 / Wave 2 被击败后出现；`drafting` 期间 `BattleState` 不因 `applyPlayerActions` / `tickBattle` 改变（G-18）。
2. 一局至多两次选牌、至多装备 2 张，已装备列表无重复；每次候选是 3 张互不重复且未装备的贴片（G-19）。
3. `chooseSplice` 之后：僵尸 HP = `min(100, 原 HP + 30)`，下一名敌人在出场位置、处于 `approaching`（G-18）。
4. 每次 `windup_melee` 至多结算一次，结果只有命中扣血、完美弹反、`dodge`、开始蓄力时就不在射程内的落空四种之一；每次红圈爆燃结果只有命中与 `dodge` 两种（G-22）。
5. 蓄势至多 1 层；只有装备反冲弹簧靴时才可能为真；只被实际命中的顺劈或逆向拔刀消耗（G-22）。
6. 交界电弧对吟唱回血按累计伤害计入，累计满 40 才打断并改变 `phase`，其余情况不改变敌人 `phase`，且绝不进 `stunned`（G-24）。
7. 带电铁处女的免费紫电在弹反 `stunned` 上不叠加、不刷新（G-6、G-23）。

## 5. 验收编号对照

| 编号 | 落在哪张 ticket |
| :--- | :--- |
| G-26 KiroWeen 部分 | T0 |
| R-S3.1 规则部分、G-18（战局侧）、G-19 | T1 |
| R-S3.2 战斗侧、G-21、G-22、G-23（战局侧）、G-24 | T2 |
| R-S3.1 浮层与交互、R-S3.2 转盘侧（双红线、甜点刻度、`maxHeat`、`backstepMult`、交界电弧发出）、G-18（`main.ts` / `game-state.ts` 侧）、G-20、G-23（热量设定）、G-28、贴片转盘标记；1280×720 与 390×844 无裁切 | T3 |
| §4 状态约束、G-25 | T4 |

## 6. 遗留问题

- 无悬空问题。`open-questions.md` 没有 M3 条目。
- 需要用户在 GitHub 上做的：确认 KiroWeen 私有仓库的 Actions 额度（G-26，ops#19 已拍板由用户确认）。
