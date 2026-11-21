# M2 计划：Stage 2 真战场与 3 波敌人 AI

- 状态：v1，grill 已结束（2026-11-21），待建 ops issue 开跑。
- 上游：`requirements.md` / `design.md` 冻结 v1（Stage 2 = R-S2.1～R-S2.4，数值不重议）；术语以根目录 `GLOSSARY.md` 为准。
- 基线：`exec/necro-jockey-day3` 的 `6b44f46`（M1）。
- Ticket 草稿：[`m2-tickets.md`](./m2-tickets.md)。

## 1. 范围

### 做

- R-S2.1：僵尸 HP 100、归零战败；顺劈、鬼畜电锯、逆向拔刀只在射程内命中，射程外是空挥；过载尸电爆发不受射程限制。
- R-S2.2：Wave 1 教廷苦修者，蓄力重锤与完美弹反。
- R-S2.3：Wave 2 圣银重盾卫，白盾、弹刀、破盾、吟唱回血与打断。
- R-S2.4：Wave 3 断头台处刑官，二连重锤、地面圣火红圈、拔锤虚弱期。
- 三波顺序出场（G-2），胜负收场（G-11）。
- 敌人与战场 HUD 的灰盒渲染：敌人位置与剪影、黄条蓄力、白盾条、绿光吟唱、红圈预警倒计时、敌人与僵尸血条、波次指示。
- 敌人状态机的 TLA+ 形式化验证门（T5）。
- 两项 M1 遗留整理：清掉 M1 代码注释；动作事件 `'discharge'` 改名 `'overload'`。

### 明确不做

- 波间选牌、黑胶采样贴片的任何效果（M3）。`'seam_arc'` 事件在 M2 不产生伤害；`windupStartedInRange` 与 `dodgeCritReady` 不做。
- 程序化战斗音效、唱针火花与紫电链粒子、差异化剪影动作反馈、`combat-hud.ts`、结算统计面板与一键重开（M4）。
- 多个敌人同屏、调整任何冻结数值。
- 修改 `src/core/timeline.ts`、`src/audio/`、`public/scratch-processor.js`、`src/input/` 的行为（T1 只删这些文件里的注释）。
- 新增 npm 包、外部图片或字体、网络请求（同源 `/audio/in-a-heartbeat.mp3` 除外）。

## 2. Grill 定案（冻结计划未写死的细节）

2026-11-21 用户逐条确认。验收引用写 `G-x`。

| 编号 | 问题 | 定案 |
| :--- | :--- | :--- |
| G-1 | 圣银重盾卫蓄力锤的蓄力时长与攻击间隔 | 蓄力 800ms、间隔 3.5s，沿用 Wave 1；伤害 18 照冻结值。 |
| G-2 | M2 范围内的波次过渡 | 敌人 HP 归零后立即在战场右侧刷出下一波，新敌人从 `approaching` 开始，中间不停顿；僵尸 HP 跨波保留、不回血（选牌回血是 M3）。 |
| G-3 | 敌人近战命中的距离判定 | 满条瞬间按距离判定：`enemy.x - zombie.x <= attackRangePx` 才命中，敌人近战射程与僵尸攻击射程用同一个 `attackRangePx`；蓄力期间敌人不主动移动（被僵尸顶退见 G-12），满条前走出射程即完全躲开。只看满条瞬间的距离，不看开始蓄力时是否在射程内；`PROJECT.md` 里的 `windupStartedInRange` 属于 M3 反冲弹簧靴的躲避判定，M2 不用。 |
| G-4 | 冻结计划只给量级的手感数值 | 敌人移速、交战距离、`attackRangePx` 的 0.36 系数等由实现方取合理初值，集中放在配置常量里，试玩时再调；这些初值不写进 `open-questions.md`。 |
| G-5 | 三种 `stunned` 的易伤倍率 | 只有弹反眩晕（1500ms）带 ×1.5 易伤；紫电麻痹（1.0s）与破盾僵直（800ms）均为 ×1.0。 |
| G-6 | 紫电麻痹能打断哪些状态 | 落在 `approaching` / `idle_ready` / `windup_melee` / `channel_heal` 时进入 `stunned`：蓄力中的锤取消、不造成伤害，吟唱按冻结规则打断。落在 `windup_aoe` / `vulnerable` / `stunned` 时只造成伤害、不改变状态，红圈一旦放下到点必爆燃。已在 `stunned` 时再来眩晕类效果不叠加、不刷新。 |
| G-7 | 圣银重盾卫破盾后挥锤与回血的先后 | 破盾后照常每 3.5s 挥锤、每 5.0s 吟唱；两者不重叠，一个到点时另一个正在进行，则等敌人回到 `idle_ready` 后立即执行。吟唱间隔从上一次吟唱结束（完成或被打断）算起。打断计数只算本次吟唱期间实际扣到 HP 的伤害（倍率后），每次吟唱从 0 重计。 |
| G-8 | 紫电与白盾 | 紫电 45 伤先扣盾、余量扣 HP。紫电把盾打到 0 也算已破盾，开始回血循环，但不触发 800ms 破盾僵直（紫电自带的 1.0s 麻痹照常）。盾已为 0 时逆向拔刀只造成伤害、不追加僵直。弹刀的 1 点固定，不乘易伤倍率。 |
| G-9 | 断头台处刑官的循环细节 | 二连重锤中任一锤被弹反：晕 1.5s 后接序列下一步，不重来（弹反第 1 锤后接第 2 锤，弹反第 2 锤后接红圈）。二连重锤要在射程内才发起，否则先 `approaching`；红圈不看距离，直接放在僵尸当前位置。`vulnerable` 结束后回 `idle_ready`，在射程内立即开始下一轮，无额外冷却（按 G-4 作手感初值）。 |
| G-10 | 地面圣火红圈的边界 | 爆燃瞬间 `\|zombie.x - centerX\| <= halfWidth` 算在圈内（压线算在圈内）；`centerX` 在放下红圈时锁定，不跟随僵尸。 |
| G-11 | M2 的胜负收场 | 僵尸 HP 归零进入 `RunPhase` `defeat`，断头台处刑官 HP 归零进入 `victory`；之后马达、敌人与输入全部停住，画布中央显示一行“战败”或“胜利”，刷新页面重开。统计面板与一键重开是 M4。 |
| G-12 | 僵尸能否走穿敌人 | 不能。战斗代码不改写 `GameState.x`；僵尸贴近到最小间距以内时，敌人被顶着后退，最远退到出场位置（出场位置在 `xMax` 右侧至少 `0.35*Hz`），所以僵尸永远在敌人左侧。最小间距按 G-4 取初值，且初值 `<= attackRangePx`。蓄力期间被顶后退属于强制位移，蓄力继续，满条瞬间仍按 G-3 判距离。 |
| G-13 | 招架阈值两处写法不一致 | design.md §2.2 写的 `Math.abs(omega) < 0.8` 是笔误，以 requirements.md R-S1.3 与 M1 代码 `PARRY_OMEGA_MAX = 0.5` 为准。 |
| G-14 | 并行 ticket 推同一分支 | 每个 ticket 在自己的 worktree 从 `exec/necro-jockey-day3` 切本地分支；推之前 `git fetch` + `git rebase origin/exec/necro-jockey-day3`，再推到 `exec/necro-jockey-day3`；只 rebase 自己未推的提交，不 force push。push 被拒就再 fetch + rebase 一次，不用停下来问；rebase 出现冲突才停下问用户。 |
| G-15 | `enemy.test.ts` 由谁写 | 每个实现 ticket 写自己那一波：T1 建文件并写 R-S2.1 与 Wave 1，T2 补 Wave 2，T3 补 Wave 3。T4 只做渲染与 HUD。评审方按 Spec 轴对照 R-S2.x 与 G-x 逐条核对测试。 |
| G-16 | 逆向拔刀破盾那一刀是否扣 HP（`open-questions.md` M2-Q1） | 扣。白盾清零的同时，这一刀按 `30 × vulnMult` 扣 HP，倍率取破盾前的值（进入 800ms 僵直前）。 |
| G-17 | 已处于 `stunned` 时逆向拔刀破盾是否覆盖原有眩晕（`open-questions.md` M2-Q2，2026-11-21） | 选 A（不叠加、不刷新）。`shatter` 时清零白盾，按破盾前 `vulnMult` 扣 `30 × vulnMult` HP；若当时未在 `stunned` 中，进入 `stunned` 800ms、`vulnMult = 1.0`；若已在 `stunned` 中，保留原有剩余时长与 `vulnMult`（G-6 / §4 第 7 条）。 |

## 3. 测试切面

### 3.1 主切面：`src/combat/enemy.ts` 的纯函数接口

战斗逻辑只通过下面三个入口与外界交互，`src/combat/` 不引用 DOM、Canvas、音频或 `main.ts`。所有 R-S2.x 与 G-x 的行为验收都在 `src/combat/enemy.test.ts` 里通过这三个入口完成；T5 的 TLA+ 模型也按这三个入口的步骤建模。

| 入口 | 输入 | 输出 |
| :--- | :--- | :--- |
| `createBattle(arena)` | `arena`：`attackRangePx`、敌人出场位置等由布局给出的数值 | `BattleState`（含 `zombie: { hp, maxHp }`、当前 `EnemyState`、波次序号、`outcome`） |
| `applyPlayerActions(battle, events, zombie, nowMs)` | M1 的 `ActionEvent[]`；`zombie: { x, isParrying }` 只读视图 | `BattleFeedback[]` |
| `tickBattle(battle, dtMs, zombie, nowMs)` | 帧间隔与同一只读视图 | `BattleFeedback[]` |

- `EnemyId` / `EnemyPhase` / `EnemyState` 照 design.md §2.3 定义，名字以 GLOSSARY 为准。
- `BattleFeedback` 的种类至少包括：`hit`、`whiff`、`deflect`、`shatter`、`perfect_parry`、`zombie_hit`、`heal_interrupted`、`wave_cleared`、`victory`、`defeat`。`main.ts` 只根据它飘字、闪白、播音、降热，不自己判定战斗规则。
- 僵尸 HP 存在 `BattleState.zombie`，不进 `GameState`。战斗代码不写 `GameState`；完美弹反降热 0.30 由 `main.ts` 收到 `perfect_parry` 后调用 `game-state.ts` 新增的降热函数完成（结果下限 0）。
- 伤害结算：`baseDamage × vulnMult`；弹刀固定 1 点扣 HP（G-8）。
- 战斗常量（冻结数值与 G-4 初值）集中放在 `src/combat/combat-config.ts`。

### 3.2 回归切面

- `npm test`：既有 68 个测试 + 新增 `enemy.test.ts`。
- `npm run verify`：锁帧形式化验证（M1 HEAD 已全绿）。任何改到 `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts` 或 `src/config.ts` 的 ticket 必须跑。T5 完成后它同时跑敌人状态机模型。
- 人工试玩：用户真机 feel review，不阻塞下一个 ticket。

## 4. 状态约束（T5 的性质候选，也是评审的核对点）

1. 僵尸与敌人的 HP 恒在 `[0, maxHp]`，白盾恒在 `[0, maxShield]`。
2. 敌人恒在僵尸右侧：`enemy.x > zombie.x`（G-12）。
3. 每次 `windup_melee` 至多结算一次命中，结算结果只有三种：命中扣血、完美弹反、射程外躲开。
4. 地面圣火红圈一旦放下就恰好爆燃一次；完美弹反和紫电麻痹都不能取消它（G-6）。爆燃时在圈内必掉 35，与 `isParrying` 无关。
5. `channel_heal` 被打断的条件完备：本次吟唱累计实际 HP 伤害达到 40，或受到过载尸电爆发（G-7）。
6. `channel_heal` 与 `windup_melee` 不重叠（G-7）。
7. `stunned` 不叠加、不刷新（G-6）；`vulnMult` 只在弹反眩晕为 1.5、`vulnerable` 为 1.25，其余为 1.0（G-5）。
8. `outcome` 为 `victory` 或 `defeat` 后，`BattleState` 不再变化（G-11）。

## 5. 验收编号对照

| 编号 | 落在哪张 ticket |
| :--- | :--- |
| R-S2.1、R-S2.2、G-2（Wave 1 部分）、G-3、G-5（弹反部分）、G-11、G-12、G-13 | T1 |
| R-S2.3、G-1、G-6（`channel_heal` 部分）、G-7、G-8、G-16、G-17 | T2 |
| R-S2.4、G-6（`windup_aoe` / `vulnerable` 部分）、G-9、G-10 | T3 |
| R-S4.2 中属于 Stage 2 的渲染项（黄条、白盾条、绿光吟唱、红圈预警、血条、波次指示），1280×720 与 390×844 无裁切 | T4 |
| 第 4 节状态约束 | T5 |

## 6. 遗留问题

- 无。`open-questions.md` 的 M2-Q1 已裁定，见 G-16。
