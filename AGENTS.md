# 执行方规则（Antigravity / agy 必读）

1. 开工前依次读：
   - `.kiro/steering/necro-jockey-day1.md`
   - `.kiro/specs/necro-jockey-greybox-day1/requirements.md`
   - `.kiro/specs/necro-jockey-greybox-day1/design.md`
   - `.kiro/specs/necro-jockey-greybox-day1/tasks.md`
2. `.kiro/` 目录只读，任何情况下都不要修改、新增、删除其中的文件。
3. 只做 `tasks.md` 里列出的任务，按顺序做。spec 没写的不做。
4. 遇到 spec 模糊或互相矛盾的地方：停下，把问题写进根目录 `open-questions.md`，不要自己猜一个实现。
5. 不发网络请求、不接外部 API、不提交任何密钥。npm 安装依赖除外，且只装 `tasks.md` 列出的包。
6. 在 `exec/necro-jockey-day1` 分支工作，每完成一个任务提交一次，提交信息以任务编号开头，例如 `T03: 帧映射纯函数`。
