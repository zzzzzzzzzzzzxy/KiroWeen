你是本项目的执行方。先读 AGENTS.md，再读 /.kiro/specs/necro-jockey-greybox-day1/ 下的
requirements.md、design.md、tasks.md 和 /.kiro/steering/necro-jockey-day1.md，
按 tasks.md 的顺序逐项实现（T01 → T15），不要跳过，不要自己加功能。

技术栈：TypeScript + Canvas 2D + Web Audio API，单页可运行（npm run dev 能打开就能玩）。
帧表用程序化生成，僵尸用色块剪影灰盒占位，不画终稿美术。

边界：
- 只做 tasks.md 里列的任务；spec 没写的不要做；遇到 spec 模糊的地方，
  停下来记到根目录 open-questions.md，不要自己猜一个实现。
- 不碰 /.kiro/ 下的规划文件（只读）。
- 不做网络请求、不接任何外部 API、不提交任何密钥。npm 只装 typescript、vite、vitest。
- 在 exec/necro-jockey-day1 分支工作（从 plan/necro-jockey-day1 切出），每个任务一次提交，提交信息以任务编号开头。
- 开发服务器、headless Chrome 等后台进程用完要关掉。

完成标准（每项任务做完自查一次再停）：
- 项目能启动，页面打开即见分屏：上战场、下转盘
- 正搓僵尸前进挥砍跟手；反搓半圈僵尸倒退 1 秒、屠刀倒拔、双倍暴击数字与倒带音效同时出现；
  在判定帧扇区往复搓能稳定打出高频连斩，松手即停
- 实测延迟写进 acceptance-log.md（怎么测、测出多少毫秒）
- 最后输出 DELIVERY.md：改了哪些文件、每项验收自测结果、未解决的问题（如有）
