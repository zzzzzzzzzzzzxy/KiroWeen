# 总任务书：Necro-Jockey（搓盘赶尸人）

Kiroween 2026 黑客松参赛作品，Frankenstein 赛道。

## 一句话玩法

DJ 搓黑胶唱片，唱片转速 1:1 对应僵尸的动画时间线。正搓前进，反搓倒带撕帧造成暴击。
网页游戏，TypeScript + Canvas 2D + Web Audio。

## 当前阶段：灰盒 Day 1（只验证手感，不做完整游戏）

Day 1 目标：10 秒内让玩家判断，手指搓唱片时僵尸的动作帧是不是跟手。

Day 1 范围（超出的一律不做）：

- 画面：上 58% 战场 + 下 42% 巨型黑胶转盘
- 1 只僵尸，12 帧行走/挥砍循环，灰盒色块剪影占位即可
- 1 张唱片，只做中圈「骨锯重劈轨」一个扇区
- 3 种搓盘操作全部接帧：正搓前进、反搓倒带双倍暴击（棘轮离合防出屏）、
  Baby Scratch 锁帧连斩（约 18–20 次/秒）
- 反馈三件套同时到位：搓盘音效 + 画面帧变化 + 伤害数字
- 延迟红线：手指到帧 < 50ms

明确不做：第 2 只僵尸、波次/Boss、肉鸽切片、三轨切针、终稿美术、完整配乐。

## 分工与交接

| 角色 | 负责 | 产物 |
|---|---|---|
| Kiro（规划 + 验收） | 写 spec、拆任务、定验收标准；最后复核 | `.kiro/` 下全部文件 |
| Antigravity / agy（执行） | 按 spec 写代码 | `src/`、`public/`、配置文件、`open-questions.md`、`acceptance-log.md`、`DELIVERY.md` |

- 交接物就是 `.kiro/` 下的 spec 文件。执行方只按 spec 做，spec 没写的不要自己加。
- 执行方对 `.kiro/` 只读。

## 分支约定

| 分支 | 用途 | 谁写 |
|---|---|---|
| `main` | 任务书与仓库骨架 | Kiro |
| `plan/necro-jockey-day1` | 规划文件（requirements / design / tasks / steering） | Kiro |
| `exec/necro-jockey-day1` | 从 plan 分支切出，执行方的实现代码 | agy |

复核报告 `review-day1.md` 由 Kiro 写在 `exec/necro-jockey-day1` 上，单独提交，只改 `.kiro/`。

## 流程

1. Kiro 规划 → 提交到 `plan/necro-jockey-day1`
2. agy 从 plan 分支切 `exec/necro-jockey-day1`，按 `tasks.md` 顺序实现，交付 `DELIVERY.md`
3. Kiro 按 `requirements.md` 逐条复核 → `review-day1.md`；不过的项目退回 agy 返工
4. 结论：手感过 → Day 2；不过 → 当天转备选方案 Ouija Snake（招魂板贪吃蛇），不拖到 Day 2

## 验收规则

四项验收（见 `requirements.md` 的「Day 1 四项总验收」）任一项不过，当天转备选方案 Ouija Snake。

## 还剩什么（2026-11-16 更新，Day 1 第 2 轮复核后）

1. **人类 10 秒试玩 verdict（Day 1 最终结论）**：自动验收 A1–A4 已全部通过（第 2 轮复核；npm test 22/22，npm run build 零错误；R5.3 读数区间已更正为往复第 1.0–3.0 秒），但手感过不过只能人判。试玩时顺带确认音频听感（R6.1、R6.5）与端到端 240fps 实测（R7.4）。
2. **Day 2 规划与实现**（试玩通过才启动）：第 2 只僵尸、波次、肉鸽切片等 Day 1 明确不做的部分；Day 2–3 目前只有大纲。
3. **poteto 形式化验证**：锁帧规则（applyRotation + crossingLines）的 TLA+ 验证，brief 在 suzy 处，等 Kiro 接手。
4. **Day 2 非阻塞观察**（第 2 轮复核留下，本轮不改）：390px 竖屏底部提示文字超出右边缘被截断；竖屏下僵尸身高比例偏大；debug HUD 会挡住第 6 帧锯片尖端（非 debug 模式无影响）。
5. **提交准备**（截止 2026-12-05 06:00 CST）：仓库转公开、3 分钟以内演示视频、Kiro 使用说明。

## 下一步

1. 用户亲手试玩 10 秒，给出手感 verdict：跟手进入 Day 2；不跟手当天转 Ouija Snake。
2. verdict 通过：Kiro 接 poteto brief 做锁帧验证，同时启动 Day 2 规划。
3. verdict 不通过：当天转备选 Ouija Snake，不拖到 Day 2。

## 阻塞

1. **唯一阻塞：等用户试玩 verdict。**机器能测的都测完了（A1–A4 软件段通过），音频听感与实机延迟必须人测。
2. 无代码阻塞项：Q1 已裁定关闭，open-questions.md 无未解决项。
