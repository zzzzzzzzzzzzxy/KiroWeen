# Necro-Jockey M2 Ticket 拆解清单

> 规格见 [`m2-plan.md`](./m2-plan.md)，术语见根目录 `GLOSSARY.md`。每张 ticket 一个 ops issue、一个 fresh T3 thread（命名 `ops#N — <ticket 标题>`），读计划与前置 ticket 的提交，不继承前置会话。

## 1. 依赖与并行度总览

| Ticket | 一句话目标 | 触及核心文件 | 前置依赖 | 并行性 | 建议执行 / 评审 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| T1 | 战斗底座 + Wave 1 教廷苦修者可玩 | `src/combat/*`（新增）、`src/core/game-state.ts`、`src/render/layout.ts`、`src/main.ts`、`src/render/renderer.ts` | 无 | 起点 | 实现：Kiro / 评审：Codex |
| T2 | Wave 2 圣银重盾卫 | `src/combat/enemy.ts`、`combat-config.ts`、`enemy.test.ts` | T1；M2-Q1 只阻塞一条断言 | 顺序（同文件） | 实现：Kiro / 评审：Codex |
| T3 | Wave 3 断头台处刑官 | 同 T2 | T2 | 顺序（同文件） | 实现：Kiro / 评审：Codex |
| T4 | 敌人渲染与战场 HUD | `src/render/renderer.ts`、`src/render/zombie-frames.ts`、`src/render/battle-view.ts`（可选新增）、`tests/e2e/*.py` | T1 后启动，T3 推送后收尾 | 半并行（与 T2/T3 文件不重叠） | 实现：Kiro / 评审：Codex |
| T5 | 敌人状态机 TLA+ 形式化验证 | `verification/enemy/`（新增）、`verification/run.sh`、`.kiro/skills/verify-enemy-fsm/SKILL.md`（新增） | T1 后启动，T3 推送后收尾 | 半并行（不碰产品代码） | 验证：Kiro / 复核改坏版证据：Codex |

依赖图：

```mermaid
flowchart LR
    T1 --> T2 --> T3
    T1 --> T4
    T3 -. 收尾 .-> T4
    T1 --> T5
    T3 -. 收尾 .-> T5
```

每张 ticket 的通用门：

- [ ] `npm test`、`npm run build` 通过；改到 `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts` 或 `src/config.ts` 时 `npm run verify` 也通过。
- [ ] 代码文件无注释；新出现的名词、状态名、反馈名都在 `GLOSSARY.md` 里，作废写法不出现。
- [ ] 提交签名，信息以 `M2-Tn:` 开头；按 G-14 rebase 后推到 `exec/necro-jockey-day3` 一次。
- [ ] 更新 ops issue：做了什么、还剩什么、阻塞是什么。
- [ ] 遇到 spec 模糊或矛盾：写进 `open-questions.md` 并停在该处，不猜；G-4 的手感初值不算。

所有 ticket 都是 two-way door。

## 2. 逐个 Ticket 草稿（供建 ops issue）

### T1：战斗底座 + Wave 1 教廷苦修者

- **目标**：打开页面就能和教廷苦修者打一局：走近才砍得中，看黄条按停蓝区能弹反，挨锤会掉血，打死它判胜利，被打死判战败。
- **验收条件**：
  - [ ] 第一个提交 `M2-T1: 清理 M1 遗留注释` 只删 `src/**/*.ts` 里的注释，不改任何行为；`// @ts-expect-error` 这类编译指令除外。删完 `npm test`、`npm run build`、`npm run verify` 通过。
  - [ ] 动作事件 `'discharge'` 改名 `'overload'`（`game-state.ts`、`game-state.test.ts`、`main.ts`），`main.ts` 的 `actionCounts.discharge` 随之改为 `actionCounts.overload`；`sfxCounts.overload`、`stats.overloads` 不变；`npm run verify` 通过。快照里的 `equippedPatches` 是贴片作废写法，留给 M3 改，T1 不动。
  - [ ] `src/combat/enemy.ts` 按 `m2-plan.md` §3.1 提供 `createBattle` / `applyPlayerActions` / `tickBattle`，类型名照 design.md §2.3 与 GLOSSARY；常量在 `src/combat/combat-config.ts`。
  - [ ] `layout.ts` 提供 `attackRangePx`（初值 `0.36 * Hz`）与敌人出场位置（`stump.x`），`layout.test.ts` 覆盖。
  - [ ] R-S2.1：僵尸 HP 100，归零进入 `defeat`（G-11）；顺劈、鬼畜电锯、逆向拔刀在 `enemy.x - zombie.x > attackRangePx` 时为 `whiff`：无伤害、无受击闪白、不播命中音；过载尸电爆发在任何距离都命中。
  - [ ] R-S2.2：教廷苦修者 HP 200，`approaching` 到交战距离后每 3.5s 进入 800ms `windup_melee`，满条瞬间在射程内（G-3）则僵尸掉 15；满条瞬间 `isParrying` 为真则完美弹反：免伤、敌人 `stunned` 1500ms 且 `vulnMult = 1.5`、热量立即降 0.30（下限 0）。
  - [ ] G-12：僵尸贴近时敌人被顶后退，敌人永远在僵尸右侧；蓄力中被顶不中断蓄力。
  - [ ] G-6 中与 Wave 1 相关的部分：紫电落在 `approaching` / `idle_ready` / `windup_melee` 时进入 `stunned` 1.0s，`vulnMult = 1.0`，蓄力中的锤取消；已 `stunned` 时不叠加。
  - [ ] 波次：击败教廷苦修者暂时直接进入 `victory`（T2 改为刷 Wave 2）。`victory` / `defeat` 后马达、敌人、输入停住，画布中央一行“胜利”或“战败”。
  - [ ] `main.ts` 接线：动作事件交给 `applyPlayerActions`，`runPhase === 'playing'` 时每帧调 `tickBattle`，按 `BattleFeedback` 飘字、闪白、播音、降热；`resize` 时按比例重算 `enemy.x` 与 `aoeZone.centerX`，保持敌人在僵尸右侧；debug 快照里的 `wave`、`zombie`、`enemy`、`stats.parries` 改读真实值。
  - [ ] 灰盒渲染：敌人矩形取代旧受击桩，位置跟随 `enemy.x`；蓄力进度条（`windup_melee` 与 `windup_aoe` 共用）；敌人 HP / 盾与僵尸 HP 数字；当前 `EnemyPhase` 文字；`aoeZone` 非空时画一条地面色带。精修留给 T4。
  - [ ] `src/combat/enemy.test.ts` 覆盖本节每一条行为（射程内外、紫电无视射程、命中、弹反、走出射程躲开、顶退、麻痹、胜负）。
- **依赖**：无。
- **涉及文件**：`src/combat/enemy.ts`、`src/combat/combat-config.ts`、`src/combat/enemy.test.ts`（新增）；`src/core/game-state.ts`、`src/core/game-state.test.ts`、`src/render/layout.ts`、`src/render/layout.test.ts`、`src/main.ts`、`src/render/renderer.ts`、`src/render/damage-numbers.ts`（飘字落点改跟敌人）；注释清理提交触及 `src/**/*.ts`。
- **停止点**：过完通用门并推送后停手交 review，不做 Wave 2 内容。
- **建议分工**：实现 Kiro；评审 Codex（Spec 轴对照 R-S2.1、R-S2.2、G-3、G-5、G-6、G-11、G-12、G-13；Standards 轴查零注释与术语）。

### T2：Wave 2 圣银重盾卫

- **目标**：击败教廷苦修者后立即迎来圣银重盾卫：白盾在时狂锯只掉 1 滴血，逆向拔刀一刀破盾，破盾后它会吟唱回血，连斩或紫电能打断。
- **验收条件**：
  - [ ] G-2：击败教廷苦修者后立即在出场位置刷出圣银重盾卫，从 `approaching` 开始；僵尸 HP 保留不回血。击败圣银重盾卫暂时进入 `victory`（T3 改为刷 Wave 3）。
  - [ ] R-S2.3 / G-1：HP 380、白盾 100；蓄力锤 800ms、间隔 3.5s、伤害 18，可完美弹反。
  - [ ] 白盾大于 0 时顺劈与鬼畜电锯为 `deflect`：固定 1 点扣 HP，不扣盾，不乘倍率（G-8）。
  - [ ] 逆向拔刀在白盾大于 0 时为 `shatter`：盾清零，进入 `stunned` 800ms，`vulnMult = 1.0`；这一刀是否同时扣 HP 按 M2-Q1 的裁定写断言，未裁定前此条标为阻塞。盾已为 0 时逆向拔刀只造成伤害。
  - [ ] 紫电先扣盾、余量扣 HP；打到盾为 0 算已破盾，但不触发 800ms 僵直（G-8）。
  - [ ] 破盾后每 5.0s 进入 2.5s `channel_heal`，每秒回 20 HP（不超过上限）；本次吟唱累计实际 HP 伤害达到 40 或受到紫电即打断，反馈 `heal_interrupted`；间隔从上一次吟唱结束算起（G-7）。
  - [ ] `channel_heal` 与 `windup_melee` 不重叠，后到点的一方等回到 `idle_ready` 立即执行（G-7）。
  - [ ] `enemy.test.ts` 补 Wave 2 用例，覆盖以上每一条。
- **依赖**：T1（同文件递进）。
- **涉及文件**：`src/combat/enemy.ts`、`src/combat/combat-config.ts`、`src/combat/enemy.test.ts`。不改 `main.ts` 与渲染。
- **停止点**：过完通用门并推送后停手交 review，不做 Wave 3 内容。
- **建议分工**：实现 Kiro；评审 Codex（Spec 轴对照 R-S2.3、G-1、G-2、G-6、G-7、G-8）。

### T3：Wave 3 断头台处刑官

- **目标**：击败圣银重盾卫后迎来 Boss：二连重锤用弹反接，地面红圈必须倒搓走出去，躲过后趁拔锤虚弱期猛攻，打死它就通关。
- **验收条件**：
  - [ ] G-2：击败圣银重盾卫后立即刷出断头台处刑官，从 `approaching` 开始；击败断头台处刑官进入 `victory`（G-11）。
  - [ ] R-S2.4：HP 750；循环二连重锤 → 地面圣火红圈 → 拔锤虚弱期。
  - [ ] 二连重锤：两次 700ms `windup_melee`，每次 18 伤，均可完美弹反；要在射程内才发起；任一锤被弹反后晕 1.5s，醒来接序列下一步（G-9）。
  - [ ] 地面圣火红圈：不看距离，`centerX` 锁定为放下时的 `zombie.x`、`halfWidth = 70`；1000ms `windup_aoe` 后爆燃，`|zombie.x - centerX| <= halfWidth` 则掉 35，`isParrying` 不影响结果（G-10）。紫电落在 `windup_aoe` 只造成伤害，红圈照常爆燃（G-6）。
  - [ ] 拔锤虚弱期：爆燃后 2500ms `vulnerable`，`vulnMult = 1.25`，无攻击；紫电落在 `vulnerable` 只造成伤害、不改状态（G-6）。结束后回 `idle_ready`，在射程内立即开始下一轮（G-9）。
  - [ ] `enemy.test.ts` 补 Wave 3 用例：红圈内按住蓝区也掉 35、倒退出圈无伤、压线算圈内、弹反后序列接续、虚弱期倍率、通关。
  - [ ] 三波连打的整局用例：从 Wave 1 打到 `victory` 一次，从任一波被打死到 `defeat` 一次。
- **依赖**：T2（同文件递进）。
- **涉及文件**：`src/combat/enemy.ts`、`src/combat/combat-config.ts`、`src/combat/enemy.test.ts`。不改 `main.ts` 与渲染。
- **停止点**：过完通用门并推送后停手交 review。
- **建议分工**：实现 Kiro；评审 Codex（Spec 轴对照 R-S2.4、G-2、G-6、G-9、G-10、G-11）。

### T4：敌人渲染与战场 HUD

- **目标**：三波敌人看得清、打得明：每个预警和状态在桌面和手机竖屏上都一眼可读。
- **验收条件**：
  - [ ] 三名敌人用不同的灰盒剪影区分（体型、头盔、巨盾、断头斧），只用 Canvas 2D 图形，不加载图片或字体；不做动作动画（M4）。
  - [ ] 头顶黄条蓄力进度、白盾条、绿光吟唱圈、地面红圈预警与倒计时、敌人与僵尸血条、波次指示（`Wave 1/3`、`Wave 2/3`、`BOSS`）都画出来，数据只读 `BattleState`。
  - [ ] `whiff` 灰色 MISS 小字、`deflect`、`shatter`、`perfect_parry`、`zombie_hit` 有区分得开的飘字或闪白；不新增音效。
  - [ ] 1280×720 与 390×844 下以上元素无裁切、无互相遮挡；两种尺寸各截一张图附在 review 里。
  - [ ] `tests/e2e/data_tier1.py` 等 E2E 数据里的英文漂移名与 `'discharge'` 事件写法对齐 GLOSSARY（只改文字，不新增用例、不搭 runner）。
  - [ ] 不含 `combat-hud.ts`、贴片徽章、结算面板（M4）。
- **依赖**：T1 后启动；Wave 2/3 元素要在 T3 推送后实机确认，所以 T3 推送后收尾。
- **涉及文件**：`src/render/renderer.ts`、`src/render/zombie-frames.ts`、`src/render/battle-view.ts`（可选新增）、`tests/e2e/*.py`。不改 `main.ts`、`src/combat/`；需要的数据 T1 没传到渲染层时，写 `open-questions.md` 停下。
- **停止点**：过完通用门、按 G-14 rebase 到含 T3 的分支并推送后停手交 review。
- **建议分工**：实现 Kiro（agy 只能由用户在 T3 里交互使用）；评审 Codex（Spec 轴对照本节与 R-S4.2 的 Stage 2 部分，附截图）。

### T5：敌人状态机 TLA+ 形式化验证

- **目标**：按 `poteto-verification-brief.md` 的流程，给 `src/combat/enemy.ts` 的敌人状态机上一道形式化验证门，以后改敌人逻辑的 agent 一条命令就能确认没改坏。
- **验收条件**：
  - [ ] 模型忠于代码：每一步对应 `applyPlayerActions` / `tickBattle` 里的一步，变量名用仓库真名（`phase`、`hp`、`shield`、`vulnMult`、`aoeZone`、`healInterruptAccDmg`……）；模型和代码对不上的地方写 `open-questions.md` 停下问。
  - [ ] 性质至少覆盖 `m2-plan.md` §4 的 1、3、4、5、6、7、8；第 2 条（相对位置）如不适合离散建模，在报告里写明由 `enemy.test.ts` 覆盖。
  - [ ] 每个性质都有一个故意改坏的变体并确认 TLC 抓到（没见过它失败的检查不算证明）。
  - [ ] 一条命令能重跑：`npm run verify` 在锁帧之后跑敌人模型，工具版本沿用 `verification/tools.lock`；另有一个 conformance 测试用真实代码跑模型给出的迹。
  - [ ] 项目本地 skill `.kiro/skills/verify-enemy-fsm/SKILL.md`：带 frontmatter，写明覆盖的文件和函数、同步到的提交、怎么跑、怎么分辨真 bug 与建模错误。交接前按 skill 自证一遍：临时改坏能抓到，撤掉后恢复全绿。
  - [ ] Mermaid 状态图 + 大白话报告 `verification/enemy/REPORT.md`：验了什么、用什么工具及原因、边界（浮点与像素距离不在模型里）、发现了什么、没覆盖什么。
  - [ ] 发现现有代码违反性质：反例用代码里的词写进报告与 `open-questions.md`，不放宽性质，不改产品代码。
- **依赖**：T1 推送后开始建模（Wave 1 部分），T3 推送后同步到最终代码收尾。
- **涉及文件**：`verification/enemy/`（新增）、`verification/run.sh`（追加敌人部分）、`.kiro/skills/verify-enemy-fsm/SKILL.md`（新增）。不改 `src/`。
- **工具**：在 Mac 本机跑，TLC 与 Java 沿用锁帧已用的 `tools.lock`；pstack 的 skill 文件需要联网取一次，只用作工具链参考，不进运行时，命令和路径不抄进生成的 skill。
- **停止点**：过完通用门并推送后停手交复核。
- **建议分工**：验证 Kiro；Codex 复核改坏版证据。

## 3. 交接看板

1. 用户裁定 `open-questions.md` 的 M2-Q1（可以在 T1 进行时裁定，T2 开工前需要答案）。
2. suzy 按本清单建 1 个 milestone 跟踪 issue 与 T1–T5 五个 ticket issue（`ops#N`），issue 里记 thread 名。
3. 开跑顺序：T1 → T2 → T3 顺序执行；T1 推送后同时开 T4 与 T5 的 thread；T3 推送后 T4、T5 收尾。
4. 每张 ticket 推送后由不同 agent 在已推分支上做两轴 review；用户真机 feel review 不阻塞下一张。
