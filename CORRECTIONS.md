# CORRECTIONS

被用户或评审纠正的问题流水账，供 milestone retro 统计。每条一行：日期、ticket、纠正了什么、谁纠正的、分类、次数。

算作纠正的：被用户、suzy 或评审指出后才改的问题；经用户裁定而改动的计划 / ticket 文本；ticket 范围外、验收也没要求，却必须改的文件；自己更正过的状态汇报。

不算纠正的（M5 起，G-61）：本票验收条件要求写出的测试与取证文件（`*.test.ts`、fake、`tests/e2e/<脚本>`、`acceptance/<目录>/`）及其直接后续文件，只要已在 Review 栏主动披露，就不记纠正、不挡关票。

记账不挡关单：真正需要补记的纠正，不阻塞已过门的票关单，由同一里程碑的后续票或收尾时合批补记；suzy 关票时若看到“纠正：无”而本票有上述算作纠正的情况，在关票评论里记下，留待合批补记。

分类取“机械”或“判断”。规则 B：机械类纠正当场变成自动检查（例如 `scripts/check-terms.mjs`），判断类同一问题出现 ≥2 次升格进 `AGENTS.md` 或 skill；“次数”记同一问题累计出现几次。

| 日期 | Ticket | 纠正内容 | 来源 | 分类 | 次数 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-11-21 | M2-T2（M2-Q2） | 计划内部矛盾：ops#13 第 4 条与 G-6 / §4 第 7 条字面冲突，用户裁定选 A（G-17） | 用户 | 判断 | 1 |
| 2026-11-27 | M3-T4（M3-T4-Q1） | 计划内部矛盾：`m3-plan.md` §4 第 6 条与 G-24 冲突，用户裁定改措辞。已升格：agent-workflow `skills/grill-and-plan` 加“改变状态的 G-x 逐条对照 §4”（PR #2），M4 计划 §4.2 已按此自检 | 用户 | 判断 | 2 |
| 2026-11-26 | M3-T0（M3-T0-Q1） | 涉及文件漏列：新扫描范围覆盖 `verification/lockframe/conformance.test.ts`，没有 ticket 拥有它，用户裁定由 T4 删注释 | 用户 | 判断 | 1 |
| 2026-11-27 | M3-T4 | 涉及文件漏列：T4 必须改 `verification/run.sh`，清单没列 | suzy 核对 | 判断 | 2 |
| 2026-11-27 | ops#28 | 涉及文件漏列：收尾必须改 `chart.view.mjs`、`MAPPING.md`、`verify-enemy-fsm/SKILL.md`。已升格：`skills/grill-and-plan` 拆票规则“连带列生成器与运行器”（PR #2），M4 清单已按此列 | suzy 核对 | 判断 | 3 |
| 2026-11-26 | M3 grill、M3-T4 | 桥 `send` 的 thread id 格式校验与 t3 不符，5 次调用全部失败。已变检查：agent-workflow `bridge.py` 修复并补测试（PR #2） | suzy / retro | 机械 | 2 |
| 2026-11-26 | ops#20 | suzy 先写“已 dispatch”、后读桥状态，进度两次报错后更正。已升格为规则：suzy 先读 #17 状态再写进度（retro P2-4，已采纳；agent-workflow 里尚未见到这条文字） | suzy 自查 | 判断 | 2 |
| 2026-11-26 | M3-T2 | 新名词 `windupStartedInRange`、`setHeat`、`draftChoices` 等未进 `GLOSSARY.md`。待变检查：M4-T2 的类型字面量检查（G-44） | retro | 机械 | 1 |
| 2026-11-27 | ops#28 | 提交 `dffcc0b` 属于 ops#28，前缀却写 `M3-T4:`。待变检查：`AGENTS.md` 前缀规则（G-46，已写）与 M4-T2 的 CI 前缀检查 | retro | 机械 | 1 |
| 2026-11-27 | M3 retro | 桥关键词关卡把“M3 已合并到 main”误判为合并请求退回。留档不改：关卡偏保守是对的 | suzy | 机械 | 1 |
| 2026-11-29 | M4-T4 | 涉及文件漏列：总览未列 `audio-engine.test.ts`、`audio-fake.ts`、`tests/e2e/sfx_m4_t4.py`、`acceptance/m4-t4/` 与 `.gitignore`，均为单测、压测与截图的直接后续 | suzy 核对 | 判断 | 4 |
| 2026-11-29 | M4-T5 | 涉及文件漏列：总览未列 `tests/e2e/vfx_m4_t5.py`、`acceptance/m4-t5/`，均为压测与截图的直接后续 | suzy 核对 | 判断 | 5 |
| 2026-11-29 | M4-T6 | 涉及文件漏列：总览未列 `tests/e2e/restart_m4_t6.py`、`acceptance/m4-t6/`，均为重开取证与截图的直接后续 | suzy 核对 | 判断 | 6 |
| 2026-12-03 | M5-T8（M5-T8-Q1） | 涉及文件与冻结规则变更：用户试玩反馈后裁定 1B+2C（`ops#53#issuecomment-7350964386`），放开 `src/input/turntable-input.ts`、`src/config.ts`、`src/combat/combat-config.ts` 与 `src/tuning.ts` 调参，并连带适配未列于原清单但耦合输入曲线的 `src/debug/autoscratch.ts` | 用户 | 判断 | 7 |
