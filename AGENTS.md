# 执行方规则（Antigravity / agy 必读）

当前阶段：Day 2（30 秒垂直切片）。Day 1 的 spec 只作参考。

1. 开工前依次读：
   - `.kiro/steering/necro-jockey-day2.md`
   - `.kiro/specs/necro-jockey-slice-day2/requirements.md`
   - `.kiro/specs/necro-jockey-slice-day2/design.md`
   - `.kiro/specs/necro-jockey-slice-day2/tasks.md`
   - `.kiro/skills/verify-lock-frame/SKILL.md`（锁帧验证怎么跑、结果怎么读）
   - 需要时参考 Day 1：`.kiro/specs/necro-jockey-greybox-day1/` 下的三个文件
2. `.kiro/` 和 `verification/` 目录只读，任何情况下都不要修改、新增、删除其中的文件。`npm run verify` 可以运行。
3. 只做 `tasks.md` 里列出的任务，按顺序做。spec 没写的不做。
4. 遇到 spec 模糊或互相矛盾的地方，或测试结果和 spec 的期望值对不上：停下，把问题写进根目录 `open-questions.md`，不要自己猜一个实现，不要调参数。
5. 不发网络请求、不接外部 API、不提交任何密钥。不新增 npm 包。页面加载同源的 `/audio/in-a-heartbeat.mp3` 是 spec 允许的唯一新增请求。
6. 在 `exec/necro-jockey-day2` 分支工作，每完成一个任务提交一次，提交信息以任务编号开头，例如 `D2-S03: 节拍网格和段落`。
7. 本地提交一律不签名：`git -c commit.gpgsign=false commit -m "..."`，不改 git 全局配置。不要 push、pull、fetch。
