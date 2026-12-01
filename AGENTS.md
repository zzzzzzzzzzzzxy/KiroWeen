# KiroWeen / Necro-Jockey 仓库导航

当前阶段：Day 3 完整可玩 Demo，M5（建模、内容、加固与提交收尾）。M4 已合并 main；Day 1 / Day 2 的 spec 与 steering 已归档，只作历史参考。

## 开工前读

1. `docs/necro-jockey-demo/requirements.md` 与 `design.md`：冻结计划 v1，数值不重议；`design.md` 是术语权威。
2. `GLOSSARY.md`：术语与状态名唯一定义，代码、测试、文档、提交信息只用表中写法，作废词不再出现。
3. `docs/necro-jockey-demo/m5-plan.md`（M5 范围、grill 定案 G-50 起、测试切面）与 `m5-tickets.md`（T1–T12 ticket）；G-1～G-17 在 `m2-plan.md`、G-18～G-28 在 `m3-plan.md`、G-29～G-49 在 `m4-plan.md`，继续有效。
4. `open-questions.md`、`CORRECTIONS.md`。

## 规矩

- 只做当前 ticket 声明的内容与文件；spec 模糊、矛盾或测试结果对不上：写进 `open-questions.md` 并停下，不猜、不调参数。
- 代码文件不写注释（`check-terms` 会拦）；设计原因满足 ADR 三道门才写 ADR。
- 被用户或评审纠正的问题，当场记进 `CORRECTIONS.md`；机械类纠正当场变成自动检查，判断类出现 2 次再升格。
- 技术约束：TypeScript strict + Vite + Canvas 2D + Web Audio；运行时依赖为 0，不新增 npm 包；除同源 `/audio/in-a-heartbeat.mp3` 外不发网络请求。
- 每个 ticket 的门：`npm test`、`npm run build` 通过；改到 `src/core/game-state.ts`、`src/core/timeline.ts`、`src/record/sector.ts` 或 `src/config.ts` 锁帧常量时，按 `.kiro/skills/verify-lock-frame/SKILL.md` 跑 `npm run verify`；改到 `src/combat/enemy.ts`、`src/combat/combat-config.ts` 或 `src/render/layout.ts` 的 `attackRangePx` / `enemySpawnX` 时，按 `.kiro/skills/verify-enemy-fsm/SKILL.md` 跑 `npm run verify`。

## Git

- 分支：`exec/necro-jockey-day3`。
- 提交签名（仓库已配专用 SSH 密钥），邮箱用仓库已设的 noreply，不改 git 配置。
- 提交信息以 ticket 前缀开头：执行票 `M5-T1: ...`；非执行票 `M5-grill:`、`M5-fix:`、`M5-retro:`、`M5-review:`（里程碑号随当前阶段）。
- 每个 ticket 在自己的 worktree 从 `exec/necro-jockey-day3` 切本地分支做；过完门后 `git fetch` + `git rebase origin/exec/necro-jockey-day3`，再推到 `exec/necro-jockey-day3`，每个 ticket 推一次，不用事先批准。只 rebase 自己未推的提交；push 被拒就再 fetch + rebase 一次，rebase 有冲突才停下问用户。
- force push 和 merge 到 `main` 之前先告诉用户，得到同意再做。
