---
inclusion: manual
---

# Necro-Jockey Day 2 硬约束（已归档）

Day 2 已结束。Day 3 起以根目录 `AGENTS.md`、`docs/necro-jockey-demo/requirements.md` 与 `design.md`、`GLOSSARY.md` 为准；本文件只作历史参考，其中禁改 `src/core/` 等文件、提交不签名、不许 push 的条款均已失效。

本文件对规划方（Kiro）和执行方（agy）同样生效。Day 2 起它取代 `necro-jockey-day1.md`；与其他文件冲突时，以本文件为准。
spec：`.kiro/specs/necro-jockey-slice-day2/`。

## 核心手感硬约束

- 锁帧核心受形式化验证覆盖（`.kiro/skills/verify-lock-frame/SKILL.md`）。`src/core/`、`src/record/`、`src/config.ts`、`src/input/`、`src/render/layout.ts`、`public/scratch-processor.js` 不改。
- `src/main.ts` 的 `onGrab`、`onSample`、`onSampleBatchEnd`、`onRelease`、`resize` 已有语句不删不改，只能在后面追加。
- 切片代码只读 `applyRotation` 返回的 `HitEvent[]`，不写 `GameState`。
- 锁帧参数不改：`lockMs = 50`、`boundary = 7`、`framesPerRevolution = 12`、`ANIM_FPS = 6`、`INTERP_MAX_GAP_MS = 100`、`LOCK_EPS_MS = 1e-6`。
- 不做 hit-stop、慢动作或任何推迟僵尸帧显示的效果。
- 每个任务提交前 `npm test`、`npm run build`、`npm run verify` 全部通过。

## 范围硬约束

- 还是 1 只僵尸、1 张唱片、中圈 1 个扇区、3 种搓盘操作。
- Day 2 新增且只新增：1 首音乐（`public/audio/in-a-heartbeat.mp3`，30 秒选段）、4 段节奏、判拍、分数、连击、受击桩破坏值、打击感效果、画布内结算浮层。
- 受击桩有破坏值，但没有死亡动画、没有 AI，固定不动。

## 明确不做（出现即判为范围蔓延）

第 2 只僵尸、Boss、敌人 AI、僵尸血量或死亡、额外扇区、内圈外圈交互、三轨切针、唱片切换、
多首歌、选歌、难度选择、判定校准界面、肉鸽切片、升级、道具、
标题页、菜单、设置页、教程关、存档、排行榜、
唱片马达自转、松手惯性、摩擦发热玩法、终稿美术、图片文件、字体文件、粒子系统、
hit-stop、慢动作、除 `in-a-heartbeat.mp3` 外的音频素材、倒放伴奏、
网络请求（同源的 `/audio/in-a-heartbeat.mp3` 除外）、外部 API、分析统计。

## 技术硬约束

- TypeScript（strict）+ Vite + Canvas 2D + Web Audio API。不引入游戏引擎、UI 框架、音频库。
- 运行时依赖为 0。开发依赖只允许 `typescript`、`vite`、`vitest`，不新增包。
- `npm run dev` 打开页面即可玩。
- 延迟红线：手指到帧 < 50ms；软件段 p95 ≤ 33ms。
- 音乐文件和 `public/audio/LICENSE.md` 不改。CC BY 4.0 署名必须在结算浮层显示。

## 协作硬约束

- `.kiro/` 和 `verification/` 只由 Kiro 修改。执行方只读，`npm run verify` 可以运行。
- 执行方遇到 spec 模糊、矛盾，或测试结果和 spec 期望值对不上：写入根目录 `open-questions.md` 并停在该任务，不自行发挥，不调参数。
- 执行方不 push、不 pull、不 fetch。本地提交不签名：`git -c commit.gpgsign=false commit`。
